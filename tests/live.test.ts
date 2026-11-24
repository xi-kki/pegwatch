// Live gate against real upstreams. Skipped unless LIVE=1:  LIVE=1 npx vitest run tests/live
import { describe, expect, it } from 'vitest';
import { answer } from '../src/core/answer';
import { getAssets, getPool, getQuote } from '../src/core/api';
import { parseQuery } from '../src/core/query';

const map = (u: string) =>
  u.startsWith('/rh/')
    ? 'https://api.robinhood.com' + u.slice(3)
    : u.startsWith('/api/pool?address=')
      ? 'https://api.geckoterminal.com/api/v2/networks/robinhood/tokens/' +
        u.slice('/api/pool?address='.length)
      : u;
const real = globalThis.fetch;

const LIVE = Boolean(
  (globalThis as { process?: { env?: Record<string, string> } }).process?.env?.LIVE,
);

describe.skipIf(!LIVE)('live', () => {
  it('answers real questions', async () => {
    globalThis.fetch = ((u: any, i?: any) =>
      real(typeof u === 'string' ? map(u) : u, i)) as typeof fetch;
    const assets = await getAssets();
    expect(assets.length).toBeGreaterThan(50);
    const known = new Set(assets.map((x) => x.tokenSymbol));
    const deps = { assets, getQuote, getPool, now: () => new Date() };
    for (const q of [
      'NVDA',
      'I hold 10 TSLA',
      '0x1111111111111111111111111111111111111111',
      '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC',
    ]) {
      const a = await answer(parseQuery(q, known), deps);
      console.log(
        '\n>',
        q,
        '\n ',
        a.level,
        '|',
        a.title,
        '\n ',
        a.lines.join(' '),
        '\n ',
        JSON.stringify(a.facts),
      );
      expect(a.title.length).toBeGreaterThan(0);
    }
  }, 60000);
});
