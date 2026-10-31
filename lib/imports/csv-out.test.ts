import { describe, expect, it } from "vitest";
import { csvCell, csvLine } from "./csv-out";

describe("csvCell", () => {
  it("quotes cells that contain a comma, a quote or a line break", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
  });

  it("writes missing values as empty cells and other values as text", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(42)).toBe("42");
  });

  it("defuses text a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(\"http://evil.example\",\"x\")")).toBe(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(csvCell("+1+2")).toBe("'+1+2");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(A1:A9)")).toBe("'@SUM(A1:A9)");
    expect(csvCell("\t=1+1")).toBe("'\t=1+1");
  });

  it("leaves plain numbers alone, including negatives and phone numbers with a plus", () => {
    expect(csvCell("-50.00")).toBe("-50.00");
    expect(csvCell("+919812345678")).toBe("+919812345678");
    expect(csvCell("-1,250.50")).toBe('"-1,250.50"');
  });
});

describe("csvLine", () => {
  it("joins cells and ends the line with CRLF", () => {
    expect(csvLine(["Row", "Problem", 7])).toBe("Row,Problem,7\r\n");
  });
});
