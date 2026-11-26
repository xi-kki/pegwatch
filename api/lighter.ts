/** Lighter order-book depth for a Stock Token symbol (public API). Strict ticker only. */
interface Req {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}
interface Res {
  setHeader(name: string, value: string): void;
  status(code: number): Res;
  json(body: unknown): void;
}
const SYMBOL = /^[A-Z0-9.]{1,10}$/;
const BASE = 'https://mainnet.zklighter.elliot.ai/api/v1';
type Market = { symbol?: string; market_id?: number; market_type?: string; status?: string };
type Order = { price?: string; remaining_base_amount?: string };

let markets: { at: number; list: Market[] } | undefined;
async function getMarkets(): Promise<Market[]> {
  if (markets && Date.now() - markets.at < 10 * 60_000) {
    return markets.list;
  }
  const r = await fetch(`${BASE}/orderBooks`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) {
    throw new Error('markets');
  }
  const j = (await r.json()) as { order_books?: Market[] };
  markets = { at: Date.now(), list: j.order_books ?? [] };
  return markets.list;
}
const levels = (a: Order[] | undefined) =>
  (a ?? [])
    .slice(0, 250)
    .map((o) => [Number(o.price), Number(o.remaining_base_amount)] as [number, number])
    .filter(([p, q]) => Number.isFinite(p) && Number.isFinite(q) && p > 0 && q > 0);

export default async function handler(req: Req, res: Res): Promise<void> {
  const raw = req.query?.symbol;
  const symbol = typeof raw === 'string' ? raw.toUpperCase() : '';
  if (req.method !== 'GET' || !SYMBOL.test(symbol)) {
    res.status(400).json({ error: 'invalid request' });
    return;
  }
  try {
    const m = (await getMarkets()).find((x) => x.symbol === symbol && x.status === 'active');
    if (!m || typeof m.market_id !== 'number') {
      res.setHeader('Cache-Control', 'public, s-maxage=300');
      res.status(404).json({ error: 'no market' });
      return;
    }
    const r = await fetch(`${BASE}/orderBookOrders?market_id=${m.market_id}&limit=250`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) {
      res.status(502).json({ error: 'upstream unavailable' });
      return;
    }
    const b = (await r.json()) as { bids?: Order[]; asks?: Order[] };
    res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=20');
    res.status(200).json({
      symbol,
      type: String(m.market_type ?? ''),
      bids: levels(b.bids),
      asks: levels(b.asks),
    });
  } catch {
    res.status(502).json({ error: 'upstream unavailable' });
  }
}
