import type { CorpAction, Level2 } from './depth';

/** Thin fetch layer. Paths are same-origin (vite dev proxy, vercel.json rewrites, /api functions). */
export interface Asset {
  tokenSymbol: string;
  tokenName: string;
  currentMultiplier: string;
  pendingMultiplier: string;
  status: string;
  contract: string;
  /** Robinhood CDN logo, only kept if it is on cdn.robinhood.com. */
  logoUrl?: string;
  /** Whole-share tradability per Robinhood session, from the official assets API. */
  caps?: { market: boolean; extended: boolean; overnight: boolean };
}

export interface Quote {
  symbol: string;
  /** Multiplier-adjusted token reference price in USD (mid of tokenBid/tokenAsk). */
  tokenMid: number | null;
  bid?: number | null;
  ask?: number | null;
  halted: boolean;
}

export interface Pool {
  priceUsd: number | null;
  /** Total pool liquidity in USD across the token's pools (GeckoTerminal). */
  reserveUsd?: number | null;
  name: string | null;
  symbol: string | null;
}

export interface Dex {
  pairs: Array<{ dex: string; price: number; liq: number; vol: number; quote: string }>;
}
export interface Security {
  known: boolean;
  honeypot?: boolean;
  cannotSellAll?: boolean;
  buyTax?: number | null;
  sellTax?: number | null;
  hiddenOwner?: boolean;
  mintable?: boolean;
  canTakeBackOwnership?: boolean;
  openSource?: boolean;
  proxy?: boolean;
  holders?: number | null;
}
export interface SourceInfo {
  verified: boolean;
  deployer: string | null;
}
export interface Lighter {
  symbol: string;
  type: string;
  bids: Level2;
  asks: Level2;
}

async function getJson<T>(url: string, timeoutMs = 0): Promise<T> {
  const res = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
  });
  if (!res.ok) {
    throw new Error(`${res.status} ${url}`);
  }
  return (await res.json()) as T;
}

/** Optional sources never break an answer: any failure becomes null. */
async function optional<T>(url: string): Promise<T | null> {
  try {
    return await getJson<T>(url, 4000);
  } catch {
    return null;
  }
}

const tradable = (v: unknown) => v === 'TRADING_STATUS_TRADABLE';
let assetCache: { at: number; data: Asset[] } | null = null;

export async function getAssets(): Promise<Asset[]> {
  if (assetCache && Date.now() - assetCache.at < 5 * 60_000) {
    return assetCache.data;
  }
  const raw = await getJson<{ assets: Array<Record<string, any>> }>('/rh/rhj/assets');
  const data = raw.assets
    .map((a) => ({
      tokenSymbol: String(a.tokenSymbol),
      tokenName: String(a.tokenName),
      currentMultiplier: String(a.currentMultiplier ?? '1'),
      pendingMultiplier: String(a.pendingMultiplier ?? ''),
      status: String(a.status),
      contract: String(a.deployments?.find((d: any) => d.chainId === 4663)?.contractAddress ?? ''),
      logoUrl:
        typeof a.logoUrl === 'string' && a.logoUrl.startsWith('https://cdn.robinhood.com/')
          ? a.logoUrl
          : undefined,
      caps: a.tradingCapabilities
        ? {
            market: tradable(a.tradingCapabilities.market?.whole),
            extended: tradable(a.tradingCapabilities.extended?.whole),
            overnight: tradable(a.tradingCapabilities.overnight?.whole),
          }
        : undefined,
    }))
    .filter((a) => a.contract);
  if (!data.length) {
    // Never cache or use an empty list: it would make every real token look unofficial.
    throw new Error('empty official list');
  }
  assetCache = { at: Date.now(), data };
  return data;
}

export async function getQuote(symbol: string): Promise<Quote> {
  const raw = await getJson<{ quotes: Array<Record<string, any>> }>(
    `/rh/rhj/prices/${encodeURIComponent(symbol)}`,
  );
  const q = raw.quotes?.[0];
  const bid = Number(q?.tokenBid);
  const ask = Number(q?.tokenAsk);
  const ok = Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0;
  return {
    symbol,
    tokenMid: ok ? (bid + ask) / 2 : null,
    bid: ok ? bid : null,
    ask: ok ? ask : null,
    halted: Boolean(q?.isTradingHalt),
  };
}

export async function getPool(address: string): Promise<Pool> {
  try {
    const raw = await getJson<any>(`/api/pool?address=${encodeURIComponent(address)}`, 8000);
    const a = raw?.data?.attributes;
    const p = Number(a?.price_usd);
    const r = Number(a?.total_reserve_in_usd);
    return {
      priceUsd: Number.isFinite(p) && p > 0 ? p : null,
      reserveUsd: Number.isFinite(r) && r > 0 ? r : null,
      name: a?.name ?? null,
      symbol: a?.symbol ?? null,
    };
  } catch {
    return { priceUsd: null, reserveUsd: null, name: null, symbol: null };
  }
}

export const getDex = (address: string) =>
  optional<Dex>(`/api/dex?address=${encodeURIComponent(address)}`);
export const getSecurity = (address: string) =>
  optional<Security>(`/api/security?address=${encodeURIComponent(address)}`);
export const getSource = (address: string) =>
  optional<SourceInfo>(`/api/source?address=${encodeURIComponent(address)}`);
export const getLighter = (symbol: string) =>
  optional<Lighter>(`/api/lighter?symbol=${encodeURIComponent(symbol)}`);

let corpCache: { at: number; data: CorpAction[] } | null = null;
export async function getCorpActions(): Promise<CorpAction[]> {
  if (corpCache && Date.now() - corpCache.at < 10 * 60_000) {
    return corpCache.data;
  }
  const raw = await optional<{ corpActions?: CorpAction[] }>('/rh/rhj/corporate-actions');
  const data = raw?.corpActions ?? [];
  corpCache = { at: Date.now(), data };
  return data;
}
