import { describe, expect, it, vi } from 'vitest';
import { chainDeps } from '../src/chain/reads';
import { answer, type Deps } from '../src/core/answer';
import type { ChainDeps } from '../src/core/chain-types';
import { parseQuery } from '../src/core/query';
import { priceImpactPct } from '../src/core/quote';

const NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
const known = new Set(['NVDA']);

describe('sell side', () => {
  it('is read from the question; buys keep their old shape', () => {
    expect(parseQuery('sell $50,000 of NVDA', known)).toEqual({
      kind: 'trade',
      ticker: 'NVDA',
      usd: 50000,
      side: 'sell',
    });
    expect(parseQuery('sell 10 NVDA', known)).toMatchObject({ tokens: 10, side: 'sell' });
    expect(parseQuery('buy $50,000 of NVDA', known)).toEqual({
      kind: 'trade',
      ticker: 'NVDA',
      usd: 50000,
    });
  });

  it('impact on a sell means receiving less per token', () => {
    // Probe gets $100 per token, the big sale only $93.
    expect(priceImpactPct({ usd: 10, tokens: 0.1 }, { usd: 930, tokens: 10 }, 'sell')).toBeCloseTo(
      7,
      6,
    );
  });

  it('quotes token to USDG on the chain for a sell', async () => {
    const calls: Array<{ tokenIn: string; tokenOut: string; amountIn: bigint }> = [];
    // A fake pool at $100 per token that pays 10% less on sales above 1 token.
    const client = {
      simulateContract: vi.fn(async ({ args }: any) => {
        const p = args[0];
        calls.push(p);
        const selling = p.tokenIn === NVDA;
        if (!selling) {
          return { result: [(p.amountIn * 10n ** 12n) / 100n] };
        }
        const usdg = (p.amountIn * 100n) / 10n ** 12n;
        return { result: [p.amountIn > 10n ** 18n ? (usdg * 9n) / 10n : usdg] };
      }),
    };
    const q = await chainDeps(client as never).quote(NVDA, 1000, 'sell');
    expect(q!.impactPct).toBeCloseTo(10, 4);
    expect(q!.fairUsd).toBeGreaterThan(50);
    expect(q!.fairUsd).toBeLessThanOrEqual(101);
    expect(calls.some((c) => c.tokenIn === NVDA)).toBe(true);
  });

  const deps = (quote: ChainDeps['quote']): Deps => ({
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
    getQuote: async () => ({ symbol: 'NVDA', tokenMid: 100, halted: false }),
    getPool: async () => ({ priceUsd: 100, reserveUsd: 1e6, name: null, symbol: null }),
    now: () => new Date('2026-11-24T17:00:00Z'),
    chain: { quote } as unknown as ChainDeps,
  });

  it('answers a sell with a sell quote and sell wording', async () => {
    const quote = vi.fn(async () => ({ impactPct: 7, fee: 500, fairUsd: 30000 }));
    const a = await answer(
      { kind: 'trade', ticker: 'NVDA', usd: 500_000, side: 'sell' },
      deps(quote),
    );
    expect(quote).toHaveBeenCalledWith(NVDA, 500_000, 'sell');
    const text = a.lines.join(' ');
    expect(text).toContain('A sale this size');
    expect(text).toContain('as a sale for USDG');
    expect(text).not.toContain('as a buy');
    expect(a.facts.some(([k]) => k.startsWith('Fair sell size'))).toBe(true);
  });

  it('says so when a sell can only be roughly estimated', async () => {
    const a = await answer(
      { kind: 'trade', ticker: 'NVDA', usd: 500_000, side: 'sell' },
      deps(async () => null),
    );
    expect(a.lines.join(' ')).toContain('rough estimate');
  });
});
