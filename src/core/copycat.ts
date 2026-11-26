/** Evidence about an address that is NOT on the official list. Facts only: this never says "safe". */
import { keccak256, type Hex } from 'viem';

/** All 205 official tokens matched this on 2026-11-26 (chain 4663). */
export const OFFICIAL_FINGERPRINT = {
  codeHash: '0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630',
  beacon: '0xe10b6f6b275de231345c20d14ab812db62151b00',
} as const;

const EIP1167 = /^0x363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3$/;

export function minimalProxyTarget(code: string): Hex | null {
  const m = code.toLowerCase().match(EIP1167);
  return m ? `0x${m[1]!}` : null;
}

export interface CodeInput {
  code: string;
  /** Lowercased official token addresses. */
  official: ReadonlySet<string>;
  /** Value of the EIP-1967 beacon slot, if read. */
  beaconSlot?: string;
  codeHash?: string;
}

export interface Analysis {
  kind: 'wallet' | 'contract';
  evidence: string[];
}

export function analyzeAddress({ code, official, beaconSlot, codeHash }: CodeInput): Analysis {
  const c = code.toLowerCase();
  // 0xef0100 + address is an EIP-7702 delegation: still a person's wallet.
  if (c === '' || c === '0x' || (c.startsWith('0xef0100') && c.length === 48)) {
    return { kind: 'wallet', evidence: ['No token code here: this looks like a wallet address.'] };
  }
  const evidence: string[] = [];
  const target = minimalProxyTarget(c);
  if (target) {
    evidence.push(
      official.has(target)
        ? 'It is a minimal proxy that forwards to an official token address. It is a separate contract with its own balances, not that token.'
        : `It is a minimal proxy (EIP-1167) that forwards to ${target}.`,
    );
  }
  const hash = codeHash ?? (c.length % 2 === 0 ? keccak256(c as Hex) : '');
  if (hash.toLowerCase() === OFFICIAL_FINGERPRINT.codeHash) {
    evidence.push(
      'Its code is identical to official Stock Tokens, but it is not on the official list. Copied code does not make it official.',
    );
  } else if (beaconSlot?.toLowerCase().endsWith(OFFICIAL_FINGERPRINT.beacon.slice(2))) {
    evidence.push(
      'It points at the same upgrade beacon as official Stock Tokens, but it is not on the official list.',
    );
  } else {
    evidence.push('Its code does not match the code shared by official Stock Tokens.');
  }
  evidence.push(
    'Deployer check: no deployer data (no verified list of bad deployers for this chain).',
  );
  return { kind: 'contract', evidence };
}
