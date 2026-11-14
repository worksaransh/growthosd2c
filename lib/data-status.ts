// How much a displayed number can be trusted. Every important metric carries one of these.
//   verified    a person compared it with the source system's own report for exactly this period and the two agreed (Data -> Source check)
//   actual      read straight from an imported report (not compared with the source's own figures)
//   calculated  worked out from imported data with a documented formula
//   estimated   a rule or projection stands in for a figure no report carries
//   partial     some of what it needs is missing
//   missing     nothing to go on
//   mismatch    it was compared with the source system's own report and they disagree
// Only a figure that would otherwise be actual or calculated can become verified: an estimated, partial or missing figure never does.
export const DATA_STATUSES = ["verified", "actual", "calculated", "estimated", "partial", "missing", "mismatch"] as const;
export type DataStatus = (typeof DATA_STATUSES)[number];

export const isDataStatus = (value: unknown): value is DataStatus => typeof value === "string" && (DATA_STATUSES as readonly string[]).includes(value);

export const DATA_STATUS_LABEL: Record<DataStatus, string> = {
  verified: "Verified",
  mismatch: "Mismatch",
  actual: "Actual",
  calculated: "Calculated",
  estimated: "Estimated",
  partial: "Partial",
  missing: "Missing",
};

export const DATA_STATUS_HELP: Record<DataStatus, string> = {
  verified: "Compared with the source system's own report for exactly this period, and they agree.",
  mismatch: "Compared with the source system's own report for exactly this period, and they disagree. See Data, Source check.",
  actual: "Read directly from imported data.",
  calculated: "Computed from imported data using a documented formula.",
  estimated: "Projected or inferred. Treat it as an estimate.",
  partial: "Some inputs are missing, so this is not the full picture.",
  missing: "The data needed for this hasn't been imported.",
};

/** What a status becomes when a source check for exactly this period has been made. Estimated, partial and missing figures are never verified, whatever a check says. */
export function withCheck(status: DataStatus, check: "verified" | "mismatch" | null): DataStatus {
  if (check === null) return status;
  if (status === "actual" || status === "calculated" || status === "verified" || status === "mismatch") return check;
  return status;
}
