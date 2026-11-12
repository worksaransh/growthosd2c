import { describe, expect, it } from "vitest";
import { inferColumns } from "../infer";
import { suggestMapping } from "../mapping";
import type { MappedRecord, NormalizeRow, ParsedDate } from "../types";
import {
  PAYU_REFUNDS, PAYU_SETTLEMENT, PAYU_TRANSACTIONS, buildRefundDrafts, buildSettlementDrafts, buildTransactionDrafts, checkRefund, checkTransaction, classifyPaymentStatus,
  cleanOrderRef, paymentModeLabel, refundKeyOf,
} from "./payu";

const D = (date: string): ParsedDate => ({ date });
const row = (rowNumber: number, record: MappedRecord): NormalizeRow => ({ rowNumber, record });

describe("column mapping for a PayU transaction report", () => {
  const headers = ["Transaction ID", "Merchant Transaction ID", "Order ID", "Transaction Date", "Amount", "Status", "Mode", "Bank", "Service Fee", "GST", "Net Amount", "Settlement Date", "UTR", "Email", "Error Message"];
  const rows = [["403993715527312345", "PAYU-1001", "1001", "2026-10-01 10:00:00", "1,250.00", "success", "UPI", "HDFC Bank", "5.00", "0.90", "1,244.10", "2026-10-05", "PAYUUTR20261005", "a@example.com", ""]];
  const { map } = suggestMapping(PAYU_TRANSACTIONS, inferColumns(headers, rows));

  it.each([
    ["payu_id", "Transaction ID"],
    ["txn_id", "Merchant Transaction ID"],
    ["order_ref", "Order ID"],
    ["date", "Transaction Date"],
    ["amount", "Amount"],
    ["status", "Status"],
    ["mode", "Mode"],
    ["bank", "Bank"],
    ["fee", "Service Fee"],
    ["tax", "GST"],
    ["net_amount", "Net Amount"],
    ["settled_at", "Settlement Date"],
    ["settlement_ref", "UTR"],
    ["email", "Email"],
    ["failure_reason", "Error Message"],
  ])("maps %s to the column called %s", (field, header) => {
    expect(map[field]).toBe(header);
  });

  it("asks for the date, the amount and the status, and needs one of the two ids on every row", () => {
    expect(PAYU_TRANSACTIONS.fields.filter((field) => field.required).map((field) => field.key)).toEqual(["date", "amount", "status"]);
  });
});

describe("column mapping for a PayU refund report and a settlement report", () => {
  it("maps the refund report's columns", () => {
    const headers = ["Refund ID", "Transaction ID", "Merchant Transaction ID", "Order ID", "Refund Amount", "Refund Date", "Refund Status", "Reason"];
    const { map } = suggestMapping(PAYU_REFUNDS, inferColumns(headers, [["RF1", "403993715527312345", "PAYU-1001", "1001", "250.00", "2026-10-08 12:00:00", "Refunded", "Customer request"]]));
    expect(map).toMatchObject({ refund_id: "Refund ID", payu_id: "Transaction ID", txn_id: "Merchant Transaction ID", amount: "Refund Amount", date: "Refund Date", status: "Refund Status", reason: "Reason" });
  });

  it("maps the settlement report's columns", () => {
    const headers = ["Settlement ID", "Settlement Date", "Gross Amount", "Fees", "GST", "Refund Amount", "Net Amount", "Transaction Count", "Settlement Status"];
    const { map } = suggestMapping(PAYU_SETTLEMENT, inferColumns(headers, [["PAYUUTR20261005", "2026-10-05", "10,000.00", "150.00", "27.00", "0.00", "9,823.00", "12", "Settled"]]));
    expect(map).toMatchObject({ settlement_ref: "Settlement ID", settled_at: "Settlement Date", gross: "Gross Amount", fees: "Fees", tax: "GST", refunds: "Refund Amount", net: "Net Amount", count: "Transaction Count", status: "Settlement Status" });
  });
});

describe("what a gateway's status text means", () => {
  it.each([
    ["success", "success"],
    ["Success", "success"],
    ["captured", "success"],
    ["Completed", "success"],
    ["failure", "failed"],
    ["Failed", "failed"],
    ["bounced", "failed"],
    ["Declined by bank", "failed"],
    ["Unsuccessful", "failed"],
    ["dropped", "failed"],
    ["userCancelled", "cancelled"],
    ["Cancelled by user", "cancelled"],
    ["pending", "pending"],
    ["Initiated", "pending"],
    ["In progress", "pending"],
    ["refunded", "refunded"],
    ["Chargeback", "chargeback"],
    ["Dispute opened", "chargeback"],
  ])("reads %j as %s", (label, status) => {
    expect(classifyPaymentStatus(label)).toEqual({ status, known: true });
  });

  it("does not take 'unsuccessful' for a success, and does not guess a payment worked from a word it doesn't know", () => {
    expect(classifyPaymentStatus("unsuccessful").status).toBe("failed");
    expect(classifyPaymentStatus("Status 47")).toEqual({ status: "pending", known: false });
    expect(classifyPaymentStatus(null)).toEqual({ status: "pending", known: false });
  });
});

describe("payment modes", () => {
  it("are written in words, and an unfamiliar one is kept as it came", () => {
    expect(paymentModeLabel("CC")).toBe("Credit card");
    expect(paymentModeLabel("DC")).toBe("Debit card");
    expect(paymentModeLabel("NB")).toBe("Net banking");
    expect(paymentModeLabel("upi")).toBe("UPI");
    expect(paymentModeLabel("Wallet")).toBe("Wallet");
    expect(paymentModeLabel("EMI")).toBe("EMI");
    expect(paymentModeLabel("Pay Later")).toBe("Pay Later");
    expect(paymentModeLabel("")).toBeNull();
  });
});

