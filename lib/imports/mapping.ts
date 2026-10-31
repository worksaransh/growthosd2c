import { normalizeHeader } from "./headers";
import type { ColumnMap, ColumnProfile, DateOrder, FieldDef, FieldType, ImportDefinition, InferredType } from "./types";

export type MappingMatch = {
  field: string;
  header: string;
  score: number;
  confidence: "high" | "medium" | "low";
};

/** Can a column whose values look like `column` feed a field of type `field`? */
export function typeCompatible(field: FieldType, column: InferredType): boolean {
  if (column === "empty") return true; // nothing in the column contradicts it
  switch (field) {
    case "string":
      return true;
    case "id":
      return column === "id" || column === "string" || column === "integer";
    case "integer":
      return column === "integer" || column === "id";
    case "decimal":
    case "currency":
      return column === "integer" || column === "decimal" || column === "currency";
    case "percent":
      return column === "percent" || column === "decimal" || column === "integer";
    case "boolean":
      return column === "boolean" || column === "integer";
    case "date":
    case "datetime":
      return column === "date" || column === "datetime";
  }
}

const MIN_SCORE = 0.5;

function words(text: string): string[] {
  const normalized = normalizeHeader(text);
  return normalized === "" ? [] : normalized.split(" ");
}

/** How well a column name matches one name a field is known by (0 = not at all, 1 = exactly). */
export function nameScore(alias: string, header: string): number {
  const a = words(alias);
  const h = words(header);
  if (a.length === 0 || h.length === 0) return 0;
  if (a.join(" ") === h.join(" ")) return 1;

  const aSet = new Set(a);
  const hSet = new Set(h);
  const shared = [...aSet].filter((word) => hSet.has(word)).length;
  if (a.every((word) => hSet.has(word))) return 0.8; // the header says everything the alias does, and more
  if (h.every((word) => aSet.has(word))) return 0.7; // the header is a shortened form of the alias
  const jaccard = shared / (aSet.size + hSet.size - shared);
  return jaccard >= 0.5 ? 0.5 + 0.3 * jaccard : 0;
}

function fieldNames(field: FieldDef): string[] {
  return [...field.aliases, field.label, field.key.replace(/_/g, " ")];
}

export function confidenceOf(score: number): MappingMatch["confidence"] {
  return score >= 0.95 ? "high" : score >= 0.75 ? "medium" : "low";
}

/**
 * Suggests which column feeds each field, best matches first, each column and field used once.
 * A column whose values can't be the field's type is heavily discounted, so a text column called
 * "Date" doesn't win a date field.
 */
export function suggestMapping(def: ImportDefinition, columns: ColumnProfile[]): { map: ColumnMap; matches: MappingMatch[] } {
  const candidates: (MappingMatch & { required: boolean; index: number })[] = [];
  for (const field of def.fields) {
    for (const column of columns) {
      const base = Math.max(...fieldNames(field).map((name) => nameScore(name, column.header)));
      const score = base * (typeCompatible(field.type, column.type) ? 1 : 0.4);
      if (score >= MIN_SCORE) {
        candidates.push({
          field: field.key,
          header: column.header,
          score,
          confidence: confidenceOf(score),
          required: !!field.required,
          index: column.index,
        });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score || Number(b.required) - Number(a.required) || a.index - b.index);

  const map: ColumnMap = Object.fromEntries(def.fields.map((field) => [field.key, null]));
  const usedColumns = new Set<string>();
  const matches: MappingMatch[] = [];
  for (const candidate of candidates) {
    if (map[candidate.field] !== null || usedColumns.has(candidate.header)) continue;
    map[candidate.field] = candidate.header;
    usedColumns.add(candidate.header);
    matches.push({ field: candidate.field, header: candidate.header, score: candidate.score, confidence: candidate.confidence });
  }
  return { map, matches };
}

/**
 * A saved mapping applied to a file: entries whose column still exists are kept, and the rest are
 * filled by suggestion (without reusing a column the saved mapping already claimed).
 */
export function reconcileMapping(def: ImportDefinition, columns: ColumnProfile[], saved: ColumnMap | null): ColumnMap {
  const suggested = suggestMapping(def, columns).map;
  if (!saved) return suggested;

  const headers = new Set(columns.map((column) => column.header));
  const map: ColumnMap = {};
  const used = new Set<string>();
  for (const field of def.fields) {
    const header = saved[field.key];
    map[field.key] = header && headers.has(header) && !used.has(header) ? header : null;
    if (map[field.key]) used.add(map[field.key]!);
  }
  for (const field of def.fields) {
    const header = suggested[field.key];
    if (map[field.key] === null && header && !used.has(header)) {
      map[field.key] = header;
      used.add(header);
    }
  }
  return map;
}

/** Required fields that have no column mapped. */
export function missingRequired(def: ImportDefinition, map: ColumnMap): FieldDef[] {
  return def.fields.filter((field) => field.required && !map[field.key]);
}

/** Starting day/month order for each mapped date field, from what the mapped column looks like. */
export function defaultDateOrders(def: ImportDefinition, map: ColumnMap, columns: ColumnProfile[]): Record<string, DateOrder> {
  const orders: Record<string, DateOrder> = {};
  for (const field of def.fields) {
    if (field.type !== "date" && field.type !== "datetime") continue;
    const column = columns.find((c) => c.header === map[field.key]);
    orders[field.key] = column?.dateOrder ?? "DMY";
  }
  return orders;
}
