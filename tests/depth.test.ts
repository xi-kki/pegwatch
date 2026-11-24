import { describe, expect, it } from 'vitest';
import { bookImpact, nextCorpAction, sessionOf, sessionLabel, walkBook } from '../src/core/depth';

describe('walkBook', () => {
  const asks: Array<[number, number]> = [
    [100, 10],
    [101, 10],
    [102, 10],
  ];
  it('fills inside one level at that price', () => {
    const w = walkBook(asks, 500);
    expect(w.filled).toBeCloseTo(500, 6);
    expect(w.avg).toBeCloseTo(100, 6);
  });
  it('walks across levels', () => {
    const w = walkBook(asks, 1500);
    expect(w.filled).toBeCloseTo(1500, 6);
    expect(w.avg).toBeGreaterThan(100);
    expect(w.avg).toBeLessThan(101.5);
  });
  it('reports partial fill when the book is too thin', () => {
    const w = walkBook(asks, 1e9);
    expect(w.filled).toBeCloseTo(100 * 10 + 101 * 10 + 102 * 10, 6);
  });
});

describe('bookImpact', () => {
  const bids: Array<[number, number]> = [
    [99.9, 50],
    [99.5, 50],
  ];
  const asks: Array<[number, number]> = [
    [100.1, 50],
    [100.5, 50],
  ];
  it('small buy costs about half the spread', () => {
    const r = bookImpact(bids, asks, 1000, 'buy');
    expect(r.impactPct!).toBeCloseTo(0.1, 1);
    expect(r.mid).toBeCloseTo(100, 6);
  });
  it('too big for the visible book gives no impact number', () => {
    const r = bookImpact(bids, asks, 1e7, 'buy');
    expect(r.impactPct).toBeNull();
    expect(r.coveredUsd).toBeGreaterThan(0);
  });
  it('empty book is safe', () => {
    expect(bookImpact([], [], 1000, 'buy').impactPct).toBeNull();
  });
});

describe('sessionOf (New York time)', () => {
  it('regular session midday', () => {
    expect(sessionOf(new Date('2026-11-24T17:00:00Z'))).toBe('market');
  });
  it('after-hours evening is extended', () => {
    expect(sessionOf(new Date('2026-11-25T00:30:00Z'))).toBe('extended'); // 19:30 ET Tue
  });
  it('late night is overnight', () => {
    expect(sessionOf(new Date('2026-11-25T03:00:00Z'))).toBe('overnight'); // 22:00 ET Tue
  });
  it('saturday is closed', () => {
    expect(sessionOf(new Date('2026-11-28T17:00:00Z'))).toBe('closed');
  });
  it('labels read plainly', () => {
    expect(sessionLabel('market')).toMatch(/regular/i);
    expect(sessionLabel('closed')).toMatch(/closed/i);
  });
});

describe('nextCorpAction', () => {
  const list = [
    {
      type: 'CORPORATE_ACTION_TYPE_CASH_DIVIDEND',
      status: 'CORPORATE_ACTION_STATUS_IN_PROGRESS',
      processDate: { year: 2026, month: 12, day: 23 },
      tokenSymbol: 'KSS',
      details: { cashDividend: { rate: '0.125' } },
    },
    {
      type: 'CORPORATE_ACTION_TYPE_CASH_DIVIDEND',
      status: 'CORPORATE_ACTION_STATUS_COMPLETED',
      processDate: { year: 2026, month: 1, day: 5 },
      tokenSymbol: 'KSS',
      details: { cashDividend: { rate: '0.1' } },
    },
  ];
  it('picks the upcoming action for the symbol', () => {
    const t = nextCorpAction(list, 'KSS', new Date('2026-11-25T00:00:00Z'));
    expect(t).toContain('0.125');
    expect(t).toContain('2026-12-23');
  });
  it('returns null when none', () => {
    expect(nextCorpAction(list, 'NVDA', new Date('2026-11-25T00:00:00Z'))).toBeNull();
  });
});
