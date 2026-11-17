// A return-to-origin (RTO) risk score for an order, learned only from this brand's own delivered and returned parcels, and measured against what really happened.
//
// The model is deliberately plain so that every score can be explained in a sentence. A parcel's chance of coming back is the share of earlier parcels like it that
// came back, pulled toward a broader group when there are few of them: the pincode's rate is pulled toward its state's, the state's toward the payment type's
// (cash on delivery or prepaid), and that toward the overall rate. "Pulled" means the broader rate counts as `PRIOR` parcels' worth of evidence (so a pincode with
// two parcels can't claim 100%). No other signal is invented: only pincode, state and payment type, which every parcel and every order carries.
//
// Honesty rules: a score is a probability estimated from history, not a fact about the order; it says how many parcels it rests on; and `backtest` checks the model
// on parcels it never saw (the newest 30%, scored by a model fitted on the older 70%) and reports the lift, or says there are too few parcels to say.
// Parcels still in transit are left out (their outcome is not known yet), so the rates are not pulled down by orders that simply haven't arrived.

export const PRIOR = 10;
export const MIN_BACKTEST = 100;

export type Parcel = { pincode: string | null; state: string | null; paymentType: "cod" | "prepaid" | null; returned: boolean; at: Date | null };
export type Level = "pincode" | "state" | "payment type" | "overall";

type Tally = { n: number; rto: number };
export type Model = { overall: Tally; byType: Map<string, Tally>; byState: Map<string, Tally>; byPincode: Map<string, Tally> };

const keyOf = (value: string | null): string | null => (value === null || value.trim() === "" ? null : value.trim().toLowerCase());
const bump = (map: Map<string, Tally>, key: string | null, returned: boolean) => {
  if (key === null) return;
  const tally = map.get(key) ?? { n: 0, rto: 0 };
  tally.n += 1;
  if (returned) tally.rto += 1;
  map.set(key, tally);
};
const stateKey = (type: string | null, state: string | null) => (state === null ? null : `${type ?? "?"}|${keyOf(state)}`);
const pinKey = (type: string | null, pincode: string | null) => (pincode === null ? null : `${type ?? "?"}|${keyOf(pincode)}`);

export function fit(parcels: readonly Parcel[]): Model {
  const model: Model = { overall: { n: 0, rto: 0 }, byType: new Map(), byState: new Map(), byPincode: new Map() };
  for (const parcel of parcels) {
    model.overall.n += 1;
    if (parcel.returned) model.overall.rto += 1;
    bump(model.byType, parcel.paymentType, parcel.returned);
    bump(model.byState, stateKey(parcel.paymentType, parcel.state), parcel.returned);
    bump(model.byPincode, pinKey(parcel.paymentType, parcel.pincode), parcel.returned);
  }
  return model;
}

const shrink = (tally: Tally | undefined, broader: number): number => ((tally?.rto ?? 0) + PRIOR * broader) / ((tally?.n ?? 0) + PRIOR);

export type Score = {
  /** The estimated chance, in percent, that this order comes back. */
  percent: number;
  /** The narrowest group that had parcels, and how many parcels it rests on. */
  level: Level;
  parcels: number;
  /** Of those parcels, how many came back. */
  returned: number;
};

export type Subject = { pincode: string | null; state: string | null; paymentType: "cod" | "prepaid" | null };

/** The model's estimate for one order. Null when the model has no parcels at all. */
export function score(model: Model, subject: Subject): Score | null {
  if (model.overall.n === 0) return null;
  const overall = model.overall.rto / model.overall.n;
  const type = subject.paymentType ? model.byType.get(subject.paymentType) : undefined;
  const typeRate = type ? shrink(type, overall) : overall;
  const state = model.byState.get(stateKey(subject.paymentType, subject.state) ?? "");
  const stateRate = shrink(state, typeRate);
  const pin = model.byPincode.get(pinKey(subject.paymentType, subject.pincode) ?? "");
  const pinRate = shrink(pin, stateRate);
  const [level, tally] = pin ? (["pincode", pin] as const) : state ? (["state", state] as const) : type ? (["payment type", type] as const) : (["overall", model.overall] as const);
  return { percent: Math.round(pinRate * 1000) / 10, level, parcels: tally.n, returned: tally.rto };
}

export type Backtest =
  | { enough: false; parcels: number }
  | { enough: true; trainParcels: number; testParcels: number; baseRate: number; topGroupRate: number; topGroupParcels: number; lift: number | null; bottomGroupRate: number; bottomGroupParcels: number };

/** Fits on the older 70% of parcels and scores the newest 30%. Compares the actual return rate of the riskiest fifth with the overall rate. */
export function backtest(parcels: readonly Parcel[]): Backtest {
  const dated = parcels.filter((parcel) => parcel.at !== null).sort((a, b) => (a.at as Date).getTime() - (b.at as Date).getTime());
  if (dated.length < MIN_BACKTEST) return { enough: false, parcels: dated.length };
  const cut = Math.floor(dated.length * 0.7);
  const train = dated.slice(0, cut);
  const test = dated.slice(cut);
  const model = fit(train);
  const scored = test.map((parcel) => ({ parcel, s: score(model, parcel)?.percent ?? 0 })).sort((a, b) => b.s - a.s);
  const fifth = Math.max(1, Math.floor(scored.length / 5));
  const rate = (rows: typeof scored) => rows.filter((row) => row.parcel.returned).length / rows.length;
  const base = rate(scored);
  const top = scored.slice(0, fifth);
  const bottom = scored.slice(-fifth);
  const round = (value: number) => Math.round(value * 1000) / 10;
  return {
    enough: true,
    trainParcels: train.length,
    testParcels: test.length,
    baseRate: round(base),
    topGroupRate: round(rate(top)),
    topGroupParcels: top.length,
    lift: base === 0 ? null : Math.round((rate(top) / base) * 100) / 100,
    bottomGroupRate: round(rate(bottom)),
    bottomGroupParcels: bottom.length,
  };
}
