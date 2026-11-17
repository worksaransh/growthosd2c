// Repeat buying by first-order month: the cohort table. Customers are grouped by the month of their first order that stood (a cancelled order is not an order),
// in the business's time zone. For each cohort and each month since, the table says what share of the cohort ordered again in that month, and how much each
// customer has paid by then, cumulatively. Customers with no email or phone can't be told apart and are left out (the screen says how many orders that is).
//
// Honesty rules: a month that hasn't finished yet is a dash, not a zero; "second order within 60 or 90 days" is shown only for cohorts whose every customer has
// had that long to come back; and the history is only as long as the orders imported, so a cohort at the start of the history includes people who were
// really customers earlier (the screen says so). Money is what customers paid after refunds, GST and shipping included: it is a measure of what each
// customer is worth in sales, not a profit.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export type CohortRow = {
  /** The month of the first order, "2026-05". */
  cohort: string;
  size: number;
  /** Share of the cohort that ordered in month k after the first (k = 0 is the first month itself, always 100%). Null while that month hasn't finished. */
  retention: (number | null)[];
  /** What each customer of the cohort has paid by the end of month k, cumulative. Null while that month hasn't finished. */
  paidPerCustomer: (number | null)[];
  /** Share of the cohort whose second order came within 60 or 90 days of the first. Null until every customer has had that long. */
  repeat60: number | null;
  repeat90: number | null;
};

type ActivityRow = { cohort: string; k: number; active: number; paid: number };
type SizeRow = { cohort: string; size: number; repeat60: number; repeat90: number };

const monthIndex = (month: string): number => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const addDays = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const lastDayOf = (month: string): string => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** Builds the table from what the database counted. Pure. `today` is a day in the business's time zone. */
export function buildCohorts(sizes: readonly SizeRow[], activity: readonly ActivityRow[], today: string, months = 12): CohortRow[] {
  const thisMonth = today.slice(0, 7);
  const newest = sizes.map((row) => row.cohort).sort().slice(-months);
  const byCohort = new Map<string, ActivityRow[]>();
  for (const row of activity) byCohort.set(row.cohort, [...(byCohort.get(row.cohort) ?? []), row]);

  return newest.map((cohort): CohortRow => {
    const size = sizes.find((row) => row.cohort === cohort)!;
    const rows = byCohort.get(cohort) ?? [];
    // Month k after the cohort has finished once it is before the current month; the current month is shown as a dash.
    const elapsed = monthIndex(thisMonth) - monthIndex(cohort);
    const retention: (number | null)[] = [];
    const paidPerCustomer: (number | null)[] = [];
    let cumulative = 0;
    for (let k = 0; k <= elapsed; k += 1) {
      const row = rows.find((entry) => entry.k === k);
      cumulative += row?.paid ?? 0;
      const finished = k < elapsed && size.size > 0;
      retention.push(finished ? Math.round(((row?.active ?? 0) / size.size) * 1000) / 10 : null);
      paidPerCustomer.push(finished ? Math.round(cumulative / size.size) : null);
    }
    const matured = (days: number): boolean => addDays(lastDayOf(cohort), days) <= today;
    const share = (count: number): number | null => (size.size > 0 ? Math.round((count / size.size) * 1000) / 10 : null);
    return {
      cohort,
      size: size.size,
      retention,
      paidPerCustomer,
      repeat60: matured(60) ? share(size.repeat60) : null,
      repeat90: matured(90) ? share(size.repeat90) : null,
    };
  });
}

/** The cohort table for the last `months` cohorts, from every order imported. */
export async function cohortTable(businessId: string, timeZone: string, today: string, months = 12): Promise<{ rows: CohortRow[]; anonymousOrders: number }> {
  const local = Prisma.sql`(order_date AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})`;
  const base = Prisma.sql`
    ord AS (
      SELECT customer_id, order_date, to_char(date_trunc('month', ${local}), 'YYYY-MM') AS month, (total - refunded_total) AS paid,
             ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY order_date) AS n
      FROM orders WHERE business_id = ${businessId} AND cancelled_at IS NULL AND customer_id IS NOT NULL
    ),
    first AS (SELECT customer_id, month AS cohort, order_date AS first_at FROM ord WHERE n = 1)`;
  const [activity, sizes, anonymous] = await Promise.all([
    db.$queryRaw<ActivityRow[]>(Prisma.sql`
      WITH ${base}
      SELECT f.cohort, ((substr(o.month, 1, 4)::int * 12 + substr(o.month, 6, 2)::int) - (substr(f.cohort, 1, 4)::int * 12 + substr(f.cohort, 6, 2)::int))::int AS k,
             COUNT(DISTINCT o.customer_id)::int AS active, COALESCE(SUM(o.paid), 0)::float8 AS paid
      FROM ord o JOIN first f ON f.customer_id = o.customer_id GROUP BY 1, 2`),
    db.$queryRaw<SizeRow[]>(Prisma.sql`
      WITH ${base}
      SELECT f.cohort, COUNT(*)::int AS size,
             COUNT(*) FILTER (WHERE s.order_date <= f.first_at + interval '60 days')::int AS repeat60,
             COUNT(*) FILTER (WHERE s.order_date <= f.first_at + interval '90 days')::int AS repeat90
      FROM first f LEFT JOIN ord s ON s.customer_id = f.customer_id AND s.n = 2 GROUP BY 1`),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT COUNT(*)::int AS n FROM orders WHERE business_id = ${businessId} AND cancelled_at IS NULL AND customer_id IS NULL`),
  ]);
  return { rows: buildCohorts(sizes, activity, today, months), anonymousOrders: anonymous[0]?.n ?? 0 };
}
