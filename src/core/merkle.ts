/** Merkle log. Leaves are double-hashed so an inner node can never pass as a leaf; pairs are sorted. */
import { concat, encodeAbiParameters, keccak256, parseAbiParameters, type Hex } from 'viem';

export interface ActionEntry {
  symbol: string;
  type: string;
  date: string;
  detail: string;
}

export const leafOf = (encoded: Hex): Hex => keccak256(keccak256(encoded));

export const actionLeaf = (a: ActionEntry): Hex =>
  leafOf(
    encodeAbiParameters(parseAbiParameters('string, string, string, string'), [
      a.symbol,
      a.type,
      a.date,
      a.detail,
    ]),
  );

const pair = (a: Hex, b: Hex): Hex =>
  keccak256(concat(a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a]));

/** An odd node moves up unchanged. */
const parent = (level: Hex[]): Hex[] =>
  Array.from({ length: Math.ceil(level.length / 2) }, (_, i) => {
    const right = level[2 * i + 1];
    return right ? pair(level[2 * i]!, right) : level[2 * i]!;
  });

export function merkleRoot(leaves: Hex[]): Hex {
  if (!leaves.length) {
    throw new Error('merkle: empty log');
  }
  let level = leaves;
  while (level.length > 1) {
    level = parent(level);
  }
  return level[0]!;
}

export function merkleProof(leaves: Hex[], index: number): Hex[] {
  if (index < 0 || index >= leaves.length) {
    throw new Error('merkle: index out of range');
  }
  const proof: Hex[] = [];
  let level = leaves;
  let i = index;
  while (level.length > 1) {
    const sibling = level[i ^ 1];
    if (sibling) {
      proof.push(sibling);
    }
    level = parent(level);
    i >>= 1;
  }
  return proof;
}

export const verifyProof = (leaf: Hex, proof: Hex[], root: Hex): boolean =>
  proof.reduce(pair, leaf).toLowerCase() === root.toLowerCase();
