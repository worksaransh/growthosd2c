// A Google Analytics "Traffic acquisition" report downloaded as CSV (channel group by Date), read into the app's traffic records.
import { parse } from "csv-parse/sync";
import { cleanTraffic } from "./store";

/** The CSV rows as GA writes them: "# ..." comment lines first, then a header with the channel group, Date and the metrics. */
export function readGa4Csv(text: string) {
  const body = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => !l.startsWith("#") && l.trim() !== "").join("\n");
  const rows = parse(body, { columns: true, skip_empty_lines: true, relax_column_count: true }) as Record<string, string>[];
  const keys = rows[0] ? Object.keys(rows[0]) : [];
  const find = (...names: string[]) => keys.find((k) => names.includes(k.toLowerCase()));
  const channel = keys.find((k) => /channel group/i.test(k));
  const date = find("date");
  const sessions = find("sessions");
  const engaged = find("engaged sessions");
  const users = find("total users", "users");
  const purchases = find("ecommerce purchases", "purchases");
  const revenue = find("total revenue", "purchase revenue");
  if (!channel || !date || !sessions) throw new Error("This doesn't look like a Traffic acquisition report with a Date column.");
  return cleanTraffic(
    rows.map((r) => {
      const d = (r[date] ?? "").trim();
      return { day: /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d, channel: r[channel], sessions: r[sessions], users: users ? r[users] : 0, engaged: engaged ? r[engaged] : 0, purchases: purchases ? r[purchases] : 0, revenue: revenue ? r[revenue] : 0 };
    }),
  );
}
