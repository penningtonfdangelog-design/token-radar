// Token radar model (radar-4): one sealed DefiLlama snapshot in, one ranked board out.
//
// radar-4 replaces radar-3's hand-set multipliers with two models fitted by the
// program itself on the snapshot it scores, and ranks every rankable pre-token
// protocol (198 on this snapshot: the 40 watchlist slugs plus 158 others, above
// and below the $50M floor alike; radar-3 silently dropped the 20 above-floor
// non-watchlist protocols). Every one of the 758 protocols is accounted for in
// three lanes: 198 ranked, 416 already trading, 144 set aside as wrapped /
// bridged / staked / CEX / versioned / exchange products of a token that trades.
//
//   launch value = 10^(a + b*(log10 TVL - 8) + c*clamp(change_7d,-50,150)/100)
//     Huber regression (delta 0.5 dex) on the eligible live-token protocols
//     that carry a market cap. A size curve, not TVL x a category multiple:
//     b < 1, so a protocol 100x larger is worth far less than 100x more.
//     Category residual offsets were tested and rejected: they made both the
//     walk-forward and the 10-fold median miss worse.
//   token odds = logistic(peer rate, log age, log TVL, log chains, change_7d,
//     listed_at missing), ridge-penalised, fitted on the eligible protocols.
//     Peer rate is the category's token share shrunk toward the global rate
//     with a prior of 5. A missing listed_at is its own feature: legacy
//     protocols DefiLlama never dated record a token far more often.
//   implied value = launch value x token odds
//
// Both models are checked held-out inside the program: 10-fold (deterministic,
// by slug order) AUC/Brier for the odds, and for the value a walk-forward split
// (train listed before 2025-01-06, test newer) plus a pooled 10-fold median
// miss factor. The numbers ship in the dashboard data and on the cover; the
// dashboard also refits both models in the browser from the training points
// and checks its coefficients against the program's, so the page, the board
// and the model cannot quietly disagree.
//
// A protocol that records no token is described as exactly that: the snapshot
// is not proof it has none. Live-token protocols are kept apart and shown with
// the market's own values, never mixed into the ranked board.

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
export const MODEL_VERSION = 'radar-4';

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
    launch_value_usd: number;
    token_odds_prob: number;
    peer_rate: number;
    range_low_usd: number;
    range_high_usd: number;
    required_bps: number;
    capital_usd: number;
    hold_days: number;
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
  launch_value_usd: number;
  token_odds_prob: number;
  peer_rate: number;
  range_low_usd: number;
  range_high_usd: number;
  required_bps: number;
  capital_usd: number;
  hold_days: number;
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
  odds_auc_10fold: number;
  odds_brier_10fold: number;
  odds_brier_baseline: number;
  odds_n: number;
  value_walkforward_median_x: number;
  value_walkforward_within_2x: number;
  value_walkforward_n: number;
  value_10fold_median_x: number;
  value_10fold_within_2x: number;
  value_n: number;
  range_factor_80: number;
}

/** Accounting totals a reader can recompute from the snapshot and the board. */
export interface Accounting {
  protocols_scanned: number;
  ranked: number;
  already_trading: number;
  set_aside: number;
  watchlist_size: number;
  board_tvl_usd: number;
  board_implied_usd: number;
  verdict_counts: { Farm: number; Marginal: number; Skip: number };
}

/** Everything the dashboard renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  value_coef: number[];
  odds_coef: number[];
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
  /** Training points so the dashboard can refit both models in the browser. */
  train_value: number[][];
  train_odds: number[][];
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
 * Whether a protocol is a product of a token that already trades — wrapped,
 * bridged, staked, a CEX, a versioned pool or an exchange's own product. These
 * are set aside: never ranked, and never used to train either model.
 */
export function isExcludedProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  if (VERSIONED.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  if (EXCHANGE_PREFIX.test(p.name)) return true;
  return false;
}

