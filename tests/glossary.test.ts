import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { labelGuide } from '../scripts/gen-label-guide';
import { explain, GLOSSARY } from '../src/core/glossary';
import { TOPICS, matchTopic } from '../src/core/learn';

describe('every label has a plain-language meaning', () => {
  it('covers every headline written in the verdict code', () => {
    const code = readFileSync('src/core/verdict.ts', 'utf8');
    // Short capitalised string literals in this file are the verdict headlines.
    const found = [...code.matchAll(/'([A-Z][A-Za-z ,]{3,34})'/g)].map((m) => m[1]!);
    expect(found.length).toBeGreaterThan(10);
    expect(found.filter((h) => !explain(h))).toEqual([]);
  });
  it('covers card titles, with ticker prefixes and counts', () => {
    for (const title of [
      'NVDA: Fair price',
      'NVDA: Overpriced vs Chainlink',
      'BE: A little off vs Chainlink',
      'AAPL: Underpriced vs Chainlink',
      'NVDA: Reference price unclear',
      'NVDA: Too big for one swap',
      'NVDA: no price to size this trade',
      'NVDA: what you actually hold',
      'Real: NVDA',
      'Fake: lookalike ticker',
      'Not an official Stock Token',
      'Not on the official list',
      'ZZZ is not on the official list',
      'What you actually hold: 22 Stock Tokens',
      'No official Stock Tokens here',
      'No Stock Tokens found so far',
      'Could not read this wallet',
      'Could not check right now',
      'I did not catch that',
    ]) {
      expect(explain(title), title).not.toBeNull();
    }
  });
  it('never confuses a Chainlink warning with a Robinhood-based one', () => {
    expect(explain('NVDA: Overpriced vs Chainlink')!.label).toContain('vs Chainlink');
    expect(explain('NVDA: Overpriced')!.label).toBe('Overpriced');
  });
  it('says what to do, and never promises safety', () => {
    for (const e of GLOSSARY) {
      expect(e.meaning.length, e.label).toBeGreaterThan(20);
      expect(e.action.length, e.label).toBeGreaterThan(5);
      expect(`${e.meaning} ${e.action}`.toLowerCase()).not.toMatch(
        /(is|are) safe\b|guaranteed|risk.free/,
      );
    }
  });
  it('unclear is explained as "cannot tell", not as fine', () => {
    expect(explain('Reference price unclear')!.meaning).toContain('could still be overpriced');
  });
  it('is reachable as a lesson by asking in normal words', () => {
    expect(matchTopic('what does reference price unclear mean')).toBe('labels');
    expect(matchTopic('what do the labels mean')).toBe('labels');
    expect(matchTopic('what is a fair price')).toBe('fair-price');
    expect(TOPICS.labels!.facts!.length).toBe(GLOSSARY.length);
  });
  it('the docs copy matches the app (regenerate if this fails)', () => {
    const norm = (s: string) => s.replace(/\r\n/g, '\n').trim();
    expect(norm(readFileSync('docs/what-the-labels-mean.md', 'utf8'))).toBe(norm(labelGuide()));
  });
});
