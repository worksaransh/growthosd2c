// Sample PayU reports for the same made-up shop as shopify.ts: a transaction report (successful payments for the prepaid
// orders, failed and abandoned attempts, a few chargebacks), a refund report, and a settlement report (the payouts to the
// bank). Everything is invented; the files are named SAMPLE-... so the app can tell them from real ones. The figures are
// worked out here from the generated records, independently of the importer.
import { toCsv } from "./csv";
import { makeRng } from "./rng";
import { DEFAULT_SAMPLE, type SampleConfig, type SampleOrder } from "./shopify";
import { addDays, fixed2, istDay, istInstant, money, weekday } from "./time";

export type SampleTxnStatus = "success" | "failed" | "cancelled" | "pending" | "chargeback";

export type SampleTransaction = {
  /** PayU's own 18-digit id for the payment. */
  payuId: string;
  /** What the shop sent PayU: Shopify prints the same text as the order's payment reference. */
  merchantTxnId: string;
  /** The order number, when the report carries it (some rows leave it blank). */
  orderRef: string | null;
  at: Date;
  amount: number;
  status: SampleTxnStatus;
  rawStatus: string;
  /** The mode in words, as the app shows it. */
  mode: string;
  /** The mode as PayU's report prints it. */
  modeCode: string;
  bank: string;
  fee: number | null;
  tax: number | null;
  /** What PayU pays out for it, and when. Null until it has been settled. */
  net: number | null;
  settledOn: string | null;
  utr: string | null;
  email: string | null;
  error: string | null;
  /** The order it was for, when there was one (failed and abandoned attempts have none). */
  orderNumber: number | null;
};

export type SampleRefund = { refundId: string; payuId: string; merchantTxnId: string; orderRef: string; amount: number; at: Date; rawStatus: string; reason: string };

export type SampleSettlement = { id: string; settledOn: string; gross: number; fees: number; tax: number; refunds: number; net: number; count: number; rawStatus: string };

const MODES = [
  { item: { code: "UPI", mode: "UPI", rate: 0.004, banks: ["HDFC Bank", "ICICI Bank", "State Bank of India", "Axis Bank", "Paytm Payments Bank"] }, weight: 52 },
  { item: { code: "CC", mode: "Credit card", rate: 0.02, banks: ["HDFC Bank", "ICICI Bank", "Axis Bank", "SBI Card"] }, weight: 16 },
  { item: { code: "DC", mode: "Debit card", rate: 0.009, banks: ["State Bank of India", "HDFC Bank", "Kotak Mahindra Bank", "Punjab National Bank"] }, weight: 16 },
  { item: { code: "NB", mode: "Net banking", rate: 0.019, banks: ["State Bank of India", "HDFC Bank", "ICICI Bank", "Bank of Baroda"] }, weight: 12 },
  { item: { code: "WALLET", mode: "Wallet", rate: 0.018, banks: ["Paytm Wallet", "PhonePe Wallet", "Amazon Pay"] }, weight: 4 },
];
const FAILURES = ["Insufficient funds", "Bank declined the payment", "Transaction timed out", "Incorrect OTP", "Card limit exceeded"];
const GST = 0.18;

/** The day after next working day: PayU pays out two working days after the payment. */
function settlementDay(paidOn: string): string {
  let day = paidOn;
  for (let worked = 0; worked < 2; ) {
    day = addDays(day, 1);
    if (weekday(day) !== 0 && weekday(day) !== 6) worked += 1;
  }
  return day;
}

/** When the reports were downloaded: payments settled after that are still owed to the shop. */
export const reportDate = (config: SampleConfig = DEFAULT_SAMPLE): string => addDays(config.endDate, 1);

export type PayuSample = { transactions: SampleTransaction[]; refunds: SampleRefund[]; settlements: SampleSettlement[]; asOf: Date };

