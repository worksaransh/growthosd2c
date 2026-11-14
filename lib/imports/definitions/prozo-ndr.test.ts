import { describe, expect, it } from "vitest";
import { inferColumns } from "../infer";
import { suggestMapping } from "../mapping";
import type { MappedRecord, NormalizeRow } from "../types";
import { PROZO_NDR, buildNdrDrafts } from "./prozo-ndr";

const at = (iso: string) => ({ date: iso.slice(0, 10), instant: new Date(iso) });
const row = (rowNumber: number, record: Record<string, unknown>): NormalizeRow => ({ rowNumber, record: record as unknown as MappedRecord });

// The columns of the real Prozo NDR report ("NDR_Initiated_<date>.xlsx"), in the order Prozo writes them.
const REAL_HEADERS = [
  "Payment Mode", "NDR Reason", "NDR Comments", "State", "OFD Attempts", "City", "Shipping Label ID", "NDR Status", "Pincode", "AWB Registered Date", "Courier", "Status",
  "Order / Reference", "Customer", "AWB Number", "NDR Reported Date",
];

describe("column mapping for the real Prozo NDR report", () => {
  const { map } = suggestMapping(PROZO_NDR, inferColumns(REAL_HEADERS, [["COD", "Rejected by customer", "refused at door", "Haryana", "", "Gurugram", "L1", "INITIATED", "122001", "12 Sep, 5:01 pm", "DTDC", "FAILED DELIVERY", "1001", "A Buyer", "DLV1", "1 Oct 2026"]]));

  it.each([
    ["awb", "AWB Number"],
    ["ndr_reason", "NDR Reason"],
    ["ndr_comments", "NDR Comments"],
    ["ndr_status", "NDR Status"],
    ["reported_at", "NDR Reported Date"],
    ["attempts", "OFD Attempts"],
  ])("maps %s to the column called %s", (field, header) => {
    expect(map[field]).toBe(header);
  });

  it("asks for the AWB only", () => {
    expect(PROZO_NDR.fields.filter((field) => field.required).map((field) => field.key)).toEqual(["awb"]);
  });
});

describe("buildNdrDrafts", () => {
  it("makes one draft per parcel, with the reason and the failed attempts", () => {
    const { drafts, problems } = buildNdrDrafts(
      [row(2, { awb: "A1", ndr_reason: "Rejected by customer", attempts: 2 }), row(3, { awb: "A2", ndr_reason: null, attempts: null }), row(4, { awb: "A3", ndr_reason: "  Address issue  " })],
      "Asia/Kolkata",
    );
    expect(problems).toEqual([]);
    expect(drafts.map((d) => [d.awb, d.reason, d.attempts])).toEqual([
      ["A1", "Rejected by customer", 2],
      ["A2", null, null],
      ["A3", "Address issue", null],
    ]);
  });

  it("takes the reason of the latest report that has one, and the most attempts", () => {
    const { drafts } = buildNdrDrafts(
      [
        row(2, { awb: "A1", ndr_reason: "Customer not available", reported_at: at("2026-10-01T05:00:00Z"), attempts: 1 }),
        row(3, { awb: "A1", ndr_reason: "Address issue", reported_at: at("2026-10-04T05:00:00Z"), attempts: 2 }),
        row(4, { awb: "A1", ndr_reason: null, reported_at: at("2026-10-06T05:00:00Z"), attempts: null }),
      ],
      "Asia/Kolkata",
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ awb: "A1", reason: "Address issue", attempts: 2 });
  });

  it("leaves out a row with no AWB, and says so", () => {
    const { drafts, problems } = buildNdrDrafts([row(2, { awb: null, ndr_reason: "x" }), row(3, { awb: "A1" })], "Asia/Kolkata");
    expect(drafts.map((d) => d.awb)).toEqual(["A1"]);
    expect(problems).toEqual([{ row: 2, message: "No AWB number, so the row was left out." }]);
  });
});
