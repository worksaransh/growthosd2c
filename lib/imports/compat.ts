import type { FieldType, InferredType } from "./types";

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
