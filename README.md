[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/penningtonfdangelog-design/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/penningtonfdangelog-design/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — Build the best token launch radar

A radar for protocols that record no token yet: it ranks them by what a launch
would be worth, and shows how to farm each one. Built for [make.fun's "Build the best token launch radar" bounty](https://make.fun/bounty/token-radar-01)
(deadline 2026-12-14 18:00 CST, $1,325 USDC).

## What it is

`main.ts` (Node 22, standard library only) reads the sealed DefiLlama snapshot
at `/input/snapshot.json`, scores every pre-token protocol with the **radar-3**
model, and writes to `/output`:

- `board.json` — 178 ranked rows: all 40 watchlist protocols plus all 138 other
  rankable pre-token protocols below the $50M floor. Rankable excludes the
  products the watchlist rule itself excludes (Bridge, Canonical Bridge, Liquid
  Staking, Liquid Restaking, Restaked BTC, CEX, versioned pools, wrapped/staked
  names, exchange prefixes). Each row carries its implied value, a token-odds
  factor, a costed Farm / Marginal / Skip verdict, and a 7-step farm plan with
  costs and times — every step written for that protocol, not templated.
- `data.js` + `dashboard/` — a static, offline dashboard: sortable/filterable
  board, a detail view for every protocol (model breakdown + farm plan), a
  separate view of the protocols that already trade, the model's method, and an
  integrity strip whose totals are summed from the snapshot and the board.
- `screenshots/` — the board, a protocol detail view, and a filtered view.
- `dossier.json` — built with `vendor/makefun-board.ts`, byte for byte as the
  scorer rebuilds it.

## The model (radar-3)

No protocol name is ever special-cased. The implied value follows only from the
snapshot's own figures:

- **Category multiple**: the median market-cap/TVL of the category's live-token
  protocols, winsorised to [0.01, 1.0], shrunk toward the global median with a
  prior weight of 5, clamped to [0.05, 0.60]. Categories with no live sample use
  the global median (0.169 on this snapshot).
- **Token odds**: 0.75 + 0.50 × (live in category + 1) / (all in category + 2).
  A category whose peers mostly trade scores up to 1.25×; one whose peers
  mostly do not scores down to 0.75×.
- **base** = TVL × multiple(category)
- **growth** = 1 + clamp(7-day change, −50%, +150%) × 0.80
- **maturity** = 0.55 + min(age, 1095 days) / 1095 × 0.55 (age unknown: 365 days)
- **breadth** = 1 + min(chains − 1, 6) × 0.02
- **implied value** = max(1, round(base × growth × maturity × breadth × token odds))

**Verdict** — Farm: implied value ≥ $20M and 7-day change ≥ −10%. Marginal:
implied value ≥ $3M. Skip: below $3M. Break-even is the plan's gas plus active
time priced at $15/hour. On this snapshot: 16 Farm, 78 Marginal, 84 Skip.

**Held-out checks, computed by the program from the same snapshot** —
leave-one-out Brier 0.230 for predicting “records a token” from the category
rate (n = 758; predicting the global rate for everyone scores 0.248).
Walk-forward (trained on protocols listed before 2025-01-06, tested on the
newer 323): Brier 0.319; median absolute log error of the implied value against
market cap 1.540, within 2× for 26% (n = 31). The walk-forward numbers are
weaker because newer protocols are mostly pre-token and the valuation sample is
small — they are reported as a rough check, not a precise forecast.

“Records no token” means the snapshot records none for the protocol — it is
not proof the protocol has none. An implied value is the model's claim about
what a launch would be worth if the protocol's record stayed as it is; it is
not a prediction that a token launches, or when. This is not financial advice.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Node 22.18 or later. The program is deterministic: same snapshot in, same
bytes out, every run. It reads only the snapshot and writes only `/output`.

## Layout

- `main.ts` — entrypoint: read, score, validate, write outputs, build dossier.
- `lib/model.ts` — the snapshot parser, the radar-3 model, the farm plans.
- `vendor/makefun-board.ts` — make.fun's dossier library (vendored as instructed).
- `dashboard/` — `index.html`, `app.css`, `app.js` (no network, no framework).
- `screenshots/` — `1-board.jpg`, `2-detail.jpg`, `3-filtered.jpg`.
- `LICENSE` — MIT.

## License

MIT. See `LICENSE`.
