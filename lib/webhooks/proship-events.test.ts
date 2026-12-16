import { describe, expect, it } from "vitest";
import { parseProshipEvent } from "./proship-events";

const event = (o: Record<string, unknown>) =>
  JSON.stringify({
    waybill: "W1",
    orderStatusEnum: "ORDER_PLACED",
    orderStatusDescription: "Order Has Been Placed",
    timestamp: "2026-12-14T08:38:00.000Z",
    courierPartnerName: "Bluedart",
    paymentMode: "COD",
    invoiceValue: 799,
    reference: "#3531",
    isRvp: false,
    ...o,
  });

describe("parseProshipEvent", () => {
  it("reads a booking as a shipped parcel", () => {
    const c = parseProshipEvent(event({}))!;
    expect(c).toMatchObject({
      awb: "W1",
      courier: "Bluedart",
      status: "shipped",
      paymentType: "cod",
      orderValue: 799,
      orderRef: "#3531",
    });
    expect(c.eventAt.toISOString()).toBe("2026-12-14T08:38:00.000Z");
  });
  it("maps the lifecycle", () => {
    const status = (e: string) =>
      parseProshipEvent(event({ orderStatusEnum: e }))?.status;
    expect(status("OUT_FOR_PICKUP")).toBe("shipped");
    expect(status("PICKED_UP")).toBe("in_transit");
    expect(status("OUT_FOR_DELIVERY")).toBe("in_transit");
    expect(status("FAILED_DELIVERY")).toBe("ndr");
    expect(status("DELIVERED")).toBe("delivered");
    expect(status("RTO_REQUESTED")).toBe("rto");
    expect(status("RTO_DELIVERED")).toBe("rto");
    expect(status("LOST")).toBe("lost");
    expect(status("RTO_INTRANSIT")).toBe("rto");
  });
  it("takes the NDR reason from the remark and flags RTO delivery", () => {
    expect(
      parseProshipEvent(
        event({
          orderStatusEnum: "FAILED_DELIVERY",
          remark: "Customer wants future delivery",
        }),
      ),
    ).toMatchObject({
      isNdr: true,
      ndrReason: "Customer wants future delivery",
    });
    expect(
      parseProshipEvent(event({ orderStatusEnum: "RTO_DELIVERED" })),
    ).toMatchObject({ isRto: true, rtoDelivered: true });
  });
  it("ignores what it can't use: junk, no waybill, unknown status, reverse pickups, bad time", () => {
    expect(parseProshipEvent("nope")).toBeNull();
    expect(parseProshipEvent(event({ waybill: "" }))).toBeNull();
    expect(
      parseProshipEvent(event({ orderStatusEnum: "SOMETHING_NEW" })),
    ).toBeNull();
    expect(parseProshipEvent(event({ isRvp: true }))).toBeNull();
    expect(
      parseProshipEvent(
        event({ timestamp: "garbage", creationDate: undefined }),
      ),
    ).toBeNull();
  });
});
