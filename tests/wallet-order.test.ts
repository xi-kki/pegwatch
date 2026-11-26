import { describe, expect, it, vi } from 'vitest';
import { answer, type Deps } from '../src/core/answer';
import type { ChainDeps } from '../src/core/chain-types';

const E18 = 10n ** 18n;
const WALLET = '0x1111111111111111111111111111111111111111';

// A to J are worth $10 to $100. ZBIG is last in the alphabet and by far the largest.
// AAA is dust, and QQ has no quote.
const held: Array<[string, bigint]> = [
  ['AAA', 1n],
  ...'BCDEFGHIJK'.split('').map((c, i): [string, bigint] => [c, BigInt(i + 1) * E18]),
  ['QQ', 5n * E18],
  ['ZBIG', 1000n * E18],
];
const address = (i: number) => `0x${String(i + 1).padStart(40, '0')}`;

function deps() {
  const chain = {
    feed: async () => null,
    tokenState: async () => ({
      multiplier: E18,
      newMultiplier: E18,
      effectiveAt: 0,
      oraclePaused: false,
    }),
    codeInfo: async () => null,
    holdings: async () => ({
      balances: held.map(([symbol, raw], i) => ({
        symbol,
        contract: address(i),
        raw,
        multiplier: E18,
      })),
      failed: 0,
    }),
  } as unknown as ChainDeps;
  return {
    // A loaded official list. Without one the app refuses to answer.
    assets: [
      {
        tokenSymbol: 'ZBIG',
        tokenName: 'ZBIG',
        currentMultiplier: '1',
        pendingMultiplier: '',
        status: 'ASSET_STATUS_ACTIVE',
        contract: address(held.length - 1),
      },
    ],
    chain,
    now: () => new Date('2026-11-24T17:00:00Z'),
    getQuote: vi.fn(async (symbol: string) => {
      if (symbol === 'QQ') {
        throw new Error('429');
      }
      return { symbol, tokenMid: 10, bid: 10, ask: 10, halted: false };
    }),
    getPool: vi.fn(async (_contract: string) => ({ priceUsd: 10.5, name: null, symbol: null })),
  } satisfies Deps;
}
const run = (d: Deps) => answer({ kind: 'wallet', address: WALLET }, d);

describe('wallet price checks go to the largest holdings', () => {
  it('checks the largest holding first, wherever it sits in the alphabet', async () => {
    const a = await run(deps());
    expect(a.facts[0]![0]).toBe('ZBIG');
    expect(a.facts[0]![1]).toContain('pool gap +5.00%');
  });
  it('spends at most 8 pool checks, and none on dust', async () => {
    const d = deps();
    await run(d);
    expect(d.getPool).toHaveBeenCalledTimes(8);
    expect(d.getPool).not.toHaveBeenCalledWith(address(0));
  });
  it('values every holding, and says which ones were not price-checked', async () => {
    const a = await run(deps());
    const row = (s: string) => a.facts.find((f) => f[0] === s)![1];
    expect(row('B')).toContain('about $10');
    expect(row('B')).toContain('price not checked');
    expect(row('AAA')).toContain('under $1');
    expect(a.lines.join(' ')).toContain('8 largest');
  });
  it('does not treat a missing quote as small: it says the value is unknown', async () => {
    const a = await run(deps());
    expect(a.facts.find((f) => f[0] === 'QQ')![1]).toContain('value unknown');
    expect(a.lines.join(' ')).toContain('1 holding(s) could not be valued');
  });
  it('lists every holding once', async () => {
    const a = await run(deps());
    expect(new Set(a.facts.map((f) => f[0])).size).toBe(held.length);
    expect(a.facts).toHaveLength(held.length);
  });
});
