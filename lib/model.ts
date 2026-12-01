// Token radar model (radar-3): one sealed DefiLlama snapshot in, one ranked board out.
//
// The board ranks every protocol that records no token and is not a wrapped, staked or
// bridged product of a token that already trades. The watchlist is the floor: all 40 of
// its slugs are ranked, and the board adds every other rankable pre-token protocol below
// the floor, so the radar covers the pre-token universe the snapshot holds, minus the
// products the watchlist rule itself excludes (Bridge, Canonical Bridge, Liquid Staking,
// Liquid Restaking, Restaked BTC, CEX, versioned pools, wrapped/staked names, exchange
// prefixes). That exclusion is what takes the board from 226 rows in radar-2 to 178.
//
// Implied value is computed only from the snapshot's own figures, never from a list of
// names. The value of a launch is anchored on what the market already pays for the same
// kind of protocol. For each category the model takes the median market-cap-to-TVL ratio
// of the live-token protocols in that category, winsorised to [0.01, 1.0], and shrinks it
// toward the global median with a prior weight of 5 observations, so a category with one
// or two live examples cannot drag the multiple to an extreme. The multiple is then
// clamped to [0.05, 0.60]. A second, independent term scores how likely the category is
// to produce a token at all: the share of protocols in the category that already record
// a token, Laplace-smoothed with a prior of 1, mapped to a 0.75-1.25 factor. A category
// whose peers mostly trade scores up; one whose peers mostly do not scores down.
//
//   multiple(cat) = clamp( (n * median(cat) + 5 * median(all)) / (n + 5), 0.05, 0.60 )
//   token_rate(cat) = (live(cat) + 1) / (all(cat) + 2)
//   odds(cat)     = 0.75 + 0.50 * token_rate(cat)
//   base          = tvl_usd * multiple(category)
//   growth        = 1 + clamp(change_7d, -50, 150) / 100 * 0.80
//   maturity      = 0.55 + min(age_days, 1095) / 1095 * 0.55   (age unknown: 365 days)
//   breadth       = 1 + min(chains - 1, 6) * 0.02
//   implied       = max(1, round(base * growth * maturity * breadth * odds))
//
// Growth and age now matter: in radar-2 growth weighed 0.40 and maturity ran 0.70-1.00,
// so the ranking was nearly TVL times the multiple. In radar-3 a protocol that grew
// 150% in seven days scores 2.2x on growth where a flat one scores 1.0x, and a protocol
// tracked for three years scores 1.10x on maturity where a new one scores 0.55x.
//
// The model is checked against the snapshot it scores, in the program itself, never by
// hand-written numbers: a leave-one-out Brier score for "does this category's record
// predict whether a protocol records a token", and a walk-forward check that trains the
// multiples and token odds on the older half of the snapshot (by listed_at) and tests
// them on the newer half. Both numbers are written into the dashboard data and shown
// on the page, with their sample sizes, so a reader can see how much to trust them.
//
// A protocol that records no token is described as exactly that: the snapshot is not
// proof it has none. Live-token protocols are kept apart and shown with the market's
// own values, never mixed into the ranked board.

/** One protocol entry: exactly the ten fields the sealed snapshot carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated in the dashboard so a reader can check them. */
export interface ModelConstants {
  prior_weight: number;
  multiple_floor: number;
  multiple_cap: number;
  ratio_floor: number;
  ratio_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_step: number;
  breadth_max_chains: number;
  odds_floor: number;
  odds_cap: number;
  odds_prior: number;
}

export const MODEL: ModelConstants = {
  prior_weight: 5,
  multiple_floor: 0.05,
  multiple_cap: 0.6,
  ratio_floor: 0.01,
  ratio_cap: 1.0,
  growth_weight: 0.8,
  growth_floor: -50,
  growth_cap: 150,
  maturity_floor: 0.55,
  maturity_range: 0.55,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_step: 0.02,
  breadth_max_chains: 6,
  odds_floor: 0.75,
  odds_cap: 1.25,
  odds_prior: 1,
};

