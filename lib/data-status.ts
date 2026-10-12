// How much a displayed number can be trusted. Every important metric carries one of these.
export const DATA_STATUSES = ["actual", "calculated", "estimated", "partial", "missing"] as const;
export type DataStatus = (typeof DATA_STATUSES)[number];

export const DATA_STATUS_LABEL: Record<DataStatus, string> = {
  actual: "Actual",
  calculated: "Calculated",
  estimated: "Estimated",
  partial: "Partial",
  missing: "Missing",
};

export const DATA_STATUS_HELP: Record<DataStatus, string> = {
  actual: "Read directly from imported data.",
  calculated: "Computed from imported data using a documented formula.",
  estimated: "Projected or inferred. Treat it as an estimate.",
  partial: "Some inputs are missing, so this is not the full picture.",
  missing: "The data needed for this hasn't been imported.",
};
