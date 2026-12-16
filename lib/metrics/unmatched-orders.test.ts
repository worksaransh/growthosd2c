import { describe, expect, it } from "vitest";
import { shopifyShipping } from "./unmatched-orders";

describe("what Shopify says about an order with no parcel", () => {
  it("reads only Shopify's own fulfilment status and tracking numbers", () => {
    expect(shopifyShipping("unfulfilled", null)).toBe("not_shipped");
    expect(shopifyShipping("", "")).toBe("not_shipped");
    expect(shopifyShipping("fulfilled", "AWB1")).toBe("tracking_not_in_report");
    expect(shopifyShipping("unfulfilled", "AWB1")).toBe("tracking_not_in_report");
    expect(shopifyShipping("fulfilled", null)).toBe("fulfilled_no_tracking");
    expect(shopifyShipping("partial", "  ")).toBe("fulfilled_no_tracking");
    expect(shopifyShipping("restocked", null)).toBe("unknown");
  });
});
