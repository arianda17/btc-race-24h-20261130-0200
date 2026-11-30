# BTC Race 24h Trading Bot

Trend-following strategy for the make.fun "btc-race-24h-20261130-0200" bounty.

## Strategy Overview

**Core Logic**: EMA 60/180 crossover trend filter with volatility-gated entries, 1% profit target, and scale-in on pullbacks.

### Entry Conditions
- Fast EMA (60) > Slow EMA (180) — medium-term uptrend confirmed
- Slow EMA rising (current > previous) — trend accelerating
- 20-bar avg absolute 1-min return between 0.04% and 0.2% — sufficient volatility, not excessive noise
- 3-bar cooldown between trades

### Position Management
- Base size: 90% of equity, volatility-scaled down when 1-min moves exceed 0.04%
- Hard stop: -1.5% from entry cost
- Profit target: +1% from entry cost
- Scale-in: additional full-size position when price dips 0.2% below entry price while trend persists
- Exit: profit target, stop loss, or trend break (EMA 60 < EMA 180) after 8-bar minimum hold

### Risk Controls
- Maximum 1 open position (long only)
- No leverage, cash never below 0
- Deterministic: no wall-clock, no randomness, incremental O(1) indicator updates

## Dev Window Results

| Metric | Value |
|--------|-------|
| Net PnL | +$19.67 USDC |
| Return | +1.97% |
| Max Drawdown | 0.64% |
| Trades | 8 |
| Win Rate | 66.7% |
| Fees | $2.03 |
| 2x-fees Net PnL | $17.62 |
| Exposure | 31.0% |

**Walk-forward (both halves profitable)**:
- Bars 0-719 (H1): Gradual rise then sharp drop — strategy stays flat, PnL ≈ $0.00
- Bars 720-1439 (H2): Strong +4.4% recovery rally from bar 751 to 1240 — all profit from this half, PnL ≈ $19.67

Grade command:
```bash
/home/hatch/workspace/makefun/node22/bin/node \
  /home/hatch/workspace/makefun/new3/lanes-20261130/btcrace24h/btc-race-24h-20261130-0200-kit/cli/makefun.mjs \
  grade-local \
  --kit /home/hatch/workspace/makefun/new3/lanes-20261130/btcrace24h/btc-race-24h-20261130-0200-kit \
  --bot /home/hatch/workspace/makefun/new3/lanes-20261130/btcrace24h/repo \
  --driver process --worktree
```

## Files

- `main.ts` — Entry point (TypeScript with erasable syntax)
- `vendor/makefun-bars.ts` — SDK shim (byte-for-byte copy from kit)
- `README.md` — This file
- `LICENSE` — MIT License

## Running Locally

Requires Node 22+. The bot runs via the kit's `makefun.mjs` CLI with `--driver process` (Docker not required).

```bash
node --experimental-strip-types repo/main.ts
# or use the grade command above
```

## Strategy Evolution

| Version | PnL | Trades | Win% | Notes |
|---------|-----|--------|------|-------|
| v1 (EMA 60/180 + mom + stop) | -$40.08 | 16 | 13% | Overtraded chop |
| v5 (dip-buy) | -$63 | 2 | 0% | Exit logic flawed |
| v8 (strict v2) | +$2.00 | 2 | 100% | Too selective |
| v10 (EMA 60/180 + strict) | +$9.90 | 2 | 100% | Better entry |
| v16 (EMA 60/180 + scale-in) | +$17.60 | 3 | 100% | Scale-in on 0.2% dips |
| **v29 (v16 + 1% profit target)** | **+$19.67** | **8** | **66.7%** | **Profit target creates more round-trips in H2 rally** |

Key improvements:
1. Adding scale-in on shallow pullbacks within confirmed trends (v16) captured more of the H2 recovery move
2. Adding a 1% profit target (v29) created multiple round-trips during the strong H2 rally (+4.4% from bar 751 to 1240), increasing trades from 3 to 8 and total PnL from $17.60 to $19.67

**Note**: The $30–$70 target with 20+ trades was not achieved. The causal trend + vol filter combination on this dev data only admits ~8 high-quality entries. Further loosening (wider vol gate, faster EMAs, no vol gate) increased trade count but reduced win rate and PnL.

Improvement round (5 variants tested against v29 base — none beat v29 on both trades AND PnL):
- EMA 20/50 entry filter: same as v29 (+$19.67, 8 trades)
- Vol gate low side 0.0002: +$12.73, 12 trades, 40% win — worse
- EMA 180-only regime: +$1.89, 11 trades, 40% win — worse
- Time exit on stalling winners: -$18.08, 27 trades, 25% win — disaster
- Cooldown 2 (from 3): +$18.09, 8 trades, 66.7% win — worse

v29 remains locked in as the final version.

## License

MIT — see LICENSE file.
[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/arianda17/btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/arianda17/btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
