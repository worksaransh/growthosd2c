import { describe, expect, it } from "vitest";
import { inferColumns } from "../infer";
import { suggestMapping } from "../mapping";
import type { MappedRecord, NormalizeRow, ParsedDate } from "../types";
import { PROZO_SHIPMENTS, buildShipmentDrafts, checkShipment, classifyShipmentStatus, cleanRef, failedAttempts } from "./prozo-shipments";

const D = (date: string): ParsedDate => ({ date });
const row = (rowNumber: number, record: MappedRecord): NormalizeRow => ({ rowNumber, record });
const none = { delivered: false, rto: false, rtoDelivered: false };

describe("column mapping for a Prozo shipments report", () => {
  const headers = [
    "Order ID", "AWB Number", "Courier Partner", "Shipment Status", "Order Date", "Pickup Date", "Delivered Date", "RTO Initiated Date", "RTO Delivered Date",
    "Payment Mode", "COD Amount", "Order Value", "Freight Charges", "COD Charges", "RTO Charges", "Other Charges", "Total Charges", "Delivery State", "Delivery City",
    "Delivery Pincode", "Zone", "NDR Attempts", "NDR Reason", "Warehouse", "COD Remittance Date", "COD Remittance UTR",
  ];
  const rows = [["1001", "DLV30000007919", "Delhivery", "Delivered", "2026-10-01 10:00:00", "2026-10-02 15:30:00", "2026-10-05 14:00:00", "", "", "COD", "1,250.00", "1250.00", "68.00", "25.00", "", "", "93.00", "Maharashtra", "Pune", "411001", "Metro", "1", "Customer not available", "Prozo Bhiwandi", "2026-10-13", "PZUTR20261013"]];
  const { map } = suggestMapping(PROZO_SHIPMENTS, inferColumns(headers, rows));

  it.each([
    ["awb", "AWB Number"],
    ["order_ref", "Order ID"],
    ["courier", "Courier Partner"],
    ["status", "Shipment Status"],
    ["order_date", "Order Date"],
    ["shipped_at", "Pickup Date"],
    ["delivered_at", "Delivered Date"],
    ["rto_at", "RTO Initiated Date"],
    ["rto_delivered_at", "RTO Delivered Date"],
    ["payment_type", "Payment Mode"],
    ["cod_amount", "COD Amount"],
    ["order_value", "Order Value"],
    ["freight", "Freight Charges"],
    ["cod_fee", "COD Charges"],
    ["rto_cost", "RTO Charges"],
    ["other_charges", "Other Charges"],
    ["total_charges", "Total Charges"],
    ["state", "Delivery State"],
    ["city", "Delivery City"],
    ["pincode", "Delivery Pincode"],
    ["zone", "Zone"],
    ["ndr_attempts", "NDR Attempts"],
    ["ndr_reason", "NDR Reason"],
    ["warehouse", "Warehouse"],
    ["cod_remitted_at", "COD Remittance Date"],
    ["cod_remittance_ref", "COD Remittance UTR"],
  ])("maps %s to the column called %s", (field, header) => {
    expect(map[field]).toBe(header);
  });

  it("asks only for the AWB and the status: everything else is optional, so a thinner report still loads", () => {
    expect(PROZO_SHIPMENTS.fields.filter((field) => field.required).map((field) => field.key)).toEqual(["awb", "status"]);
  });
});

