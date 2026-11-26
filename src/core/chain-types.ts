/** What the core needs from the chain. Every method resolves to null when the read fails. */
export interface TokenState {
  multiplier: bigint;
  newMultiplier: bigint;
  /** Unix seconds when newMultiplier takes effect. 0 if never changed. */
  effectiveAt: number;
  oraclePaused: boolean;
}
export interface FeedPrice {
  /** USD per token. The feed already includes the multiplier. */
  price: number;
  updatedAt: number;
}
export interface ExactQuote {
  impactPct: number;
  /** Pool fee in hundredths of a basis point (500 = 0.05%). */
  fee: number;
  /** Largest buy that stays within the policy's fair impact, in this pool. */
  fairUsd: number;
}
export interface CodeInfo {
  code: string;
  beaconSlot: string;
  /** EIP-1967 implementation slot. */
  implSlot?: string;
  /** True only if decimals() and totalSupply() both answered. A failed read counts as false. */
  isToken: boolean;
  /** What the token calls itself on-chain. A claim, not proof. */
  symbol?: string;
  name?: string;
}
export interface WalletBalance {
  symbol: string;
  contract: string;
  raw: bigint;
  multiplier: bigint;
}
export interface WalletRead {
  balances: WalletBalance[];
  /** Tokens whose balance could not be read. A non-zero count means the list may be incomplete. */
  failed: number;
}

export interface ChainDeps {
  tokenState(contract: string): Promise<TokenState | null>;
  feed(symbol: string): Promise<FeedPrice | null>;
  /** `usd` is the size's value in dollars. Sells are token to USDG. */
  quote(contract: string, usd: number, side?: 'buy' | 'sell'): Promise<ExactQuote | null>;
  codeInfo(address: string): Promise<CodeInfo | null>;
  holdings(
    wallet: string,
    assets: ReadonlyArray<{ tokenSymbol: string; contract: string }>,
  ): Promise<WalletRead | null>;
}
