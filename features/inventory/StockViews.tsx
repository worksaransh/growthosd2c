import { CircleCheck, CircleMinus, CircleX, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { Notice } from "@/components/ui/Notice";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { SCENARIO_LABEL, STATUS_LABEL, type ScenarioName, type SkuRow, type StockStatus } from "@/lib/inventory/analysis";
import type { InventoryData } from "@/lib/inventory/data";
import { formatDate, formatRange } from "@/lib/date-range";
import { formatInr, formatInteger } from "@/lib/format";
import { INVENTORY_DEFINITIONS } from "@/lib/metrics/definitions";
import type { KpiItem } from "@/lib/metrics/kpis";

const DASH = "—";

// ── Small pieces ───────────────────────────────────────────────────────────────────────────────

const STATUS_ICON: Record<StockStatus, { icon: typeof Info; className: string }> = {
  out: { icon: CircleX, className: "text-critical" },
  low: { icon: TriangleAlert, className: "text-warning" },
  healthy: { icon: CircleCheck, className: "text-good" },
  excess: { icon: Info, className: "text-ink-2" },
  dead: { icon: CircleMinus, className: "text-muted" },
  unknown: { icon: CircleMinus, className: "text-muted" },
  no_stock_figure: { icon: TriangleAlert, className: "text-warning" },
};

/** Where a SKU stands: an icon and the words, so the meaning never rests on colour. */
export function StockStatusBadge({ status }: { status: StockStatus }) {
  const { icon: Icon, className } = STATUS_ICON[status];
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">
      <Icon size={12} aria-hidden className={className} />
      {STATUS_LABEL[status]}
    </span>
  );
}

const dayText = (count: number): string => `${count} day${count === 1 ? "" : "s"}`;
const units = (value: number | null) => (value === null ? DASH : formatInteger(value));
const days = (value: number | null) => (value === null ? DASH : `${formatInteger(Math.round(value))} ${Math.round(value) === 1 ? "day" : "days"}`);
const perDay = (value: number | null) => (value === null ? DASH : value.toFixed(1));

const tile = (key: string, label: string, unit: KpiItem["unit"], value: number | null, status: KpiItem["status"], over: Partial<KpiItem> = {}): KpiItem => ({
  key,
  label,
  unit,
  polarity: "neutral",
  value,
  previous: null,
  status,
  ...over,
});

