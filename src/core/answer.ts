import type { Asset, Pool, Quote } from './api';
import { shareExposure } from './exposure';
import { TOPICS } from './learn';
import type { Intent } from './query';
import { isUsMarketOpen, judge, judgeTrade, maxTradeUsd, type Level } from './verdict';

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
}

const usd = (n: number) =>
  `$${n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 4 : 2 })}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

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
      if (!t) return HELP;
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
      const pool = await deps.getPool(intent.address);
      const copycat = pool.symbol ? bySymbol(pool.symbol.toUpperCase()) : undefined;
      const lines = [
        'This address is NOT on Robinhood’s official Stock Token list. Do not treat it as the real stock.',
      ];
      if (copycat)
        lines.push(
          `It uses the ticker ${copycat.tokenSymbol}, but the real one is ${short(copycat.contract)}. This looks like a copy.`,
        );
      return {
        title: copycat ? 'Fake: lookalike ticker' : 'Not an official Stock Token',
        level: 'fake',
        lines,
        facts: [
          ['Contract', short(intent.address)],
          ['Name it claims', pool.name ?? 'unknown'],
          ['Official match', copycat ? copycat.contract : 'none'],
        ],
      };
    }

    case 'ticker': {
      const asset = bySymbol(intent.ticker);
      if (!asset)
        return {
          ...HELP,
          title: `${intent.ticker} is not on the official list`,
          level: 'fake',
          lines: ['No official Robinhood Stock Token has that ticker.'],
        };
      const [quote, pool] = await Promise.all([
        deps.getQuote(asset.tokenSymbol),
        deps.getPool(asset.contract),
      ]);
      const open = isUsMarketOpen(deps.now());
      const v = judge({
        market: pool.priceUsd,
        reference: quote.tokenMid,
        halted: quote.halted,
        marketOpen: open,
      });
      const facts: Array<[string, string]> = [
        ['Real stock (token-adjusted)', quote.tokenMid ? usd(quote.tokenMid) : 'n/a'],
        ['Token market price', pool.priceUsd ? usd(pool.priceUsd) : 'n/a'],
        ['US market', open ? 'Open' : 'Closed'],
        ['Pool liquidity', pool.reserveUsd ? usd(pool.reserveUsd) : 'n/a'],
        [
          'Fair trade size (under 0.5% impact)',
          pool.reserveUsd ? usd(Math.round(maxTradeUsd(pool.reserveUsd))) : 'n/a',
        ],
        ['Contract', short(asset.contract)],
      ];
      const lines = [v.detail];
      if (v.level === 'slight' || v.level === 'far')
        lines.push(
          'Ask "what is a fair price" to see why gaps happen and how to avoid overpaying.',
        );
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
      if (!asset)
        return {
          ...HELP,
          title: `${intent.ticker} is not on the official list`,
          level: 'fake',
          lines: ['No official Robinhood Stock Token has that ticker.'],
        };
      const [quote, pool] = await Promise.all([
        deps.getQuote(asset.tokenSymbol),
        deps.getPool(asset.contract),
      ]);
      const price = pool.priceUsd ?? quote.tokenMid;
      const size = intent.usd ?? (intent.tokens && price ? intent.tokens * price : undefined);
      if (!size)
        return {
          title: `${asset.tokenSymbol}: no price to size this trade`,
          level: 'unknown',
          lines: ['Could not read a price, so I cannot size the trade. Try again soon.'],
          facts: [],
        };
      const t = judgeTrade(size, pool.reserveUsd);
      const lines = [t.detail];
      if (t.level === 'far' || size >= 100_000)
        lines.push(
          'For very large sizes, split the order over time, use limit orders, or look at a deeper venue such as the Lighter order book. Perpetual markets there are far deeper than the spot tokens.',
        );
      lines.push('This is a rough estimate from total pool liquidity. Real depth can differ.');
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
      if (!asset)
        return {
          ...HELP,
          title: `${intent.ticker} is not on the official list`,
          level: 'fake',
          lines: ['No official Robinhood Stock Token has that ticker.'],
        };
      const shares = shareExposure(intent.amount, asset.currentMultiplier);
      const quote = await deps.getQuote(asset.tokenSymbol).catch(() => null);
      const facts: Array<[string, string]> = [
        ['Tokens you hold', String(intent.amount)],
        ['Multiplier', Number(asset.currentMultiplier).toFixed(6)],
        ['Shares of exposure', shares.toFixed(6)],
      ];
      if (quote?.tokenMid)
        facts.push(['Value at reference price', usd(intent.amount * quote.tokenMid)]);
      const lines = [
        `${intent.amount} ${asset.tokenSymbol} tokens stand for ${shares.toFixed(6)} shares. Dividends and splits change the multiplier, not your token count.`,
      ];
      if (asset.pendingMultiplier)
        lines.push(
          'A multiplier change is scheduled. Your exposure will update when it takes effect.',
        );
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
