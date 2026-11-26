import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import {
  signSnapshot,
  signVerdict,
  verifySnapshot,
  verifyVerdict,
  type VerdictMessage,
} from '../src/core/attest';
import { analyzeAddress, minimalProxyTarget, OFFICIAL_FINGERPRINT } from '../src/core/copycat';
import { gapContext, toDriftRow } from '../src/core/drift';
import {
  actionLeaf,
  merkleProof,
  merkleRoot,
  verifyProof,
  type ActionEntry,
} from '../src/core/merkle';
import { bandsFor, POLICY, POLICY_V1_0 } from '../src/core/policy';
import { toHoldings } from '../src/core/portfolio';
import { bestQuote, maxFairUsd, priceImpactPct } from '../src/core/quote';
import { judge } from '../src/core/verdict';
import { validatePolicy, validateRow } from '../src/node/validate';

const A = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC' as const;
const B = '0xd95B44124e475743a7589e68F3D74008A5536D44' as const;

describe('policy', () => {
  it('both shipped policies match the schema', () => {
    expect(validatePolicy(POLICY).errors).toEqual([]);
    expect(validatePolicy(POLICY_V1_0).errors).toEqual([]);
  });
  it('rejects a broken policy', () => {
    expect(validatePolicy({ ...POLICY, version: 5 }).ok).toBe(false);
    expect(validatePolicy({ ...POLICY, extra: 1 }).ok).toBe(false);
  });
  it('rejects fair limit at or above the far limit', () => {
    const bad = structuredClone(POLICY);
    bad.gap.market = { fairPct: 3, farPct: 2 };
    expect(validatePolicy(bad).ok).toBe(false);
  });
  it('v1.0 keeps the old limits in every session', () => {
    for (const s of ['market', 'extended', 'overnight', 'closed'] as const) {
      expect(bandsFor(s, POLICY_V1_0)).toEqual({ fairPct: 0.5, farPct: 2 });
    }
  });
  it('is strict: 0.5% and 2% in every session until history supports a change', () => {
    for (const s of ['market', 'extended', 'overnight', 'closed'] as const) {
      expect(bandsFor(s)).toEqual({ fairPct: 0.5, farPct: 2 });
    }
    const weekend = judge({
      market: 100.9,
      reference: 100,
      halted: false,
      marketOpen: false,
      session: 'closed',
    });
    expect(weekend.level).toBe('slight');
    expect(weekend.policyVersion).toBe(POLICY.version);
  });
  it('the engine still applies per-session bands when a policy sets them', () => {
    const custom = structuredClone(POLICY);
    custom.gap.overnight = { fairPct: 1, farPct: 2.5 };
    const base = { market: 100.7, reference: 100, halted: false, marketOpen: false };
    expect(judge({ ...base, session: 'market' }, custom).level).toBe('slight');
    expect(judge({ ...base, session: 'overnight' }, custom).level).toBe('fair');
  });
  it('halt and paused oracle are never fair, even with no gap', () => {
    const base = { market: 100, reference: 100, marketOpen: true };
    expect(judge({ ...base, halted: true }).level).toBe('unknown');
    expect(judge({ ...base, halted: false, oraclePaused: true }).level).toBe('unknown');
  });
});

describe('quote', () => {
  it('impact is the price change against a tiny probe trade', () => {
    expect(priceImpactPct({ usd: 10, tokens: 0.1 }, { usd: 1000, tokens: 9.9 })).toBeCloseTo(
      1.0101,
      3,
    );
  });
  it('bad quotes give null', () => {
    expect(priceImpactPct({ usd: 10, tokens: 0 }, { usd: 1000, tokens: 9 })).toBeNull();
  });
  it('finds the biggest fair size', async () => {
    const impact = async (usd: number) => usd / 10_000; // 0.5% at $5,000
    expect(await maxFairUsd(impact, 0.5)).toBeGreaterThan(4900);
    expect(await maxFairUsd(impact, 0.5)).toBeLessThanOrEqual(5000);
    expect(await maxFairUsd(async () => 9, 0.5)).toBe(0);
  });
  it('picks the pool that returns the most tokens', () => {
    expect(bestQuote([{ fee: 100, out: 5n }, { fee: 500, out: 9n }, null])?.fee).toBe(500);
    expect(bestQuote([null])).toBeNull();
  });
});

