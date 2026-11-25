import type { Asset, Dex, Lighter, Pool, Quote, Security } from './api';
import { bookImpact, nextCorpAction, sessionLabel, sessionOf, type CorpAction } from './depth';
import { shareExposure } from './exposure';
import { TOPICS } from './learn';
import type { Intent } from './query';
import { judge, judgeTrade, maxTradeUsd, type Level } from './verdict';

export interface Answer {
  title: string;
  level: Level | 'real' | 'fake' | 'info';
  lines: string[];
  facts: Array<[string, string]>;
  steps?: string[];
  logo?: string;
  gapPct?: number | null;
}

export interface Deps {
  assets: Asset[];
  getQuote(symbol: string): Promise<Quote>;
  getPool(address: string): Promise<Pool>;
  now(): Date;
  /** Optional extra sources. Each may be missing or return null; answers still work. */
  getDex?(address: string): Promise<Dex | null>;
  getSecurity?(address: string): Promise<Security | null>;
  getLighter?(symbol: string): Promise<Lighter | null>;
  corp?: CorpAction[];
}

const usd = (n: number) =>
  `$${n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 4 : 2 })}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const deepest = (d: Dex | null | undefined) => {
  const best = d?.pairs?.filter((p) => p.liq > 0).sort((a, b) => b.liq - a.liq)[0];
  return best ?? null;
};
/** If GeckoTerminal gave no price (rate limit), fall back to DexScreener's deepest pair. */
const withDexFallback = (pool: Pool, dex: Dex | null | undefined): Pool => {
  if (pool.priceUsd) {
    return pool;
  }
  const top = deepest(dex);
  return top && top.price > 0
    ? { ...pool, priceUsd: top.price, reserveUsd: pool.reserveUsd ?? top.liq }
    : pool;
};

export const HELP: Answer = {
  title: 'What I can check',
  level: 'info',
  lines: [
    'Paste a token address and I tell you if it is the real Robinhood Stock Token or a copy.',
    'Type a ticker like NVDA and I tell you if the token price is fair versus the real stock.',
    'Say "I hold 10 TSLA" and I show how many shares that really stands for.',
    'Planning a trade? Say "buy $50,000 of NVDA" and I estimate the price impact and the biggest size that stays fair.',
    'New here? Ask "what is Robinhood", "what is a stock token", "what is a fair price" or "how do I buy".',
    'Stock Tokens are not shares. They are debt securities that track the price. I cannot give financial advice.',
  ],
  facts: [],
};

function notOfficial(symbol: string): Answer {
  return {
    ...HELP,
    title: `${symbol} is not on the official list`,
    level: 'fake',
    lines: ['No official Robinhood Stock Token has that ticker.'],
  };
}

export async function answer(intent: Intent, deps: Deps): Promise<Answer> {
  const bySymbol = (s: string) => deps.assets.find((a) => a.tokenSymbol === s);

  switch (intent.kind) {
    case 'help':
      return HELP;

    case 'unknown':
      return {
        ...HELP,
        title: 'I did not catch that',
        lines: ['Try a ticker (NVDA), a token address (0x…), "I hold 10 TSLA", or "how do I buy".'],
      };

    case 'topic': {
      const t = TOPICS[intent.topic];
      if (!t) {
        return HELP;
      }
      return {
        title: t.title,
        level: 'info',
        lines: t.lines,
        steps: t.steps,
        facts: t.facts ?? [],
      };
    }

    case 'address': {
      const lower = intent.address.toLowerCase();
      const hit = deps.assets.find((a) => a.contract.toLowerCase() === lower);
      if (hit) {
        return {
          title: `Real: ${hit.tokenSymbol}`,
          level: 'real',
          lines: [
            `This is the official Robinhood Stock Token for ${hit.tokenName.replace(' • Robinhood Token', '')}.`,
          ],
          facts: [
            ['Contract', short(hit.contract)],
            ['Status', 'On Robinhood’s official list'],
          ],
          logo: hit.logoUrl,
        };
      }
      const [pool, sec, dex] = await Promise.all([
        deps.getPool(intent.address),
        deps.getSecurity?.(intent.address) ?? Promise.resolve(null),
        deps.getDex?.(intent.address) ?? Promise.resolve(null),
      ]);
      const copycat = pool.symbol ? bySymbol(pool.symbol.toUpperCase()) : undefined;
      const lines = [
        'This address is NOT on Robinhood’s official Stock Token list. Do not treat it as the real stock.',
      ];
      if (copycat) {
        lines.push(
          `It uses the ticker ${copycat.tokenSymbol}, but the real one is ${short(copycat.contract)}. This looks like a copy.`,
        );
      }
      const facts: Array<[string, string]> = [
        ['Contract', short(intent.address)],
        ['Name it claims', pool.name ?? 'unknown'],
        ['Official match', copycat ? copycat.contract : 'none'],
      ];
      if (sec?.known) {
        const flags: string[] = [];
        if (sec.honeypot) {
          flags.push('honeypot (you may not be able to sell)');
        }
        if (sec.cannotSellAll) {
          flags.push('cannot sell all');
        }
        if ((sec.sellTax ?? 0) > 0.1) {
          flags.push(`sell tax ${((sec.sellTax ?? 0) * 100).toFixed(0)}%`);
        }
        if (sec.hiddenOwner) {
          flags.push('hidden owner');
        }
        if (sec.mintable) {
          flags.push('owner can mint more');
        }
        if (sec.canTakeBackOwnership) {
          flags.push('owner can take back control');
        }
        if (flags.length) {
          lines.push(`Safety scan (GoPlus) warns: ${flags.join(', ')}.`);
        }
        facts.push([
          'Safety scan (GoPlus)',
          flags.length ? `${flags.length} warning(s)` : 'No major flags',
        ]);
        if (sec.holders) {
          facts.push(['Holders', sec.holders.toLocaleString('en-US')]);
        }
      }
      const top = deepest(dex);
      if (top) {
        facts.push(['Liquidity (DexScreener)', usd(top.liq)]);
      }
      return {
        title: copycat ? 'Fake: lookalike ticker' : 'Not an official Stock Token',
        level: 'fake',
        lines,
        facts,
      };
    }

    case 'ticker': {
      const asset = bySymbol(intent.ticker);
      if (!asset) {
        return notOfficial(intent.ticker);
      }
      const [quote, pool0, dex] = await Promise.all([
        deps.getQuote(asset.tokenSymbol),
        deps.getPool(asset.contract),
        deps.getDex?.(asset.contract) ?? Promise.resolve(null),
      ]);
      const pool = withDexFallback(pool0, dex);
      const now = deps.now();
      const session = sessionOf(now);
      const v = judge({
        market: pool.priceUsd,
        reference: quote.tokenMid,
        halted: quote.halted,
        marketOpen: session === 'market',
      });
      const top = deepest(dex);
      const reserve = top?.liq ?? pool.reserveUsd;
      const tradableNow =
        asset.caps && session !== 'closed'
          ? asset.caps[session]
            ? ', tradable'
            : ', not tradable'
          : '';
      const facts: Array<[string, string]> = [
        ['Real stock (token-adjusted)', quote.tokenMid ? usd(quote.tokenMid) : 'n/a'],
        ['Token market price', pool.priceUsd ? usd(pool.priceUsd) : 'n/a'],
        ['Robinhood session', `${sessionLabel(session)}${tradableNow}`],
        ['Pool liquidity', pool.reserveUsd ? usd(pool.reserveUsd) : 'n/a'],
      ];
      const lines = [v.detail];
      if (top) {
        facts.push(['Deepest pool (DexScreener)', `${usd(top.liq)} on ${top.dex}`]);
        if (pool.priceUsd && top.price > 0) {
          const diff = (top.price / pool.priceUsd - 1) * 100;
          facts.push([
            'DexScreener price',
            `${usd(top.price)} (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%)`,
          ]);
          if (Math.abs(diff) > 1) {
            lines.push(
              `Two price sources disagree by ${Math.abs(diff).toFixed(2)}%. Check again before you trade.`,
            );
          }
        }
      }
      facts.push([
        'Fair trade size (under 0.5% impact)',
        reserve ? usd(Math.round(maxTradeUsd(reserve))) : 'n/a',
      ]);
      const corp = nextCorpAction(deps.corp ?? [], asset.tokenSymbol, now);
      if (corp) {
        facts.push(['Next corporate action', corp]);
      }
      facts.push(['Contract', short(asset.contract)]);
      if (v.level === 'slight' || v.level === 'far') {
        lines.push(
          'Ask "what is a fair price" to see why gaps happen and how to avoid overpaying.',
        );
      }
      return {
        title: `${asset.tokenSymbol}: ${v.headline}`,
        level: v.level,
        lines,
        facts,
        gapPct: v.gapPct,
        logo: asset.logoUrl,
      };
    }

    case 'trade': {
      const asset = bySymbol(intent.ticker);
      if (!asset) {
        return notOfficial(intent.ticker);
      }
      const [quote, pool0, dex, book] = await Promise.all([
        deps.getQuote(asset.tokenSymbol),
        deps.getPool(asset.contract),
        deps.getDex?.(asset.contract) ?? Promise.resolve(null),
        deps.getLighter?.(asset.tokenSymbol) ?? Promise.resolve(null),
      ]);
      const pool = withDexFallback(pool0, dex);
      const price = pool.priceUsd ?? quote.tokenMid;
      const size = intent.usd ?? (intent.tokens && price ? intent.tokens * price : undefined);
      if (!size) {
        return {
          title: `${asset.tokenSymbol}: no price to size this trade`,
          level: 'unknown',
          lines: ['Could not read a price, so I cannot size the trade. Try again soon.'],
          facts: [],
        };
      }
      const top = deepest(dex);
      const reserve = top?.liq ?? pool.reserveUsd;
      const t = judgeTrade(size, reserve);
      const lines = [t.detail];
      const facts: Array<[string, string]> = [
        ['Trade size', usd(size)],
        ['Pool liquidity', pool.reserveUsd ? usd(pool.reserveUsd) : 'n/a'],
        ['Est. price impact', t.impactPct === null ? 'n/a' : `${t.impactPct.toFixed(2)}%`],
        [
          'Fair trade size (under 0.5% impact)',
          t.maxUsd === null ? 'n/a' : usd(Math.round(t.maxUsd)),
        ],
        ['Swaps to split into', String(t.chunks)],
      ];
      if (book && book.bids.length && book.asks.length) {
        const b = bookImpact(book.bids, book.asks, size, 'buy');
        facts.push([
          `Lighter ${book.type || 'market'} (${asset.tokenSymbol})`,
          b.impactPct === null
            ? `Visible book covers ${usd(Math.round(b.coveredUsd))}`
            : `${b.impactPct.toFixed(2)}% impact`,
        ]);
        lines.push(
          b.impactPct === null
            ? 'The visible Lighter order book is too thin for this size. Split the order.'
            : `On Lighter's ${asset.tokenSymbol} ${book.type || 'market'} the same size would move the price about ${b.impactPct.toFixed(2)}%. That is a derivative market, not the token itself.`,
        );
      } else if (t.level === 'far' || size >= 100_000) {
        lines.push(
          'For very large sizes, split the order over time, use limit orders, or look at a deeper venue such as the Lighter order book.',
        );
      }
      lines.push('Pool numbers are an estimate from liquidity. Real depth can differ.');
      return {
        title: `${asset.tokenSymbol}: ${t.headline}`,
        level: t.level,
        lines,
        facts,
        logo: asset.logoUrl,
      };
    }

    case 'holding': {
      const asset = bySymbol(intent.ticker);
      if (!asset) {
        return notOfficial(intent.ticker);
      }
      const shares = shareExposure(intent.amount, asset.currentMultiplier);
      const quote = await deps.getQuote(asset.tokenSymbol).catch(() => null);
      const facts: Array<[string, string]> = [
        ['Tokens you hold', String(intent.amount)],
        ['Multiplier', Number(asset.currentMultiplier).toFixed(6)],
        ['Shares of exposure', shares.toFixed(6)],
      ];
      if (quote?.tokenMid) {
        facts.push(['Value at reference price', usd(intent.amount * quote.tokenMid)]);
      }
      const corp = nextCorpAction(deps.corp ?? [], asset.tokenSymbol, deps.now());
      if (corp) {
        facts.push(['Next corporate action', corp]);
      }
      const lines = [
        `${intent.amount} ${asset.tokenSymbol} tokens stand for ${shares.toFixed(6)} shares. Dividends and splits change the multiplier, not your token count.`,
      ];
      if (asset.pendingMultiplier) {
        lines.push(
          'A multiplier change is scheduled. Your exposure will update when it takes effect.',
        );
      }
      return {
        title: `${asset.tokenSymbol}: what you actually hold`,
        level: 'info',
        lines,
        facts,
        logo: asset.logoUrl,
      };
    }
  }
}
