/** Do two price sources agree? Limits come from the policy file, not from code. */
import { POLICY, type Policy } from './policy';

const positive = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;

function over(
  a: number | null | undefined,
  b: number | null | undefined,
  limitPct: number,
): number | null {
  if (!positive(a) || !positive(b)) {
    return null;
  }
  const gap = Math.abs(b / a - 1) * 100;
  return gap > limitPct ? gap : null;
}

/** Percent gap between the pool price and DexScreener's, only when it is over the limit. */
export const dexDisagreementPct = (
  poolPrice: number | null | undefined,
  dexPrice: number | null | undefined,
  policy: Policy = POLICY,
): number | null => over(poolPrice, dexPrice, policy.crossCheck.dexPct);

/** Percent gap between the Chainlink feed and Robinhood's price, only when it is over the limit. */
export const feedDisagreementPct = (
  feedPrice: number | null | undefined,
  referencePrice: number | null | undefined,
  policy: Policy = POLICY,
): number | null => over(referencePrice, feedPrice, policy.crossCheck.feedPct);