describe('copycat evidence', () => {
  const clone =
    `0x363d3d373d3d3d363d73${A.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3` as const;
  it('reads an EIP-1167 target', () => {
    expect(minimalProxyTarget(clone)?.toLowerCase()).toBe(A.toLowerCase());
    expect(minimalProxyTarget('0x6001')).toBeNull();
  });
  it('a plain wallet is a wallet, including a delegated one', () => {
    expect(analyzeAddress({ code: '0x', official: new Set() }).kind).toBe('wallet');
    expect(analyzeAddress({ code: `0xef0100${A.slice(2)}`, official: new Set() }).kind).toBe(
      'wallet',
    );
  });
  it('a proxy of an official token is flagged as a wrapper, not as official', () => {
    const r = analyzeAddress({ code: clone, official: new Set([A.toLowerCase()]) });
    expect(r.kind).toBe('contract');
    expect(r.evidence.join(' ')).toContain('forwards to an official');
  });
  it('same code as official tokens is not proof of being official', () => {
    const r = analyzeAddress({
      code: '0x1234',
      codeHash: OFFICIAL_FINGERPRINT.codeHash,
      official: new Set(),
    });
    expect(r.evidence.join(' ')).toContain('not on the official list');
  });
  it('never calls anything safe, and says when deployer data is missing', () => {
    const r = analyzeAddress({ code: '0x6001', official: new Set() });
    const text = r.evidence.join(' ').toLowerCase();
    expect(text).not.toContain('safe');
    expect(text).toContain('no deployer data');
  });
});

describe('merkle log', () => {
  const entries: ActionEntry[] = [1, 2, 3, 4, 5].map((n) => ({
    symbol: 'NVDA',
    type: 'CASH_DIVIDEND',
    date: `2026-0${n}-01`,
    detail: String(n),
  }));
  const leaves = entries.map(actionLeaf);
  it('every leaf proves against the root, including odd counts', () => {
    const root = merkleRoot(leaves);
    leaves.forEach((l, i) => expect(verifyProof(l, merkleProof(leaves, i), root)).toBe(true));
  });
  it('a changed entry fails', () => {
    const root = merkleRoot(leaves);
    const forged = actionLeaf({ ...entries[0]!, detail: '999' });
    expect(verifyProof(forged, merkleProof(leaves, 0), root)).toBe(false);
  });
  it('empty log is rejected', () => {
    expect(() => merkleRoot([])).toThrow();
  });
});

describe('signed verdicts (EIP-712)', () => {
  const account = privateKeyToAccount(generatePrivateKey());
  const msg: VerdictMessage = {
    tokenAddress: A,
    isOfficial: true,
    status: 'fair',
    hasGap: true,
    pegGapBps: -12,
    fairTradeSizeUsd: 5000n,
    marketState: 'market',
    policyVersion: '1.2.0',
    observedAt: 1000n,
    expiresAt: 1060n,
  };
  const opts = { signer: account.address, chainId: 4663, now: 1010 };
  it('verifies offline with only the trusted address', async () => {
    const s = await signVerdict(account, 4663, msg);
    expect(await verifyVerdict(s, opts)).toEqual({ ok: true });
  });
  it('rejects tampering, wrong signer, wrong chain, expiry and bad signatures', async () => {
    const s = await signVerdict(account, 4663, msg);
    const other = privateKeyToAccount(generatePrivateKey()).address;
    expect((await verifyVerdict({ ...s, message: { ...msg, pegGapBps: 0 } }, opts)).ok).toBe(false);
    expect((await verifyVerdict(s, { ...opts, signer: other })).ok).toBe(false);
    expect(await verifyVerdict(s, { ...opts, chainId: 1 })).toEqual({
      ok: false,
      reason: 'wrong chain',
    });
    expect(await verifyVerdict(s, { ...opts, now: 2000 })).toEqual({
      ok: false,
      reason: 'expired',
    });
    expect((await verifyVerdict({ ...s, signature: '0x12' }, opts)).ok).toBe(false);
  });
  it('signs a list snapshot whose root covers each address', async () => {
    const s = await signSnapshot(account, 4663, [A, B], 1000, 2000);
    expect(await verifySnapshot(s, [B, A], opts)).toEqual({ ok: true });
    expect((await verifySnapshot(s, [A], opts)).ok).toBe(false);
  });
});

