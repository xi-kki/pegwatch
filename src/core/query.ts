import { matchTopic } from './learn';

export type Intent =
  | { kind: 'address'; address: string }
  | { kind: 'wallet'; address: string }
  | { kind: 'holding'; amount: number; ticker: string }
  | { kind: 'ticker'; ticker: string }
  | { kind: 'trade'; ticker: string; usd?: number; tokens?: number; side?: 'sell' }
  | { kind: 'topic'; topic: string }
  | { kind: 'help' }
  | { kind: 'unknown' };

const ADDRESS = /0x[a-fA-F0-9]{40}/;
const TRADE = /\b(buy|sell|trade|swap|purchase)\b/i;
const AMOUNT = /(\$)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|m|usd|dollars?)?(?![a-z])/i;
const HOLDING = /(\d+(?:\.\d+)?)\s*(?:x\s*)?\$?([A-Za-z]{1,6})\b/g;

/** Words in the raw query that look like a deliberate ticker (caps, $-prefixed, or the whole query). */
function tickerCandidates(raw: string): string[] {
  const words = raw.match(/\$?[A-Za-z]{1,6}\b/g) ?? [];
  const single = raw.trim().split(/\s+/).length === 1;
  return words
    .filter((w) => w.startsWith('$') || w === w.toUpperCase() || single)
    .map((w) => w.replace('$', '').toUpperCase());
}

export function parseQuery(input: string, known: ReadonlySet<string>): Intent {
  const raw = input.trim();
  if (!raw || /^(help|\?|hi|hello|what can you do)\b/i.test(raw)) return { kind: 'help' };

  const addr = raw.match(ADDRESS);
  if (addr) {
    const kind = /\b(wallet|portfolio|holdings)\b/i.test(raw) ? 'wallet' : 'address';
    return { kind, address: addr[0] };
  }

  if (TRADE.test(raw)) {
    const ticker = (raw.match(/\$?[A-Za-z]{1,6}\b/g) ?? [])
      .map((w) => w.replace('$', '').toUpperCase())
      .find((t) => known.has(t) && (t.length >= 3 || raw.includes(t)));
    const m = raw.match(AMOUNT);
    if (ticker && m) {
      const n = Number(m[2]!.replace(/,/g, ''));
      const unit = (m[3] ?? '').toLowerCase();
      const mult = unit === 'k' ? 1e3 : unit === 'm' ? 1e6 : 1;
      // Buys carry no side. Only a clear "sell" without "buy" is treated as a sale.
      const side = /\bsell/i.test(raw) && !/\bbuy/i.test(raw) ? ({ side: 'sell' } as const) : {};
      if (m[1] || unit) return { kind: 'trade', ticker, usd: n * mult, ...side };
      return { kind: 'trade', ticker, tokens: n, ...side };
    }
  }

  for (const m of raw.matchAll(HOLDING)) {
    const ticker = m[2]!.toUpperCase();
    if (known.has(ticker)) return { kind: 'holding', amount: Number(m[1]), ticker };
  }

  const hit = tickerCandidates(raw).find((t) => known.has(t));
  if (hit) return { kind: 'ticker', ticker: hit };

  const topic = matchTopic(raw);
  if (topic) return { kind: 'topic', topic };
  return { kind: 'unknown' };
}
