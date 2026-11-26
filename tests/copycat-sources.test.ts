import { toFunctionSelector, type Hex } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import source from '../api/source';
import { analyzeAddress, OFFICIAL_BEACON_DEPLOYER, sourceEvidence } from '../src/core/copycat';

const ADDR = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC';
const OTHER = '0x1111111111111111111111111111111111111111';
/** A minimal Solidity-style dispatcher: DUP1 PUSH4 sel EQ PUSH2 dest JUMPI. */
const dispatcher = (...sigs: string[]): Hex =>
  `0x60003560e01c${sigs.map((s) => `8063${toFunctionSelector(s).slice(2)}1461001057`).join('')}00`;

async function call(query: Record<string, string | string[]>, upstream: () => Response) {
  const fetcher = vi.fn(async (_u: string, _i?: RequestInit) => upstream());
  vi.stubGlobal('fetch', fetcher);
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
  await source({ method: 'GET', query }, res);
  return { ...out, fetcher };
}
const reply = (status: number, body: unknown) => () =>
  new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

describe('/api/source', () => {
  it('returns verification and deployer', async () => {
    const r = await call(
      { address: ADDR },
      reply(200, { chainId: '4663', match: 'match', deployment: { deployer: OTHER } }),
    );
    expect(r.code).toBe(200);
    expect(r.body).toEqual({ verified: true, deployer: OTHER });
    expect(r.fetcher.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });
  it('a clear "no record" answer means not verified', async () => {
    const r = await call({ address: ADDR }, reply(404, { chainId: '4663', match: null }));
    expect(r.body).toEqual({ verified: false, deployer: null });
  });
  it('any other failure is an error, not "not verified"', async () => {
    for (const up of [reply(404, { message: 'route' }), reply(500, {}), reply(200, {})]) {
      expect((await call({ address: ADDR }, up)).code).toBe(502);
    }
  });
  it('drops a deployer that is not an address', async () => {
    const r = await call(
      { address: ADDR },
      reply(200, { chainId: '4663', match: 'match', deployment: { deployer: '<b>x</b>' } }),
    );
    expect(r.body).toEqual({ verified: true, deployer: null });
  });
  it('rejects bad input without calling out', async () => {
    for (const address of ['https://evil.test', `${ADDR}?x=1`, [ADDR, ADDR]]) {
      const r = await call({ address }, reply(200, {}));
      expect(r.code).toBe(400);
      expect(r.fetcher).not.toHaveBeenCalled();
    }
  });
});

describe('function evidence', () => {
  const text = (code: string, beaconSlot?: string) =>
    analyzeAddress({ code, beaconSlot, official: new Set() }).evidence.join(' ');
  it('names owner powers found in the code', () => {
    const t = text(dispatcher('mint(address,uint256)', 'pause()'));
    expect(t).toContain('create new tokens');
    expect(t).toContain('pause');
  });
  it('no match is not proof of absence', () => {
    const t = text(dispatcher('totalSupply()'));
    expect(t).toContain('not proof');
    expect(t.toLowerCase()).not.toContain('safe');
  });
  it('proxies: functions live elsewhere', () => {
    const proxy = `0x363d3d373d3d3d363d73${OTHER.slice(2)}5af43d82803e903d91602b57fd5bf3`;
    expect(text(proxy)).toContain('were not read');
    expect(text(dispatcher('pause()'), `0x${'0'.repeat(24)}${OTHER.slice(2)}`)).toContain(
      'were not read',
    );
  });
});

describe('other proxy types', () => {
  const slot = `0x${'0'.repeat(24)}${OTHER.slice(2)}`;
  it('an EIP-1967 implementation proxy is a proxy, not "no powers found"', () => {
    const t = analyzeAddress({ code: '0x6001', implSlot: slot, official: new Set() }).evidence.join(
      ' ',
    );
    expect(t).toContain('were not read');
    expect(t).not.toContain('None of the owner-power functions');
  });
  it('code that delegates elsewhere says part of it was not read', () => {
    const t = analyzeAddress({ code: '0x5af400', official: new Set() }).evidence.join(' ');
    expect(t).toContain('run code stored at another address');
  });
  it('the byte f4 inside pushed data or metadata is not a delegate call', () => {
    // PUSH1 0xf4, STOP, then a 3-byte metadata tail followed by its 2-byte length.
    for (const code of ['0x60f400', '0x00a1f4f40003']) {
      const t = analyzeAddress({ code, official: new Set() }).evidence.join(' ');
      expect(t).not.toContain('another address');
    }
  });
});

describe('source evidence', () => {
  it('missing data is "no data"', () => {
    expect(sourceEvidence(null).join(' ')).toContain('no data');
  });
  it('verified is not the same as honest', () => {
    const t = sourceEvidence({ verified: true, deployer: null }).join(' ');
    expect(t).toContain('does not mean it is honest');
    expect(t.toLowerCase()).not.toContain('safe');
  });
  it('unverified is a fact, not a scam label', () => {
    const t = sourceEvidence({ verified: false, deployer: null }).join(' ');
    expect(t).toContain('no verified source');
    expect(t.toLowerCase()).not.toContain('scam');
  });
  it('shared deployer never makes a token official', () => {
    const t = sourceEvidence({ verified: true, deployer: OFFICIAL_BEACON_DEPLOYER }).join(' ');
    expect(t).toContain('does not make it official');
  });
});