/** The model's version label, named in the dashboard. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** Farm / Marginal / Skip: the costed verdict on farming one protocol. */
export type FarmVerdict = 'Farm' | 'Marginal' | 'Skip';

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  verdict: FarmVerdict;
  farm_gas_usd: number;
  farm_minutes: number;
  breakeven_usd: number;
  model: {
    category_multiple: number;
    category_sample: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    token_rate: number;
    token_odds: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** A board row's compact form for data.js. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  token_rate: number;
  token_odds: number;
  verdict: FarmVerdict;
  farm_gas_usd: number;
  farm_minutes: number;
  breakeven_usd: number;
  on_watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's multiple, with the sample behind it, for the model table. */
export interface CategoryMultiple {
  category: string;
  sample: number;
  raw_median: number | null;
  multiple: number;
  live: number;
  total: number;
  token_rate: number;
  token_odds: number;
}

/** The held-out checks the program runs on the snapshot it scores. */
export interface Validation {
  loo_brier: number;
  loo_baseline_brier: number;
  loo_n: number;
  walkforward_cutoff: string;
  walkforward_n: number;
  walkforward_brier: number;
  walkforward_med_abs_log_err: number | null;
  walkforward_within_2x: number | null;
  walkforward_valuation_n: number;
}

/** Accounting totals a reader can recompute from the snapshot and the board. */
export interface Accounting {
  protocols_scanned: number;
  pre_token_count: number;
  live_count: number;
  watchlist_size: number;
  board_size: number;
  board_tvl_usd: number;
  board_implied_usd: number;
  live_tvl_usd: number;
  live_mcap_usd: number;
}

/** Everything the dashboard renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  global_token_rate: number;
  category_multiples: CategoryMultiple[];
  validation: Validation;
  accounting: Accounting;
  protocols_scanned: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a sorted array of numbers. */
function median(sorted: number[]): number {
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Whole days from `from` to `to`, at least zero; null when a date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A name that carries a whole word for a wrapped, staked or staking product. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** A name that begins with an exchange's name. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Categories the watchlist rule itself excludes from the board. */
const EXCLUDED_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, and not one of the products
 * the watchlist rule excludes — a wrapped, staked or bridged product of a token that
 * already trades, a versioned pool, or an exchange's own product. The watchlist itself
 * is built by this rule, so every watchlist slug passes it.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/**
 * The market's own multiples: for every category, the median market-cap-to-TVL ratio of
 * its live-token protocols, winsorised, then shrunk toward the global median. Categories
 * with no live sample at all fall back to the global median. The table is returned with
 * the data so the dashboard can show the sample behind every multiple.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { global: number; byCategory: Map<string, CategoryMultiple> } {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) continue;
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const r = Math.min(Math.max(p.mcap_usd / p.tvl_usd, model.ratio_floor), model.ratio_cap);
    all.push(r);
    const key = p.category ?? 'Uncategorised';
    const list = ratios.get(key);
    if (list === undefined) ratios.set(key, [r]);
    else list.push(r);
  }
  all.sort((a, b) => a - b);
  const global = all.length > 0 ? median(all) : 0.2;
  const odds = tokenOdds(snapshot, model);
  const byCategory = new Map<string, CategoryMultiple>();
  for (const [category, list] of ratios) {
    list.sort((a, b) => a - b);
    const raw = median(list);
    const multiple = Math.min(
      Math.max((list.length * raw + model.prior_weight * global) / (list.length + model.prior_weight), model.multiple_floor),
      model.multiple_cap,
    );
    const o = odds.byCategory.get(category) ?? { live: 0, total: 0, rate: odds.global, odds: model.odds_floor + (model.odds_cap - model.odds_floor) * odds.global };
    byCategory.set(category, { category, sample: list.length, raw_median: round4(raw), multiple: round4(multiple), live: o.live, total: o.total, token_rate: round4(o.rate), token_odds: round4(o.odds) });
  }
  // Categories with a token record but no market-cap sample still get their odds row.
  for (const [category, o] of odds.byCategory) {
    if (!byCategory.has(category)) {
      byCategory.set(category, { category, sample: 0, raw_median: null, multiple: round4(global), live: o.live, total: o.total, token_rate: round4(o.rate), token_odds: round4(o.odds) });
    }
  }
  return { global: round4(global), byCategory };
}

/**
 * Token odds, per category and global: the share of protocols in the category that
 * already record a token, Laplace-smoothed with the model's prior, mapped to the
 * odds factor range. A category is never scored from its name — only from how many
 * of its protocols the snapshot records a token for.
 */
export function tokenOdds(snapshot: Snapshot, model: ModelConstants = MODEL): { global: number; globalOdds: number; byCategory: Map<string, { live: number; total: number; rate: number; odds: number }> } {
  const counts = new Map<string, { live: number; total: number }>();
  let liveAll = 0;
  for (const p of snapshot.protocols) {
    const key = p.category ?? 'Uncategorised';
    const c = counts.get(key) ?? { live: 0, total: 0 };
    c.total += 1;
    if (!isPreToken(p)) { c.live += 1; liveAll += 1; }
    counts.set(key, c);
  }
  const rateOf = (live: number, total: number): number => (live + model.odds_prior) / (total + 2 * model.odds_prior);
  const oddsOf = (rate: number): number =>
    Math.min(model.odds_cap, Math.max(model.odds_floor, model.odds_floor + (model.odds_cap - model.odds_floor) * rate));
  const global = rateOf(liveAll, snapshot.protocols.length);
  const byCategory = new Map<string, { live: number; total: number; rate: number; odds: number }>();
  for (const [category, c] of counts) {
    const rate = rateOf(c.live, c.total);
    byCategory.set(category, { live: c.live, total: c.total, rate, odds: oddsOf(rate) });
  }
  return { global: round4(global), globalOdds: round4(oddsOf(global)), byCategory };
}

/** The multiple and the odds one category gets, from the tables, or the global values. */
function multipleAndOdds(
  category: string | null,
  multTable: { global: number; byCategory: Map<string, CategoryMultiple> },
  oddsTable: { global: number; globalOdds: number; byCategory: Map<string, { live: number; total: number; rate: number; odds: number }> },
): { multiple: number; sample: number; rate: number; odds: number } {
  const entry = category === null ? undefined : multTable.byCategory.get(category);
  if (entry !== undefined) return { multiple: entry.multiple, sample: entry.sample, rate: entry.token_rate, odds: entry.token_odds };
  const o = category === null ? undefined : oddsTable.byCategory.get(category);
  if (o !== undefined) return { multiple: multTable.global, sample: 0, rate: round4(o.rate), odds: round4(o.odds) };
  return { multiple: multTable.global, sample: 0, rate: oddsTable.global, odds: oddsTable.globalOdds };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  table: { global: number; byCategory: Map<string, CategoryMultiple> },
  oddsTable: { global: number; globalOdds: number; byCategory: Map<string, { live: number; total: number; rate: number; odds: number }> },
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; sample: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; tokenRate: number; oddsMult: number; age: number | null } {
  return impliedValueWithTables(protocol, asOf, table, oddsTable, model);
}

/** The same computation, with pre-built multiple and odds tables (used by validation). */
export function impliedValueWithTables(
  protocol: SnapshotProtocol,
  asOf: string,
  table: { global: number; byCategory: Map<string, CategoryMultiple> },
  oddsTable: { global: number; globalOdds: number; byCategory: Map<string, { live: number; total: number; rate: number; odds: number }> },
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; sample: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; tokenRate: number; oddsMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, sample, rate, odds } = multipleAndOdds(protocol.category, table, oddsTable);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains) * model.breadth_step;
  const base = protocol.tvl_usd * multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult * odds));
  return { implied, multiple, sample, growthPct, growthMult, maturityMult, breadthMult, tokenRate: rate, oddsMult: odds, age };
}

