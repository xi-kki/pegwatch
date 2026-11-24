/** Underlying shares a raw token balance stands for (ERC-8056 uiMultiplier, decimal string). Non-finite input yields 0. */
export function shareExposure(balance: number, multiplier: string): number {
  if (!Number.isFinite(balance) || balance < 0) return 0;
  const m = Number(multiplier);
  const out = balance * (Number.isFinite(m) && m > 0 ? m : 1);
  return Number.isFinite(out) ? out : 0;
}
