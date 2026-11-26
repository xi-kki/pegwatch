/** Bid-to-ask distance as a percent of the midpoint. Null if either side is missing. */
export function spreadPct(
  bid: number | null | undefined,
  ask: number | null | undefined,
): number | null {
  if (!bid || !ask || !(bid > 0) || !(ask > 0)) {
    return null;
  }
  return (Math.abs(ask - bid) / ((ask + bid) / 2)) * 100;
}
