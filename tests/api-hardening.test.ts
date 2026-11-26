import { afterEach, describe, expect, it, vi } from 'vitest';
import dex from '../api/dex';
import lighter from '../api/lighter';
import pool from '../api/pool';
import security from '../api/security';
import source from '../api/source';

const ADDR = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
const routes = [
  ['pool', pool, { address: ADDR }],
  ['dex', dex, { address: ADDR }],
  ['security', security, { address: ADDR }],
  ['source', source, { address: ADDR }],
  ['lighter', lighter, { symbol: 'NVDA' }],
] as const;

function response() {
  const out = { code: 0, body: undefined as unknown };
  const res = {
    setHeader: () => undefined,
    status(code: number) {
      out.code = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
    },
  };
  return { out, res };
}
afterEach(() => vi.unstubAllGlobals());

describe.each(routes)('/api/%s', (_name, handler, query) => {
  it('puts a time limit on every upstream request', async () => {
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => {
      throw new Error('down');
    });
    vi.stubGlobal('fetch', fetcher);
    const { out, res } = response();
    await handler({ method: 'GET', query }, res);
    expect(fetcher).toHaveBeenCalled();
    for (const [, init] of fetcher.mock.calls) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
    expect(out.code).toBe(502);
    expect(JSON.stringify(out.body)).not.toContain('down');
  });
  it('rejects hostile input and other methods without calling out', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const hostile = [
      { address: `${ADDR}&x=1`, symbol: 'NVDA/../x' },
      { address: 'https://evil.test', symbol: 'http://evil.test' },
      { address: [ADDR, ADDR], symbol: ['NVDA', 'A'] },
      {},
    ];
    for (const q of hostile) {
      const { out, res } = response();
      await handler({ method: 'GET', query: q }, res);
      expect(out.code).toBe(400);
    }
    const { out, res } = response();
    await handler({ method: 'POST', query }, res);
    expect([400, 405]).toContain(out.code);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
