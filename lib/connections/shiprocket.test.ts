import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { fakeHttp, type Call } from "./fake-http";
import { SHIPROCKET_BASE, createShiprocketConnector, shiprocketRows, type SrOrder } from "./shiprocket";
import { ConnectorError, type CollectContext } from "./types";

const ACCOUNT = "api-user@brand.example";
const KEYS = { password: "correct-horse-battery" };
const NOW = new Date("2026-12-15T10:00:00.000Z");
const context = (over: Partial<CollectContext> = {}): CollectContext => ({ keys: KEYS, account: ACCOUNT, cursor: {}, now: NOW, latestOrderAt: null, allowLocal: false, ...over });
const read = (csv: string) => parse(csv, { columns: true, skip_empty_lines: true }) as Record<string, string>[];

const order = (over: Partial<SrOrder> = {}): SrOrder => ({
  id: 1,
  channel_order_id: "#1001",
  status: "DELIVERED",
  payment_method: "cod",
  total: "1050.00",
  created_at: "10 Dec 2026, 03:03 PM",
  shipments: [{ id: 5, courier: "Delhivery Surface", awb: "109123535421", pickup_scheduled_date: "2026-12-11 10:00:00", delivered_date: "2026-12-13 17:30:00", rto_delivered_date: "0000-00-00 00:00:00" }],
  ...over,
});

describe("shiprocketRows", () => {
  it("makes one parcel row of an order's shipment, in the importer's columns", () => {
    const [row] = shiprocketRows([order()], new Map());
    expect(row).toMatchObject({
      "AWB Number": "109123535421",
      "Order ID": "#1001",
      Courier: "Delhivery Surface",
      "Shipment Status": "DELIVERED",
      "Order Date": "2026-12-10 15:03:00",
      "Pickup Date": "2026-12-11 10:00:00",
      "Delivered Date": "2026-12-13 17:30:00",
      "RTO Delivered Date": "",
      "Payment Mode": "cod",
      "COD Amount": "1050",
      "Order Value": "1050",
    });
  });

  it("leaves out an order that has no AWB yet, and doesn't give a COD amount to one of several parcels", () => {
    const rows = shiprocketRows(
      [order({ shipments: [{ awb: "" }] }), order({ channel_order_id: "#1002", shipments: [{ awb: "A1" }, { awb: "A2" }] })],
      new Map(),
    );
    expect(rows.map((r) => r["AWB Number"])).toEqual(["A1", "A2"]);
    expect(rows.every((r) => r["COD Amount"] === "" && r["Order Value"] === "")).toBe(true);
  });

  it("adds the delivery place and the NDR reason from the NDR list, by AWB", () => {
    const ndr = new Map([["109123535421", { awb_code: "109123535421", reason: "Customer Asked For Future Delivery", attempts: 2, customer_city: "Gurgaon", customer_state: "Haryana", customer_pincode: "122003" }]]);
    expect(shiprocketRows([order({ status: "UNDELIVERED" })], ndr)[0]).toMatchObject({ "Delivery City": "Gurgaon", "Delivery State": "Haryana", "Delivery Pincode": "122003", "NDR Attempts": 2, "NDR Reason": "Customer Asked For Future Delivery" });
  });
});

const page = (data: unknown[], current: number, total: number) => ({ data, meta: { pagination: { current_page: current, total_pages: total } } });

describe("the Shiprocket connector", () => {
  const answerWith = (over: { login?: (call: Call) => ReturnType<Parameters<typeof fakeHttp>[0]>; ndr?: () => ReturnType<Parameters<typeof fakeHttp>[0]> } = {}) =>
    fakeHttp((call) => {
      if (call.url.endsWith("/auth/login")) return over.login?.(call) ?? { body: { token: "tok-123" } };
      if (call.url.includes("/ndr/all")) return over.ndr?.() ?? { body: page([{ awb_code: "A2", reason: "Address incorrect", attempts: 1, customer_city: "Pune", customer_state: "Maharashtra", customer_pincode: "411001" }], 1, 1) };
      if (call.url.includes("/orders?")) {
        const n = Number(new URL(call.url).searchParams.get("page"));
        return { body: page(n === 1 ? [order()] : [order({ channel_order_id: "#1002", status: "UNDELIVERED", payment_method: "prepaid", shipments: [{ courier: "Xpressbees", awb: "A2", pickup_scheduled_date: null }] })], n, 2) };
      }
      return { status: 404 };
    });

  it("logs in with the API user's email and password, then reads with the token as a Bearer", async () => {
    const { http, calls } = answerWith();
    await createShiprocketConnector(http).collect(context());
    expect(calls[0]).toMatchObject({ url: `${SHIPROCKET_BASE}/auth/login`, method: "POST", body: { email: ACCOUNT, password: KEYS.password } });
    expect(calls[1].headers.authorization).toBe("Bearer tok-123");
  });

  it("reads every page of orders, adds the NDR details, and writes one shipments file", async () => {
    const { http, calls } = answerWith();
    const jobs = await createShiprocketConnector(http).collect(context());
    expect(calls.filter((c) => c.url.includes("/orders?")).map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2"]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ report: "shipments", source: "shiprocket", reportType: "shipments", rows: 2, cursor: "2026-12-15" });
    const rows = read(jobs[0].csv);
    expect(rows.map((r) => r["AWB Number"])).toEqual(["109123535421", "A2"]);
    expect(rows[1]).toMatchObject({ "Delivery City": "Pune", "NDR Reason": "Address incorrect", "Payment Mode": "prepaid", "COD Amount": "" });
  });

  it("reads three months on the first sync and the last two on the next ones", async () => {
    const first = answerWith();
    await createShiprocketConnector(first.http).collect(context());
    expect(new URL(first.calls.find((c) => c.url.includes("/orders?"))!.url).searchParams.get("from")).toBe("2026-09-16");
    const later = answerWith();
    await createShiprocketConnector(later.http).collect(context({ cursor: { shipments: "2026-12-14" } }));
    const url = new URL(later.calls.find((c) => c.url.includes("/orders?"))!.url);
    expect(url.searchParams.get("from")).toBe("2026-10-16");
    expect(url.searchParams.get("to")).toBe("2026-12-15");
  });

  it("still sends the parcels when the NDR list can't be read", async () => {
    const { http } = answerWith({ ndr: () => ({ status: 403 }) });
    const jobs = await createShiprocketConnector(http).collect(context());
    expect(jobs[0].rows).toBe(2);
  });

  it("says a refused login needs a person, and never repeats the password", async () => {
    const { http } = answerWith({ login: () => ({ status: 403, body: { message: `Invalid email or password ${KEYS.password}` } }) });
    const error = await createShiprocketConnector(http).collect(context()).catch((e) => e);
    expect(error).toBeInstanceOf(ConnectorError);
    expect(error.needsAttention).toBe(true);
    expect(error.message).not.toContain(KEYS.password);
  });

  it("fails clearly when the login answers without a token", async () => {
    const { http } = answerWith({ login: () => ({ body: {} }) });
    await expect(createShiprocketConnector(http).collect(context())).rejects.toThrow(/without a token/);
  });

  it("verifies the key by logging in", async () => {
    expect(await createShiprocketConnector(answerWith().http).verify(KEYS, ACCOUNT, { allowLocal: false })).toMatchObject({ ok: true });
    const bad = answerWith({ login: () => ({ status: 403 }) });
    expect(await createShiprocketConnector(bad.http).verify(KEYS, ACCOUNT, { allowLocal: false })).toMatchObject({ ok: false });
  });
});
