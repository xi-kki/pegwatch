import { formatUnits } from 'viem';

export interface Balance {
  symbol: string;
  contract: string;
  /** Raw 18-decimal token units. */
  raw: bigint;
  /** On-chain uiMultiplier, scaled by 1e18. */
  multiplier: bigint;
}
export interface Holding {
  symbol: string;
  contract: string;
  tokens: string;
  shares: string;
}

const ONE = 10n ** 18n;

/** Share-equivalent units = balance * uiMultiplier / 1e18, in integers so nothing drifts. */
export function toHoldings(balances: Balance[]): Holding[] {
  return balances
    .filter((b) => b.raw > 0n)
    .map((b) => ({
      symbol: b.symbol,
      contract: b.contract,
      tokens: formatUnits(b.raw, 18),
      shares: formatUnits((b.raw * b.multiplier) / ONE, 18),
    }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}