/** Whether a protocol is one the board may rank: pre-token and not set aside. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isExcludedProduct(p);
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

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, radar4: Radar4 = fitRadar4(snapshot)): BoardRow[] {
  // Every rankable pre-token protocol, above and below the floor alike. The
  // watchlist is a subset of this set, so coverage holds by construction.
  const chosen = snapshot.protocols.filter(isRankable);
  const range = radar4.validation.range_factor_80;
  const scored = chosen.map((p) => ({ p, ...radar4.predict(p), age: ageDays(snapshot.as_of, p.listed_at) }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const growthPct = finite(s.p.change_7d, 0);
    const verdict = farmVerdict(s.implied, s.odds, growthPct);
    const cost = farmCost(s.p, s.age, growthPct);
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
        launch_value_usd: Math.round(s.launch),
        token_odds_prob: round4(s.odds),
        peer_rate: round4(s.peer),
        range_low_usd: Math.max(1, Math.round(s.implied / range)),
        range_high_usd: Math.round(s.implied * range),
        required_bps: round4((cost.breakeven_usd / s.implied) * 10_000),
        capital_usd: capitalFor(s.p),
        hold_days: holdDaysFor(s.age, growthPct),
        age_days: s.age,
      },
      farm_steps: farmSteps(s.p, s.age, growthPct).map(stepText),
    };
  });
}

/**
 * The costed verdict. Farm: expected value at least $10M, token odds at least
 * 35%, and not shrinking faster than 15% in a week. Marginal: at least $2M of
 * expected value. Skip: the rest — the plan's gas and time are not worth it.
 * Thresholds are stated here and on the dashboard so a reader can disagree.
 */
export function farmVerdict(impliedUsd: number, oddsProb: number, growthPct: number): FarmVerdict {
  if (impliedUsd >= 10_000_000 && oddsProb >= 0.35 && growthPct >= -15) return 'Farm';
  if (impliedUsd >= 2_000_000) return 'Marginal';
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
  const minutes = 5 + 15 + 10 + 10 * weeks + 10 + 10 + 10;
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
      text: `Exit check at day ${hold}: if ${p.name}'s TVL has fallen more than 30% from entry or its app stops publishing points, unwind early; otherwise extend one more snapshot cycle.`,
      cost: 'no fee to check the numbers',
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
    launch_value_usd: row.model.launch_value_usd,
    token_odds_prob: row.model.token_odds_prob,
    peer_rate: row.model.peer_rate,
    range_low_usd: row.model.range_low_usd,
    range_high_usd: row.model.range_high_usd,
    required_bps: row.model.required_bps,
    capital_usd: row.model.capital_usd,
    hold_days: row.model.hold_days,
    verdict: row.verdict,
    farm_gas_usd: row.farm_gas_usd,
    farm_minutes: row.farm_minutes,
    breakeven_usd: row.breakeven_usd,
    on_watchlist: onWatchlist,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const radar4 = fitRadar4(snapshot);
  const board = buildBoard(snapshot, radar4);
  const table = categoryMultiples(snapshot);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const multiples = [...table.byCategory.values()]
    .sort((a, b) => b.sample - a.sample || (a.category < b.category ? -1 : 1))
    .map((m) => ({ category: m.category, sample: m.sample, raw_median: m.raw_median, multiple: m.multiple, live: m.live, total: m.total, token_rate: m.token_rate, token_odds: m.token_odds }));
  const verdictCounts = { Farm: 0, Marginal: 0, Skip: 0 };
  for (const r of board) verdictCounts[r.verdict] += 1;
  const accounting: Accounting = {
    protocols_scanned: snapshot.protocols.length,
    ranked: board.length,
    already_trading: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    set_aside: snapshot.protocols.filter((p) => isPreToken(p) && isExcludedProduct(p)).length,
    watchlist_size: snapshot.watchlist.length,
    board_tvl_usd: board.reduce((n, r) => n + r.tvl_usd, 0),
    board_implied_usd: board.reduce((n, r) => n + r.implied_value_usd, 0),
    verdict_counts: verdictCounts,
  };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    value_coef: radar4.valueCoef,
    odds_coef: radar4.oddsCoef,
    category_multiples: multiples,
    validation: radar4.validation,
    accounting,
    protocols_scanned: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watchlist.has(r.slug))),
    live,
    train_value: radar4.trainValue,
    train_odds: radar4.trainOdds,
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

