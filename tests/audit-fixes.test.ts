import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, type Deps } from '../src/core/answer';
import { getAssets, type Asset } from '../src/core/api';
import type { ChainDeps } from '../src/core/chain-types';
import { sessionOf } from '../src/core/depth';
import { explain } from '../src/core/glossary';
import { POLICY } from '../src/core/policy';
import { parseQuery } from '../src/core/query';
import { validatePolicy } from '../src/node/validate';

const NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
const OTHER = '0x1111111111111111111111111111111111111111';
const E18 = 10n ** 18n;
const known = new Set(['NVDA', 'TSLA']);

const asset: Asset = {
  tokenSymbol: 'NVDA',
  tokenName: 'NVIDIA • Robinhood Token',
  currentMultiplier: '1',
  pendingMultiplier: '',
  status: 'ASSET_STATUS_ACTIVE',
  contract: NVDA,
};
const chain = (over: Partial<ChainDeps> = {}): ChainDeps => ({
  tokenState: async () => ({
    multiplier: E18,
    newMultiplier: E18,
    effectiveAt: 0,
    oraclePaused: false,
  }),
  feed: async () => null,
  quote: async () => null,
  codeInfo: async () => ({ code: '0x6001', beaconSlot: '0x', isToken: true }),
  holdings: async () => ({
    balances: [{ symbol: 'NVDA', contract: NVDA, raw: 10n * E18, multiplier: E18 }],
    failed: 0,
  }),
  ...over,
});
const pool = (reserveUsd: number | null = 1_900_000) => ({
  priceUsd: 100,
  reserveUsd,
  name: null,
  symbol: null,
});
const deps = (over: Partial<Deps> = {}): Deps => ({
  assets: [asset],
  getQuote: async () => ({ symbol: 'NVDA', tokenMid: 100, bid: 100, ask: 100, halted: false }),
  getPool: async () => pool(),
  now: () => new Date('2026-11-24T17:00:00Z'),
  ...over,
});
const ticker = { kind: 'ticker', ticker: 'NVDA' } as const;
const address = (a: string) => ({ kind: 'address', address: a }) as const;
const dexAt = (price: number) => async () => ({
  pairs: [{ dex: 'uniswap', price, liq: 2_000_000, vol: 1, quote: 'USDG' }],
});

afterEach(() => vi.unstubAllGlobals());

describe('no official list, no verdict', () => {
  it('never calls an address unofficial when the list did not load', async () => {
    for (const intent of [address(NVDA), ticker, { kind: 'wallet', address: OTHER } as const]) {
      const a = await answer(intent, deps({ assets: [] }));
      expect(a.title).toBe('Official list unavailable');
      expect(a.level).toBe('unknown');
    }
  });
  it('lessons still work', async () => {
    const a = await answer({ kind: 'help' }, deps({ assets: [] }));
    expect(a.title).toBe('What I can check');
  });
  it('an empty list is an error, so it is not cached and can be retried', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ assets: [] })));
    await expect(getAssets()).rejects.toThrow();
  });
});

describe('numbers', () => {
  it.each([
    ['I hold 1,000 NVDA', 1000],
    ['I hold 1,500.5 NVDA', 1500.5],
    ['I hold 12,345,678 NVDA', 12345678],
    ['I hold .5 NVDA', 0.5],
    ['I hold 2k NVDA', 2000],
  ])('%s', (q, amount) => {
    expect(parseQuery(q, known)).toEqual({ kind: 'holding', amount, ticker: 'NVDA' });
  });
  it.each([
    ['buy $1.5 billion of NVDA', 1.5e9],
    ['buy $2bn of NVDA', 2e9],
    ['buy 2 million dollars of NVDA', 2e6],
    ['buy $5 thousand of NVDA', 5000],
    ['buy $50,000 of NVDA', 50000],
    ['buy $.5m of NVDA', 5e5],
    ['buy NVDA for $500.', 500],
  ])('%s', (q, usd) => {
    expect(parseQuery(q, known)).toMatchObject({ kind: 'trade', usd });
  });
  it.each([
    'I hold 1,00 NVDA',
    'I hold 1,5 NVDA',
    'buy $5 gazillion of NVDA',
    'buy 10x of NVDA',
    'buy $5 trillionaire NVDA',
  ])('refuses to guess: %s', (q) => {
    expect(parseQuery(q, known)).toEqual({ kind: 'unknown', reason: 'number' });
  });
  it('keeps ordinary sentences working', () => {
    expect(parseQuery('buy 5 NVDA, please', known)).toMatchObject({ tokens: 5 });
    expect(parseQuery('buy 5 shares of NVDA', known)).toMatchObject({ tokens: 5 });
  });
});

