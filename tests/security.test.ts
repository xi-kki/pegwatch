import { describe, expect, it } from 'vitest';
import { shareExposure } from '../src/core/exposure';
import { matchTopic } from '../src/core/learn';
import { parseQuery } from '../src/core/query';
import { judgeTrade } from '../src/core/verdict';

const known = new Set(['NVDA', 'TSLA']);

describe('hostile input', () => {
  it('parser stays fast on adversarial strings (no catastrophic backtracking)', () => {
    const inputs = [
      '1'.repeat(20000) + 'k',
      '$'.repeat(5000),
      'buy ' + '9,'.repeat(5000) + ' NVDA',
      'a'.repeat(20000),
      ' '.repeat(20000) + 'NVDA',
    ];
    const t0 = performance.now();
    for (const i of inputs) {
      parseQuery(i, known);
      matchTopic(i);
    }
    expect(performance.now() - t0).toBeLessThan(1500);
  });
  it('absurd amounts never produce NaN or Infinity output', () => {
    const v = judgeTrade(Number('9'.repeat(400)), 1_000_000);
    expect(v.level).toBe('unknown');
    expect(judgeTrade(Number.NaN, 1_000_000).level).toBe('unknown');
    expect(judgeTrade(-5, 1_000_000).level).toBe('unknown');
    expect(shareExposure(Number('9'.repeat(400)), '1')).toBe(0);
  });
  it('object-prototype keys are not topics or tickers', () => {
    expect(matchTopic('__proto__ constructor toString')).toBeNull();
    expect(parseQuery('constructor', known).kind).toBe('unknown');
  });
});
