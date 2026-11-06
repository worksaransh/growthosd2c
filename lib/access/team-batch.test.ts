import { describe, expect, it } from "vitest";
import { MAX_TEAM_BATCH, checkTeamRows, opensOnlyHere, originFrom, personMessage, sheetCsv, sheetText, signInAddress, type SheetLine } from "./team-batch";

const ROLES = ["Owner", "Admin", "Marketing", "Operations"];
const person = (email: string, roles: string[] = ["Marketing"], name = "") => ({ email, name, roles });

describe("checking a batch of people", () => {
  it("passes people with a good email and a real role", () => {
    expect(checkTeamRows([person("a@luxoroffice.com"), person("b@luxoroffice.com", ["Operations", "Marketing"], "Bela Rao")], ROLES)).toEqual([null, null]);
  });

  it("says what is wrong with each person, in the order they were given", () => {
    const result = checkTeamRows(
      [person("a@x.com"), person("not-an-email"), person("b@x.com", []), person("c@x.com", ["Nope"]), person("d@x.com", ["Marketing", "Marketing"])],
      ROLES,
    );
    expect(result).toEqual([
      null,
      "That doesn't look like an email address.",
      "Choose at least one role.",
      'There is no role called "Nope".',
      "Each role can only be chosen once.",
    ]);
  });

  it("asks for an email when the row has only a name", () => {
    expect(checkTeamRows([person("  ", ["Marketing"], "Priya")], ROLES)).toEqual(["Enter an email address."]);
  });

  it("refuses a repeat of an earlier email, whatever its case or spacing, and keeps the first", () => {
    expect(checkTeamRows([person("Priya@Luxoroffice.com"), person("  priya@luxoroffice.com "), person("other@luxoroffice.com")], ROLES)).toEqual([
      null,
      "This email is already in the list above.",
      null,
    ]);
  });

  it("doesn't let a row that is refused for something else use up its email", () => {
    expect(checkTeamRows([person("a@x.com", []), person("a@x.com")], ROLES)).toEqual(["Choose at least one role.", null]);
  });

  it("refuses a name that is too long", () => {
    expect(checkTeamRows([person("a@x.com", ["Marketing"], "n".repeat(81))], ROLES)[0]).toMatch(/under 80 characters/);
  });

  it("limits a batch to 25 people", () => {
    expect(MAX_TEAM_BATCH).toBe(25);
  });
});

