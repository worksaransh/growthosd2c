import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { COURIER_HEADERS, courierAmount, courierCsv, courierMoment } from "./courier-csv";

describe("courierMoment", () => {
  it("reads the shapes Shiprocket and Delhivery write", () => {
    expect(courierMoment("2026-11-12T17:13:31")).toBe("2026-11-12 17:13:31");
    expect(courierMoment("2026-11-12T17:13:31.328000")).toBe("2026-11-12 17:13:31");
    expect(courierMoment("2026-11-12 17:13:31")).toBe("2026-11-12 17:13:31");
    expect(courierMoment("2026-11-12")).toBe("2026-11-12 00:00:00");
    expect(courierMoment("31 Jul 2019, 03:03 PM")).toBe("2019-07-31 15:03:00");
    expect(courierMoment("28th Aug 2018 07:11 PM")).toBe("2018-08-28 19:11:00");
    expect(courierMoment("1 Dec 2026, 12:05 AM")).toBe("2026-12-01 00:05:00");
    expect(courierMoment("1 Dec 2026, 12:05 PM")).toBe("2026-12-01 12:05:00");
  });
  it("leaves out what is empty, a zero date, or not understood, rather than guessing", () => {
    for (const value of [undefined, null, "", "NA", "0000-00-00 00:00:00", "yesterday", 5, "31/07/2019"]) expect(courierMoment(value)).toBe("");
  });
});

describe("courierAmount", () => {
  it("passes a number through and drops anything else", () => {
    expect(courierAmount("9000.00")).toBe("9000");
    expect(courierAmount(818)).toBe("818");
    expect(courierAmount("")).toBe("");
    expect(courierAmount(undefined)).toBe("");
    expect(courierAmount("n/a")).toBe("");
  });
});

describe("courierCsv", () => {
  it("writes the importer's own columns in order, and a cell with a comma stays one cell", () => {
    const { csv, rows } = courierCsv([{ "AWB Number": "1091", "NDR Reason": "Customer asked, later" }]);
    const read = parse(csv, { columns: true }) as Record<string, string>[];
    expect(rows).toBe(1);
    expect(Object.keys(read[0])).toEqual([...COURIER_HEADERS]);
    expect(read[0]).toMatchObject({ "AWB Number": "1091", "NDR Reason": "Customer asked, later", "Order ID": "" });
  });
});