describe('portfolio', () => {
  it('turns raw balances into share exposure without float drift', () => {
    const h = toHoldings([
      {
        symbol: 'NVDA',
        contract: A,
        raw: 10n * 10n ** 18n,
        multiplier: 1_042_000_000_000_000_000n,
      },
      { symbol: 'CRM', contract: B, raw: 0n, multiplier: 10n ** 18n },
    ]);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ symbol: 'NVDA', tokens: '10', shares: '10.42' });
  });
});

describe('drift history', () => {
  const row = toDriftRow({
    at: new Date('2026-11-26T15:07:31Z'),
    token: A,
    symbol: 'NVDA',
    reference: 100,
    market: 101,
    liquidityUsd: 5000,
    session: 'market',
    halted: false,
  });
  it('buckets time, stores gap in bps and matches the schema', () => {
    expect(row.bucket).toBe('2026-11-26T15:00:00.000Z');
    expect(row.gapBps).toBe(100);
    expect(row.policyVersion).toBe(POLICY.version);
    expect(validateRow(row).errors).toEqual([]);
  });
  it('missing price gives unknown with a null gap, not zero', () => {
    const r = toDriftRow({
      at: new Date(),
      token: A,
      symbol: 'NVDA',
      reference: 100,
      market: null,
      liquidityUsd: null,
      session: 'closed',
      halted: false,
    });
    expect(r.gapBps).toBeNull();
    expect(r.level).toBe('unknown');
    expect(validateRow(r).ok).toBe(true);
  });
  it('refuses to claim a pattern from thin history', () => {
    expect(gapContext([1, 2, 3], 2, 1)).toBeNull();
    const many = Array.from({ length: 200 }, (_, i) => i);
    expect(gapContext(many, 190, 3)).toBeNull();
    expect(gapContext(many, 190, 8)?.percentile).toBeGreaterThan(90);
  });
});

describe('off-hours wording', () => {
  const base = { market: 100.1, reference: 100, halted: false, marketOpen: false };
  it('does not say the stock is frozen during extended or overnight trading', () => {
    for (const session of ['extended', 'overnight'] as const) {
      const text = judge({ ...base, session }).detail;
      expect(text).toContain('outside regular hours');
      expect(text).not.toContain('not moving');
    }
  });
  it('keeps the closed note on weekends only', () => {
    expect(judge({ ...base, session: 'closed' }).detail).toContain('markets are closed');
    expect(judge({ ...base, marketOpen: true, session: 'market' }).detail).not.toContain('closed');
  });
});

describe('drift rows with a wide quote', () => {
  it('records the spread and no gap', () => {
    const row = toDriftRow({
      at: new Date(),
      token: A,
      symbol: 'NVDA',
      reference: 143.17,
      referenceSpreadPct: 11.66,
      market: 151.63,
      liquidityUsd: 1,
      session: 'overnight',
      halted: false,
    });
    expect(row.gapBps).toBeNull();
    expect(row.level).toBe('unknown');
    expect(row.referenceSpreadPct).toBe(11.66);
    expect(validateRow(row).errors).toEqual([]);
  });
});
