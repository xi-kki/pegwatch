import type { Session } from './depth';
import validVerdict from './generated/verdict-check.js';
import { bandsFor, POLICY, type Policy } from './policy';

export type Level = 'fair' | 'slight' | 'far' | 'unknown';
export type Direction = 'premium' | 'discount' | 'none';

export interface Verdict {
  level: Level;
  gapPct: number | null;
  direction: Direction;
  headline: string;
  detail: string;
  /** Set when gapPct was measured against another source, not Robinhood's quote. */
  gapAgainst?: 'chainlink';
  /** True when gapPct is only the smallest possible gap, because the reference quote is wide. */
  gapIsMinimum?: boolean;
  /** Which rule set produced this verdict. */
  policyVersion: string;
}

/** US regular session, Mon-Fri 09:30-16:00 New York time. Holidays are not modelled. */
let etFormat: Intl.DateTimeFormat | undefined;

export function isUsMarketOpen(d: Date): boolean {
  etFormat ??= new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = etFormat.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  if (get('weekday') === 'Sat' || get('weekday') === 'Sun') return false;
  const mins = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

const POOL_FEE = 0.003;

export interface TradeVerdict {
  level: Level;
  impactPct: number | null;
  maxUsd: number | null;
  chunks: number;
  headline: string;
  detail: string;
}

/** Biggest single swap (USD) that keeps estimated price impact under targetPct, constant-product model. */
export function maxTradeUsd(reserveUsd: number, targetPct = POLICY.trade.fairPct): number {
  const q = reserveUsd / 2;
  const t = targetPct / 100;
  return (q * t) / (1 - t) / (1 - POOL_FEE);
}

/**
 * Rough price-impact estimate from total pool liquidity (constant-product, one side = half the reserve).
 * Concentrated-liquidity pools can be deeper and liquidity can be split across venues, so this is an estimate.
 */
export function judgeTrade(usd: number, reserveUsd: number | null | undefined): TradeVerdict {
  if (
    !reserveUsd ||
    !Number.isFinite(reserveUsd) ||
    reserveUsd <= 0 ||
    !Number.isFinite(usd) ||
    !(usd > 0) ||
    usd > 1e12
  )
    return {
      level: 'unknown',
      impactPct: null,
      maxUsd: null,
      chunks: 1,
      headline: 'No liquidity data',
      detail:
        'Could not read pool depth for this token, so I cannot size the trade. Try a small test swap first.',
    };
  const q = reserveUsd / 2;
  const eff = usd * (1 - POOL_FEE);
  const impactPct = (eff / (q + eff)) * 100;
  const maxUsd = maxTradeUsd(reserveUsd);
  const chunks = impactPct <= POLICY.trade.fairPct ? 1 : Math.min(100, Math.ceil(usd / maxUsd));
  const head = `This trade would move the price about ${impactPct.toFixed(2)}%, plus the pool fee (up to 0.3%).`;
  if (impactPct < POLICY.trade.fairPct)
    return {
      level: 'fair',
      impactPct,
      maxUsd,
      chunks,
      headline: 'Fine for this pool',
      detail: head,
    };
  if (impactPct < POLICY.trade.farPct)
    return {
      level: 'slight',
      impactPct,
      maxUsd,
      chunks,
      headline: 'Split it up',
      detail: `${head} Split it into about ${chunks} smaller swaps to pay less.`,
    };
  return {
    level: 'far',
    impactPct,
    maxUsd,
    chunks,
    headline: 'Too big for one swap',
    detail: `${head} Split it into about ${chunks} smaller swaps, spread over time, or use a deeper venue.`,
  };
}

interface JudgeInput {
  market: number | null;
  reference: number | null;
  halted: boolean;
  marketOpen: boolean;
  /** Picks the policy bands. Without it, marketOpen decides between regular hours and closed. */
  session?: Session;
  /** The token's on-chain oraclePaused() flag. */
  oraclePaused?: boolean;
  /** How far apart the reference bid and ask are, in percent. */
  referenceSpreadPct?: number | null;
  /** A recent on-chain feed price. Used only when the quote is wide, and only to add a warning. */
  secondReference?: number | null;
  /** Pool size in USD. null: it could not be read. undefined: not part of this check. */
  liquidityUsd?: number | null;
  /** Two sources differ by more than the policy's cross-check limit, in percent. */
  disagreementPct?: number | null;
  /** The on-chain pause flag could not be read. */
  pauseUnchecked?: boolean;
}

const CLOSED_NOTE =
  ' US stock markets are closed, so the reference price may be old. Gaps are more common now.';
const OFF_HOURS_NOTE =
  ' This is outside regular hours. Trading is usually thinner, so gaps are more common.';

const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

/**
 * Wide quote: the exact gap is unknown, but a price outside the whole bid-to-ask range is still off by
 * at least its distance from the nearer side. Assumes the real price lies inside that range.
 * It never returns "fair".
 */
function judgeAgainstRange(
  market: number,
  mid: number,
  spread: number,
  fairPct: number,
  farPct: number,
  policyVersion: string,
): Verdict {
  // spread = (ask - bid) / mid, so both sides follow exactly from the midpoint.
  const bid = mid * (1 - spread / 200);
  const ask = mid * (1 + spread / 200);
  const outside =
    market > ask ? (market / ask - 1) * 100 : market < bid ? (market / bid - 1) * 100 : 0;
  const width = `Robinhood’s buy and sell quotes are ${spread.toFixed(1)}% apart right now`;
  if (Math.abs(outside) < fairPct) {
    return {
      level: 'unknown',
      gapPct: null,
      direction: 'none',
      headline: 'Reference price unclear',
      detail: `${width}, so I cannot call this price fair or unfair. Depending on where the real price is, the gap could be anywhere from ${signed((market / ask - 1) * 100)} to ${signed((market / bid - 1) * 100)}.`,
      policyVersion,
    };
  }
  const above = outside > 0;
  const far = Math.abs(outside) >= farPct;
  return {
    level: far ? 'far' : 'slight',
    gapPct: outside,
    gapIsMinimum: true,
    direction: above ? 'premium' : 'discount',
    headline: !far ? 'A little off' : above ? 'Overpriced' : 'Underpriced, check why',
    detail: `This price is at least ${Math.abs(outside).toFixed(2)}% ${above ? 'above even the highest' : 'below even the lowest'} Robinhood quote. ${width}, so the real gap may be bigger. ${above ? 'You could overpay.' : 'A big discount can mean thin liquidity or a stale price.'}`,
    policyVersion,
  };
}

/** Turns "unclear" into a warning when a recent second source disagrees. It never produces "fair". */
function escalate(
  unclear: Verdict,
  market: number,
  second: number,
  fairPct: number,
  farPct: number,
): Verdict {
  const gap = (market / second - 1) * 100;
  if (Math.abs(gap) < fairPct) {
    return unclear;
  }
  const above = gap > 0;
  const far = Math.abs(gap) >= farPct;
  return {
    ...unclear,
    level: far ? 'far' : 'slight',
    gapPct: gap,
    gapAgainst: 'chainlink',
    direction: above ? 'premium' : 'discount',
    headline: `${!far ? 'A little off' : above ? 'Overpriced' : 'Underpriced'} vs Chainlink`,
    detail: `This price is ${Math.abs(gap).toFixed(2)}% ${above ? 'above' : 'below'} a recent Chainlink feed reading. Robinhood’s quote is too wide to confirm this, so check again before you trade.`,
  };
}

/** Every verdict is checked against policy/verdict.schema.json. A bad one never reaches the user. */
export function checkVerdict(v: Verdict): Verdict {
  // JSON Schema accepts NaN as a number, so that case is checked in code.
  const finite = v.gapPct === null || Number.isFinite(v.gapPct);
  return finite && validVerdict(v)
    ? v
    : {
        level: 'unknown',
        gapPct: null,
        direction: 'none',
        headline: 'Check failed',
        detail: 'Pegwatch could not confirm its own result, so it is not showing one.',
        policyVersion: POLICY.version,
      };
}

/** Takes "fair" away when something it depends on is missing or doubtful. Never adds "fair". */
function guard(v: Verdict, input: JudgeInput, policy: Policy): Verdict {
  const thin =
    policy.minPoolUsd !== undefined &&
    typeof input.liquidityUsd === 'number' &&
    input.liquidityUsd < policy.minPoolUsd;
  if (v.level !== 'fair') {
    return thin && v.level !== 'unknown'
      ? {
          ...v,
          detail: `${v.detail} This pool is very small, so one trade can change the price a lot.`,
        }
      : v;
  }
  const withhold = (headline: string, detail: string): Verdict => ({
    level: 'unknown',
    gapPct: null,
    direction: 'none',
    headline,
    detail,
    policyVersion: v.policyVersion,
  });
  if (input.pauseUnchecked)
    return withhold(
      'Pause check failed',
      'I could not read whether this token’s price feed is paused, so I will not call the price fair. Try again soon.',
    );
  if (thin)
    return withhold(
      'Pool too thin to judge',
      `The pool holds under $${policy.minPoolUsd!.toLocaleString('en-US')}. Its price can move a lot on a small trade, so I will not call it fair.`,
    );
  if (input.disagreementPct !== null && input.disagreementPct !== undefined)
    return withhold(
      'Price sources disagree',
      `Two price sources differ by ${input.disagreementPct.toFixed(2)}%, so I will not call this price fair. Check again before you trade.`,
    );
  return input.liquidityUsd === null
    ? { ...v, detail: `${v.detail} I could not read the pool’s size.` }
    : v;
}

export function judge(input: JudgeInput, policy: Policy = POLICY): Verdict {
  return checkVerdict(guard(evaluate(input, policy), input, policy));
}

function evaluate(
  {
    market,
    reference,
    halted,
    marketOpen,
    session,
    oraclePaused,
    referenceSpreadPct,
    secondReference,
  }: JudgeInput,
  policy: Policy = POLICY,
): Verdict {
  const policyVersion = policy.version;
  const bands = bandsFor(session ?? (marketOpen ? 'market' : 'closed'), policy);
  const unknown = (headline: string, detail: string): Verdict => ({
    level: 'unknown',
    gapPct: null,
    direction: 'none',
    headline,
    detail,
    policyVersion,
  });
  if (oraclePaused)
    return unknown(
      'Price feed is paused',
      'The token’s price feed is paused, usually while a corporate action is processed. Do not rely on any price right now.',
    );
  if (halted)
    return unknown(
      'Trading is paused',
      'The stock is halted right now. Do not trade until it resumes.',
    );
  if (reference === null)
    return unknown('No reference price', 'Could not get the real stock price. Try again soon.');
  if (market === null)
    return unknown(
      'Pool price unavailable',
      'I could not read a live pool price, so there is nothing to compare. The price source may be busy, or there may be no active pool. Check again before you trade.',
    );

  if (policy.maxQuoteSpreadPct && (referenceSpreadPct ?? 0) > policy.maxQuoteSpreadPct) {
    const range = judgeAgainstRange(
      market,
      reference,
      referenceSpreadPct!,
      bands.fairPct,
      bands.farPct,
      policyVersion,
    );
    return range.level === 'unknown' && secondReference
      ? escalate(range, market, secondReference, bands.fairPct, bands.farPct)
      : range;
  }

  const gapPct = ((market - reference) / reference) * 100;
  const abs = Math.abs(gapPct);
  const direction: Direction = gapPct > 0 ? 'premium' : gapPct < 0 ? 'discount' : 'none';
  const word = direction === 'premium' ? 'above' : 'below';
  const offHours = session === 'extended' || session === 'overnight';
  const note = marketOpen ? '' : offHours ? OFF_HOURS_NOTE : CLOSED_NOTE;

  if (abs < bands.fairPct)
    return {
      policyVersion,
      level: 'fair',
      gapPct,
      direction,
      headline: 'Fair price',
      detail: `Market price is ${abs.toFixed(2)}% ${word} the real stock. That is normal.${note}`,
    };
  if (abs < bands.farPct)
    return {
      policyVersion,
      level: 'slight',
      gapPct,
      direction,
      headline: 'A little off',
      detail: `Market price is ${abs.toFixed(2)}% ${word} the real stock. You would pay extra on a buy or lose on a sell.${note}`,
    };
  return {
    policyVersion,
    level: 'far',
    gapPct,
    direction,
    headline: direction === 'premium' ? 'Overpriced' : 'Underpriced, check why',
    detail: `Market price is ${abs.toFixed(2)}% ${word} the real stock. ${direction === 'premium' ? 'You would overpay.' : 'A big discount can mean thin liquidity or a stale price.'}${note}`,
  };
}
