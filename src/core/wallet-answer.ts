import { recentPrice, withDexFallback, type Answer, type Deps } from './answer';
import { nextCorpAction, sessionOf } from './depth';
import { toHoldings, type Holding } from './portfolio';
import { judge } from './verdict';
import { POLICY } from './policy';
import { spreadPct } from './spread';

/** Price checks cost web requests, so only the first few holdings get one. */
const MAX_PRICED = 8;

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
  const describe = async (h: Holding, priced: boolean): Promise<[string, string]> => {
    const parts = [`${trim(h.tokens)} tokens = ${trim(h.shares)} shares`];
    if (priced) {
      const [quote, pool] = await Promise.all([
        deps.getQuote(h.symbol).catch(() => null),
        deps.getPool(h.contract).catch(() => null),
      ]);
      const spread = spreadPct(quote?.bid, quote?.ask);
      if (quote?.tokenMid) {
        const held = Number(h.tokens);
        const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
        parts.push(
          (spread ?? 0) > (POLICY.maxQuoteSpreadPct ?? Infinity)
            ? `worth ${money(held * quote.bid!)} to ${money(held * quote.ask!)}`
            : `about ${money(held * quote.tokenMid)}`,
        );
        // Ask the second source only when the first has no price.
        const dex = pool?.priceUsd ? null : ((await deps.getDex?.(h.contract)) ?? null);
        const empty = { priceUsd: null, name: null, symbol: null };
        const wide = (spread ?? 0) > (POLICY.maxQuoteSpreadPct ?? Infinity);
        const feed = wide ? ((await deps.chain?.feed(h.symbol)) ?? null) : null;
        const v = judge({
          secondReference: recentPrice(feed, now),
          market: withDexFallback(pool ?? empty, dex).priceUsd,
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
      } else {
        parts.push('no price right now');
      }
    }
    const corp = nextCorpAction(deps.corp ?? [], h.symbol, now);
    if (corp) {
      parts.push(`next: ${corp}`);
    }
    return [h.symbol, parts.join(' · ')];
  };

  const facts = await Promise.all(holdings.map((h, i) => describe(h, i < MAX_PRICED)));
  const lines = [
    'Share exposure uses each token’s on-chain multiplier, so reinvested dividends and splits are included. Stock Tokens are not shares.',
  ];
  if (holdings.length > MAX_PRICED) {
    lines.push(`Prices are shown for the first ${MAX_PRICED}. Type a ticker to check any other.`);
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