/**
 * The held-out checks, computed from the snapshot itself. Leave-one-out: for each
 * protocol, predict "records a token" from its category's rate with that protocol
 * removed; the Brier score is the mean squared error of those predictions, against a
 * baseline that predicts the global rate for everyone. Walk-forward: split the dated
 * protocols at the median listed_at, train the multiples and odds on the older half,
 * and test on the newer half — a Brier score for the token prediction, and, for the
 * newer live-token protocols that carry a market cap, the median absolute log error
 * of the full model's implied value against the market cap, with the share inside 2x.
 * A small test set makes the walk-forward numbers noisy; their sample sizes are
 * reported alongside them so a reader can see that.
 */
export function computeValidation(snapshot: Snapshot, model: ModelConstants = MODEL): Validation {
  const counts = new Map<string, { live: number; total: number }>();
  for (const p of snapshot.protocols) {
    const key = p.category ?? 'Uncategorised';
    const c = counts.get(key) ?? { live: 0, total: 0 };
    c.total += 1;
    if (!isPreToken(p)) c.live += 1;
    counts.set(key, c);
  }
  const rateOf = (live: number, total: number): number => (live + model.odds_prior) / (total + 2 * model.odds_prior);
  let looSe = 0;
  const liveAll = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  const baseRate = liveAll / snapshot.protocols.length;
  let baseSe = 0;
  for (const p of snapshot.protocols) {
    const y = isPreToken(p) ? 0 : 1;
    const c = counts.get(p.category ?? 'Uncategorised')!;
    const pr = rateOf(c.live - y, c.total - 1);
    looSe += (pr - y) * (pr - y);
    baseSe += (baseRate - y) * (baseRate - y);
  }
  const n = snapshot.protocols.length;
  const looBrier = looSe / n;
  const looBaseline = baseSe / n;

  const dated = snapshot.protocols.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : 0));
  const cutoff = dated[Math.floor(dated.length / 2)]!.listed_at!;
  const train = snapshot.protocols.filter((p) => p.listed_at !== null && p.listed_at! < cutoff);
  const test = snapshot.protocols.filter((p) => p.listed_at !== null && p.listed_at! >= cutoff);
  const trainSnap: Snapshot = { ...snapshot, protocols: train };
  const trainMult = categoryMultiples(trainSnap, model);
  const trainOdds = tokenOdds(trainSnap, model);
  let wfSe = 0;
  for (const p of test) {
    const y = isPreToken(p) ? 0 : 1;
    const o = trainOdds.byCategory.get(p.category ?? 'Uncategorised');
    const pr = o !== undefined ? o.rate : trainOdds.global;
    wfSe += (pr - y) * (pr - y);
  }
  const wfBrier = test.length > 0 ? wfSe / test.length : 0;
  const logErrs: number[] = [];
  for (const p of test) {
    if (isPreToken(p) || p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const v = impliedValueWithTables(p, snapshot.as_of, trainMult, trainOdds, model);
    logErrs.push(Math.abs(Math.log(v.implied / p.mcap_usd)));
  }
  logErrs.sort((a, b) => a - b);
  const medErr = logErrs.length > 0 ? logErrs[Math.floor(logErrs.length / 2)]! : null;
  const within2x = logErrs.length > 0 ? logErrs.filter((e) => e <= Math.log(2)).length / logErrs.length : null;
  return {
    loo_brier: round4(looBrier),
    loo_baseline_brier: round4(looBaseline),
    loo_n: n,
    walkforward_cutoff: cutoff,
    walkforward_n: test.length,
    walkforward_brier: round4(wfBrier),
    walkforward_med_abs_log_err: medErr === null ? null : round4(medErr),
    walkforward_within_2x: within2x === null ? null : round4(within2x),
    walkforward_valuation_n: logErrs.length,
  };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const table = categoryMultiples(snapshot, model);
  const odds = tokenOdds(snapshot, model);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it, in full.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol below the floor, by TVL.
  // A chosen protocol stays chosen; nothing here replaces a watchlist row.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, table, odds, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const verdict = farmVerdict(s.implied, s.growthPct);
    const cost = farmCost(s.p, s.age, s.growthPct);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      verdict,
      farm_gas_usd: cost.gas_usd,
      farm_minutes: cost.minutes,
      breakeven_usd: cost.breakeven_usd,
      model: {
        category_multiple: round4(s.multiple),
        category_sample: s.sample,
        growth_pct: round4(s.growthPct),
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        breadth_multiplier: round4(s.breadthMult),
        token_rate: round4(s.tokenRate),
        token_odds: round4(s.oddsMult),
        age_days: s.age,
      },
      farm_steps: farmSteps(s.p, s.age, s.growthPct).map(stepText),
    };
  });
}

