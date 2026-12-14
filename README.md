[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/penningtonfdangelog-design/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/penningtonfdangelog-design/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — expected value = launch value × token odds

A radar for protocols that record no token yet: it ranks all 198 of them by
expected launch value and shows how to farm each one. Built for
[make.fun's "Build the best token launch radar" bounty](https://make.fun/bounty/token-radar-01)
(deadline 2026-12-14 18:00 CST, $1,325 USDC). Model version **radar-4**.

## What it is

`main.ts` (Node 22, standard library only) reads the sealed DefiLlama snapshot
at `/input/snapshot.json`, fits two models on it in the program itself, and
writes to `/output`:

- `board.json` — 198 ranked rows: every rankable pre-token protocol (the 40
  watchlist slugs plus 158 others, above and below the $50M floor). All 758
  snapshot protocols are accounted for: 198 ranked + 416 already trading +
  144 set aside (wrapped / bridged / staked / CEX / versioned / exchange
  products of a token that already trades). Each row carries its launch
  value, token-odds probability, expected value, an 80% held-out range, a
  costed Farm / Marginal / Skip verdict, and an 8-step farm plan with costs
  and times.
- `data.js` + `dashboard/` — a static, offline dashboard: evidence strip with
  the held-out numbers on the cover, the 758 accounting lanes, a
  sortable/filterable board, a receipt-style detail view per protocol, the
  method with fitted coefficients, self-checks recomputed in the browser, and
  a browser refit of both models that must match the program's coefficients.
- `screenshots/` — the board, a protocol detail view, and a filtered view
  (Farm verdicts sorted by token odds).
- `dossier.json` — built with `vendor/makefun-board.ts`, byte for byte as the
  scorer rebuilds it.

## The model (radar-4)

No protocol name is ever special-cased. Both models are fitted by the program
on the snapshot it scores; nothing is hand-set.

- **Launch value** = `10^(7.125 + 0.390·(log10 TVL − 8) + 0.193·clamp(7d, −50%, +150%))`
  — Huber regression (δ=0.5 dex) on the 92 eligible live-token protocols that
  carry a market cap. A size curve, not TVL × a multiple: the exponent 0.39
  means 100× the TVL is worth far less than 100× the launch. Category
  residual offsets were tested and rejected — they worsened both held-out
  checks.
- **Token odds** = logistic over [peer rate, log age, log TVL, log chains,
  7-day change, listed_at missing], ridge-fitted on the 442 eligible
  protocols. Peer rate is the category's token share shrunk toward the global
  rate with a prior of 5. A missing `listed_at` is its own feature: legacy
  protocols DefiLlama never dated record a token far more often.
- **Expected value** = launch value × token odds. Rank is by expected value.

**Held-out checks, computed by the program from the same snapshot** — token
odds: 10-fold AUC 0.757, Brier 0.198 vs 0.247 for predicting the base rate
(n=442). Launch value: walk-forward (train listed before 2025-01-06, test
newer) median miss ×2.06, 45% within ×2 (n=29); pooled 10-fold median miss
×3.47 (n=92). The 80% range on each row is ÷/× the 80th-percentile 10-fold
miss factor. Launch values are genuinely hard to pin down; the dashboard
shows the range instead of pretending otherwise.

**Verdict** — Farm: expected value ≥ $10M, token odds ≥ 35%, 7-day change
≥ −15%. Marginal: expected value ≥ $2M. Skip: the rest. On this snapshot:
16 Farm, 125 Marginal, 57 Skip. Break-even is the plan's gas plus active
time priced at $15/hour, also stated in basis points of expected value.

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

- `main.ts` — entrypoint: read, fit, score, validate, write outputs, build dossier.
- `lib/model.ts` — snapshot parser, radar-4 fitting (Huber + logistic),
  held-out validation, farm plans.
- `vendor/makefun-board.ts` — make.fun's dossier library (vendored as instructed).
- `dashboard/` — `index.html`, `app.css`, `app.js` (no network, no framework;
  refits both models in the browser and self-checks against the board).
- `screenshots/` — `1-board.jpg`, `2-detail.jpg`, `3-filtered.jpg`.
- `LICENSE` — MIT.

## License

MIT. See `LICENSE`.