describe("what a courier's status text means", () => {
  it.each([
    ["Delivered", "delivered"],
    ["DELIVERED", "delivered"],
    ["In Transit", "in_transit"],
    ["Out For Delivery", "in_transit"],
    ["Reached Destination Hub", "in_transit"],
    ["Picked Up", "shipped"],
    ["Pickup Pending", "shipped"],
    ["Manifested", "shipped"],
    ["Undelivered - Attempt Failed", "ndr"],
    ["NDR", "ndr"],
    ["Delivery Attempted", "ndr"],
    ["Customer Refused", "ndr"],
    ["RTO Initiated", "rto"],
    ["RTO In Transit", "rto"],
    ["RTO Delivered", "rto"],
    ["Returned to Origin", "rto"],
    ["Cancelled", "cancelled"],
    ["Lost In Transit", "lost"],
    ["Damaged", "lost"],
  ])("reads %j as %s", (label, status) => {
    expect(classifyShipmentStatus(label, none)).toEqual({ status, known: true });
  });

  // The statuses of the real Brand A shipments file (underscores, as Prozo writes them). Two of them, FAILED_DELIVERY and OUT_FOR_DELIVERY, used to be
  // stored as delivered (79 parcels that hadn't been delivered), and RTO_INTRANSIT as in transit when the file gave no return date.
  it.each([
    ["DELIVERED", "delivered"],
    ["INTRANSIT", "in_transit"],
    ["RTO_DELIVERED", "rto"],
    ["RTO_INTRANSIT", "rto"],
    ["RTO_REQUESTED", "rto"],
    ["RTO", "rto"],
    ["FAILED_DELIVERY", "ndr"],
    ["OUT_FOR_DELIVERY", "in_transit"],
    ["CANCELLED_ORDER", "cancelled"],
    ["PICKED_UP", "shipped"],
    ["PICKUP_PENDING", "shipped"],
    ["LOST", "lost"],
  ])("reads Prozo's own %s as %s, with no dates to help", (label, status) => {
    expect(classifyShipmentStatus(label, none)).toEqual({ status, known: true });
  });

  it("reads the same words written with spaces the same way", () => {
    expect(classifyShipmentStatus("Failed Delivery", none).status).toBe("ndr");
    expect(classifyShipmentStatus("Delivery Failed", none).status).toBe("ndr");
    expect(classifyShipmentStatus("Out For Delivery", none).status).toBe("in_transit");
  });

  it("falls back to what the dates say for a status it doesn't recognise, and says it didn't recognise it", () => {
    expect(classifyShipmentStatus("Status 47", none)).toEqual({ status: "in_transit", known: false });
    expect(classifyShipmentStatus("Status 47", { ...none, delivered: true })).toEqual({ status: "delivered", known: false });
    expect(classifyShipmentStatus(null, { ...none, rto: true })).toEqual({ status: "rto", known: false });
  });

  it("lets a recorded delivery date settle a soft status, but never a cancellation or a loss", () => {
    expect(classifyShipmentStatus("In Transit", { ...none, delivered: true }).status).toBe("delivered");
    expect(classifyShipmentStatus("Undelivered", { ...none, delivered: true }).status).toBe("delivered");
    expect(classifyShipmentStatus("Cancelled", { ...none, delivered: true }).status).toBe("cancelled");
    expect(classifyShipmentStatus("Lost", { ...none, delivered: true }).status).toBe("lost");
  });

  it("lets a recorded return date settle a soft status too", () => {
    expect(classifyShipmentStatus("In Transit", { ...none, rto: true }).status).toBe("rto");
    expect(classifyShipmentStatus("Delivered", { ...none, rtoDelivered: true }).status).toBe("rto");
  });
});

describe("the record check", () => {
  it("reads the day a parcel counts in from the pickup, else from the order's date", () => {
    const record: MappedRecord = { awb: "A1", shipped_at: null, order_date: D("2026-10-01") };
    expect(checkShipment(record)).toEqual([]);
    expect(record.shipped_at).toEqual(D("2026-10-01"));
    const picked: MappedRecord = { awb: "A2", shipped_at: D("2026-10-03"), order_date: D("2026-10-01") };
    checkShipment(picked);
    expect(picked.shipped_at).toEqual(D("2026-10-03"));
  });

  it("needs one of the two dates", () => {
    expect(checkShipment({ awb: "A3", shipped_at: null, order_date: null })).toEqual([
      { code: "required_missing", severity: "error", field: "shipped_at", message: "A pickup date (or an order date) is needed to say which day this shipment counts in" },
    ]);
  });

  it("refuses an AWB Excel has shortened, and says how to avoid it", () => {
    const issues = checkShipment({ awb: "3.00000E+13", shipped_at: D("2026-10-03") });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "awb_shortened", severity: "error", field: "awb", value: "3.00000E+13" });
    expect(issues[0].message).toMatch(/CSV/);
    expect(checkShipment({ awb: "DLV30000007919", shipped_at: D("2026-10-03") })).toEqual([]);
    expect(checkShipment({ awb: "30000007919", shipped_at: D("2026-10-03") })).toEqual([]);
  });
});

