import { describe, expect, it, vi } from 'vitest';
import { findFeed } from '../src/chain/reads';
import { answer, type Deps } from '../src/core/answer';
import type { ChainDeps } from '../src/core/chain-types';
import { parseQuery } from '../src/core/query';

const NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
const WALLET = '0x1111111111111111111111111111111111111111';
const E18 = 10n ** 18n;

const chain = (over: Partial<ChainDeps> = {}): ChainDeps => ({
  tokenState: async () => ({
    multiplier: E18,
    newMultiplier: E18,
    effectiveAt: 0,
    oraclePaused: false,
  }),
  feed: async () => ({ price: 100, updatedAt: 1795615000 }),
  quote: async () => ({ impactPct: 7.1, fee: 500, fairUsd: 33000 }),
  codeInfo: async () => ({ code: '0x', beaconSlot: '0x', isToken: false }),
  holdings: async () => ({
    balances: [
      { symbol: 'NVDA', contract: NVDA, raw: 10n * E18, multiplier: (1042n * E18) / 1000n },
    ],
    failed: 0,
  }),
  ...over,
});

const deps = (c: ChainDeps): Deps => ({
  assets: [
    {
      tokenSymbol: 'NVDA',
      tokenName: 'NVIDIA • Robinhood Token',
      currentMultiplier: '1.042',
      pendingMultiplier: '',
      status: 'ASSET_STATUS_ACTIVE',
      contract: NVDA,
    },
  ],
  getQuote: async () => ({ symbol: 'NVDA', tokenMid: 100, halted: false }),
  getPool: vi.fn(async () => ({ priceUsd: 100, reserveUsd: 1_900_000, name: null, symbol: null })),
  getSecurity: vi.fn(async () => null),
  getDex: vi.fn(async () => null),
  getSource: vi.fn(async () => null),
  now: () => new Date('2026-11-24T17:00:00Z'),
  chain: c,
});

describe('wallet paste', () => {
  it('shows holdings and share exposure', async () => {
    const a = await answer({ kind: 'address', address: WALLET }, deps(chain()));
    expect(a.title).toContain('What you actually hold');
    expect(a.facts[0]![1]).toContain('10 tokens = 10.42 shares');
  });
  it('never sends a wallet address to third-party token services', async () => {
    const d = deps(chain());
    await answer({ kind: 'address', address: WALLET }, d);
    expect(d.getSecurity).not.toHaveBeenCalled();
    expect(d.getSource).not.toHaveBeenCalled();
    expect(d.getDex).not.toHaveBeenCalled();
    expect(d.getPool).not.toHaveBeenCalledWith(WALLET);
  });
  it('also sends nothing out when the address type cannot be read', async () => {
    const d = deps(chain({ codeInfo: async () => null }));
    const a = await answer({ kind: 'address', address: WALLET }, d);
    expect(a.title).toContain('Not on the official list');
    expect(d.getPool).not.toHaveBeenCalled();
    expect(d.getSecurity).not.toHaveBeenCalled();
    expect(d.getSource).not.toHaveBeenCalled();
  });
  it('a failed read never looks like an empty wallet', async () => {
    const a = await answer(
      { kind: 'wallet', address: WALLET },
      deps(chain({ holdings: async () => null })),
    );
    expect(a.title).toBe('Could not read this wallet');
  });
  it('parses "wallet 0x…" for smart wallets', () => {
    expect(parseQuery(`wallet ${WALLET}`, new Set())).toEqual({ kind: 'wallet', address: WALLET });
    expect(parseQuery(WALLET, new Set())).toEqual({ kind: 'address', address: WALLET });
  });
});

describe('answers with chain data', () => {
  it('trade uses the live pool quote, not the old estimate', async () => {
    const a = await answer({ kind: 'trade', ticker: 'NVDA', usd: 500_000 }, deps(chain()));
    expect(a.level).toBe('far');
    expect(a.facts).toContainEqual(['Price impact (live quote)', '7.10%']);
  });
  it('falls back to a clearly rough estimate when no quote exists', async () => {
    const a = await answer(
      { kind: 'trade', ticker: 'NVDA', usd: 500_000 },
      deps(chain({ quote: async () => null })),
    );
    expect(a.lines.join(' ')).toContain('rough estimate');
  });
  it('a paused price feed stops a fair verdict', async () => {
    const paused = chain({
      tokenState: async () => ({
        multiplier: E18,
        newMultiplier: E18,
        effectiveAt: 0,
        oraclePaused: true,
      }),
    });
    const a = await answer({ kind: 'ticker', ticker: 'NVDA' }, deps(paused));
    expect(a.level).toBe('unknown');
    expect(a.title).toContain('paused');
  });
  it('shows the feed and the rule version', async () => {
    const a = await answer({ kind: 'ticker', ticker: 'NVDA' }, deps(chain()));
    const keys = a.facts.map((f) => f[0]);
    expect(keys).toContain('Chainlink feed (on-chain)');
    expect(keys).toContain('Rules used');
  });
  it('copycat answer includes bytecode evidence', async () => {
    const c = chain({
      codeInfo: async () => ({ code: '0x6001', beaconSlot: '0x', isToken: true }),
    });
    const a = await answer({ kind: 'address', address: WALLET }, deps(c));
    expect(a.level).toBe('fake');
    expect(a.lines.join(' ')).toContain('does not match the code');
  });
});

