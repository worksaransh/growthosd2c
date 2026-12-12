import { describe, expect, it } from "vitest";
import { foldReasons, reasonGroup } from "./ndr-insight";

describe("reasonGroup", () => {
  it.each([
    ["Customer Refused To Accept - rSyn", "Refused the parcel"],
    ["CONSIGNEE REFUSED TO ACCEPT", "Refused the parcel"],
    ["Customer not available - rSyn", "Not available"],
    ["CONSIGNEE NOT AVAILABLE;CANT DELIVER", "Not available"],
    ["Consignee Unavailable", "Not available"],
    ["Customer wants future delivery - rSyn", "Wants it later"],
    ["Door step delivery not attempted - rSyn", "Not attempted"],
    ["Code verified cancellation", "Cancelled on verification"],
    ["Address incomplete", "Address problem"],
    ["", "No reason given"],
    [null, "No reason given"],
    ["something unheard of", "Other"],
  ])("%s -> %s", (raw, group) => expect(reasonGroup(raw)).toBe(group));
});

describe("foldReasons", () => {
  it("adds the spellings of one reason together and keeps the biggest group first", () => {
    const rows = foldReasons([
      { reason: "Customer Refused To Accept - rSyn", shipments: 110, delivered: 10, rto: 90, open: 10 },
      { reason: "CONSIGNEE REFUSED TO ACCEPT", shipments: 26, delivered: 1, rto: 24, open: 1 },
      { reason: "Customer not available - rSyn", shipments: 107, delivered: 60, rto: 40, open: 7 },
    ]);
    expect(rows[0]).toEqual({ group: "Refused the parcel", shipments: 136, delivered: 11, rto: 114, open: 11 });
    expect(rows.map((r) => r.group)).toEqual(["Refused the parcel", "Not available"]);
  });
});