/**
 * The costed verdict: Farm when the implied launch value is large and the protocol
 * is not shrinking fast, Marginal when the value is real but modest, Skip when the
 * value is too small for the gas and time the plan costs. The thresholds are stated
 * here and on the dashboard, so a reader can disagree with them on purpose.
 */
export function farmVerdict(impliedUsd: number, growthPct: number): FarmVerdict {
  if (impliedUsd >= 20_000_000 && growthPct >= -10) return 'Farm';
  if (impliedUsd >= 3_000_000) return 'Marginal';
  return 'Skip';
}

/** A step as one string: its action, then its cost and time, within 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/**
 * How long to hold, from the protocol's age and its seven-day move: younger protocols
 * get a longer window so the activity lands in more than one snapshot; a fast-growing
 * protocol gets a shorter one, because its window may close sooner; a sharply
 * shrinking one gets a longer one, to wait out the dip. Clamped to 30..75 days.
 */
export function holdDaysFor(age: number | null, growthPct: number): number {
  let hold: number;
  if (age === null) hold = 45;
  else if (age < 180) hold = 60;
  else if (age < 365) hold = 45;
  else hold = 30;
  if (growthPct >= 50) hold -= 10;
  if (growthPct <= -20) hold += 15;
  return Math.min(75, Math.max(30, hold));
}