describe('findFeed', () => {
  const list = [
    { name: 'Robinhood NVDA (24/7)', proxyAddress: WALLET },
    { name: 'Robinhood NVDA / USD', proxyAddress: NVDA },
  ];
  it('uses the standard feed, never the 24/7 variant', () => {
    expect(findFeed(list, 'NVDA')).toBe(NVDA);
    expect(findFeed(list.slice(0, 1), 'NVDA')).toBeNull();
  });
});

describe('unavailable pool price', () => {
  const down = async () => ({ priceUsd: null, reserveUsd: null, name: null, symbol: null });
  it('does not claim there is no pool when the source may just be busy', async () => {
    const a = await answer({ kind: 'ticker', ticker: 'NVDA' }, { ...deps(chain()), getPool: down });
    expect(a.title).toContain('Pool price unavailable');
    expect(a.lines.join(' ')).toContain('may be busy');
  });
  it('wallet falls back to the second price source', async () => {
    const a = await answer(
      { kind: 'wallet', address: WALLET },
      {
        ...deps(chain()),
        getPool: down,
        getDex: async () => ({
          pairs: [{ dex: 'x', price: 100, liq: 50_000, vol: 1, quote: 'USDG' }],
        }),
      },
    );
    expect(a.facts[0]![1]).toContain('pool gap +0.00%');
  });
});

describe('smart wallets pasted without the word "wallet"', () => {
  const smart = () =>
    chain({ codeInfo: async () => ({ code: '0x6001', beaconSlot: '0x', isToken: false }) });
  it('shows holdings and sends the address to no outside service', async () => {
    const d = deps(smart());
    const a = await answer({ kind: 'address', address: WALLET }, d);
    expect(a.facts[0]![1]).toContain('10 tokens = 10.42 shares');
    expect(a.lines[0]).toContain('not a token');
    expect(d.getSecurity).not.toHaveBeenCalled();
    expect(d.getSource).not.toHaveBeenCalled();
    expect(d.getDex).not.toHaveBeenCalled();
    expect(d.getPool).not.toHaveBeenCalledWith(WALLET);
  });
  it('still scans contracts that behave like tokens', async () => {
    const c = chain({
      codeInfo: async () => ({ code: '0x6001', beaconSlot: '0x', isToken: true }),
    });
    const d = deps(c);
    await answer({ kind: 'address', address: WALLET }, d);
    expect(d.getSecurity).toHaveBeenCalledWith(WALLET);
    expect(d.getSource).toHaveBeenCalledWith(WALLET);
  });
});

describe('wide reference quote (real NVDA overnight data, 2026-11-26)', () => {
  const wide = async () => ({
    symbol: 'NVDA',
    tokenMid: 143.17,
    bid: 134.82,
    ask: 151.51,
    halted: false,
  });
  const at = () => ({
    // No feed: these tests cover what the quote alone can say.
    ...deps(chain({ feed: async () => null })),
    getQuote: wide,
    getPool: async () => ({ priceUsd: 151.63, reserveUsd: 1_900_000, name: null, symbol: null }),
  });
  it('does not call the token overpriced', async () => {
    const a = await answer({ kind: 'ticker', ticker: 'NVDA' }, at());
    expect(a.level).toBe('unknown');
    expect(a.title).toBe('NVDA: Reference price unclear');
    expect(a.gapPct).toBeNull();
    expect(a.facts).toContainEqual(['Robinhood quote (bid to ask)', '$134.82 to $151.51']);
    expect(a.facts.map((f) => f[0])).not.toContain('Real stock (token-adjusted)');
  });
  it('shows a value range in a wallet instead of a false gap', async () => {
    const a = await answer({ kind: 'wallet', address: WALLET }, at());
    expect(a.facts[0]![1]).toContain('Reference price unclear');
    expect(a.facts[0]![1]).toContain('$1,348.2 to $1,515.1');
    expect(a.facts[0]![1]).not.toContain('pool gap');
  });
  it('keeps judging a tight quote', async () => {
    const a = await answer(
      { kind: 'ticker', ticker: 'NVDA' },
      {
        ...at(),
        getQuote: async () => ({
          symbol: 'NVDA',
          tokenMid: 151.6,
          bid: 151.5,
          ask: 151.7,
          halted: false,
        }),
      },
    );
    expect(a.level).toBe('fair');
  });
});