describe("order references", () => {
  it("are kept as people write them, without the hash or stray spaces", () => {
    expect(cleanRef("#1001")).toBe("1001");
    expect(cleanRef(" 1001 ")).toBe("1001");
    expect(cleanRef("'1001")).toBe("1001"); // the apostrophe Excel adds
    expect(cleanRef("")).toBeNull();
    expect(cleanRef(null)).toBeNull();
  });
});

describe("building drafts from rows", () => {
  const base = (overrides: MappedRecord): MappedRecord => ({ awb: "AWB1", status: "Delivered", shipped_at: D("2026-10-02"), order_ref: "#1001", ...overrides });

  it("makes one parcel from the several rows a report may give it, taking each column from the first row that has it", () => {
    const { drafts, problems } = buildShipmentDrafts(
      [row(2, base({ courier: "Delhivery", order_value: 500 })), row(3, base({ courier: null, order_value: null, freight: 60, ndr_attempts: 2 })), row(4, base({ ndr_attempts: 1 }))],
      "Asia/Kolkata",
    );
    expect(problems).toEqual([]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ awb: "AWB1", courier: "Delhivery", orderValue: 500, forwardShippingCost: 60, ndrAttempts: 2, orderRef: "1001", firstRow: 2 });
  });

  it("keeps 'the file didn't say' apart from zero for every charge", () => {
    const [draft] = buildShipmentDrafts([row(2, base({}))], "Asia/Kolkata").drafts;
    expect(draft.forwardShippingCost).toBeNull();
    expect(draft.codFee).toBeNull();
    expect(draft.totalCharges).toBeNull();
    const [reported] = buildShipmentDrafts([row(2, base({ freight: 0, total_charges: 0 }))], "Asia/Kolkata").drafts;
    expect(reported.forwardShippingCost).toBe(0);
    expect(reported.totalCharges).toBe(0);
  });

  it("reads the day in India time, so the parcel counts on the right day", () => {
    const [draft] = buildShipmentDrafts([row(2, base({ shipped_at: D("2026-10-02") }))], "Asia/Kolkata").drafts;
    expect(draft.shippedAt?.toISOString()).toBe("2026-10-01T18:30:00.000Z");
  });

  it("calls a courier it isn't told 'Unknown', reads cash on delivery from the payment mode, and leaves an unclear mode unset", () => {
    expect(buildShipmentDrafts([row(2, base({ payment_type: "COD" }))], "UTC").drafts[0]).toMatchObject({ courier: "Unknown", paymentType: "cod" });
    expect(buildShipmentDrafts([row(2, base({ payment_type: "Prepaid" }))], "UTC").drafts[0].paymentType).toBe("prepaid");
    expect(buildShipmentDrafts([row(2, base({ payment_type: null }))], "UTC").drafts[0].paymentType).toBeNull();
  });

  it("works out the status from the dates when the text isn't recognised, and remembers that it wasn't", () => {
    const [draft] = buildShipmentDrafts([row(2, base({ status: "Status 47", delivered_at: D("2026-10-05") }))], "UTC").drafts;
    expect(draft).toMatchObject({ status: "delivered", statusKnown: false, rawStatus: "Status 47" });
  });

  it("leaves out a row with no AWB, and a parcel with no day to count in", () => {
    const { drafts, problems } = buildShipmentDrafts([row(2, base({ awb: null })), row(3, base({ awb: "AWB2", shipped_at: null }))], "UTC");
    expect(drafts).toEqual([]);
    expect(problems).toHaveLength(2);
  });
});