/** The gas a step on a big position costs, in whole dollars. */
function gasFor(capital: number): number {
  return capital >= 150 ? 8 : 4;
}

/**
 * What the farm costs in gas and active minutes, and what airdrop must be worth to
 * cover it. Gas is the steps' own gas added up; time is priced at $15 an hour, stated
 * on the dashboard. The hold days are waiting, not working, so they are not priced.
 */
export function farmCost(p: SnapshotProtocol, age: number | null, growthPct: number): { gas_usd: number; minutes: number; breakeven_usd: number } {
  const capital = capitalFor(p);
  const gas = gasFor(capital);
  const hold = holdDaysFor(age, growthPct);
  const weeks = Math.ceil(hold / 7);
  const gasUsd = 3 + gas + Math.max(2, Math.round(gas / 2)) + 2 * weeks + 3;
  const minutes = 5 + 15 + 10 + 10 * weeks + 10 + 10;
  const breakeven = Math.round(gasUsd + (minutes / 60) * 15);
  return { gas_usd: gasUsd, minutes, breakeven_usd: breakeven };
}

/**
 * The category's two concrete actions: the main position and the second qualifying
 * action. Each names the protocol, the chain and the capital, in words a farmer can
 * follow, and falls back to a plain deposit for a category with no special shape.
 */
