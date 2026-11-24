/** Thin fetch layer. Paths are same-origin proxies (vite dev proxy / vercel.json rewrites). */
export interface Asset {
  tokenSymbol: string;
  tokenName: string;
  currentMultiplier: string;
  pendingMultiplier: string;
  status: string;
  contract: string;
  /** Robinhood CDN logo, only kept if it is on cdn.robinhood.com. */
  logoUrl?: string;
}

export interface Quote {
  symbol: string;
  /** Multiplier-adjusted token reference price in USD (mid of tokenBid/tokenAsk). */
  tokenMid: number | null;
  halted: boolean;
}

export interface Pool {
  priceUsd: number | null;
  /** Total pool liquidity in USD across the token's pools (GeckoTerminal). */
  reserveUsd?: number | null;
  name: string | null;
  symbol: string | null;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

let assetCache: { at: number; data: Asset[] } | null = null;

export async function getAssets(): Promise<Asset[]> {
  if (assetCache && Date.now() - assetCache.at < 5 * 60_000) return assetCache.data;
  const raw = await getJson<{ assets: Array<Record<string, any>> }>('/rh/rhj/assets');
  const data = raw.assets
    .filter((a) => a.status === 'ASSET_STATUS_ACTIVE')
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
    }))
    .filter((a) => a.contract);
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
  return { symbol, tokenMid: ok ? (bid + ask) / 2 : null, halted: Boolean(q?.isTradingHalt) };
}

export async function getPool(address: string): Promise<Pool> {
  try {
    const raw = await getJson<any>(`/api/pool?address=${encodeURIComponent(address)}`);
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
