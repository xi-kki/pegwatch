import { describe, expect, it } from 'vitest';
import { answer, type Deps } from '../src/core/answer';
import type { ChainDeps } from '../src/core/chain-types';
import { toDriftRow } from '../src/core/drift';
import { spreadPct } from '../src/core/spread';
import { judge } from '../src/core/verdict';
import { validateRow } from '../src/node/validate';

// Real NVDA overnight quote, 2026-11-26.
const BID = 134.82;
const ASK = 151.51;
const MID = (BID + ASK) / 2;
const wide = (market: number) =>
  judge({
    market,
    reference: MID,
    referenceSpreadPct: spreadPct(BID, ASK),
    halted: false,
    marketOpen: false,
    session: 'overnight',
  });

describe('wide quote: real mispricing is still reported', () => {
  it('far above even the highest quote is Overpriced, with the minimum gap', () => {
    const v = wide(200);
    expect(v.level).toBe('far');
    expect(v.headline).toBe('Overpriced');
    expect(v.gapIsMinimum).toBe(true);
    expect(v.gapPct).toBeCloseTo((200 / ASK - 1) * 100, 6);
    expect(v.detail).toContain('at least 32.00% above');
  });
  it('far below even the lowest quote is flagged as a discount', () => {
    const v = wide(120);
    expect(v.level).toBe('far');
    expect(v.direction).toBe('discount');
    expect(v.gapPct).toBeCloseTo((120 / BID - 1) * 100, 6);
  });
  it('a little outside the range is a smaller warning', () => {
    expect(wide(ASK * 1.01).level).toBe('slight');
    expect(wide(BID * 0.99).level).toBe('slight');
  });
  it('starts warning exactly at the fair limit', () => {
    expect(wide(ASK * 1.00501).level).toBe('slight');
    expect(wide(ASK * 1.00499).level).toBe('unknown');
  });
  it('inside the range is unclear, never fair, and shows how big the gap could be', () => {
    for (const price of [BID, MID, ASK, 151.63]) {
      expect(wide(price).level).toBe('unknown');
    }
    expect(wide(151.4).detail).toContain('-0.07% to +12.30%');
  });
  it('halts and paused feeds still come first', () => {
    const base = { market: 200, reference: MID, referenceSpreadPct: 11.7, marketOpen: false };
    expect(judge({ ...base, halted: true }).headline).toBe('Trading is paused');
    expect(judge({ ...base, halted: false, oraclePaused: true }).level).toBe('unknown');
  });
});

describe('wide quote in the app', () => {
  const NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
  const now = new Date('2026-11-26T01:16:00Z');
  const chain = (feedAgeSec: number): ChainDeps => ({
    tokenState: async () => null,
    quote: async () => null,
    codeInfo: async () => null,
    feed: async () => ({ price: 151.64, updatedAt: now.getTime() / 1000 - feedAgeSec }),
    holdings: async () => ({
      balances: [{ symbol: 'NVDA', contract: NVDA, raw: 10n ** 19n, multiplier: 10n ** 18n }],
      failed: 0,
    }),
  });
  const deps = (market: number, feedAgeSec = 600): Deps => ({
    assets: [
      {
        tokenSymbol: 'NVDA',
        tokenName: 'NVIDIA',
        currentMultiplier: '1',
        pendingMultiplier: '',
        status: 'ASSET_STATUS_ACTIVE',
        contract: NVDA,
      },
    ],
    getQuote: async () => ({ symbol: 'NVDA', tokenMid: MID, bid: BID, ask: ASK, halted: false }),
    getPool: async () => ({ priceUsd: market, reserveUsd: 1e6, name: null, symbol: null }),
    now: () => now,
    chain: chain(feedAgeSec),
  });
  const ticker = (d: Deps) => answer({ kind: 'ticker', ticker: 'NVDA' }, d);

  it('ticker warns, shows the quote range, and draws no exact-gap gauge', async () => {
    const a = await ticker(deps(200));
    expect(a.title).toBe('NVDA: Overpriced');
    expect(a.gapPct).toBeNull();
    expect(a.facts).toContainEqual(['Robinhood quote (bid to ask)', '$134.82 to $151.51']);
  });
  it('wallet carries the same warning', async () => {
    const a = await answer(
      { kind: 'wallet', address: '0x1111111111111111111111111111111111111111' },
      deps(200),
    );
    expect(a.facts[0]![1]).toContain('Overpriced');
    expect(a.facts[0]![1]).toContain('at least +32.00%');
  });
  it('adds a caution when a recent feed disagrees with a pool inside the range', async () => {
    const a = await ticker(deps(140));
    expect(a.level).toBe('unknown');
    expect(a.lines.join(' ')).toContain('7.68% below the Chainlink feed');
  });
  it('ignores an old feed', async () => {
    const a = await ticker(deps(140, 7200));
    expect(a.lines.join(' ')).not.toContain('below the Chainlink feed');
  });
});

describe('history stores only exact gaps', () => {
  it('keeps the warning level but no gap number for a minimum', () => {
    const row = toDriftRow({
      at: new Date(),
      token: '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC',
      symbol: 'NVDA',
      reference: MID,
      referenceSpreadPct: spreadPct(BID, ASK),
      market: 200,
      liquidityUsd: 1,
      session: 'overnight',
      halted: false,
    });
    expect(row.level).toBe('far');
    expect(row.gapBps).toBeNull();
    expect(validateRow(row).errors).toEqual([]);
  });
});