// The columns of the real Brand A shipments file that matter here, as Prozo names them.
describe("column mapping for the real Prozo shipments report", () => {
  const headers = [
    "AWB", "Order ID", "Courier Partner", "Status", "Order Date", "Pickup Date", "Delivery Date", "RTO Mark Date", "RTO Delivery Date", "Payment Mode", "COD Value", "Invoice Value",
    "Total Attempts", "Zone", "Pickup Name", "Pickup City", "Pickup State", "Pickup Pincode",
  ];
  const rows = [["DLV1", "1001", "Delhivery", "DELIVERED", "2026-10-01 10:00:00", "2026-10-02 15:30:00", "2026-10-05 14:00:00", "", "", "COD", "1250", "1250", "1", "B", "Gurugram", "Gurugram", "Haryana", "122001"]];
  const { map } = suggestMapping(PROZO_SHIPMENTS, inferColumns(headers, rows));

  it("doesn't read where a parcel was picked up as where it is going", () => {
    expect(map.state).toBeNull();
    expect(map.city).toBeNull();
    expect(map.pincode).toBeNull();
    expect(map.warehouse).toBe("Pickup Name");
  });

  it("reads Total Attempts as total attempts, not as failed ones", () => {
    expect(map.total_attempts).toBe("Total Attempts");
    expect(map.ndr_attempts).toBeNull();
  });

  it("still finds the columns it did before", () => {
    expect(map.awb).toBe("AWB");
    expect(map.status).toBe("Status");
    expect(map.shipped_at).toBe("Pickup Date");
    expect(map.delivered_at).toBe("Delivery Date");
    expect(map.rto_at).toBe("RTO Mark Date");
  });
});

describe("failedAttempts", () => {
  it("takes an explicit failed count as it is", () => {
    expect(failedAttempts([2], [5], "delivered", "DELIVERED")).toBe(2);
    expect(failedAttempts([0], [5], "rto", "RTO")).toBe(0);
  });

  it("takes the delivering attempt off a delivered parcel's total: first-time delivery is no failure", () => {
    expect(failedAttempts([null], [1], "delivered", "DELIVERED")).toBe(0);
    expect(failedAttempts([null], [2], "delivered", "DELIVERED")).toBe(1);
    expect(failedAttempts([null], [4], "delivered", "DELIVERED")).toBe(3);
  });

  it("takes the attempt in progress off a parcel that is out for delivery", () => {
    expect(failedAttempts([null], [1], "in_transit", "OUT_FOR_DELIVERY")).toBe(0);
    expect(failedAttempts([null], [3], "in_transit", "OUT_FOR_DELIVERY")).toBe(2);
  });

  it("counts every attempt of a parcel that wasn't delivered as failed", () => {
    expect(failedAttempts([null], [2], "ndr", "FAILED_DELIVERY")).toBe(2);
    expect(failedAttempts([null], [6], "rto", "RTO_DELIVERED")).toBe(6);
  });

  it("is 0 when nothing was reported, and never negative", () => {
    expect(failedAttempts([null], [null], "delivered", "DELIVERED")).toBe(0);
    expect(failedAttempts([], [], "in_transit", null)).toBe(0);
    expect(failedAttempts([null], [0], "delivered", "DELIVERED")).toBe(0);
  });

  it("is what a parcel row carries: a delivered parcel with Total Attempts 1 has no failed attempt", () => {
    const base = { awb: D("x"), shipped_at: { date: "2026-10-01", instant: new Date("2026-10-01T05:00:00Z") }, courier: "DTDC", total_attempts: 1 } as unknown as MappedRecord;
    const { drafts } = buildShipmentDrafts(
      [
        row(2, { ...base, awb: "A1", status: "DELIVERED", delivered_at: { date: "2026-10-03", instant: new Date("2026-10-03T05:00:00Z") } } as unknown as MappedRecord),
        row(3, { ...base, awb: "A2", status: "FAILED_DELIVERY", total_attempts: 2 } as unknown as MappedRecord),
        row(4, { ...base, awb: "A3", status: "OUT_FOR_DELIVERY", total_attempts: 1 } as unknown as MappedRecord),
      ],
      "Asia/Kolkata",
    );
    expect(drafts.map((d) => [d.awb, d.status, d.ndrAttempts])).toEqual([
      ["A1", "delivered", 0],
      ["A2", "ndr", 2],
      ["A3", "in_transit", 0],
    ]);
  });
});
