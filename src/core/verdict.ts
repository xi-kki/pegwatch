export type Level = 'fair' | 'slight' | 'far' | 'unknown';
export type Direction = 'premium' | 'discount' | 'none';

export interface Verdict {
  level: Level;
  gapPct: number | null;
  direction: Direction;
  headline: string;
  detail: string;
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

interface JudgeInput {
  market: number | null;
  reference: number | null;
  halted: boolean;
  marketOpen: boolean;
}

const CLOSED_NOTE =
  ' The US stock market is closed, so the real stock price is not moving. Gaps are common now and often shrink when it opens.';

export function judge({ market, reference, halted, marketOpen }: JudgeInput): Verdict {
  const unknown = (headline: string, detail: string): Verdict => ({
    level: 'unknown',
    gapPct: null,
    direction: 'none',
    headline,
    detail,
  });
  if (halted) return unknown('Trading is paused', 'The stock is halted right now. Do not trade until it resumes.');
  if (reference === null) return unknown('No reference price', 'Could not get the real stock price. Try again soon.');
  if (market === null)
    return unknown(
      'No live market price',
      'This token has no active pool with a price, so there is nothing to compare. Thin or empty markets are risky to trade.',
    );

  const gapPct = ((market - reference) / reference) * 100;
  const abs = Math.abs(gapPct);
  const direction: Direction = gapPct > 0 ? 'premium' : gapPct < 0 ? 'discount' : 'none';
  const word = direction === 'premium' ? 'above' : 'below';
  const note = marketOpen ? '' : CLOSED_NOTE;

  if (abs < 0.5)
    return { level: 'fair', gapPct, direction, headline: 'Fair price', detail: `Market price is ${abs.toFixed(2)}% ${word} the real stock. That is normal.${note}` };
  if (abs < 2)
    return { level: 'slight', gapPct, direction, headline: 'A little off', detail: `Market price is ${abs.toFixed(2)}% ${word} the real stock. You would pay extra on a buy or lose on a sell.${note}` };
  return {
    level: 'far',
    gapPct,
    direction,
    headline: direction === 'premium' ? 'Overpriced' : 'Underpriced, check why',
    detail: `Market price is ${abs.toFixed(2)}% ${word} the real stock. ${direction === 'premium' ? 'You would overpay.' : 'A big discount can mean thin liquidity or a stale price.'}${note}`,
  };
}
