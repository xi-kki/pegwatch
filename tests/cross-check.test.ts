import { afterEach, describe, expect, it, vi } from 'vitest';
import file from '../policy/policy-v1.3.json';
import { dexDisagreementPct, feedDisagreementPct } from '../src/core/cross-check';
import { POLICY, type Policy } from '../src/core/policy';
import { validatePolicy } from '../src/node/validate';

const withLimits = (dexPct: number, feedPct: number): Policy => ({
  ...POLICY,
  crossCheck: { dexPct, feedPct },
});

describe('cross-check limits come from the policy', () => {
  it('DexScreener: reports the gap only above the limit, in either direction', () => {
    expect(dexDisagreementPct(100, 103, withLimits(1, 1))).toBeCloseTo(3);
    expect(dexDisagreementPct(100, 97, withLimits(1, 1))).toBeCloseTo(3);
    expect(dexDisagreementPct(100, 103, withLimits(5, 1))).toBeNull();
  });
  it('Chainlink: reports the gap only above the limit', () => {
    expect(feedDisagreementPct(103, 100, withLimits(1, 1))).toBeCloseTo(3);
    expect(feedDisagreementPct(103, 100, withLimits(1, 5))).toBeNull();
  });
  it('missing or bad prices give null', () => {
    for (const [a, b] of [
      [null, 100],
      [100, null],
      [0, 100],
      [100, Number.NaN],
    ] as const) {
      expect(dexDisagreementPct(a, b)).toBeNull();
      expect(feedDisagreementPct(a, b)).toBeNull();
    }
  });
  it('the shipped policy uses the file values and matches the schema', () => {
    expect(POLICY.crossCheck).toEqual(file.crossCheck);
    expect(validatePolicy(POLICY).errors).toEqual([]);
  });
  it('the schema rejects a missing or non-positive limit', () => {
    const missing: Partial<Policy> = structuredClone(POLICY);
    delete missing.crossCheck;
    expect(validatePolicy(missing).ok).toBe(false);
    expect(validatePolicy(withLimits(0, 1)).ok).toBe(false);
  });
});

describe('editing the file changes the app', () => {
  afterEach(() => {
    vi.doUnmock('../policy/policy-v1.3.json');
    vi.resetModules();
  });

  async function warnings(crossCheck: { dexPct: number; feedPct: number }) {
    vi.resetModules();
    vi.doMock('../policy/policy-v1.3.json', () => ({ default: { ...file, crossCheck } }));
    const { answer } = await import('../src/core/answer');
    const now = new Date('2026-11-24T17:00:00Z');
    const a = await answer(
      { kind: 'ticker', ticker: 'NVDA' },
      {
        assets: [
          {
            tokenSymbol: 'NVDA',
            tokenName: 'NVIDIA',
            currentMultiplier: '1',
            pendingMultiplier: '',
            status: 'ASSET_STATUS_ACTIVE',
            contract: '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC',
          },
        ],
        getQuote: async () => ({ symbol: 'NVDA', tokenMid: 100, halted: false }),
        getPool: async () => ({ priceUsd: 100, reserveUsd: 1_000_000, name: null, symbol: null }),
        getDex: async () => ({
          pairs: [{ dex: 'uniswap', price: 103, liq: 1_000_000, vol: 1, quote: 'USDG' }],
        }),
        chain: {
          tokenState: async () => null,
          feed: async () => ({ price: 103, updatedAt: now.getTime() / 1000 - 60 }),
          quote: async () => null,
          codeInfo: async () => null,
          holdings: async () => null,
        },
        now: () => now,
      },
    );
    return a.lines.join(' ');
  }

  it('tight limits warn, and say the limit from the file', async () => {
    const text = await warnings({ dexPct: 1.5, feedPct: 2 });
    expect(text).toContain('Two price sources disagree by 3.00%');
    expect(text).toContain('differ by more than 2%');
  });
  it('loose limits stay quiet', async () => {
    const text = await warnings({ dexPct: 10, feedPct: 10 });
    expect(text).not.toContain('disagree');
    expect(text).not.toContain('differ by more than');
  });
});
