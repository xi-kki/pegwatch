import { recentPrice, withDexFallback, type Answer, type Deps } from './answer';
import type { Quote } from './api';
import { nextCorpAction, sessionOf } from './depth';
import { toHoldings, type Holding } from './portfolio';
import { judge } from './verdict';
import { POLICY } from './policy';
import { spreadPct } from './spread';

/** Pool price checks use a rate-limited service, so only the largest holdings get one. */
const MAX_PRICED = 8;
/** Holdings worth less than this are not worth a pool check. */
const DUST_USD = 1;
/** Robinhood quotes are requested a few at a time. */
const QUOTE_BATCH = 10;

const PRIVACY =
  'Read from the public chain. No wallet connection, nothing to sign, and Pegwatch does not save your address.';

export async function walletAnswer(address: string, deps: Deps): Promise<Answer> {
  const read = await deps.chain?.holdings(address, deps.assets);
  if (!read) {
    return {
      title: 'Could not read this wallet',
      level: 'unknown',
      lines: ['The chain did not answer. This does not mean the wallet is empty. Try again soon.'],
      facts: [],
    };
  }
  const holdings = toHoldings(read.balances);
  const gaps: string[] = [];
  if (read.failed) {
    gaps.push(`${read.failed} token(s) could not be read, so this list may be incomplete.`);
  }
  if (!holdings.length) {
    return {
      title: read.failed ? 'No Stock Tokens found so far' : 'No official Stock Tokens here',
      level: 'info',
      lines: [
        'This address holds no official Stock Tokens that Pegwatch could read. Tokens inside pools or other contracts are not counted.',
        ...gaps,
        PRIVACY,
      ],
      facts: [],
    };
  }

  const now = deps.now();
  const session = sessionOf(now);
  // Value every holding with Robinhood's quote first, so pool checks go to the biggest ones.
  const valued: Array<{ h: Holding; quote: Quote | null; value: number | null }> = [];
  for (let i = 0; i < holdings.length; i += QUOTE_BATCH) {
    valued.push(
      ...(await Promise.all(
        holdings.slice(i, i + QUOTE_BATCH).map(async (h) => {
          const quote = await deps.getQuote(h.symbol).catch(() => null);
          return { h, quote, value: quote?.tokenMid ? Number(h.tokens) * quote.tokenMid : null };
        }),
      )),
    );
  }
  // Largest first. Unknown values come after known ones, ahead of dust: unknown is not small.
  const rank = (v: number | null) => (v === null ? DUST_USD : v < DUST_USD ? -1 : v);
  valued.sort((a, b) => rank(b.value) - rank(a.value) || a.h.symbol.localeCompare(b.h.symbol));
  const checked = new Set(
    valued
      .filter((x) => x.value !== null && x.value >= DUST_USD)
      .slice(0, MAX_PRICED)
      .map((x) => x.h.symbol),
  );

  const describe = async ({
    h,
    quote,
    value,
  }: (typeof valued)[number]): Promise<[string, string]> => {
    const parts = [`${trim(h.tokens)} tokens = ${trim(h.shares)} shares`];
    const spread = spreadPct(quote?.bid, quote?.ask);
    const wide = (spread ?? 0) > (POLICY.maxQuoteSpreadPct ?? Infinity);
    const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    if (value === null || !quote?.tokenMid) {
      parts.push('value unknown: no price right now');
    } else if (value < DUST_USD) {
      parts.push('worth under $1');
    } else {
      const held = Number(h.tokens);
      parts.push(
        wide
          ? `worth ${money(held * quote.bid!)} to ${money(held * quote.ask!)}`
          : `about ${money(value)}`,
      );
      if (!checked.has(h.symbol)) {
        parts.push('price not checked');
      } else {
        const pool = await deps.getPool(h.contract).catch(() => null);
        // Ask the second source only when the first has no price.
        const dex = pool?.priceUsd ? null : ((await deps.getDex?.(h.contract)) ?? null);
        const empty = { priceUsd: null, name: null, symbol: null };
        const feed = wide ? ((await deps.chain?.feed(h.symbol)) ?? null) : null;
        const priced = withDexFallback(pool ?? empty, dex);
        const state = (await deps.chain?.tokenState(h.contract).catch(() => null)) ?? null;
        const v = judge({
          secondReference: recentPrice(feed, now),
          market: priced.priceUsd,
          liquidityUsd: priced.reserveUsd ?? null,
          oraclePaused: state?.oraclePaused,
          pauseUnchecked: !state,
          reference: quote.tokenMid,
          halted: quote.halted,
          marketOpen: session === 'market',
          session,
          referenceSpreadPct: spread,
        });
        parts.push(
          v.gapPct === null
            ? v.headline
            : `${v.gapAgainst ? 'vs Chainlink' : 'pool gap'} ${v.gapIsMinimum ? 'at least ' : ''}${v.gapPct >= 0 ? '+' : ''}${v.gapPct.toFixed(2)}% (${v.headline})`,
        );
      }
    }
    const corp = nextCorpAction(deps.corp ?? [], h.symbol, now);
    if (corp) {
      parts.push(`next: ${corp}`);
    }
    return [h.symbol, parts.join(' · ')];
  };

  const facts = await Promise.all(valued.map(describe));
  const unvalued = valued.filter((x) => x.value === null).length;
  const lines = [
    'Share exposure uses each token’s on-chain multiplier, so reinvested dividends and splits are included. Stock Tokens are not shares.',
  ];
  lines.push(
    `Listed from largest to smallest. Pool prices are checked for up to the ${MAX_PRICED} largest holdings worth $1 or more. A row marked "price not checked" has had no price warning check: type its ticker to check it.`,
  );
  if (unvalued) {
    lines.push(
      `${unvalued} holding(s) could not be valued, so they may be large. Check each by ticker.`,
    );
  }
  return {
    title: `What you actually hold: ${holdings.length} Stock Token${holdings.length > 1 ? 's' : ''}`,
    level: 'info',
    lines: [...lines, ...gaps, PRIVACY],
    facts,
    wide: true,
  };
}

/** Show at most 6 decimals, cutting (never rounding up) the rest. Tiny amounts stay visible. */
function trim(decimal: string): string {
  const [whole, frac = ''] = decimal.split('.');
  const cut = frac.slice(0, 6).replace(/0+$/, '');
  if (!cut && whole === '0' && /[1-9]/.test(frac)) {
    return '<0.000001';
  }
  return cut ? `${whole}.${cut}` : whole!;
}