describe("the record checks", () => {
  it("refuse a PayU id Excel has shortened, and say how to avoid it", () => {
    const issues = checkTransaction({ payu_id: "4.03994E+17", txn_id: "PAYU-1" });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "id_shortened", severity: "error", field: "payu_id", value: "4.03994E+17" });
    expect(issues[0].message).toMatch(/CSV/);
    expect(checkTransaction({ payu_id: "403993715527312345" })).toEqual([]);
    expect(checkRefund({ payu_id: "4.03994E+17" })[0]).toMatchObject({ code: "id_shortened" });
  });

  it("need one of the two ids to tell payments apart", () => {
    expect(checkTransaction({ payu_id: null, txn_id: null })).toEqual([
      { code: "required_missing", severity: "error", field: "payu_id", message: "A PayU transaction ID or a merchant transaction ID is needed to tell this payment from the others" },
    ]);
    expect(checkTransaction({ payu_id: null, txn_id: "PAYU-1" })).toEqual([]);
  });
});

describe("order references", () => {
  it("are kept as people write them", () => {
    expect(cleanOrderRef("#1001")).toBe("1001");
    expect(cleanOrderRef(" 1001 ")).toBe("1001");
    expect(cleanOrderRef("")).toBeNull();
  });
});

describe("building transaction drafts", () => {
  const base = (overrides: MappedRecord): MappedRecord => ({ payu_id: "403993715527312345", txn_id: "PAYU-1001", date: D("2026-10-01"), amount: 1250, status: "success", ...overrides });

  it("knows a payment by PayU's id, else by the merchant's", () => {
    expect(buildTransactionDrafts([row(2, base({}))], "UTC").drafts[0]).toMatchObject({ key: "403993715527312345", payuId: "403993715527312345", merchantTxnId: "PAYU-1001" });
    expect(buildTransactionDrafts([row(2, base({ payu_id: null }))], "UTC").drafts[0]).toMatchObject({ key: "PAYU-1001", payuId: null });
  });

  it("makes one payment from several rows for it, each column from the first row that has it", () => {
    const { drafts, problems } = buildTransactionDrafts([row(2, base({ status: "pending", fee: null })), row(3, base({ fee: 5, tax: 0.9, bank: "HDFC Bank" }))], "UTC");
    expect(problems).toEqual([]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ fee: 5, tax: 0.9, bank: "HDFC Bank", firstRow: 2 });
  });

  it("keeps 'the report didn't say' apart from zero for the fee, the tax and the settlement", () => {
    const [bare] = buildTransactionDrafts([row(2, base({}))], "UTC").drafts;
    expect(bare.fee).toBeNull();
    expect(bare.tax).toBeNull();
    expect(bare.settlementAmount).toBeNull();
    const [free] = buildTransactionDrafts([row(2, base({ fee: 0, tax: 0 }))], "UTC").drafts;
    expect(free.fee).toBe(0);
  });

  it("reads the day in India time, and the mode in words", () => {
    const [draft] = buildTransactionDrafts([row(2, base({ date: D("2026-10-02"), mode: "NB" }))], "Asia/Kolkata").drafts;
    expect(draft.transactedAt.toISOString()).toBe("2026-10-01T18:30:00.000Z");
    expect(draft.paymentMethod).toBe("Net banking");
  });

  it("remembers a status it didn't recognise, and leaves the payment pending rather than call it a success", () => {
    const [draft] = buildTransactionDrafts([row(2, base({ status: "Status 47" }))], "UTC").drafts;
    expect(draft).toMatchObject({ status: "pending", statusKnown: false, rawStatus: "Status 47" });
  });

  it("leaves out a row with no id, and a payment with no date or amount", () => {
    const { drafts, problems } = buildTransactionDrafts([row(2, base({ payu_id: null, txn_id: null })), row(3, base({ payu_id: "X2", date: null })), row(4, base({ payu_id: "X3", amount: null }))], "UTC");
    expect(drafts).toEqual([]);
    expect(problems).toHaveLength(3);
  });
});

describe("building refund and settlement drafts", () => {
  it("knows a refund by its own id, else by the payment, the amount and the day, so the same refund isn't loaded twice", () => {
    expect(refundKeyOf("RF1", "P1", 100, "2026-10-01")).toBe("RF1");
    expect(refundKeyOf(null, "P1", 100, "2026-10-01")).toBe("P1|100.00|2026-10-01");
    const rows = [row(2, { payu_id: "P1", amount: 100, date: D("2026-10-01") }), row(3, { payu_id: "P1", amount: 100, date: D("2026-10-01") }), row(4, { payu_id: "P1", amount: 40, date: D("2026-10-01") })];
    expect(buildRefundDrafts(rows, "UTC").drafts).toHaveLength(2);
  });

  it("adds up the parts of a payout the report lists in pieces", () => {
    const { drafts } = buildSettlementDrafts(
      [
        row(2, { settlement_ref: "UTR1", settled_at: D("2026-10-05"), gross: 1000, fees: 20, tax: 3.6, net: 976.4, count: 5 }),
        row(3, { settlement_ref: "UTR1", settled_at: D("2026-10-05"), gross: 500, fees: 10, tax: 1.8, net: 488.2, count: 2 }),
        row(4, { settlement_ref: "UTR2", settled_at: D("2026-10-06"), net: 100 }),
      ],
      "UTC",
    );
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({ key: "UTR1", gross: 1500, fees: 30, tax: 5.4, net: 1464.6, count: 7 });
    expect(drafts[1]).toMatchObject({ key: "UTR2", gross: null, fees: null, count: null, net: 100 });
  });
});
