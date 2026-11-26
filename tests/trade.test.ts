import { describe, expect, it } from 'vitest';
import { answer, type Deps } from '../src/core/answer';
import { parseQuery } from '../src/core/query';
import { judgeTrade, maxTradeUsd } from '../src/core/verdict';

describe('judgeTrade', () => {
  it('small trade in a deep pool is fine', () => {
    const v = judgeTrade(100, 1_000_000);
    expect(v.level).toBe('fair');
    expect(v.impactPct!).toBeLessThan(0.05);
    expect(v.chunks).toBe(1);
  });
  it('mid trade should be split', () => {
    const v = judgeTrade(4_000, 1_000_000);
    expect(v.level).toBe('slight');
  });
  it('big trade in a thin pool is too big and suggests chunks', () => {
    const v = judgeTrade(100_000, 200_000);
    expect(v.level).toBe('far');
    expect(v.chunks).toBeGreaterThan(5);
    expect(v.detail.toLowerCase()).toContain('split');
  });
  it('unknown liquidity is unknown', () => {
    expect(judgeTrade(1_000, null).level).toBe('unknown');
    expect(judgeTrade(1_000, 0).level).toBe('unknown');
  });
  it('maxTradeUsd stays under the target impact', () => {
    const reserve = 1_000_000;
    const max = maxTradeUsd(reserve);
    expect(judgeTrade(max, reserve).impactPct!).toBeLessThanOrEqual(0.5001);
    expect(judgeTrade(max * 2, reserve).level).not.toBe('fair');
  });
});

describe('parseQuery trades', () => {
  const known = new Set(['NVDA', 'TSLA', 'SPY']);
  it('parses dollar amounts', () => {
    expect(parseQuery('buy $50,000 of NVDA', known)).toEqual({
      kind: 'trade',
      ticker: 'NVDA',
      usd: 50000,
    });
    expect(parseQuery('I want to buy 50k nvda', known)).toEqual({
      kind: 'trade',
      ticker: 'NVDA',
      usd: 50000,
    });
    expect(parseQuery('sell $2.5M TSLA', known)).toEqual({
      kind: 'trade',
      ticker: 'TSLA',
      usd: 2_500_000,
      side: 'sell',
    });
  });
  it('plain number with trade word means tokens', () => {
    expect(parseQuery('buy 10 NVDA', known)).toEqual({ kind: 'trade', ticker: 'NVDA', tokens: 10 });
  });
  it('holding phrase is still a holding', () => {
    expect(parseQuery('I hold 10 TSLA', known)).toEqual({
      kind: 'holding',
      amount: 10,
      ticker: 'TSLA',
    });
  });
});

describe('answer trade', () => {
  const NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
  const deps = (reserve: number | null): Deps => ({
    assets: [
      {
        tokenSymbol: 'NVDA',
        tokenName: 'NVIDIA • Robinhood Token',
        currentMultiplier: '1',
        pendingMultiplier: '',
        status: 'ASSET_STATUS_ACTIVE',
        contract: NVDA,
      },
    ],
    getQuote: async () => ({ symbol: 'NVDA', tokenMid: 150, halted: false }),
    getPool: async () => ({ priceUsd: 150.1, name: 'NVIDIA', symbol: 'NVDA', reserveUsd: reserve }),
    now: () => new Date('2026-11-24T17:00:00Z'),
  });
  it('large trade on thin pool warns and lists facts', async () => {
    const a = await answer({ kind: 'trade', ticker: 'NVDA', usd: 250_000 }, deps(300_000));
    expect(a.level).toBe('far');
    expect(a.facts.map(([k]) => k)).toEqual(
      expect.arrayContaining(['Trade size', 'Pool liquidity', 'Est. price impact']),
    );
    expect(a.lines.join(' ')).toMatch(/Lighter|order book/i);
  });
  it('token count converts to dollars', async () => {
    const a = await answer({ kind: 'trade', ticker: 'NVDA', tokens: 10 }, deps(5_000_000));
    expect(a.facts.find(([k]) => k === 'Trade size')?.[1]).toContain('1,50');
  });
  it('ticker answer now shows pool liquidity and best size', async () => {
    const a = await answer({ kind: 'ticker', ticker: 'NVDA' }, deps(1_000_000));
    expect(a.facts.map(([k]) => k)).toEqual(
      expect.arrayContaining(['Pool liquidity', 'Fair trade size (under 0.5% impact, rough)']),
    );
  });
});