describe('only a whole address is an address', () => {
  it.each([`0x${'ab'.repeat(32)}`, `${NVDA}ff`, `${NVDA}zz`, '0x12345678'])('%s', (q) => {
    expect(parseQuery(q, known)).toEqual({ kind: 'unknown', reason: 'address' });
  });
  it('accepts an address inside a link or with punctuation', () => {
    expect(parseQuery(`https://x.test/token/${NVDA}.`, known)).toEqual(address(NVDA));
  });
  it('explains why', async () => {
    const a = await answer({ kind: 'unknown', reason: 'address' }, deps());
    expect(a.lines.join(' ')).toContain('42 characters');
  });
});

describe('thin pools are never fair', () => {
  it('a $40 pool gives no fair verdict', async () => {
    const a = await answer(ticker, deps({ getPool: async () => pool(40) }));
    expect(a.title).toBe('NVDA: Pool too thin to judge');
    expect(a.level).toBe('unknown');
  });
  it('still warns when a thin pool is far off', async () => {
    const a = await answer(ticker, deps({ getPool: async () => ({ ...pool(40), priceUsd: 110 }) }));
    expect(a.level).toBe('far');
    expect(a.lines.join(' ')).toContain('very small');
  });
  it('unknown pool size is said out loud', async () => {
    const a = await answer(ticker, deps({ getPool: async () => pool(null) }));
    expect(a.lines.join(' ')).toContain('could not read the pool’s size');
  });
});

describe('pause flag', () => {
  const paused = async () => ({
    multiplier: E18,
    newMultiplier: E18,
    effectiveAt: 0,
    oraclePaused: true,
  });
  it('no fair verdict when the pause flag cannot be read', async () => {
    const a = await answer(ticker, deps({ chain: chain({ tokenState: async () => null }) }));
    expect(a.title).toBe('NVDA: Pause check failed');
  });
  it('no fair verdict when the chain library did not load', async () => {
    const a = await answer(ticker, deps({ chainRequired: true }));
    expect(a.title).toBe('NVDA: Pause check failed');
  });
  it('wallet rows respect a paused token', async () => {
    const a = await answer(
      { kind: 'wallet', address: OTHER },
      deps({ chain: chain({ tokenState: paused }) }),
    );
    expect(a.facts[0]![1]).toContain('Price feed is paused');
  });
});

describe('conflicting sources', () => {
  it('DexScreener over the limit removes "fair"', async () => {
    const a = await answer(ticker, deps({ getDex: dexAt(103) }));
    expect(a.title).toBe('NVDA: Price sources disagree');
  });
  it('a recent Chainlink reading over the limit removes "fair"', async () => {
    const now = new Date('2026-11-24T17:00:00Z').getTime() / 1000;
    const a = await answer(
      ticker,
      deps({ chain: chain({ feed: async () => ({ price: 103, updatedAt: now - 60 }) }) }),
    );
    expect(a.title).toBe('NVDA: Price sources disagree');
  });
  it('small differences stay fair', async () => {
    const a = await answer(ticker, deps({ getDex: dexAt(100.3) }));
    expect(a.title).toBe('NVDA: Fair price');
  });
  it('the limits live in the policy file', () => {
    expect(POLICY.crossCheck).toEqual({ dexPct: 1, feedPct: 1 });
    expect(POLICY.minPoolUsd).toBe(10000);
    expect(validatePolicy(POLICY).errors).toEqual([]);
  });
});