describe("the address to hand out", () => {
  it("builds the origin from the request's host, defaulting to http only for this computer and home or office networks", () => {
    expect(originFrom("localhost:3000")).toBe("http://localhost:3000");
    expect(originFrom("127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
    expect(originFrom("192.168.1.20:3000")).toBe("http://192.168.1.20:3000");
    expect(originFrom("10.0.0.5")).toBe("http://10.0.0.5");
    expect(originFrom("172.20.1.1:8080")).toBe("http://172.20.1.1:8080");
    expect(originFrom("dash.luxoroffice.com")).toBe("https://dash.luxoroffice.com");
    expect(originFrom("172.40.1.1")).toBe("https://172.40.1.1");
  });

  it("follows the protocol a proxy forwarded, and ignores anything else", () => {
    expect(originFrom("dash.luxoroffice.com", "http")).toBe("http://dash.luxoroffice.com");
    expect(originFrom("localhost:3000", "https")).toBe("https://localhost:3000");
    expect(originFrom("dash.luxoroffice.com", "https,http")).toBe("https://dash.luxoroffice.com");
    expect(originFrom("dash.luxoroffice.com", "javascript")).toBe("https://dash.luxoroffice.com");
  });

  it("gives nothing for a host that is missing or isn't a plain host", () => {
    for (const host of [null, undefined, "", "  ", "evil.com/path", "a b", "user@evil.com", "evil.com\\x"]) expect(originFrom(host)).toBe("");
  });

  it("ends whatever was typed in /login, once", () => {
    for (const typed of ["https://dash.example.com", "https://dash.example.com/", "https://dash.example.com/login", "  https://dash.example.com/login/  ", "https://dash.example.com//"]) {
      expect(signInAddress(typed)).toBe("https://dash.example.com/login");
    }
  });

  it("adds a scheme when none was typed", () => {
    expect(signInAddress("dash.example.com")).toBe("https://dash.example.com/login");
    expect(signInAddress("localhost:3000")).toBe("http://localhost:3000/login");
    expect(signInAddress("192.168.1.20:3000/login")).toBe("http://192.168.1.20:3000/login");
  });

  it("gives nothing for nothing", () => {
    expect(signInAddress("")).toBe("");
    expect(signInAddress("   ")).toBe("");
    expect(signInAddress("/login")).toBe("");
  });

  it("knows when an address only opens on this computer", () => {
    for (const address of ["http://localhost:3000/login", "http://127.0.0.1:3000/login", "http://[::1]:3000/login", "http://127.0.0.1/login"]) {
      expect(opensOnlyHere(address)).toBe(true);
    }
    for (const address of ["https://dash.example.com/login", "http://192.168.1.20:3000/login", "https://localhost.example.com/login", "", "dash"]) {
      expect(opensOnlyHere(address)).toBe(false);
    }
  });
});

describe("the sign-in details handed out", () => {
  const LINES: SheetLine[] = [
    { name: "Priya Rao", email: "priya@luxoroffice.com", password: "Abcdefgh23456789", roles: ["Marketing"] },
    { name: "", email: "ops@luxoroffice.com", password: "Zyxwvuts98765432", roles: ["Operations", "Warehouse"] },
  ];
  const ADDRESS = "https://dash.luxoroffice.com/login";

  it("writes a CSV that opens in Excel as UTF-8, one line per person", () => {
    const csv = sheetCsv(LINES, ADDRESS);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "Name,Sign-in ID (email),Temporary password,Role,Sign-in address",
      `Priya Rao,priya@luxoroffice.com,Abcdefgh23456789,Marketing,${ADDRESS}`,
      `,ops@luxoroffice.com,Zyxwvuts98765432,"Operations, Warehouse",${ADDRESS}`,
      "",
    ]);
  });

  it("quotes names with commas and defuses a name a spreadsheet would run as a formula", () => {
    const csv = sheetCsv([{ ...LINES[0], name: "Rao, Priya" }, { ...LINES[1], name: "=HYPERLINK(1)" }], "");
    const [, first, second] = csv.slice(1).split("\r\n");
    expect(first.startsWith('"Rao, Priya",')).toBe(true);
    expect(second.startsWith("'=HYPERLINK(1),")).toBe(true);
  });

  it("writes tab-separated text that pastes into a spreadsheet as a table", () => {
    const rows = sheetText(LINES, ADDRESS)
      .split("\n")
      .map((row) => row.split("\t"));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual(["Name", "Sign-in ID (email)", "Temporary password", "Role", "Sign-in address"]);
    expect(rows[2]).toEqual(["", "ops@luxoroffice.com", "Zyxwvuts98765432", "Operations, Warehouse", ADDRESS]);
  });

  it("keeps a stray tab or line break in a name from breaking the table", () => {
    const rows = sheetText([{ ...LINES[0], name: "Priya\tRao\nJr" }], ADDRESS).split("\n");
    expect(rows).toHaveLength(2);
    expect(rows[1].split("\t")).toHaveLength(5);
  });

  it("writes one person's message with only their own sign-in in it", () => {
    const message = personMessage(LINES[0], ADDRESS);
    expect(message).toContain(`Address: ${ADDRESS}`);
    expect(message).toContain("ID: priya@luxoroffice.com");
    expect(message).toContain("Temporary password: Abcdefgh23456789");
    expect(message).toContain("choose your own password the first time");
    expect(message).not.toContain("ops@luxoroffice.com");
    expect(message).not.toContain("Zyxwvuts98765432");
  });

  it("leaves the address line out when there is no address", () => {
    expect(personMessage(LINES[0], "")).not.toContain("Address:");
  });
});
