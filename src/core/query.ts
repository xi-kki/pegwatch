import { matchTopic } from './learn';

export type Intent =
  | { kind: 'address'; address: string }
  | { kind: 'wallet'; address: string }
  | { kind: 'holding'; amount: number; ticker: string }
  | { kind: 'ticker'; ticker: string }
  | { kind: 'trade'; ticker: string; usd?: number; tokens?: number; side?: 'sell' }
  | { kind: 'topic'; topic: string }
  | { kind: 'help' }
  | { kind: 'unknown'; reason?: 'number' | 'address' };

// A whole address only: a longer hash must not be cut down to its first 40 characters.
const ADDRESS = /(?<![0-9A-Za-z])0x[a-fA-F0-9]{40}(?![0-9A-Za-z])/;
const LOOKS_HEX = /0x[0-9a-fA-F]{6,}/;
const TRADE = /\b(buy|sell|trade|swap|purchase)\b/i;
/** Number, letters stuck to it, then the next word. */
const AMOUNT = /(\$)?\s*(?<![\w.])(\d+(?:\.\d+)?|\.\d+)([A-Za-z]*)(?:\s+([A-Za-z]+))?/;
const HOLDING =
  /(?<![\w.])(\d+(?:\.\d+)?|\.\d+)\s*(?:(k|m|thousand|million)(?=\s))?\s*(?:x\s*)?\$?([A-Za-z]{1,6})\b/gi;

const UNITS: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  grand: 1e3,
  m: 1e6,
  mm: 1e6,
  mn: 1e6,
  mil: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  trillion: 1e12,
};
const MONEY = /^(usd|dollars?)$/;
/** A next word like this is meant as a size, so it must be one we know. */
const SCALE_LIKE =
  /^(hundred|thousand|grand|mil|million|billion|trillion|gazillion|lakh|crore)|^(k|mm?|mn|bn?)$/;

/** "1,000" becomes "1000". Any other comma between digits is ambiguous and stays. */
const joinThousands = (s: string) =>
  s.replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?!,?\d)/g, (n) => n.replace(/,/g, ''));

interface Amount {
  value: number;
  isUsd: boolean;
}

/** null: no number. 'bad': a number whose size I would have to guess. */
function readAmount(text: string, known: ReadonlySet<string>): Amount | 'bad' | null {
  const m = text.match(AMOUNT);
  if (!m) return null;
  const stuck = m[3]!.toLowerCase();
  const next = (m[4] ?? '').toLowerCase();
  let scale = 1;
  let isUsd = Boolean(m[1]);
  if (stuck in UNITS) {
    scale = UNITS[stuck]!;
    isUsd = true;
  } else if (MONEY.test(stuck)) {
    isUsd = true;
  } else if (stuck && !known.has(stuck.toUpperCase())) {
    return 'bad';
  } else if (!stuck && SCALE_LIKE.test(next)) {
    if (!(next in UNITS)) return 'bad';
    scale = UNITS[next]!;
    isUsd = true;
  }
  if (!stuck && MONEY.test(next)) isUsd = true;
  if (/\b(dollars?|usd)\b/i.test(text)) isUsd = true;
  return { value: Number(m[2]) * scale, isUsd };
}

/** Words in the raw query that look like a deliberate ticker (caps, $-prefixed, or the whole query). */
function tickerCandidates(raw: string): string[] {
  const words = raw.match(/\$?[A-Za-z]{1,6}\b/g) ?? [];
  const single = raw.trim().split(/\s+/).length === 1;
  return words
    .filter((w) => w.startsWith('$') || w === w.toUpperCase() || single)
    .map((w) => w.replace('$', '').toUpperCase());
}

export function parseQuery(input: string, known: ReadonlySet<string>): Intent {
  let raw = input.trim();
  if (!raw || /^(help|\?|hi|hello|what can you do)\b/i.test(raw)) return { kind: 'help' };

  const addr = raw.match(ADDRESS);
  if (addr) {
    const kind = /\b(wallet|portfolio|holdings)\b/i.test(raw) ? 'wallet' : 'address';
    return { kind, address: addr[0] };
  }
  if (LOOKS_HEX.test(raw)) return { kind: 'unknown', reason: 'address' };

  raw = joinThousands(raw);
  if (/\d,\d/.test(raw)) return { kind: 'unknown', reason: 'number' };

  if (TRADE.test(raw)) {
    const ticker = (raw.match(/\$?[A-Za-z]{1,6}\b/g) ?? [])
      .map((w) => w.replace('$', '').toUpperCase())
      .find((t) => known.has(t) && (t.length >= 3 || raw.includes(t)));
    const amount = ticker ? readAmount(raw, known) : null;
    if (amount === 'bad') return { kind: 'unknown', reason: 'number' };
    if (ticker && amount) {
      // Buys carry no side. Only a clear "sell" without "buy" is treated as a sale.
      const side = /\bsell/i.test(raw) && !/\bbuy/i.test(raw) ? ({ side: 'sell' } as const) : {};
      return amount.isUsd
        ? { kind: 'trade', ticker, usd: amount.value, ...side }
        : { kind: 'trade', ticker, tokens: amount.value, ...side };
    }
  }

  for (const m of raw.matchAll(HOLDING)) {
    const ticker = m[3]!.toUpperCase();
    if (known.has(ticker)) {
      const scale = UNITS[(m[2] ?? '').toLowerCase()] ?? 1;
      return { kind: 'holding', amount: Number(m[1]) * scale, ticker };
    }
  }

  const hit = tickerCandidates(raw).find((t) => known.has(t));
  if (hit) return { kind: 'ticker', ticker: hit };

  const topic = matchTopic(raw);
  if (topic) return { kind: 'topic', topic };
  return { kind: 'unknown' };
}