// ---------------------------------------------------------------------------
// radar-4: fitted size curve x fitted token odds
// ---------------------------------------------------------------------------

/** Solve A x = b by Gauss-Jordan with partial pivoting (small dense systems). */
function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r]![i]!) > Math.abs(M[piv]![i]!)) piv = r;
    const tmp = M[i]!; M[i] = M[piv]!; M[piv] = tmp;
    const d = M[i]![i]!;
    for (let j = i; j <= n; j++) M[i]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = M[r]![i]!;
      for (let j = i; j <= n; j++) M[r]![j]! -= f * M[i]![j]!;
    }
  }
  return M.map((row) => row[n]!);
}

/** Weighted ridge regression; the intercept is never penalised. */
function ridge(X: number[][], y: number[], wts: number[], lambda: number): number[] {
  const n = X[0]!.length;
  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  for (let k = 0; k < X.length; k++) {
    for (let i = 0; i < n; i++) {
      b[i]! += wts[k]! * X[k]![i]! * y[k]!;
      for (let j = 0; j < n; j++) A[i]![j]! += wts[k]! * X[k]![i]! * X[k]![j]!;
    }
  }
  for (let i = 1; i < n; i++) A[i]![i]! += lambda;
  return solveLinear(A, b);
}

/** Huber regression by IRLS: residuals past `delta` dex are down-weighted. */
export function fitHuber(X: number[][], y: number[], delta = 0.5, lambda = 0.5): number[] {
  let w = ridge(X, y, X.map(() => 1), lambda);
  for (let iter = 0; iter < 60; iter++) {
    const wts = X.map((xi, k) => {
      const r = Math.abs(y[k]! - xi.reduce((s, v, i) => s + v * w[i]!, 0));
      return r < delta ? 1 : delta / Math.max(r, 1e-9);
    });
    const next = ridge(X, y, wts, lambda);
    const move = Math.max(...next.map((v, i) => Math.abs(v - w[i]!)));
    w = next;
    if (move < 1e-12) break;
  }
  return w;
}

/** Ridge logistic regression by Newton steps; intercept unpenalised. */
export function fitLogistic(X: number[][], y: number[], lambda = 2): number[] {
  const n = X[0]!.length;
  let w = new Array<number>(n).fill(0);
  for (let iter = 0; iter < 100; iter++) {
    const g = new Array<number>(n).fill(0);
    const H: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let k = 0; k < X.length; k++) {
      const z = X[k]!.reduce((s, v, i) => s + v * w[i]!, 0);
      const pr = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      for (let i = 0; i < n; i++) {
        g[i]! += (X[k]![i]! * (y[k]! - pr)) / X.length;
        for (let j = 0; j < n; j++) H[i]![j]! += (X[k]![i]! * X[k]![j]! * pr * (1 - pr)) / X.length;
      }
    }
    for (let i = 1; i < n; i++) { g[i]! -= (lambda * w[i]!) / X.length; H[i]![i]! += lambda / X.length; }
    const step = solveLinear(H, g);
    w = w.map((v, i) => v + step[i]!);
    if (Math.max(...step.map(Math.abs)) < 1e-10) break;
  }
  return w;
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
const dot = (w: number[], x: number[]): number => x.reduce((s, v, i) => s + v * w[i]!, 0);
const clampChg = (p: SnapshotProtocol): number =>
  Math.max(-0.5, Math.min(1.5, finite(p.change_7d, 0) / 100));

