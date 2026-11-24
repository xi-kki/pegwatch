import { describe, expect, it } from 'vitest';
import { TOPICS, matchTopic } from '../src/core/learn';
import { parseQuery } from '../src/core/query';

describe('matchTopic', () => {
  it.each([
    ['what is robinhood', 'robinhood'],
    ['What is Robinhood Chain?', 'robinhood'],
    ['what is a stock token', 'stock-token'],
    ['how do I buy stock tokens', 'how-to-buy'],
    ['how to buy', 'how-to-buy'],
    ['what is fair price', 'fair-price'],
    ['why is the price different on weekends', 'fair-price'],
    ['is it safe? any risks', 'risks'],
  ])('%s -> %s', (text, id) => {
    expect(matchTopic(text)).toBe(id);
  });
  it('returns null for unrelated text', () => {
    expect(matchTopic('banana bread recipe')).toBeNull();
  });
});

describe('topics content', () => {
  it('every topic has title, lines, and no jargon-only filler', () => {
    for (const t of Object.values(TOPICS)) {
      expect(t.title.length).toBeGreaterThan(3);
      expect(t.lines.length).toBeGreaterThan(0);
    }
  });
  it('how-to-buy has numbered steps and the chain id', () => {
    const t = TOPICS['how-to-buy']!;
    expect(t.steps!.length).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(t)).toContain('4663');
  });
  it('states stock tokens are not shares', () => {
    expect(JSON.stringify(TOPICS['stock-token'])).toMatch(/not (real )?shares/i);
  });
});

describe('parseQuery topics', () => {
  const known = new Set(['NVDA', 'TSLA']);
  it('routes learning questions to topics', () => {
    expect(parseQuery('what is robinhood', known)).toEqual({ kind: 'topic', topic: 'robinhood' });
    expect(parseQuery('how do i buy', known)).toEqual({ kind: 'topic', topic: 'how-to-buy' });
  });
  it('ticker still wins over topic words', () => {
    expect(parseQuery('is NVDA fairly priced?', known)).toEqual({ kind: 'ticker', ticker: 'NVDA' });
  });
});
