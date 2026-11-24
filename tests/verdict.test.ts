import { describe, expect, it } from 'vitest';
import { isUsMarketOpen, judge } from '../src/core/verdict';

describe('isUsMarketOpen', () => {
  it('open on a weekday midday ET', () => {
    expect(isUsMarketOpen(new Date('2026-11-24T17:00:00Z'))).toBe(true); // 12:00 ET Tue
  });
  it('closed at night ET', () => {
    expect(isUsMarketOpen(new Date('2026-11-25T03:00:00Z'))).toBe(false);
  });
  it('closed on Saturday', () => {
    expect(isUsMarketOpen(new Date('2026-11-28T17:00:00Z'))).toBe(false);
  });
});

describe('judge', () => {
  const base = { halted: false, marketOpen: true };
  it('fair under 0.5%', () => {
    const v = judge({ ...base, market: 100.3, reference: 100 });
    expect(v.level).toBe('fair');
    expect(v.gapPct).toBeCloseTo(0.3, 5);
  });
  it('slight between 0.5% and 2%', () => {
    expect(judge({ ...base, market: 101.2, reference: 100 }).level).toBe('slight');
  });
  it('far above 2%, premium', () => {
    const v = judge({ ...base, market: 104, reference: 100 });
    expect(v.level).toBe('far');
    expect(v.direction).toBe('premium');
  });
  it('far below 2%, discount', () => {
    const v = judge({ ...base, market: 96, reference: 100 });
    expect(v.level).toBe('far');
    expect(v.direction).toBe('discount');
  });
  it('unknown without market price', () => {
    expect(judge({ ...base, market: null, reference: 100 }).level).toBe('unknown');
  });
  it('unknown without reference price', () => {
    expect(judge({ ...base, market: 100, reference: null }).level).toBe('unknown');
  });
  it('halted is unknown', () => {
    expect(judge({ market: 100, reference: 100, halted: true, marketOpen: true }).level).toBe(
      'unknown',
    );
  });
  it('closed market adds a caution note', () => {
    const v = judge({ market: 100.3, reference: 100, halted: false, marketOpen: false });
    expect(v.detail.toLowerCase()).toContain('closed');
  });
});
