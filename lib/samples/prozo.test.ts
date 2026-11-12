import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { PROZO_HEADERS, generateShipments, prozoCsv, shipmentsTruth } from "./prozo";
import { DEFAULT_SAMPLE, generateOrders } from "./shopify";
import { istDay } from "./time";

describe("sample Prozo shipments", () => {
  const { orders } = generateOrders();
  const { shipments, asOf } = generateShipments(orders);

  it("are the same every time", () => {
    expect(prozoCsv(generateShipments(orders).shipments)).toBe(prozoCsv(shipments));
  });

  it("have a parcel for nearly every order that stood, and some for cancelled ones, each with its own AWB", () => {
    const stood = orders.filter((order) => !order.cancelledAt).length;
    expect(shipments.length).toBeGreaterThan(stood);
    expect(shipments.length).toBeLessThan(orders.length);
    expect(new Set(shipments.map((s) => s.awb)).size).toBe(shipments.length);
    expect(shipments.every((s) => /^[A-Z]{3}\d{11}$/.test(s.awb))).toBe(true);
  });

  it("refer to the sample orders by number, so they can be matched", () => {
    const numbers = new Set(orders.map((order) => `#${order.number}`));
    expect(shipments.every((s) => numbers.has(s.orderRef))).toBe(true);
  });

  it("show every kind of outcome, with COD returning far more often than prepaid", () => {
    const share = (predicate: (s: (typeof shipments)[number]) => boolean, pool: typeof shipments) => pool.filter(predicate).length / pool.length;
    const cod = shipments.filter((s) => s.paymentType === "cod" && s.status !== "cancelled");
    const prepaid = shipments.filter((s) => s.paymentType === "prepaid" && s.status !== "cancelled");
    expect(share((s) => s.status === "rto", cod)).toBeGreaterThan(0.1);
    expect(share((s) => s.status === "rto", prepaid)).toBeLessThan(0.07);
    for (const status of ["delivered", "rto", "in_transit", "cancelled"] as const) expect(shipments.some((s) => s.status === status)).toBe(true);
    expect(shipments.some((s) => s.ndrAttempts > 0)).toBe(true);
  });

  it("keep their dates in order and never in the future of the report", () => {
    for (const s of shipments) {
      expect(s.shippedAt.getTime()).toBeGreaterThanOrEqual(istDay(s.orderDate) <= istDay(s.shippedAt) ? 0 : Infinity);
      if (s.deliveredAt) {
        expect(s.deliveredAt.getTime()).toBeGreaterThan(s.shippedAt.getTime());
        expect(s.deliveredAt.getTime()).toBeLessThanOrEqual(asOf.getTime());
      }
      if (s.rtoAt) expect(s.rtoAt.getTime()).toBeGreaterThan(s.shippedAt.getTime());
      if (s.rtoDeliveredAt) expect(s.rtoDeliveredAt.getTime()).toBeGreaterThan(s.rtoAt!.getTime());
    }
  });

  it("charge a courier's total from its parts, with return charges only on returned parcels", () => {
    for (const s of shipments) {
      expect(Math.abs(s.total - (s.freight + (s.codFee ?? 0) + (s.rtoCost ?? 0) + (s.otherCharges ?? 0)))).toBeLessThan(0.011);
      if (s.status !== "rto") expect(s.rtoCost).toBeNull();
      if (s.status === "cancelled") expect(s.total).toBe(0);
    }
  });

  it("pay cash collected on delivery back in batches after delivery, and only for COD parcels that arrived", () => {
    const remitted = shipments.filter((s) => s.remittedOn);
    expect(remitted.length).toBeGreaterThan(0);
    for (const s of remitted) {
      expect(s.paymentType).toBe("cod");
      expect(s.status).toBe("delivered");
      expect(s.remittedOn! > istDay(s.deliveredAt!)).toBe(true);
      expect(s.remittanceRef).toMatch(/^PZUTR\d{8}$/);
    }
    expect(shipments.some((s) => s.paymentType === "cod" && s.status === "delivered" && !s.remittedOn)).toBe(true); // the latest are still owed
  });

  it("work out the truth for a period", () => {
    const october = shipmentsTruth(shipments, "2026-10-01", "2026-10-31");
    expect(october.shipments).toBeGreaterThan(300);
    expect(october.delivered + october.rto + october.ndr + october.inTransit + october.cancelled + october.lost).toBe(october.shipments);
    expect(october.codPending).toBeCloseTo(october.codCollected - october.codRemitted, 2);
    expect(Object.values(october.byCourier).reduce((sum, c) => sum + c.shipments, 0)).toBe(october.shipments);
    expect(Object.values(october.byState).reduce((sum, c) => sum + c.shipments, 0)).toBe(october.shipments);
    expect(october.avgDeliveryDays).toBeGreaterThan(2);
    expect(october.avgDeliveryDays).toBeLessThan(10);
    expect(shipmentsTruth(shipments, "2025-01-01", "2025-01-31")).toMatchObject({ shipments: 0, avgDeliveryDays: null, byCourier: {} });
  });
});

describe("the sample file", () => {
  const { orders } = generateOrders({ ...DEFAULT_SAMPLE, days: 7 });
  const { shipments } = generateShipments(orders, { ...DEFAULT_SAMPLE, days: 7 });
  const rows: string[][] = parse(prozoCsv(shipments));

  it("has the report's header and a row per parcel", () => {
    expect(rows[0]).toEqual([...PROZO_HEADERS]);
    expect(rows.length - 1).toBe(shipments.length);
  });

  it("writes order numbers without the hash, dates as local time, and leaves what doesn't apply blank", () => {
    const col = (name: string) => rows[0].indexOf(name);
    const first = rows[1];
    expect(first[col("Order ID")]).toMatch(/^\d{4,5}$/);
    expect(first[col("Pickup Date")]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    const prepaid = rows.slice(1).find((row) => row[col("Payment Mode")] === "Prepaid")!;
    expect(prepaid[col("COD Amount")]).toBe("");
    expect(prepaid[col("COD Charges")]).toBe("");
  });
});
