/** Evidence about an address that is NOT on the official list. Facts only: this never says "safe". */
import { selectorsFromBytecode } from '@shazow/whatsabi';
import { keccak256, toFunctionSelector, type Hex } from 'viem';
import type { SourceInfo } from './api';

/** All 205 official tokens matched this on 2026-11-26 (chain 4663). */
export const OFFICIAL_FINGERPRINT = {
  codeHash: '0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630',
  beacon: '0xe10b6f6b275de231345c20d14ab812db62151b00',
} as const;

/** Deployer on Sourcify's record of the official beacon, read on 2026-11-26. */
export const OFFICIAL_BEACON_DEPLOYER = '0x074377a78A9710A1D47244f89797718b4f491279';

const POWERS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['create new tokens', ['mint(address,uint256)', 'mint(uint256)']],
  ['pause the token', ['pause()']],
  [
    'block chosen wallets',
    ['blacklist(address)', 'addBlacklist(address)', 'setBlacklist(address,bool)'],
  ],
  ['change fees', ['setFee(uint256)', 'setFees(uint256,uint256)', 'setTaxFee(uint256)']],
  ['change the code', ['upgradeTo(address)', 'upgradeToAndCall(address,bytes)']],
  ['move tokens by force', ['forceTransfer(address,address,uint256)']],
];

function functionEvidence(code: string): string {
  const found = new Set(selectorsFromBytecode(code));
  const powers = POWERS.filter(([, sigs]) =>
    sigs.some((s) => found.has(toFunctionSelector(s))),
  ).map(([label]) => label);
  return powers.length
    ? `Its code has functions with names used to: ${powers.join(', ')}. This check does not show who can call them.`
    : 'None of the owner-power functions I look for were found in this code. That is not proof they are absent.';
}

const isSet = (slot = '') => /[1-9a-f]/i.test(slot.replace(/^0x/, ''));

/** True if the code contains a DELEGATECALL instruction. Skips pushed data and Solidity metadata. */
function delegates(code: string): boolean {
  const bytes = code.slice(2).match(/../g) ?? [];
  const tail = parseInt(bytes.slice(-2).join(''), 16) + 2;
  // Solidity ends with a CBOR map (0xa1..0xa4) followed by its length in two bytes.
  const hasMeta = tail <= bytes.length && /^a[1-4]$/.test(bytes[bytes.length - tail] ?? '');
  const end = hasMeta ? bytes.length - tail : bytes.length;
  for (let i = 0; i < end; i++) {
    const op = parseInt(bytes[i]!, 16);
    if (op === 0xf4) {
      return true;
    }
    if (op >= 0x60 && op <= 0x7f) {
      i += op - 0x5f;
    }
  }
  return false;
}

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
  /** Value of the EIP-1967 implementation slot, if read. */
  implSlot?: string;
  codeHash?: string;
}

export interface Analysis {
  kind: 'wallet' | 'contract';
  evidence: string[];
}

export function analyzeAddress(input: CodeInput): Analysis {
  const { code, official, beaconSlot, implSlot, codeHash } = input;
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
  if (target || isSet(beaconSlot) || isSet(implSlot)) {
    evidence.push('It is a proxy: its functions live in other code and were not read.');
  } else {
    evidence.push(functionEvidence(c));
    if (delegates(c)) {
      evidence.push(
        'It can run code stored at another address (a proxy or a library). Functions there were not read.',
      );
    }
  }
  evidence.push(
    'Bad-deployer check: no deployer data to compare against (no verified list of bad deployers for this chain).',
  );
  return { kind: 'contract', evidence };
}

/** What Sourcify knows. null means it did not answer. */
export function sourceEvidence(source: SourceInfo | null): string[] {
  if (!source) {
    return ['Source check: no data (Sourcify did not answer).'];
  }
  const lines = [
    source.verified
      ? 'Source check: Sourcify has verified source code, so people can read it. That does not mean it is honest.'
      : 'Source check: Sourcify has no verified source code for this contract.',
  ];
  if (source.deployer?.toLowerCase() === OFFICIAL_BEACON_DEPLOYER.toLowerCase()) {
    lines.push(
      'Sourcify records the same deployer as for the official upgrade beacon. That does not make it official: it is not on the official list.',
    );
  } else if (source.deployer) {
    lines.push(`Deployer on Sourcify’s record: ${source.deployer}.`);
  }
  return lines;
}
