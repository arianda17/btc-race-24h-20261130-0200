import { BPS, runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

// v29: EMA 60/180 trend filter + 1% profit target (best result: +$19.67, 8 trades, 67% win, 0.64% DD)

const TREND_FAST = 60;
const TREND_SLOW = 180;
const PULLBACK_EMA = 20;
const STOP_BPS = 150;
const TARGET_BPS = 100; // take profit at +1%
const VOL_WINDOW = 20;
const VOL_MIN = 0.0004;
const VOL_MAX = 0.002;
const COOLDOWN = 3;
const MIN_HOLD = 8;
const SIZE_BASE = 9000; // 90%
const MAX_SLIPPAGE_BPS = 150;
const SCALEIN_DIP_BPS = 20; // add when price dips 0.2% below entry EMA

interface St {
  tf: number | null;
  ts: number | null;
  pb: number | null;
  tfW: number[];
  tsW: number[];
  pbW: number[];
  tsPrev: number | null;
  cd: number;
  held: number;
  prev: number | null;
  rets: number[];
  hist: number[];
  entryPx: number | null;
}

const st = new Map<string, St>();

function step(s: St, span: number, c: number, which: 'f' | 's' | 'p') {
  if (which === 'f') {
    if (s.tf !== null) s.tf += (2 / (span + 1)) * (c - s.tf);
    else { s.tfW.push(c); if (s.tfW.length === span) s.tf = s.tfW.reduce((a, x) => a + x, 0) / span; }
  } else if (which === 's') {
    if (s.ts !== null) { s.tsPrev = s.ts; s.ts += (2 / (span + 1)) * (c - s.ts); }
    else { s.tsW.push(c); if (s.tsW.length === span) s.ts = s.tsW.reduce((a, x) => a + x, 0) / span; }
  } else {
    if (s.pb !== null) s.pb += (2 / (span + 1)) * (c - s.pb);
    else { s.pbW.push(c); if (s.pbW.length === span) s.pb = s.pbW.reduce((a, x) => a + x, 0) / span; }
  }
}

await runBars({
  onBatch(state, batch) {
    const orders: (SellInput | BuyInput)[] = [];
    const { caps, fees } = state.hello;

    for (const bar of batch.bars) {
      const sym = bar.symbol;
      const c = Number(bar.c);

      let s = st.get(sym);
      if (!s) {
        s = { tf: null, ts: null, pb: null, tfW: [], tsW: [], pbW: [], tsPrev: null, cd: 0, held: 0, prev: null, rets: [], hist: [], entryPx: null };
        st.set(sym, s);
      }
      s.hist.push(c);
      step(s, TREND_FAST, c, 'f');
      step(s, TREND_SLOW, c, 's');
      step(s, PULLBACK_EMA, c, 'p');

      if (s.prev !== null && s.prev > 0) {
        s.rets.push(Math.abs((c - s.prev) / s.prev));
        if (s.rets.length > VOL_WINDOW) s.rets.shift();
      }
      s.prev = c;
      if (s.cd > 0) s.cd--;

      const held = state.positions.get(sym);
      const trendUp = s.tf !== null && s.ts !== null && s.tf > s.ts;
      const slowRising = s.ts !== null && s.tsPrev !== null && s.ts > s.tsPrev;

      if (held !== undefined) {
        s.held++;
        const val = state.value(sym, held.qty);
        const cost = Number(held.cost);
        const pct = (Number(val) - cost) / cost;
        const stopHit = pct <= -STOP_BPS / 10000;
        const targetHit = pct >= TARGET_BPS / 10000;
        const trendBroken = !trendUp;
        const minHoldMet = s.held >= MIN_HOLD;

        // Scale-in: trend still up, price dipped below entry EMA
        if (trendUp && slowRising && s.entryPx !== null &&
            c < s.entryPx * (1 - SCALEIN_DIP_BPS / 10000) &&
            s.cd === 0 && orders.length < caps.max_orders_per_bar) {
          const byWeight = (BigInt(SIZE_BASE) * state.equity) / BPS;
          let slice = byWeight;
          if (state.cash < slice) slice = state.cash;
          if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) {
            // can't scale in, fall through to exit check
          } else {
            orders.push({ side: 'buy', symbol: sym, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
            s.entryPx = c;
            continue;
          }
        }

        if ((stopHit || targetHit || (trendBroken && minHoldMet)) && orders.length < caps.max_orders_per_bar) {
          orders.push({ side: 'sell', symbol: sym, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
          s.cd = COOLDOWN;
          s.held = 0;
          s.entryPx = null;
        }
      } else {
        s.held = 0;
        s.entryPx = null;
        if (s.cd > 0) continue;
        if (!trendUp || !slowRising) continue;

        if (s.rets.length < VOL_WINDOW) continue;
        const avgAbs = s.rets.reduce((a, b) => a + b, 0) / s.rets.length;
        if (avgAbs < VOL_MIN || avgAbs > VOL_MAX) continue;

        let sizePct = SIZE_BASE;
        if (avgAbs > 0) {
          sizePct = Math.floor(SIZE_BASE * (VOL_MIN / avgAbs));
          if (sizePct > SIZE_BASE) sizePct = SIZE_BASE;
          if (sizePct < 3000) sizePct = 3000;
        }

        const byWeight = (BigInt(sizePct) * state.equity) / BPS;
        let slice = byWeight;
        if (state.cash < slice) slice = state.cash;
        if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) continue;
        if (orders.length >= caps.max_orders_per_bar) continue;

        orders.push({ side: 'buy', symbol: sym, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
        s.entryPx = c;
      }
    }

    return orders;
  },
});