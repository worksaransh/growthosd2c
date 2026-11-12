import { SOURCE_LABELS, type SourceKey } from "./nav";

/** Which sources have imported data. */
export type Coverage = Record<SourceKey, boolean>;

export type Requirement = {
  /** Every one of these sources must have data. */
  requires?: SourceKey[];
  /** At least one of these sources must have data. */
  requiresAny?: SourceKey[];
  /** Inputs that aren't file imports (e.g. product costs). */
  alsoNeeds?: string[];
};

export type RequirementCheck = {
  label: string;
  met: boolean;
  /** The source to upload to satisfy this, when it is a source requirement. */
  source?: SourceKey;
};

export function checkRequirements(requirement: Requirement, coverage: Coverage): RequirementCheck[] {
  const checks: RequirementCheck[] = [];

  for (const source of requirement.requires ?? []) {
    checks.push({ label: `${SOURCE_LABELS[source]} data`, met: coverage[source], source });
  }

  const any = requirement.requiresAny;
  if (any?.length) {
    const met = any.some((source) => coverage[source]);
    // When unmet, point at the first source as the one to upload.
    checks.push({ label: `${any.map((source) => SOURCE_LABELS[source]).join(" or ")} data`, met, source: any[0] });
  }

  // Costs and expenses live in Cost Master, not in a file, so there is no import to tick off here: a screen that needs them lists them
  // as "also needs" and checks for itself (and says on the page) what is set and what is left out. They only show while the screen's
  // files are missing, which is when this list is shown at all.
  for (const need of requirement.alsoNeeds ?? []) {
    checks.push({ label: need, met: false });
  }

  return checks;
}

/** Every source a screen draws on, whether it needs all of them or any one. */
export function sourcesOf(requirement: Requirement): SourceKey[] {
  return [...new Set([...(requirement.requires ?? []), ...(requirement.requiresAny ?? [])])];
}

export function isReady(checks: RequirementCheck[]): boolean {
  return checks.every((check) => check.met);
}
