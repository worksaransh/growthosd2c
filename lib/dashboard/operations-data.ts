import { periodCoverage, type Coverage, type KpiItem } from "@/lib/metrics/kpis";
import { shipmentCoverage, shipmentSummary, type ShipmentCoverage, type ShipmentSummary } from "@/lib/metrics/operations";
import { shipmentTiles } from "@/lib/metrics/operations-kpis";
import type { DashboardContext } from "./context";

export type ShipmentData = {
  coverage: ShipmentCoverage;
  covered: Coverage;
  previousCovered: Coverage;
  current: ShipmentSummary;
  previous: ShipmentSummary;
  tiles: Record<string, KpiItem>;
  /** Share of the period's parcels still on their way: a high share means the rates will move as they arrive. */
  unfinished: number | null;
};

/** The shipment summary for the chosen period and for the one to compare with, and the tiles built from them. */
export async function loadShipments(ctx: DashboardContext): Promise<ShipmentData> {
  const businessId = ctx.user.businessId;
  const [coverage, current, previous] = await Promise.all([shipmentCoverage(businessId, ctx.timeZone), shipmentSummary(businessId, ctx.current), shipmentSummary(businessId, ctx.previous)]);
  const covered = periodCoverage(ctx.scope.range, coverage);
  const previousCovered = periodCoverage(ctx.scope.compare, coverage);
  const active = current.shipments - current.cancelled;
  return {
    coverage,
    covered,
    previousCovered,
    current,
    previous,
    tiles: shipmentTiles({ current, previous, covered, previousCovered }),
    unfinished: covered === "none" || active <= 0 ? null : (current.inTransit + current.ndr) / active,
  };
}