function Definitions({ terms }: { terms: number[] }) {
  return (
    <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">How this is calculated</summary>
      <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
        {terms.map((index) => (
          <div key={index} className="contents">
            <dt className="font-medium">{INVENTORY_DEFINITIONS[index][0]}</dt>
            <dd className="text-ink-2">{INVENTORY_DEFINITIONS[index][1]}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** The days sales pace is measured over, or why it isn't known. */
function PaceNotice({ data }: { data: InventoryData }) {
  if (data.paceKnown && data.paceWindow) {
    return (
      <p className="text-sm text-ink-2">
        Sales pace is measured over <span className="font-medium text-ink">{formatRange(data.paceWindow)}</span>, the latest 30 days the imported orders cover. Days of cover = what can be sold ÷ units sold a day.
      </p>
    );
  }
  return (
    <Notice tone="warning" title="Sales pace isn't known">
      {data.paceReason} Until it is, no SKU is judged as running low or having too much, and nothing is projected.
    </Notice>
  );
}

const rowKey = (row: SkuRow) => row.skuKey;
const nameCell = (row: SkuRow) => (
  <span className="block min-w-40 max-w-72 whitespace-normal">
    <span className="font-medium">{row.sku}</span>
    {row.title && <span className="block text-xs text-ink-2">{row.title}</span>}
  </span>
);

/** Which limits sort the SKUs into groups, and whether they are the business's own. */
const LIMITS_NOTE = (data: InventoryData): string => {
  const { lowDays, overDays, lowSet, overSet } = data.thresholds;
  const which = (set: boolean) => (set ? "your limit" : "the default");
  return `Running low is under ${dayText(lowDays)} of cover (${which(lowSet)}) and Too much is over ${dayText(overDays)} (${which(overSet)}).${lowSet && overSet ? "" : " Set your own on Stock Alerts; nothing alerts until you do."}`;
};

// ── Stock Overview ─────────────────────────────────────────────────────────────────────────────

export function StockOverview({ data }: { data: InventoryData }) {
  const { summary } = data;
  const stocked = data.rows.filter((row) => row.source !== null);
  const valueStatus: KpiItem["status"] = summary.stocked === 0 || summary.valued === 0 ? "missing" : summary.valued === summary.stocked ? "calculated" : "partial";
  const paceTile = (key: string, label: string, count: number): KpiItem =>
    data.paceKnown ? tile(key, label, "integer", count, "calculated", { href: "/inventory/stock-alerts" }) : tile(key, label, "integer", null, "missing", { reason: "Needs imported orders to know how fast each SKU sells", href: "/inventory/stock-alerts" });

  // A quantity no SKU in the file reports is "not reported", never a total of zero.
  const reportedTile = (key: string, label: string, total: number, reported: number, status: KpiItem["status"]): KpiItem =>
    reported === 0 ? tile(key, label, "integer", null, "missing", { reason: "The stock file doesn't report this" }) : tile(key, label, "integer", total, status);

  const tiles: KpiItem[] = [
    tile("skus", "SKUs counted", "integer", summary.stocked, "actual"),
    reportedTile("on_hand", "Units on hand", summary.onHand, summary.reported.onHand, "actual"),
    reportedTile("sellable", "Units available to sell", summary.sellable, summary.reported.sellable, "calculated"),
    reportedTile("committed", "Held for orders", summary.committed, summary.reported.committed, "actual"),
    reportedTile("incoming", "On the way in", summary.incoming, summary.reported.incoming, "actual"),
    // What stock is worth at cost is shown to people who may see product costs (Profitability), and to nobody else.
    ...(data.costsShown ? [tile("value", "Stock value at cost", "inr", summary.valued === 0 ? null : summary.value, valueStatus, { reason: "No SKU has a cost in Cost Master yet", href: "/profitability/cost-master" })] : []),
    tile("out", "Out of stock", "integer", summary.byStatus.out, "calculated", { href: "/inventory/stock-alerts" }),
    paceTile("low", "Running low", summary.byStatus.low),
  ];

  // By place: what each warehouse holds, from the SKUs' own rows. A SKU counted below zero adds nothing, as in the totals above, and a
  // quantity no SKU there reports stays "not reported".
  const places = new Map<string, { skus: number; onHand: number | null; sellable: number | null }>();
  for (const row of stocked) {
    for (const place of row.locations) {
      const name = place.location === "" ? "(no place named)" : place.location;
      const entry = places.get(name) ?? { skus: 0, onHand: null, sellable: null };
      entry.skus += 1;
      if (place.onHand !== null) entry.onHand = (entry.onHand ?? 0) + Math.max(0, place.onHand);
      if (place.sellable !== null) entry.sellable = (entry.sellable ?? 0) + Math.max(0, place.sellable);
      places.set(name, entry);
    }
  }
  const placeRows = [...places.entries()].map(([name, entry]) => ({ name, ...entry })).sort((a, b) => (b.onHand ?? -1) - (a.onHand ?? -1) || a.name.localeCompare(b.name));

  // Most valuable first for people who see costs; otherwise the most units first.
  const size = (row: SkuRow) => (data.costsShown ? row.value : (row.onHand ?? row.sellable)) ?? -1;
  const ordered = [...stocked].sort((a, b) => size(b) - size(a) || (a.skuKey < b.skuKey ? -1 : 1));
  const SHOWN = 300;
  const columns: Column<SkuRow>[] = [
    { key: "sku", header: "SKU", render: nameCell },
    { key: "onHand", header: "On hand", align: "right", render: (row) => units(row.onHand) },
    { key: "sellable", header: "Available", align: "right", render: (row) => (row.partial ? `${units(row.sellable)}+` : units(row.sellable)) },
    { key: "committed", header: "Held for orders", align: "right", hideOnNarrow: true, render: (row) => units(row.committed) },
    { key: "incoming", header: "On the way in", align: "right", hideOnNarrow: true, render: (row) => units(row.incoming) },
    { key: "where", header: "Where", hideOnNarrow: true, render: (row) => <span className="block max-w-64 whitespace-normal text-xs text-ink-2">{row.locations.filter((place) => place.location !== "").map((place) => `${place.location} ${units(place.onHand ?? place.sellable)}`).join(" · ") || DASH}</span> },
    ...(data.costsShown
      ? ([
          { key: "cost", header: "Cost each", align: "right", hideOnNarrow: true, render: (row) => (row.cost === null ? DASH : formatInr(row.cost)) },
          { key: "value", header: "Value at cost", align: "right", render: (row) => (row.value === null ? DASH : formatInr(row.value)) },
        ] satisfies Column<SkuRow>[])
      : []),
  ];

  return (
    <>
      <KpiGrid items={tiles} compareLabel="" comparable={false} />
      {summary.oversold > 0 && (
        <Notice tone="info" title={`${formatInteger(summary.oversold)} ${summary.oversold === 1 ? "SKU is" : "SKUs are"} counted below zero`}>
          More was sold than was counted. {summary.oversold === 1 ? "It counts" : "They count"} as zero in the totals above, not as a debt against the other SKUs; the SKU&apos;s own row shows the
          figure as the file wrote it.
        </Notice>
      )}
      {data.costsShown && summary.stocked > 0 && summary.valued < summary.stocked && (
        <Notice tone="warning" title={`Stock value covers ${formatInteger(summary.valued)} of ${formatInteger(summary.stocked)} SKUs`}>
          {summary.valued === 0 ? "No SKU has a cost in Cost Master, so no value is shown." : "The rest have no cost in Cost Master and aren't valued (they are not counted as free)."}{" "}
          <Link href="/profitability/cost-master" className="underline underline-offset-2">
            Set product costs
          </Link>
          .
        </Notice>
      )}

      {placeRows.length > 0 && (placeRows.length > 1 || placeRows[0].name !== "(no place named)") && (
        <section aria-labelledby="places-title" className="flex flex-col gap-3">
          <h2 id="places-title" className="text-base font-semibold">
            By warehouse
          </h2>
          <DataTable
            caption="Stock by warehouse"
            rows={placeRows}
            rowKey={(row) => row.name}
            columns={[
              { key: "name", header: "Warehouse", render: (row) => <span className="font-medium">{row.name}</span> },
              { key: "skus", header: "SKUs", align: "right", render: (row) => formatInteger(row.skus) },
              { key: "onHand", header: "On hand", align: "right", render: (row) => units(row.onHand) },
              { key: "sellable", header: "Available", align: "right", render: (row) => units(row.sellable) },
            ]}
          />
        </section>
      )}

      <section aria-labelledby="skus-title" className="flex flex-col gap-3">
        <h2 id="skus-title" className="text-base font-semibold">
          Every SKU in the count
        </h2>
        <DataTable caption="Stock by SKU" rows={ordered.slice(0, SHOWN)} rowKey={rowKey} columns={columns} empty="No SKU is listed in the count." />
        {ordered.length > SHOWN && <p className="text-xs text-muted">The {formatInteger(SHOWN)} {data.costsShown ? "most valuable" : "largest"} of {formatInteger(ordered.length)} SKUs are shown; the Export has them all.</p>}
        <p className="text-xs text-muted">A dash is &ldquo;not reported&rdquo;, never zero. A plus after Available means a warehouse doesn&apos;t say how many it can sell, so the total may be short.</p>
      </section>

      <Definitions terms={data.costsShown ? [0, 1, 2, 3] : [0, 1, 2]} />
    </>
  );
}

// ── SKU Analysis ───────────────────────────────────────────────────────────────────────────────

export function SkuAnalysis({ data }: { data: InventoryData }) {
  const { summary } = data;
  const n = (status: StockStatus) => summary.byStatus[status];
  const judged = data.paceKnown;
  const count = (key: string, label: string, status: StockStatus, tone: KpiItem["polarity"] = "neutral"): KpiItem => tile(key, label, "integer", n(status), "calculated", { polarity: tone });
  const tiles: KpiItem[] = [
    count("out", "Out of stock", "out"),
    judged ? count("low", `Running low (under ${dayText(data.thresholds.lowDays)})`, "low") : tile("low", "Running low", "integer", null, "missing", { reason: "Needs imported orders" }),
    judged ? count("healthy", "Healthy", "healthy") : tile("healthy", "Healthy", "integer", null, "missing", { reason: "Needs imported orders" }),
    judged ? count("excess", `Too much (over ${dayText(data.thresholds.overDays)})`, "excess") : tile("excess", "Too much", "integer", null, "missing", { reason: "Needs imported orders" }),
    judged ? count("dead", "In stock, no sales in 30 days", "dead") : tile("dead", "No sales in 30 days", "integer", null, "missing", { reason: "Needs imported orders" }),
    tile("nostock", "Sold but not in the count", "integer", n("no_stock_figure"), "calculated"),
  ];

  const columns: Column<SkuRow>[] = [
    { key: "sku", header: "SKU", render: nameCell },
    { key: "status", header: "Where it stands", render: (row) => <StockStatusBadge status={row.status} /> },
    { key: "sellable", header: "Available", align: "right", render: (row) => units(row.sellable) },
    { key: "units7", header: "Sold, 7 days", align: "right", hideOnNarrow: true, render: (row) => units(row.units7) },
    { key: "units30", header: "Sold, 30 days", align: "right", render: (row) => units(row.units30) },
    { key: "perDay", header: "A day (30-day)", align: "right", hideOnNarrow: true, render: (row) => perDay(row.velocity30) },
    { key: "cover", header: "Days of cover", align: "right", render: (row) => days(row.cover) },
    { key: "lastSold", header: "Last sold", hideOnNarrow: true, render: (row) => (row.lastSold ? formatDate(row.lastSold) : DASH) },
    { key: "why", header: "Why not judged", hideOnNarrow: true, render: (row) => <span className="block max-w-72 whitespace-normal text-xs text-ink-2">{row.status === "unknown" || row.status === "no_stock_figure" || row.status === "dead" ? row.reason : ""}</span> },
  ];

  return (
    <>
      <PaceNotice data={data} />
      <KpiGrid items={tiles} compareLabel="" comparable={false} />
      <p className="text-xs text-muted">{LIMITS_NOTE(data)}</p>
      <section aria-labelledby="analysis-title" className="flex flex-col gap-3">
        <h2 id="analysis-title" className="text-base font-semibold">
          Every SKU, most urgent first
        </h2>
        <DataTable caption="SKU analysis" rows={data.rows.slice(0, 500)} rowKey={rowKey} columns={columns} empty="No SKU has a stock figure or has sold." />
        {data.rows.length > 500 && <p className="text-xs text-muted">The 500 most urgent of {formatInteger(data.rows.length)} SKUs are shown; the Export has them all.</p>}
      </section>
      <Definitions terms={[4, 5, 6]} />
    </>
  );
}

// ── Stock Alerts ───────────────────────────────────────────────────────────────────────────────

/** A short list of the SKUs in one situation, each saying what it needs to be judged so. */
function SkuList({ title, intro, rows, empty, show, costs }: { title: string; intro: string; rows: SkuRow[]; empty: string; show: "low" | "excess" | "dead" | "nostock"; costs: boolean }) {
  const columns: Column<SkuRow>[] = [
    { key: "sku", header: "SKU", render: nameCell },
    { key: "status", header: "Where it stands", render: (row) => <StockStatusBadge status={row.status} /> },
    { key: "sellable", header: "Available", align: "right", render: (row) => units(row.sellable) },
    ...(show === "low" || show === "excess" ? [{ key: "cover", header: "Days of cover", align: "right", render: (row: SkuRow) => days(row.cover) } as Column<SkuRow>, { key: "perDay", header: "Sold a day", align: "right", hideOnNarrow: true, render: (row: SkuRow) => perDay(row.velocity30) } as Column<SkuRow>] : []),
    ...(show === "low" ? [{ key: "incoming", header: "On the way in", align: "right", hideOnNarrow: true, render: (row: SkuRow) => units(row.incoming) } as Column<SkuRow>] : []),
    ...(costs && (show === "excess" || show === "dead") ? [{ key: "value", header: "Value at cost", align: "right", render: (row: SkuRow) => (row.value === null ? DASH : formatInr(row.value)) } as Column<SkuRow>] : []),
    ...(show === "nostock" ? [{ key: "units30", header: "Sold, 30 days", align: "right", render: (row: SkuRow) => units(row.units30) } as Column<SkuRow>, { key: "lastSold", header: "Last sold", hideOnNarrow: true, render: (row: SkuRow) => (row.lastSold ? formatDate(row.lastSold) : DASH) } as Column<SkuRow>] : []),
  ];
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">
        {title} <span className="text-sm font-normal text-ink-2">({formatInteger(rows.length)})</span>
      </h2>
      <p className="text-sm text-ink-2">{intro}</p>
      {rows.length === 0 ? <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-2">{empty}</p> : <DataTable caption={title} rows={rows.slice(0, 100)} rowKey={rowKey} columns={columns} />}
      {rows.length > 100 && <p className="text-xs text-muted">The 100 most urgent of {formatInteger(rows.length)} are shown; the Export has them all.</p>}
    </section>
  );
}

/** The SKUs in trouble, grouped by what is wrong with them. The limits are set above this (by people who manage alerts). */
export function StockAlertLists({ data }: { data: InventoryData }) {
  const by = (...statuses: StockStatus[]) => data.rows.filter((row) => statuses.includes(row.status));
  const judged = data.paceKnown;
  return (
    <>
      <PaceNotice data={data} />
      <p className="text-xs text-muted">{LIMITS_NOTE(data)}</p>
      <SkuList
        title="Out of stock or running low"
        intro="Nothing available, or fewer days of stock than the low limit at the recent sales pace. Stock on its way in isn't counted: the files don't say when it arrives."
        rows={judged ? by("out", "low") : by("out")}
        empty="Nothing is out of stock or running low."
        show="low"
        costs={data.costsShown}
      />
      <SkuList
        title="Too much stock"
        intro="More days of stock than the high limit at the recent sales pace: money sitting on the shelf."
        rows={by("excess")}
        empty={judged ? "No SKU has more stock than the high limit." : "Not known until orders are imported."}
        show="excess"
        costs={data.costsShown}
      />
      <SkuList title="Stock that isn't selling" intro="In stock, and nothing sold in the latest 30 days." rows={by("dead")} empty={judged ? "Everything in stock has sold in the latest 30 days." : "Not known until orders are imported."} show="dead" costs={data.costsShown} />
      <SkuList title="Sold, but not in the count" intro="Sold in the latest 30 days and listed in no stock file, so there is no figure to judge. Import a count that includes them." rows={by("no_stock_figure")} empty="Every SKU that sold is in the count." show="nostock" costs={data.costsShown} />
    </>
  );
}

// ── Forecast ───────────────────────────────────────────────────────────────────────────────────

export function Forecast({ data }: { data: InventoryData }) {
  const rows = data.rows.filter((row) => row.source !== null && row.units30 !== null);
  const usual = (row: SkuRow) => row.forecast.find((entry) => entry.name === "normal")?.days ?? Number.POSITIVE_INFINITY;
  const ordered = [...rows].sort((a, b) => usual(a) - usual(b) || (a.skuKey < b.skuKey ? -1 : 1));
  const scenario = (row: SkuRow, name: ScenarioName) => row.forecast.find((entry) => entry.name === name)!;
  const cell = (row: SkuRow, name: ScenarioName) => {
    const entry = scenario(row, name);
    if (entry.beyond) return <span className="text-ink-2">More than 10 years</span>;
    if (entry.outOn === null) return <span className="text-ink-2">Not at this pace</span>;
    return (
      <span className="block whitespace-nowrap">
        <span className="font-medium">{formatDate(entry.outOn)}</span>
        <span className="block text-xs text-ink-2">{entry.days === 0 ? "already out" : `${formatInteger(Math.floor(entry.days ?? 0))} days`}</span>
      </span>
    );
  };
  const columns: Column<SkuRow>[] = [
    { key: "sku", header: "SKU", render: nameCell },
    { key: "sellable", header: "Available", align: "right", render: (row) => units(row.sellable) },
    { key: "perDay", header: "A day (7 / 30 days)", align: "right", hideOnNarrow: true, render: (row) => `${perDay(row.velocity7)} / ${perDay(row.velocity30)}` },
    ...(["slow", "normal", "fast"] as const).map((name): Column<SkuRow> => ({ key: name, header: `Runs out: ${SCENARIO_LABEL[name].toLowerCase()}`, hideOnNarrow: name !== "normal", render: (row) => cell(row, name) })),
  ];
  const stale = data.stock && data.stock.age >= 7;

  return (
    <>
      <Notice tone="warning" title="These are estimates, not facts">
        <span className="flex flex-wrap items-center gap-2">
          <DataStatusBadge status="estimated" />
          <span>
            Each date assumes the recent sales pace carries on: no season, no promotion, no restock, and stock on its way in is ignored. Dates count from the day the stock was counted{data.stock ? ` (${formatDate(data.stock.asOf)})` : ""}.
            {stale ? " The count is a week or more old, so every date here is older still." : ""}
          </span>
        </span>
      </Notice>
      <PaceNotice data={data} />
      {!data.paceKnown ? null : (
        <section aria-labelledby="forecast-title" className="flex flex-col gap-3">
          <h2 id="forecast-title" className="text-base font-semibold">
            When each SKU may run out, soonest first
          </h2>
          <DataTable caption="Projected stockout dates (estimates)" rows={ordered.slice(0, 500)} rowKey={rowKey} columns={columns} empty="No SKU is both counted and selling." />
          <p className="text-xs text-muted">&ldquo;Not at this pace&rdquo; means nothing is projected to run out because the SKU isn&apos;t selling at that pace; &ldquo;More than 10 years&rdquo; means it is selling so slowly that no date is worth giving. Slower sales uses the lower of the 7-day and 30-day pace, faster sales the higher.</p>
        </section>
      )}
      <Definitions terms={[4, 5, 7]} />
    </>
  );
}
