import { describe, expect, it } from 'vitest';
import { parseQuery } from '../src/core/query';

const known = new Set(['NVDA', 'TSLA', 'SPY', 'A', 'ON']);

describe('parseQuery', () => {
  it('detects an address', () => {
    const a = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
    expect(parseQuery(`is ${a} real?`, known)).toEqual({ kind: 'address', address: a });
  });
  it('detects a bare ticker', () => {
    expect(parseQuery('nvda', known)).toEqual({ kind: 'ticker', ticker: 'NVDA' });
    expect(parseQuery('Is $TSLA fairly priced?', known)).toEqual({
      kind: 'ticker',
      ticker: 'TSLA',
    });
  });
  it('does not match short tickers inside normal words', () => {
    expect(parseQuery('what is a stock token', known).kind).toBe('topic');
    expect(parseQuery('turn it on', known).kind).toBe('unknown');
  });
  it('detects holdings', () => {
    expect(parseQuery('I hold 10 TSLA', known)).toEqual({
      kind: 'holding',
      amount: 10,
      ticker: 'TSLA',
    });
    expect(parseQuery('i own 2.5 nvda tokens', known)).toEqual({
      kind: 'holding',
      amount: 2.5,
      ticker: 'NVDA',
    });
  });
  it('help and empty', () => {
    expect(parseQuery('', known).kind).toBe('help');
    expect(parseQuery('help', known).kind).toBe('help');
  });
  it('unknown ticker is unknown', () => {
    expect(parseQuery('is ZZZZ ok?', known).kind).toBe('unknown');
  });
});
