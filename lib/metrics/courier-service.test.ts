import { describe, expect, it } from "vitest";
import { parseCourierService } from "./courier-service";

describe("parseCourierService", () => {
  it("reads company, direction, mode and service from a Prozo or Proship service name", () => {
    expect(parseCourierService("Xpressbees_FWD_AIR_REG")).toEqual({ company: "Xpressbees", direction: "Forward", mode: "Air", service: "REG" });
    expect(parseCourierService("ATS_FWD_SURFACE_REG")).toEqual({ company: "ATS", direction: "Forward", mode: "Surface", service: "REG" });
    expect(parseCourierService("Delhivery_RVP_SURFACE_REG")).toMatchObject({ company: "Delhivery", direction: "Return pickup" });
  });
  it("is case-insensitive about the markers", () => {
    expect(parseCourierService("dtdc_fwd_air_reg")).toMatchObject({ company: "dtdc", mode: "Air" });
  });
  it("leaves a name that doesn't follow the pattern whole, never guessing", () => {
    expect(parseCourierService("Delhivery")).toEqual({ company: "Delhivery", direction: null, mode: null, service: null });
    expect(parseCourierService("Blue_Dart")).toEqual({ company: "Blue_Dart", direction: null, mode: null, service: null });
    expect(parseCourierService("")).toEqual({ company: "", direction: null, mode: null, service: null });
    expect(parseCourierService(null).company).toBe("");
  });
});
