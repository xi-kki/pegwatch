/**
 * EIP-712 signed verdicts and token-list snapshots.
 * A signature proves who published the data and that it is unchanged. It does not prove the data is true.
 */
import {
  encodeAbiParameters,
  getAddress,
  parseAbiParameters,
  verifyTypedData,
  type Address,
  type Hex,
  type LocalAccount,
} from 'viem';
import { leafOf, merkleRoot } from './merkle';

export const domain = (chainId: number) => ({ name: 'Pegwatch', version: '1', chainId }) as const;

export const VERDICT_TYPES = {
  Verdict: [
    { name: 'tokenAddress', type: 'address' },
    { name: 'isOfficial', type: 'bool' },
    { name: 'status', type: 'string' },
    { name: 'hasGap', type: 'bool' },
    { name: 'pegGapBps', type: 'int32' },
    { name: 'fairTradeSizeUsd', type: 'uint256' },
    { name: 'marketState', type: 'string' },
    { name: 'policyVersion', type: 'string' },
    { name: 'observedAt', type: 'uint64' },
    { name: 'expiresAt', type: 'uint64' },
  ],
} as const;

export const SNAPSHOT_TYPES = {
  PegwatchListSnapshot: [
    { name: 'root', type: 'bytes32' },
    { name: 'count', type: 'uint32' },
    { name: 'issuedAt', type: 'uint64' },
    { name: 'expiresAt', type: 'uint64' },
  ],
} as const;

export interface VerdictMessage {
  tokenAddress: Address;
  isOfficial: boolean;
  status: 'fair' | 'slight' | 'far' | 'unknown';
  /** False means the gap is unknown; pegGapBps is then 0 and must be ignored. */
  hasGap: boolean;
  pegGapBps: number;
  /** Whole US dollars. 0 means unknown. */
  fairTradeSizeUsd: bigint;
  marketState: string;
  policyVersion: string;
  observedAt: bigint;
  expiresAt: bigint;
}
export interface SnapshotMessage {
  root: Hex;
  count: number;
  issuedAt: bigint;
  expiresAt: bigint;
}
export interface Signed<T> {
  chainId: number;
  message: T;
  signature: Hex;
}
export interface VerifyOptions {
  /** The publisher address the caller already trusts. Never read it from the payload. */
  signer: Address;
  chainId: number;
  /** Unix seconds. */
  now: number;
}
export type Verified = { ok: true } | { ok: false; reason: string };

const fail = (reason: string): Verified => ({ ok: false, reason });
const CLOCK_SKEW = 60n;

function timeAndChain(
  chainId: number,
  from: bigint,
  to: bigint,
  o: VerifyOptions,
): Verified | null {
  if (chainId !== o.chainId) {
    return fail('wrong chain');
  }
  if (BigInt(o.now) >= to) {
    return fail('expired');
  }
  return from > BigInt(o.now) + CLOCK_SKEW ? fail('issued in the future') : null;
}

export async function signVerdict(
  account: LocalAccount,
  chainId: number,
  message: VerdictMessage,
): Promise<Signed<VerdictMessage>> {
  const signature = await account.signTypedData({
    domain: domain(chainId),
    types: VERDICT_TYPES,
    primaryType: 'Verdict',
    message,
  });
  return { chainId, message, signature };
}

export async function verifyVerdict(
  s: Signed<VerdictMessage>,
  o: VerifyOptions,
): Promise<Verified> {
  const early = timeAndChain(s.chainId, s.message.observedAt, s.message.expiresAt, o);
  if (early) {
    return early;
  }
  try {
    const ok = await verifyTypedData({
      address: o.signer,
      domain: domain(o.chainId),
      types: VERDICT_TYPES,
      primaryType: 'Verdict',
      message: s.message,
      signature: s.signature,
    });
    return ok ? { ok: true } : fail('bad signature');
  } catch {
    return fail('bad signature');
  }
}

/** Order-independent root over a set of token addresses. */
export const listRoot = (addresses: readonly Address[]): Hex =>
  merkleRoot(
    [...new Set(addresses.map((a) => getAddress(a)))]
      .sort()
      .map((a) => leafOf(encodeAbiParameters(parseAbiParameters('address'), [a]))),
  );

export async function signSnapshot(
  account: LocalAccount,
  chainId: number,
  addresses: readonly Address[],
  issuedAt: number,
  expiresAt: number,
): Promise<Signed<SnapshotMessage>> {
  const message = {
    root: listRoot(addresses),
    count: new Set(addresses.map((a) => a.toLowerCase())).size,
    issuedAt: BigInt(issuedAt),
    expiresAt: BigInt(expiresAt),
  };
  const signature = await account.signTypedData({
    domain: domain(chainId),
    types: SNAPSHOT_TYPES,
    primaryType: 'PegwatchListSnapshot',
    message,
  });
  return { chainId, message, signature };
}

export async function verifySnapshot(
  s: Signed<SnapshotMessage>,
  addresses: readonly Address[],
  o: VerifyOptions,
): Promise<Verified> {
  const early = timeAndChain(s.chainId, s.message.issuedAt, s.message.expiresAt, o);
  if (early) {
    return early;
  }
  if (!addresses.length || listRoot(addresses) !== s.message.root) {
    return fail('list does not match the signed root');
  }
  try {
    const ok = await verifyTypedData({
      address: o.signer,
      domain: domain(o.chainId),
      types: SNAPSHOT_TYPES,
      primaryType: 'PegwatchListSnapshot',
      message: s.message,
      signature: s.signature,
    });
    return ok ? { ok: true } : fail('bad signature');
  } catch {
    return fail('bad signature');
  }
}
