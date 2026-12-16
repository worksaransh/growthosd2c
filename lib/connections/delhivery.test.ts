import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { BATCH, DELHIVERY_TRACK, createDelhiveryConnector, delhiveryRows, type DelhiveryShipment } from "./delhivery";
import { fakeHttp } from "./fake-http";
import type { CollectContext } from "./types";

const KEYS = { apiToken: "0123456789abcdef" };
const NOW = new Date("2026-12-15T10:00:00.000Z");
const context = (waybills: string[]): CollectContext => ({ keys: KEYS, account: "brand-a-delhivery", cursor: {}, now: NOW, latestOrderAt: null, waybills, allowLocal: false });
const read = (csv: string) => parse(csv, { columns: true, skip_empty_lines: true }) as Record<string, string>[];

const shipment = (over: Partial<DelhiveryShipment> = {}): DelhiveryShipment => ({
  AWB: "72510016030",
  ReferenceNo: "26288668",
  OrderType: "COD",
  PickUpDate: "2026-12-10T17:14:21",
  CODAmount: 818,
  InvoiceAmount: 818,
  DispatchCount: 2,
  Status: { Status: "Delivered", StatusType: "DL", StatusDateTime: "2026-12-13T11:02:00", Instructions: "Delivered to consignee" },
  Consignee: { City: "Surat", State: "Gujarat", PinCode: 395006 },
  Scans: [{ ScanDetail: { ScanDateTime: "2026-12-10T17:20:00" } }],
  ...over,
});

describe("delhiveryRows", () => {
  it("reads a delivered parcel, with its place and the cash it collected", () => {
    expect(delhiveryRows([shipment()])[0]).toMatchObject({
      "AWB Number": "72510016030",
      "Order ID": "26288668",
      Courier: "Delhivery",
      "Shipment Status": "Delivered",
      "Pickup Date": "2026-12-10 17:14:21",
      "Delivered Date": "2026-12-13 11:02:00",
      "RTO Initiated Date": "",
      "Payment Mode": "COD",
      "COD Amount": "818",
      "Order Value": "818",
      "Delivery City": "Surat",
      "Delivery State": "Gujarat",
      "Delivery Pincode": 395006,
      "Total Delivery Attempts": 2,
    });
  });

  it("reads a parcel returning to origin, and the day the return arrived only when Delhivery says so", () => {
    const returning = delhiveryRows([shipment({ Status: { Status: "RTO", StatusType: "RT", StatusDateTime: "2026-12-14T09:00:00", Instructions: "Package dispatched for RTO" } })])[0];
    expect(returning).toMatchObject({ "Shipment Status": "RTO", "RTO Initiated Date": "2026-12-14 09:00:00", "RTO Delivered Date": "", "Delivered Date": "" });
    const home = delhiveryRows([shipment({ Status: { Status: "RTO", StatusType: "RT", StatusDateTime: "2026-12-16T09:00:00", Instructions: "RTO Delivered" } })])[0];
    expect(home).toMatchObject({ "RTO Initiated Date": "2026-12-16 09:00:00", "RTO Delivered Date": "2026-12-16 09:00:00" });
  });

  it("gives no attempt count and no delivery for a parcel still on its way, and no cash for a prepaid one", () => {
    const row = delhiveryRows([shipment({ OrderType: "Pre-paid", Status: { Status: "In Transit", StatusType: "UD", StatusDateTime: "2026-12-11T08:00:00" } })])[0];
    expect(row).toMatchObject({ "Payment Mode": "Prepaid", "COD Amount": "", "Delivered Date": "", "Total Delivery Attempts": "" });
  });

  it("counts a parcel with no pickup date by its first scan, and skips an answer with no AWB", () => {
    const rows = delhiveryRows([shipment({ PickUpDate: undefined }), shipment({ AWB: undefined })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]["Order Date"]).toBe("2026-12-10 17:20:00");
  });
});

describe("the Delhivery connector", () => {
  const answer = (awbs: string[]) => ({ body: { ShipmentData: awbs.map((AWB) => ({ Shipment: shipment({ AWB }) })) } });

  it("asks about the waybills in batches, with the token as both documented forms, and writes one shipments file", async () => {
    const many = Array.from({ length: BATCH + 5 }, (_, i) => `W${1000 + i}`);
    const { http, calls } = fakeHttp((call) => answer(decodeURIComponent(new URL(call.url).searchParams.get("waybill")!).split(",")));
    const jobs = await createDelhiveryConnector(http).collect(context([...many, "W1000"]));
    expect(calls).toHaveLength(2);
    expect(calls[0].url.startsWith(`${DELHIVERY_TRACK}?waybill=`)).toBe(true);
    expect(new URL(calls[0].url).searchParams.get("token")).toBe(KEYS.apiToken);
    expect(calls[0].headers.authorization).toBe(`Token ${KEYS.apiToken}`);
    expect(new URL(calls[0].url).searchParams.get("waybill")!.split(",")).toHaveLength(BATCH);
    expect(jobs[0]).toMatchObject({ source: "delhivery", reportType: "shipments", rows: many.length, cursor: "2026-12-15" });
    expect(read(jobs[0].csv)).toHaveLength(many.length);
  });

  it("sends nothing and imports nothing when there is no parcel to ask about", async () => {
    const { http, calls } = fakeHttp(() => ({ body: {} }));
    const jobs = await createDelhiveryConnector(http).collect(context([]));
    expect(calls).toHaveLength(0);
    expect(jobs[0].rows).toBe(0);
  });

  it("copes with Delhivery not knowing a waybill (an Error and no shipments)", async () => {
    const { http } = fakeHttp(() => ({ body: { Error: "parameter ref_ids/ref_nos or waybill is required" } }));
    expect((await createDelhiveryConnector(http).collect(context(["X1"])))[0].rows).toBe(0);
  });

  it("verifies a token by asking about a waybill that doesn't exist: refused is bad, answered is good", async () => {
    const good = fakeHttp(() => ({ body: { Error: "no such waybill" } }));
    expect(await createDelhiveryConnector(good.http).verify(KEYS, "x", { allowLocal: false })).toMatchObject({ ok: true });
    const bad = fakeHttp(() => ({ status: 401, body: { detail: "Authentication credentials were not provided" } }));
    expect(await createDelhiveryConnector(bad.http).verify(KEYS, "x", { allowLocal: false })).toMatchObject({ ok: false, error: expect.stringMatching(/refused the key/) });
  });
});
