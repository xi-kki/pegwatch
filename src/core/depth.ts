import holidays from '../../policy/holidays.json';

export type Level2 = Array<[number, number]>; // [price, base size], best price first
export type Session = 'market' | 'extended' | 'overnight' | 'closed';

/** Walk an order book (best first) to fill `usd`. Returns the average price and how much it could fill. */
export function walkBook(levels: Level2, usd: number): { avg: number; filled: number } {
  let left = usd;
  let cost = 0;
  let qty = 0;
  for (const [p, q] of levels) {
    if (left <= 0) {
      break;
    }
    const take = Math.min(left, p * q);
    cost += take;
    qty += take / p;
    left -= take;
  }
  return { avg: qty ? cost / qty : 0, filled: cost };
}

/** Price impact of a market order against a book, versus the mid price. Null if the visible book is too thin. */
export function bookImpact(
  bids: Level2,
  asks: Level2,
  usd: number,
  side: 'buy' | 'sell',
): { impactPct: number | null; coveredUsd: number; mid: number } {
  const bb = bids[0]?.[0];
  const ba = asks[0]?.[0];
  if (!bb || !ba || !(usd > 0)) {
    return { impactPct: null, coveredUsd: 0, mid: 0 };
  }
  const mid = (bb + ba) / 2;
  const w = walkBook(side === 'buy' ? asks : bids, usd);
  if (w.filled + 1e-9 < usd) {
    return { impactPct: null, coveredUsd: w.filled, mid };
  }
  const impact = side === 'buy' ? (w.avg / mid - 1) * 100 : (1 - w.avg / mid) * 100;
  return { impactPct: impact, coveredUsd: w.filled, mid };
}

let etFmt: Intl.DateTimeFormat | undefined;
let dateFmt: Intl.DateTimeFormat | undefined;
/** YYYY-MM-DD in New York. */
const nyDate = (d: Date) =>
  (dateFmt ??= new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' })).format(d);

/** Approximate Robinhood session in New York time, with NYSE holidays from policy/holidays.json. */
export function sessionOf(d: Date): Session {
  etFmt ??= new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = etFmt.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = get('weekday');
  const m = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
  if (day === 'Sat' || (day === 'Fri' && m >= 1200) || (day === 'Sun' && m < 1200)) {
    return 'closed';
  }
  // From 20:00 the session belongs to the next day's trading date.
  const tradeDate = nyDate(new Date(d.getTime() + (m >= 1200 ? 4 * 3_600_000 : 0)));
  if (holidays.closed.includes(tradeDate)) {
    return 'closed';
  }
  if (m >= 780 && m < 1200 && holidays.earlyClose.includes(tradeDate)) {
    return 'extended';
  }
  if (day === 'Sun' || m >= 1200 || m < 240) {
    return 'overnight';
  }
  if (m >= 570 && m < 960) {
    return 'market';
  }
  return 'extended';
}

export function sessionLabel(s: Session): string {
  return {
    market: 'Regular hours',
    extended: 'Extended hours',
    overnight: 'Overnight session',
    closed: 'Markets closed (weekend or holiday)',
  }[s];
}

export interface CorpAction {
  type?: string;
  status?: string;
  processDate?: { year: number; month: number; day: number };
  tokenSymbol?: string;
  details?: { cashDividend?: { rate?: string } } & Record<string, unknown>;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The next (or in-progress) corporate action for a symbol, in plain words. */
export function nextCorpAction(list: CorpAction[], symbol: string, now: Date): string | null {
  const today = now.toISOString().slice(0, 10);
  const mine = list
    .filter((a) => a.tokenSymbol === symbol && a.processDate)
    .map((a) => {
      const pd = a.processDate!;
      return { a, date: `${pd.year}-${pad(pd.month)}-${pad(pd.day)}` };
    })
    .filter((x) => x.date >= today || x.a.status === 'CORPORATE_ACTION_STATUS_IN_PROGRESS')
    .sort((x, y) => x.date.localeCompare(y.date));
  const hit = mine[0];
  if (!hit) {
    return null;
  }
  const t = hit.a.type ?? '';
  if (t.includes('CASH_DIVIDEND')) {
    const rate = hit.a.details?.cashDividend?.rate;
    return `Cash dividend${rate ? ` of $${rate} per share` : ''}, ${hit.date}`;
  }
  if (t.includes('SPLIT')) {
    return `Stock split, ${hit.date}`;
  }
  const words = t.replace('CORPORATE_ACTION_TYPE_', '').toLowerCase().replace(/_/g, ' ');
  return `${words || 'Corporate action'}, ${hit.date}`;
}