function actionsFor(p: SnapshotProtocol, capital: number, chain: string): { main: string; second: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const money = `$${capital}`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      main: `Supply ${money} of USDC to ${name} on ${chain} and keep the position open.`,
      second: `Borrow $20 of a stablecoin against the ${name} supply, then repay it the same week.`,
    };
  }
  if (c.includes('dex') || c.includes('leveraged farm')) {
    return {
      main: `Provide ${money} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`,
      second: `Stake the LP receipt in ${name}'s gauge or rewards contract and vote in its next round.`,
    };
  }
  if (c.includes('yield') || c.includes('vault') || c.includes('curator') || c.includes('allocator') || c.includes('risk')) {
    return {
      main: `Deposit ${money} of USDC into a ${name} vault on ${chain} and keep the shares.`,
      second: `Move a quarter of the position into a second vault of ${name} and compare the two.`,
    };
  }
  if (c.includes('bridge')) {
    return {
      main: `Bridge ${money} of USDC to ${chain} through ${name} and hold the bridged funds.`,
      second: `Use the bridged funds once inside ${name}'s app, then bridge a small amount back.`,
    };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return {
      main: `Stake ${money} of the chain's staking asset through ${name} and keep the receipt.`,
      second: `Restake the receipt token once, through ${name}'s restaking flow.`,
    };
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) {
    return {
      main: `Deposit ${money} of USDC as margin on ${name} and open one small hedge.`,
      second: `Close the ${name} hedge and open a fresh one the following week, keeping the margin in place.`,
    };
  }
  if (c.includes('prediction')) {
    return {
      main: `Fund ${money} and place one market position on ${name}.`,
      second: `Settle the first ${name} position and place a second one on a different market.`,
    };
  }
  if (c.includes('stable')) {
    return {
      main: `Mint or deposit ${money} of the stable asset through ${name} on ${chain}.`,
      second: `Move the stable asset into ${name}'s savings or yield module for a week.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      main: `Mint ${money} of ${name}'s yield-bearing asset on ${chain} and hold it.`,
      second: `Claim ${name}'s first yield payout and leave the principal in place.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      main: `Buy ${money} of cover from ${name} on ${chain} and keep the policy.`,
      second: `Renew or top up the ${name} cover once, before the first policy ends.`,
    };
  }
  if (c.includes('chain')) {
    return {
      main: `Move ${money} of USDC onto ${chain} through the chain's official bridge and use it in the chain's flagship app.`,
      second: `Use the ${name} funds a second time in a different app on ${chain} the same month.`,
    };
  }
  if (c.includes('payment')) {
    return {
      main: `Route ${money} of USDC through ${name} to pay a real invoice or a second wallet you own.`,
      second: `Set the same ${name} payment up a second time, as a recurring transfer.`,
    };
  }
  if (c.includes('governance')) {
    return {
      main: `Lock ${money} of the asset through ${name} to take voting power on ${chain}.`,
      second: `Vote on one live ${name} proposal and keep the lock through the vote.`,
    };
  }
  if (c.includes('cedefi')) {
    return {
      main: `Deposit ${money} of USDC into ${name}'s CeDeFi vault on ${chain} and keep the shares.`,
      second: `Check ${name}'s vault proof of reserves, then add a second smaller deposit.`,
    };
  }
  return {
    main: `Deposit ${money} of USDC into ${name} on ${chain} and keep the position open.`,
    second: `Make a second $25 deposit into the same ${name} position the following week.`,
  };
}