describe('inactive official tokens', () => {
  const inactive = deps({ assets: [{ ...asset, status: 'ASSET_STATUS_INACTIVE' }] });
  it.each([address(NVDA), ticker])('are official but not active (%#)', async (intent) => {
    const a = await answer(intent, inactive);
    expect(a.title).toContain('Official, but not active');
    expect(a.level).toBe('unknown');
  });
  it('stay in the loaded list', async () => {
    vi.resetModules();
    const raw = {
      tokenSymbol: 'OLD',
      status: 'ASSET_STATUS_INACTIVE',
      deployments: [{ chainId: 4663, contractAddress: OTHER }],
    };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ assets: [raw] })));
    const fresh = await import('../src/core/api');
    expect(await fresh.getAssets()).toHaveLength(1);
  });
});

describe('safety scan', () => {
  const scan = (s: object | null) =>
    answer(address(OTHER), deps({ getSecurity: async () => s as never }));
  const fact = (a: Awaited<ReturnType<typeof scan>>) =>
    a.facts.find((f) => f[0] === 'Safety scan (GoPlus)')?.[1];
  it('reports any buy or sell tax', async () => {
    const t = (await scan({ known: true, buyTax: 0.05, sellTax: 0.02 })).lines.join(' ');
    expect(t).toContain('buy tax 5%');
    expect(t).toContain('sell tax 2%');
  });
  it('no warnings is not a clean bill', async () => {
    expect(fact(await scan({ known: true }))).toContain('not proof');
  });
  it('a missing scan is shown, not hidden', async () => {
    expect(fact(await scan(null))).toContain('No data');
    expect(fact(await scan({ known: false }))).toContain('No data');
  });
});

describe('unlisted tokens are always red', () => {
  const check = (info: object, over: Partial<Deps> = {}) =>
    answer(
      address(OTHER),
      deps({
        chain: chain({
          codeInfo: async () => ({ code: '0x6001', beaconSlot: '0x', isToken: true, ...info }),
        }),
        ...over,
      }),
    );
  it('even an unrelated token is red, without being called a lookalike', async () => {
    const a = await check({ symbol: 'USDG', name: 'Global Dollar' });
    expect(a.title).toBe('Not an official Stock Token');
    expect(a.level).toBe('fake');
    expect(a.lines.join(' ')).toContain('Do not treat it as the real stock');
  });
  it.each(['NVDA', 'nvda', ' NVDA ', '$NVDA', 'N​VDA', 'NVDА', 'ＮＶＤＡ'])(
    'reads the ticker from the chain and catches %j',
    async (symbol) => {
      const a = await check({ symbol });
      expect(a.title).toBe('Fake: lookalike ticker');
      expect(a.level).toBe('fake');
    },
  );
  it('a name claiming to be a Robinhood Token is red', async () => {
    const a = await check({ symbol: 'ZZZ', name: 'Apple • Robinhood Token' });
    expect(a.level).toBe('fake');
  });
  it('a honeypot warning is red', async () => {
    const a = await check({}, { getSecurity: async () => ({ known: true, honeypot: true }) });
    expect(a.level).toBe('fake');
  });
});

describe('market holidays and early closes (NYSE calendar)', () => {
  it.each([
    ['2026-11-26T17:00:00Z', 'closed'], // Thanksgiving noon
    ['2026-11-26T02:00:00Z', 'closed'], // Wed 21:00 ET: Thursday's overnight
    ['2026-11-27T02:00:00Z', 'overnight'], // Thu 21:00 ET: Friday's overnight
    ['2026-11-27T17:00:00Z', 'market'], // half day, 12:00 ET
    ['2026-11-27T19:00:00Z', 'extended'], // half day, 14:00 ET
    ['2026-07-03T15:00:00Z', 'closed'],
    ['2027-03-26T15:00:00Z', 'closed'],
    ['2026-11-24T17:00:00Z', 'market'],
  ])('%s is %s', (at, session) => {
    expect(sessionOf(new Date(at))).toBe(session);
  });
});

describe('new labels are explained', () => {
  it.each([
    'NVDA: Pool too thin to judge',
    'NVDA: Price sources disagree',
    'NVDA: Pause check failed',
    'NVDA: Official, but not active',
    'Official list unavailable',
  ])('%s', (t) => {
    expect(explain(t)).not.toBeNull();
  });
});
