/** Underlying shares a raw token balance stands for (ERC-8056 uiMultiplier, decimal string). */
export function shareExposure(balance: number, multiplier: string): number {
  const m = Number(multiplier);
  return balance * (Number.isFinite(m) && m > 0 ? m : 1);
}
