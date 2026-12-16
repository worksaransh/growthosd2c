import { suggestMapping } from "./mapping";
import type { ColumnProfile, ImportDefinition, ImportSource } from "./types";

export type Detection = {
  source: ImportSource;
  reportType: string;
  label: string;
  /** 0 to 1. */
  confidence: number;
};

/**
 * Guesses which known report a file is from its column names, so the wizard can say "this looks like
 * X" when the user picked Y. It never decides anything: the user always has the last word.
 */
export function detectReport(columns: ColumnProfile[], definitions: ImportDefinition[]): Detection | null {
  let best: Detection | null = null;

  for (const def of definitions) {
    const key = def.fields.filter((field) => field.required);
    const pool = key.length > 0 ? key : def.fields;
    const strong = new Set(
      suggestMapping(def, columns)
        .matches.filter((match) => match.score >= 0.75)
        .map((match) => match.field),
    );

    const keyShare = pool.filter((field) => strong.has(field.key)).length / pool.length;
    const coverage = strong.size / def.fields.length;
    const confidence = 0.7 * keyShare + 0.3 * coverage;

    if (keyShare >= 0.6 && confidence >= 0.6 && (best === null || confidence > best.confidence)) {
      best = { source: def.source, reportType: def.reportType, label: def.label, confidence };
    }
  }
  return best;
}
