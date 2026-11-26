import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateVerdictCheck } from '../scripts/gen-validators';
import { fromAlpaca } from '../src/core/market-state';
import { checkVerdict, judge } from '../src/core/verdict';
import { mockAlpaca } from './mocks/alpaca';

describe('market state from an Alpaca-shaped source (mock only)', () => {
  const at = (iso: string, over: Parameters<typeof mockAlpaca>[1] = {}) =>
    fromAlpaca(mockAlpaca(new Date(iso), over));
  it('maps pre-market, regular, post-market and closed', () => {
    expect(at('2026-11-24T13:00:00Z').state).toBe('pre');
    expect(at('2026-11-24T17:00:00Z').state).toBe('regular');
    expect(at('2026-11-24T22:00:00Z').state).toBe('post');
    expect(at('2026-11-28T17:00:00Z').state).toBe('closed');
  });
  it('a halt wins over the clock and never gives a fair verdict', () => {
    const m = at('2026-11-24T17:00:00Z', { halted: true });
    expect(m.state).toBe('halted');
    expect(judge({ market: 100, reference: 100, ...m.judgeInput }).level).toBe('unknown');
  });
  it('flags an ex-dividend day without widening any limit', () => {
    const m = at('2026-11-24T17:00:00Z', { exDate: '2026-11-24' });
    expect(m.exDividend).toBe(true);
    expect(judge({ market: 100.6, reference: 100, ...m.judgeInput }).level).toBe('slight');
  });
});

describe('the engine checks its own verdicts', () => {
  const good = judge({ market: 101, reference: 100, halted: false, marketOpen: true });
  it('passes a real verdict through unchanged', () => {
    expect(checkVerdict(good)).toBe(good);
  });
  it('turns a malformed verdict into unknown, never fair', () => {
    for (const bad of [
      { ...good, level: 'great' },
      { ...good, gapPct: Number.NaN },
      { ...good, policyVersion: undefined },
      { ...good, level: 'fair', gapPct: null },
    ]) {
      const out = checkVerdict(bad as never);
      expect(out.level).toBe('unknown');
      expect(out.headline).toBe('Check failed');
    }
  });
  it('the committed validator matches the schema (regenerate if this fails)', () => {
    const committed = readFileSync('src/core/generated/verdict-check.js', 'utf8');
    const norm = (s: string) => s.replace(/\r\n/g, '\n').trim();
    expect(norm(committed)).toBe(norm(generateVerdictCheck()));
  });
  it('the validator needs no eval, so the site CSP allows it', () => {
    const code = readFileSync('src/core/generated/verdict-check.js', 'utf8');
    expect(code).not.toMatch(/new Function|\beval\(|require\(/);
  });
});
