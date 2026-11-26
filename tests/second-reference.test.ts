import { describe, expect, it } from 'vitest';
import { toDriftRow } from '../src/core/drift';
import { spreadPct } from '../src/core/spread';
import { judge } from '../src/core/verdict';

// Quote 134.82 to 151.51: a pool at 151 is inside it, so the quote alone cannot judge it.
const BID = 134.82;
const ASK = 151.51;
const base = {
  reference: (BID + ASK) / 2,
  referenceSpreadPct: spreadPct(BID, ASK),
  halted: false,
  marketOpen: false,
  session: 'overnight' as const,
};

describe('second reference closes part of the wide-quote blind spot', () => {
  it('warns when a recent feed shows the pool is far above it', () => {
    const v = judge({ ...base, market: 151, secondReference: 135 });
    expect(v.level).toBe('far');
    expect(v.headline).toBe('Overpriced vs Chainlink');
    expect(v.gapAgainst).toBe('chainlink');
    expect(v.gapPct).toBeCloseTo((151 / 135 - 1) * 100, 6);
  });
  it('warns about a discount too, with a smaller level for a smaller gap', () => {
    const v = judge({ ...base, market: 140, secondReference: 141.5 });
    expect(v.level).toBe('slight');
    expect(v.direction).toBe('discount');
  });
  it('can never turn a price fair', () => {
    const v = judge({ ...base, market: 151, secondReference: 151.1 });
    expect(v.level).toBe('unknown');
  });
  it('without a recent feed the blind spot stays, and says unclear', () => {
    expect(judge({ ...base, market: 151 }).level).toBe('unknown');
    expect(judge({ ...base, market: 151, secondReference: null }).level).toBe('unknown');
  });
  it('a price outside the whole quote keeps that warning even if the feed agrees with it', () => {
    const v = judge({ ...base, market: 200, secondReference: 200 });
    expect(v.level).toBe('far');
    expect(v.gapIsMinimum).toBe(true);
  });
  it('is ignored when the quote is tight', () => {
    const v = judge({
      market: 100.1,
      reference: 100,
      secondReference: 80,
      halted: false,
      marketOpen: true,
    });
    expect(v.level).toBe('fair');
  });
  it('history stores no gap number measured against the second reference', () => {
    const row = toDriftRow({
      ...base,
      at: new Date(),
      token: '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC', // gitleaks:allow public contract
      symbol: 'NVDA',
      market: 151,
      liquidityUsd: 1,
      secondReference: 135,
    } as never);
    expect(row.gapBps).toBeNull();
  });
});