export function generatePayu(orders: readonly SampleOrder[], config: SampleConfig = DEFAULT_SAMPLE): PayuSample {
  const rng = makeRng(config.seed + 29);
  const asOf = istInstant(reportDate(config), 23, 59, 59);
  const transactions: SampleTransaction[] = [];
  let serial = 0;
  const nextPayuId = () => `403${String(993_715_527_312_345 + ++serial * 7_919 + rng.int(0, 99)).padStart(15, "0")}`;

  for (const order of orders) {
    if (order.paymentType !== "prepaid") continue;
    const modeChoice = rng.weighted(MODES);
    const bank = rng.pick(modeChoice.banks);
    const paidAt = new Date(order.createdAt.getTime() - 60_000);

    // Some buyers' first tries fail before the one that works.
    const retries = rng.chance(0.18) ? rng.int(1, 2) : 0;
    for (let attempt = 1; attempt <= retries; attempt += 1) {
      const at = new Date(order.createdAt.getTime() - (retries - attempt + 2) * 120_000);
      transactions.push({
        payuId: nextPayuId(), merchantTxnId: `PAYU-${order.number}-F${attempt}`, orderRef: null, at, amount: order.total, status: "failed", rawStatus: "failure",
        mode: modeChoice.mode, modeCode: modeChoice.code, bank, fee: null, tax: null, net: null, settledOn: null, utr: null, email: order.customer.email, error: rng.pick(FAILURES), orderNumber: null,
      });
    }

    const fee = money(order.total * modeChoice.rate);
    const tax = money(fee * GST);
    const paidDay = istDay(paidAt);
    const settleOn = settlementDay(paidDay);
    const settled = istInstant(settleOn, 12) <= asOf;
    transactions.push({
      payuId: nextPayuId(), merchantTxnId: `PAYU-${order.number}`, orderRef: rng.chance(0.7) ? String(order.number) : null, at: paidAt, amount: order.total, status: "success", rawStatus: "success",
      mode: modeChoice.mode, modeCode: modeChoice.code, bank, fee, tax, net: settled ? money(order.total - fee - tax) : null, settledOn: settled ? settleOn : null,
      utr: settled ? `PAYUUTR${settleOn.replaceAll("-", "")}` : null, email: order.customer.email, error: null, orderNumber: order.number,
    });
  }

  // Shoppers who started paying and backed out, or whose bank never answered: attempts with no order at all.
  const abandoned = Math.round(transactions.filter((t) => t.status === "success").length * 0.07);
  const first = orders[0].createdAt.getTime();
  const span = orders[orders.length - 1].createdAt.getTime() - first;
  for (let i = 0; i < abandoned; i += 1) {
    const at = new Date(first + Math.floor(rng.next() * span));
    const mode = rng.weighted(MODES);
    const outcome = rng.pick(["cancelled", "cancelled", "failed"] as const);
    transactions.push({
      payuId: nextPayuId(), merchantTxnId: `PAYU-X${100000 + i}`, orderRef: null, at, amount: money(rng.int(250, 1800)), status: outcome,
      rawStatus: outcome === "cancelled" ? "userCancelled" : "failure", mode: mode.mode, modeCode: mode.code, bank: rng.pick(mode.banks), fee: null, tax: null, net: null, settledOn: null,
      utr: null, email: null, error: outcome === "failed" ? rng.pick(FAILURES) : null, orderNumber: null,
    });
  }

  // A few payments are still unresolved in the last hours before the report, and a few have been charged back.
  const latest = transactions.filter((t) => t.status === "success").slice(-4);
  for (const t of latest) Object.assign(t, { status: "pending", rawStatus: "pending", fee: null, tax: null, net: null, settledOn: null, utr: null });
  const successes = transactions.filter((t) => t.status === "success" && t.settledOn);
  for (const t of [successes[40], successes[300], successes[600]].filter(Boolean)) Object.assign(t, { status: "chargeback", rawStatus: "chargeback", net: null, settledOn: null, utr: null });

  transactions.sort((a, b) => a.at.getTime() - b.at.getTime());

  // Refunds: every prepaid order Shopify shows as refunded, a few days after.
  const refunds: SampleRefund[] = [];
  for (const order of orders) {
    if (order.paymentType !== "prepaid" || order.refunded <= 0) continue;
    const payment = transactions.find((t) => t.orderNumber === order.number && t.status === "success");
    if (!payment) continue;
    const at = istInstant(addDays(istDay(order.createdAt), rng.int(3, 9)), rng.int(10, 18), rng.int(0, 59), 0);
    if (at > asOf) continue;
    refunds.push({ refundId: `RF${String(700_000 + refunds.length)}`, payuId: payment.payuId, merchantTxnId: payment.merchantTxnId, orderRef: String(order.number), amount: order.refunded, at, rawStatus: "Refunded", reason: rng.pick(["Customer request", "Order cancelled", "Item damaged", "Wrong item"]) });
  }
  refunds.sort((a, b) => a.at.getTime() - b.at.getTime());

  // Settlements: each working day's payout covers the successful payments due that day, less the refunds made that day.
  const byDay = new Map<string, { gross: number; fees: number; tax: number; count: number }>();
  for (const t of transactions) {
    if (t.status !== "success" || !t.settledOn) continue;
    const day = byDay.get(t.settledOn) ?? { gross: 0, fees: 0, tax: 0, count: 0 };
    day.gross += t.amount;
    day.fees += t.fee ?? 0;
    day.tax += t.tax ?? 0;
    day.count += 1;
    byDay.set(t.settledOn, day);
  }
  const refundsByDay = new Map<string, number>();
  for (const r of refunds) refundsByDay.set(istDay(r.at), (refundsByDay.get(istDay(r.at)) ?? 0) + r.amount);
  const settlements: SampleSettlement[] = [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, v]) => {
      const refundsToday = money(refundsByDay.get(day) ?? 0);
      return {
        id: `PAYUUTR${day.replaceAll("-", "")}`, settledOn: day, gross: money(v.gross), fees: money(v.fees), tax: money(v.tax), refunds: refundsToday,
        net: money(v.gross - v.fees - v.tax - refundsToday), count: v.count, rawStatus: "Settled",
      };
    });
  return { transactions, refunds, settlements, asOf };
}

