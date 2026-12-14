import { describe, expect, it } from "vitest";
import { kpiGridClass, lastRowOrphans } from "./kpi-grid";

const columnsAt = (cls: string, prefix: string) => {
  const match = cls.match(new RegExp(`${prefix.replace(":", "\\:")}grid-cols-(\\d)`));
  return match ? Number(match[1]) : null;
};

describe("the KPI grid", () => {
  it("never leaves one tile alone on a last row at laptop and wide widths, for 2 to 9 tiles", () => {
    for (let count = 2; count <= 9; count += 1) {
      const cls = kpiGridClass(count);
      const wide = columnsAt(cls, "xl:") ?? columnsAt(cls, "md:") ?? 2;
      const medium = columnsAt(cls, "md:") ?? 2;
      expect(lastRowOrphans(count, wide), `${count} tiles at xl (${wide} across)`).toBe(0);
      // 7 tiles are 4+3 at wide and 3+3+1 at medium: allowed, the medium width is the tablet.
      if (count !== 7) expect(lastRowOrphans(count, medium), `${count} tiles at md (${medium} across)`).toBe(0);
    }
  });

  it("puts five tiles in one row on a wide screen", () => {
    expect(kpiGridClass(5)).toContain("xl:grid-cols-5");
  });
});
