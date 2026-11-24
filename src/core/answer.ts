import type { Asset, Pool, Quote } from './api';
import { shareExposure } from './exposure';
import { TOPICS } from './learn';
import type { Intent } from './query';
import { isUsMarketOpen, judge, type Level } from './verdict';

export interface Answer {
  title: string;
  level: Level | 'real' | 'fake' | 'info';
  lines: string[];
  facts: Array<[string, string]>;
  steps?: string[];
  gapPct?: number | null;
}

export interface Deps {
  assets: Asset[];
  getQuote(symbol: string): Promise<Quote>;
  getPool(address: string): Promise<Pool>;
  now(): Date;
}

const usd = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 4 : 2 })}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export const HELP: Answer = {
  title: 'What I can check',
  level: 'info',
  lines: [
    'Paste a token address and I tell you if it is the real Robinhood Stock Token or a copy.',
    'Type a ticker like NVDA and I tell you if the token price is fair versus the real stock.',
    'Say "I hold 10 TSLA" and I show how many shares that really stands for.',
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
      return { ...HELP, title: 'I did not catch that', lines: ['Try a ticker (NVDA), a token address (0x…), "I hold 10 TSLA", or "how do I buy".'] };

    case 'topic': {
      const t = TOPICS[intent.topic];
      if (!t) return HELP;
      return { title: t.title, level: 'info', lines: t.lines, steps: t.steps, facts: t.facts ?? [] };
    }

    case 'address': {
      const lower = intent.address.toLowerCase();
      const hit = deps.assets.find((a) => a.contract.toLowerCase() === lower);
      if (hit) {
        return {
          title: `Real: ${hit.tokenSymbol}`,
          level: 'real',
          lines: [`This is the official Robinhood Stock Token for ${hit.tokenName.replace(' • Robinhood Token', '')}.`],
          facts: [['Contract', short(hit.contract)], ['Status', 'On Robinhood’s official list']],
        };
      }
      const pool = await deps.getPool(intent.address);
      const copycat = pool.symbol ? bySymbol(pool.symbol.toUpperCase()) : undefined;
      const lines = ['This address is NOT on Robinhood’s official Stock Token list. Do not treat it as the real stock.'];
      if (copycat) lines.push(`It uses the ticker ${copycat.tokenSymbol}, but the real one is ${short(copycat.contract)}. This looks like a copy.`);
      return {
        title: copycat ? 'Fake: lookalike ticker' : 'Not an official Stock Token',
        level: 'fake',
        lines,
        facts: [['Contract', short(intent.address)], ['Name it claims', pool.name ?? 'unknown'], ['Official match', copycat ? copycat.contract : 'none']],
      };
    }

    case 'ticker': {
      const asset = bySymbol(intent.ticker);
      if (!asset) return { ...HELP, title: `${intent.ticker} is not on the official list`, level: 'fake', lines: ['No official Robinhood Stock Token has that ticker.'] };
      const [quote, pool] = await Promise.all([deps.getQuote(asset.tokenSymbol), deps.getPool(asset.contract)]);
      const open = isUsMarketOpen(deps.now());
      const v = judge({ market: pool.priceUsd, reference: quote.tokenMid, halted: quote.halted, marketOpen: open });
      const facts: Array<[string, string]> = [
        ['Real stock (token-adjusted)', quote.tokenMid ? usd(quote.tokenMid) : 'n/a'],
        ['Token market price', pool.priceUsd ? usd(pool.priceUsd) : 'n/a'],
        ['US market', open ? 'Open' : 'Closed'],
        ['Contract', short(asset.contract)],
      ];
      const lines = [v.detail];
      if (v.level === 'slight' || v.level === 'far') lines.push('Ask "what is a fair price" to see why gaps happen and how to avoid overpaying.');
      return { title: `${asset.tokenSymbol}: ${v.headline}`, level: v.level, lines, facts, gapPct: v.gapPct };
    }

    case 'holding': {
      const asset = bySymbol(intent.ticker);
      if (!asset) return { ...HELP, title: `${intent.ticker} is not on the official list`, level: 'fake', lines: ['No official Robinhood Stock Token has that ticker.'] };
      const shares = shareExposure(intent.amount, asset.currentMultiplier);
      const quote = await deps.getQuote(asset.tokenSymbol).catch(() => null);
      const facts: Array<[string, string]> = [
        ['Tokens you hold', String(intent.amount)],
        ['Multiplier', Number(asset.currentMultiplier).toFixed(6)],
        ['Shares of exposure', shares.toFixed(6)],
      ];
      if (quote?.tokenMid) facts.push(['Value at reference price', usd(intent.amount * quote.tokenMid)]);
      const lines = [`${intent.amount} ${asset.tokenSymbol} tokens stand for ${shares.toFixed(6)} shares. Dividends and splits change the multiplier, not your token count.`];
      if (asset.pendingMultiplier) lines.push('A multiplier change is scheduled. Your exposure will update when it takes effect.');
      return { title: `${asset.tokenSymbol}: what you actually hold`, level: 'info', lines, facts };
    }
  }
}
