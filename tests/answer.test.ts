import { describe, expect, it } from 'vitest';
import { answer, type Deps } from '../src/core/answer';

const NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
const FAKE = '0x1111111111111111111111111111111111111111';

const deps = (over: Partial<Deps> = {}): Deps => ({
  assets: [
    {
      tokenSymbol: 'NVDA',
      tokenName: 'NVIDIA • Robinhood Token',
      currentMultiplier: '1.01',
      pendingMultiplier: '',
      status: 'ASSET_STATUS_ACTIVE',
      contract: NVDA,
    },
  ],
  getQuote: async () => ({ symbol: 'NVDA', tokenMid: 100, halted: false }),
  getPool: async () => ({ priceUsd: 100.2, name: 'NVIDIA', symbol: 'NVDA' }),
  now: () => new Date('2026-11-24T17:00:00Z'),
  ...over,
});

describe('answer', () => {
  it('official address is real', async () => {
    const a = await answer({ kind: 'address', address: NVDA.toLowerCase() }, deps());
    expect(a.level).toBe('real');
  });
  it('unknown address is fake', async () => {
    const a = await answer(
      { kind: 'address', address: FAKE },
      deps({ getPool: async () => ({ priceUsd: 1, name: 'Nvidia Coin', symbol: 'nvda' }) }),
    );
    expect(a.level).toBe('fake');
    expect(a.title).toContain('lookalike');
  });
  it('ticker gives fair verdict', async () => {
    const a = await answer({ kind: 'ticker', ticker: 'NVDA' }, deps());
    expect(a.level).toBe('fair');
  });
  it('ticker far off', async () => {
    const a = await answer(
      { kind: 'ticker', ticker: 'NVDA' },
      deps({ getPool: async () => ({ priceUsd: 110, name: null, symbol: null }) }),
    );
    expect(a.level).toBe('far');
  });
  it('holding converts with multiplier', async () => {
    const a = await answer({ kind: 'holding', amount: 10, ticker: 'NVDA' }, deps());
    expect(a.facts.find(([k]) => k === 'Shares of exposure')?.[1]).toBe('10.100000');
  });
  it('missing ticker is flagged', async () => {
    const a = await answer({ kind: 'ticker', ticker: 'ZZZ' }, deps());
    expect(a.level).toBe('fake');
  });
});