/** Value features: [1, log10 TVL - 8, clamped 7-day change]. */
export function valueFeatures(p: SnapshotProtocol): number[] {
  return [1, Math.log10(Math.max(p.tvl_usd, 1)) - 8, clampChg(p)];
}

/** Peer rate: the category's token share in `train`, shrunk to the global rate. */
export function peerRateOf(train: SnapshotProtocol[]): (p: SnapshotProtocol) => number {
  const byCat = new Map<string, { live: number; total: number }>();
  let liveAll = 0;
  for (const p of train) {
    const key = p.category ?? 'Uncategorised';
    const c = byCat.get(key) ?? { live: 0, total: 0 };
    c.total += 1;
    if (!isPreToken(p)) { c.live += 1; liveAll += 1; }
    byCat.set(key, c);
  }
  const global = train.length > 0 ? liveAll / train.length : 0.5;
  return (p) => {
    const c = byCat.get(p.category ?? 'Uncategorised');
    if (c === undefined) return global;
    return (c.live + global * 5) / (c.total + 5);
  };
}

/** Odds features: peer, log age, log TVL, log chains, change, listed_at missing. */
export function oddsFeatures(p: SnapshotProtocol, asOf: string, peer: number): number[] {
  const age = ageDays(asOf, p.listed_at);
  return [
    1,
    peer * 2 - 1,
    Math.log1p(age ?? 365) - 6,
    Math.log10(Math.max(p.tvl_usd, 1)) - 8,
    Math.log1p(p.chains.length) - 1,
    clampChg(p),
    age === null ? 1 : 0,
  ];
}

/** Rank AUC with tie handling. */
function auc(scores: number[], y: number[]): number {
  const pairs = scores.map((s, i) => [s, y[i]!] as const).sort((a, b) => a[0] - b[0]);
  const ranks = new Array<number>(pairs.length).fill(0);
  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j < pairs.length && pairs[j]![0] === pairs[i]![0]) j++;
    for (let k = i; k < j; k++) ranks[k] = (i + 1 + j) / 2;
    i = j;
  }
  const pos = y.reduce((s, v) => s + v, 0);
  const neg = y.length - pos;
  let sum = 0;
  pairs.forEach(([, yy], k) => { if (yy === 1) sum += ranks[k]!; });
  return (sum - (pos * (pos + 1)) / 2) / (pos * neg);
}

export interface Radar4 {
  valueCoef: number[];
  oddsCoef: number[];
  validation: Validation;
  trainValue: number[][];
  trainOdds: number[][];
  predict: (p: SnapshotProtocol) => { launch: number; odds: number; peer: number; implied: number };
}

/**
 * Fit both models on the snapshot and check them held-out. Training sets are
 * the eligible protocols only (never a set-aside product): value on those that
 * already trade with a market cap, odds on all of them. Folds are deterministic
 * (slug order, every 10th), so two runs write the same bytes.
 */
