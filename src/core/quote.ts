/** Price impact from real swap quotes. The quoter contract does the concentrated-liquidity math. */
export interface Fill {
  usd: number;
  tokens: number;
}

/**
 * How much worse the average price of `trade` is than a tiny `probe` trade, in percent.
 * Both pay the same pool fee, so the fee is not part of the impact.
 */
export function priceImpactPct(
  probe: Fill,
  trade: Fill,
  side: 'buy' | 'sell' = 'buy',
): number | null {
  if (
    ![probe.usd, probe.tokens, trade.usd, trade.tokens].every((n) => Number.isFinite(n) && n > 0)
  ) {
    return null;
  }
  // Worse means paying more per token on a buy, and receiving less per token on a sale.
  const ratio = trade.usd / trade.tokens / (probe.usd / probe.tokens);
  return Math.max(0, (side === 'buy' ? ratio - 1 : 1 - ratio) * 100);
}

export interface PoolOut {
  fee: number;
  out: bigint;
}

export function bestQuote(quotes: Array<PoolOut | null>): PoolOut | null {
  let best: PoolOut | null = null;
  for (const q of quotes) {
    if (q && q.out > 0n && (!best || q.out > best.out)) {
      best = q;
    }
  }
  return best;
}

/** Largest whole-dollar size whose impact stays within `limitPct`. Bisection over a rising curve. */
export async function maxFairUsd(
  impact: (usd: number) => Promise<number | null>,
  limitPct: number,
  maxUsd = 10_000_000,
  steps = 14,
): Promise<number> {
  let lo = 0;
  let hi = maxUsd;
  for (let i = 0; i < steps; i++) {
    // Geometric midpoint: sizes span many orders of magnitude.
    const mid = lo === 0 ? hi / 10 : Math.sqrt(lo * hi);
    if (mid < 1) {
      break;
    }
    const pct = await impact(mid);
    if (pct !== null && pct <= limitPct) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.floor(lo);
}