// ── The files ──────────────────────────────────────────────────────────────────────────────────

function stamp(date: Date): string {
  const local = new Date(date.getTime() + 330 * 60_000).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 19)}`;
}

export const TRANSACTION_HEADERS = ["Transaction ID", "Merchant Transaction ID", "Order ID", "Transaction Date", "Amount", "Status", "Mode", "Bank", "Service Fee", "GST", "Net Amount", "Settlement Date", "UTR", "Email", "Error Message"] as const;

export function transactionsCsv(transactions: readonly SampleTransaction[]): string {
  return toCsv(
    TRANSACTION_HEADERS,
    transactions.map((t) => [
      t.payuId, t.merchantTxnId, t.orderRef ?? "", stamp(t.at), fixed2(t.amount), t.rawStatus, t.modeCode, t.bank, t.fee === null ? "" : fixed2(t.fee), t.tax === null ? "" : fixed2(t.tax),
      t.net === null ? "" : fixed2(t.net), t.settledOn ?? "", t.utr ?? "", t.email ?? "", t.error ?? "",
    ]),
  );
}

export const REFUND_HEADERS = ["Refund ID", "Transaction ID", "Merchant Transaction ID", "Order ID", "Refund Amount", "Refund Date", "Refund Status", "Reason"] as const;

export function refundsCsv(refunds: readonly SampleRefund[]): string {
  return toCsv(REFUND_HEADERS, refunds.map((r) => [r.refundId, r.payuId, r.merchantTxnId, r.orderRef, fixed2(r.amount), stamp(r.at), r.rawStatus, r.reason]));
}

export const SETTLEMENT_HEADERS = ["Settlement ID", "Settlement Date", "Gross Amount", "Fees", "GST", "Refund Amount", "Net Amount", "Transaction Count", "Settlement Status"] as const;

export function settlementsCsv(settlements: readonly SampleSettlement[]): string {
  return toCsv(SETTLEMENT_HEADERS, settlements.map((s) => [s.id, s.settledOn, fixed2(s.gross), fixed2(s.fees), fixed2(s.tax), fixed2(s.refunds), fixed2(s.net), s.count, s.rawStatus]));
}

// ── The figures the importer and dashboards must reproduce ─────────────────────────────────────

export type PayuTruth = {
  attempts: number;
  success: number;
  failed: number;
  cancelled: number;
  pending: number;
  chargeback: number;
  /** Money from payments that worked (chargebacks are payments that worked, then were taken back, and are counted apart). */
  successAmount: number;
  /** The value of attempts that failed or that the buyer backed out of. */
  failedAmount: number;
  fees: number;
  tax: number;
  feeCount: number;
  /** Successful payments by method: how many, how much, what PayU charged. */
  byMode: Record<string, { attempts: number; success: number; amount: number; fees: number }>;
  refundCount: number;
  refundAmount: number;
  settlementCount: number;
  settledGross: number;
  settledFees: number;
  settledTax: number;
  settledNet: number;
  /** Successful payments (by payment date) PayU hasn't paid out yet. */
  awaitingSettlement: number;
  awaitingAmount: number;
};

/** The figures for payments made from `from` to `to` (India days, both included); refunds and settlements by their own days. */
export function payuTruth(sample: Pick<PayuSample, "transactions" | "refunds" | "settlements">, from: string, to: string): PayuTruth {
  const inRange = sample.transactions.filter((t) => istDay(t.at) >= from && istDay(t.at) <= to);
  const count = (status: SampleTxnStatus) => inRange.filter((t) => t.status === status).length;
  const worked = inRange.filter((t) => t.status === "success");
  const refunds = sample.refunds.filter((r) => istDay(r.at) >= from && istDay(r.at) <= to);
  const settled = sample.settlements.filter((s) => s.settledOn >= from && s.settledOn <= to);
  const awaiting = worked.filter((t) => !t.settledOn);

  const truth: PayuTruth = {
    attempts: inRange.length,
    success: worked.length,
    failed: count("failed"),
    cancelled: count("cancelled"),
    pending: count("pending"),
    chargeback: count("chargeback"),
    successAmount: money(worked.reduce((sum, t) => sum + t.amount, 0)),
    failedAmount: money(inRange.filter((t) => t.status === "failed" || t.status === "cancelled").reduce((sum, t) => sum + t.amount, 0)),
    fees: money(worked.reduce((sum, t) => sum + (t.fee ?? 0), 0)),
    tax: money(worked.reduce((sum, t) => sum + (t.tax ?? 0), 0)),
    feeCount: worked.filter((t) => t.fee !== null).length,
    byMode: {},
    refundCount: refunds.length,
    refundAmount: money(refunds.reduce((sum, r) => sum + r.amount, 0)),
    settlementCount: settled.length,
    settledGross: money(settled.reduce((sum, s) => sum + s.gross, 0)),
    settledFees: money(settled.reduce((sum, s) => sum + s.fees, 0)),
    settledTax: money(settled.reduce((sum, s) => sum + s.tax, 0)),
    settledNet: money(settled.reduce((sum, s) => sum + s.net, 0)),
    awaitingSettlement: awaiting.length,
    awaitingAmount: money(awaiting.reduce((sum, t) => sum + t.amount, 0)),
  };
  for (const t of inRange) {
    const mode = (truth.byMode[t.mode] ??= { attempts: 0, success: 0, amount: 0, fees: 0 });
    mode.attempts += 1;
    if (t.status === "success") {
      mode.success += 1;
      mode.amount = money(mode.amount + t.amount);
      mode.fees = money(mode.fees + (t.fee ?? 0));
    }
  }
  return truth;
}