export function fitRadar4(snapshot: Snapshot): Radar4 {
  const eligible = snapshot.protocols.filter((p) => !isExcludedProduct(p));
  const valueTrain = eligible.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0);
  const peerFull = peerRateOf(eligible);
  const valueCoef = fitHuber(
    valueTrain.map(valueFeatures),
    valueTrain.map((p) => Math.log10(p.mcap_usd!)),
  );
  const oddsCoef = fitLogistic(
    eligible.map((p) => oddsFeatures(p, snapshot.as_of, peerFull(p))),
    eligible.map((p) => (isPreToken(p) ? 0 : 1)),
  );

  // Odds: pooled 10-fold, peer rates recomputed inside each training fold.
  const bySlug = [...eligible].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const foldOf = new Map(bySlug.map((p, i) => [p.slug, i % 10]));
  const oScores: number[] = [];
  const oY: number[] = [];
  for (let k = 0; k < 10; k++) {
    const train = eligible.filter((p) => foldOf.get(p.slug) !== k);
    const test = eligible.filter((p) => foldOf.get(p.slug) === k);
    const peer = peerRateOf(train);
    const w = fitLogistic(
      train.map((p) => oddsFeatures(p, snapshot.as_of, peer(p))),
      train.map((p) => (isPreToken(p) ? 0 : 1)),
    );
    for (const p of test) {
      oScores.push(sigmoid(dot(w, oddsFeatures(p, snapshot.as_of, peer(p)))));
      oY.push(isPreToken(p) ? 0 : 1);
    }
  }
  const baseRate = oY.reduce((s, v) => s + v, 0) / oY.length;
  const oddsBrier = oScores.reduce((s, v, i) => s + (v - oY[i]!) ** 2, 0) / oY.length;
  const oddsBase = oY.reduce((s, v) => s + (baseRate - v) ** 2, 0) / oY.length;

  // Value: walk-forward by listed_at, plus pooled 10-fold.
  const wfTrain = valueTrain.filter((p) => p.listed_at !== null && p.listed_at < '2025-01-06');
  const wfTest = valueTrain.filter((p) => p.listed_at !== null && p.listed_at >= '2025-01-06');
  const wfCoef = fitHuber(wfTrain.map(valueFeatures), wfTrain.map((p) => Math.log10(p.mcap_usd!)));
  const wfErrs = wfTest.map((p) => Math.abs(dot(wfCoef, valueFeatures(p)) - Math.log10(p.mcap_usd!)));
  const vBySlug = [...valueTrain].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const vFold = new Map(vBySlug.map((p, i) => [p.slug, i % 10]));
  const vErrs: number[] = [];
  for (let k = 0; k < 10; k++) {
    const train = valueTrain.filter((p) => vFold.get(p.slug) !== k);
    const test = valueTrain.filter((p) => vFold.get(p.slug) === k);
    const w = fitHuber(train.map(valueFeatures), train.map((p) => Math.log10(p.mcap_usd!)));
    for (const p of test) vErrs.push(Math.abs(dot(w, valueFeatures(p)) - Math.log10(p.mcap_usd!)));
  }
  const medX = (errs: number[]): number => {
    const s = [...errs].sort((a, b) => a - b);
    return 10 ** median(s);
  };
  const within2 = (errs: number[]): number =>
    errs.filter((e) => e <= Math.log10(2)).length / Math.max(errs.length, 1);
  const sortedErrs = [...vErrs].sort((a, b) => a - b);
  const rangeFactor = 10 ** sortedErrs[Math.min(sortedErrs.length - 1, Math.floor(sortedErrs.length * 0.8))]!;

  const validation: Validation = {
    odds_auc_10fold: round4(auc(oScores, oY)),
    odds_brier_10fold: round4(oddsBrier),
    odds_brier_baseline: round4(oddsBase),
    odds_n: eligible.length,
    value_walkforward_median_x: round4(medX(wfErrs)),
    value_walkforward_within_2x: round4(within2(wfErrs)),
    value_walkforward_n: wfTest.length,
    value_10fold_median_x: round4(medX(vErrs)),
    value_10fold_within_2x: round4(within2(vErrs)),
    value_n: valueTrain.length,
    range_factor_80: round4(rangeFactor),
  };

  return {
    valueCoef: valueCoef.map(round4),
    oddsCoef: oddsCoef.map(round4),
    validation,
    trainValue: valueTrain.map((p) => [...valueFeatures(p).slice(1), Math.log10(p.mcap_usd!)]),
    trainOdds: eligible.map((p) => [
      ...oddsFeatures(p, snapshot.as_of, peerFull(p)).slice(1),
      isPreToken(p) ? 0 : 1,
    ]),
    predict: (p) => {
      const peer = peerFull(p);
      const launch = 10 ** dot(valueCoef, valueFeatures(p));
      const odds = sigmoid(dot(oddsCoef, oddsFeatures(p, snapshot.as_of, peer)));
      return { launch, odds, peer, implied: Math.max(1, Math.round(launch * odds)) };
    },
  };
}