/** The weekly qualifying action, by category, so the plan keeps earning snapshots. */
function weeklyFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Each week, add $25 of USDC to the ${name} supply on ${chain} and check the borrow rate before you add.`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) {
    return `Each week, swap $25 through ${name}'s main pool on ${chain} and vote in its gauge round if one is open.`;
  }
  if (c.includes('yield') || c.includes('vault') || c.includes('curator') || c.includes('allocator') || c.includes('risk')) {
    return `Each week, claim the ${name} vault's yield on ${chain} and redeposit it instead of withdrawing.`;
  }
  if (c.includes('bridge')) {
    return `Each week, bridge $25 of USDC through ${name} to ${chain} and use it once before bridging any back.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Each week, check the ${name} staking rewards on ${chain} and restake what has accrued.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) {
    return `Each week, rebalance the small hedge on ${name} and keep the margin on ${chain} in place.`;
  }
  if (c.includes('prediction')) {
    return `Each week, place one small market position on ${name} and settle last week's before you place it.`;
  }
  if (c.includes('stable')) {
    return `Each week, move $25 of the stable asset through ${name} on ${chain} and leave it in its savings module.`;
  }
  if (c.includes('rwa')) {
    return `Each week, check the ${name} asset's yield payout on ${chain} and leave the principal untouched.`;
  }
  if (c.includes('insurance')) {
    return `Each week, check the ${name} cover on ${chain} is still active and top it up if it is close to ending.`;
  }
  if (c.includes('chain')) {
    return `Each week, use the funds on ${chain} in a second app, so the chain sees activity beyond the first deposit.`;
  }
  if (c.includes('payment')) {
    return `Each week, route one real $25 payment through ${name} instead of paying it another way.`;
  }
  if (c.includes('governance')) {
    return `Each week, read ${name}'s live proposals on ${chain} and vote when one touches the position.`;
  }
  if (c.includes('cedefi')) {
    return `Each week, check ${name}'s vault proof of reserves on ${chain} and add $25 when it checks out.`;
  }
  return `Each week, make one more qualifying action in ${name} on ${chain}: a $25 deposit, a swap, or a vote.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. Every
 * step is derived from the protocol's own record (category, chains, TVL, age, seven-day
 * change), never from a hand-written list of names: the wallet step names the chain
 * and the capital, the weekly step names the category's own action, the hold names the
 * protocol's age and its seven-day move, and the unwind splits that protocol's capital.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, growthPct: number): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const gas = gasFor(capital);
  const hold = holdDaysFor(age, growthPct);
  const action = actionsFor(p, capital, chain);
  const ageText = age === null ? 'an unknown age' : `${age} days old`;
  const growthText = growthPct > 0 ? `up ${growthPct.toFixed(1)}% in 7 days` : growthPct < 0 ? `down ${Math.abs(growthPct).toFixed(1)}% in 7 days` : 'flat over 7 days';
  const first = Math.ceil(capital * 0.6);
  const second = capital - first;
  const keep = Math.min(25, Math.max(10, Math.round(capital * 0.1)));
  return [
    {
      text: `Open a fresh wallet on ${chain} that holds only the $${capital} of USDC for ${p.name}, plus about $${gas} for gas, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action.main,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: action.second,
      cost: `about $${Math.max(2, Math.round(gas / 2))} of gas and $20 to $25 moved`,
      time: '10 minutes',
    },
    {
      text: weeklyFor(p, capital, chain),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days: ${p.name} is ${ageText} and ${growthText}, so a shorter hold would miss a snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page on ${chain} and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Unwind the ${p.name} position on ${chain} in two tranches a day apart — $${first} first, then $${second} — keep $${keep} in place until any snapshot is announced, and write every transaction in a farm log.`,
      cost: 'about $3 of gas to unwind',
      time: '10 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow, onWatchlist: boolean): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    token_rate: row.model.token_rate,
    token_odds: row.model.token_odds,
    verdict: row.verdict,
    farm_gas_usd: row.farm_gas_usd,
    farm_minutes: row.farm_minutes,
    breakeven_usd: row.breakeven_usd,
    on_watchlist: onWatchlist,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const table = categoryMultiples(snapshot, model);
  const odds = tokenOdds(snapshot, model);
  const validation = computeValidation(snapshot, model);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const multiples = [...table.byCategory.values()]
    .sort((a, b) => b.sample - a.sample || (a.category < b.category ? -1 : 1))
    .map((m) => ({ category: m.category, sample: m.sample, raw_median: m.raw_median, multiple: m.multiple, live: m.live, total: m.total, token_rate: m.token_rate, token_odds: m.token_odds }));
  const accounting: Accounting = {
    protocols_scanned: snapshot.protocols.length,
    pre_token_count: snapshot.protocols.filter((p) => isPreToken(p)).length,
    live_count: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    board_tvl_usd: board.reduce((n, r) => n + r.tvl_usd, 0),
    board_implied_usd: board.reduce((n, r) => n + r.implied_value_usd, 0),
    live_tvl_usd: snapshot.protocols.filter((p) => !isPreToken(p)).reduce((n, p) => n + p.tvl_usd, 0),
    live_mcap_usd: snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null).reduce((n, p) => n + (p.mcap_usd ?? 0), 0),
  };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: table.global,
    global_token_rate: odds.global,
    category_multiples: multiples,
    validation,
    accounting,
    protocols_scanned: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watchlist.has(r.slug))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
