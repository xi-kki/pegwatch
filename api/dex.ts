/** DexScreener cross-check for a Robinhood Chain token. Strict 0x address only. */
interface Req {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}
interface Res {
  setHeader(name: string, value: string): void;
  status(code: number): Res;
  json(body: unknown): void;
}
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
type Pair = {
  dexId?: string;
  priceUsd?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  quoteToken?: { symbol?: string };
};

export default async function handler(req: Req, res: Res): Promise<void> {
  const raw = req.query?.address;
  const address = typeof raw === 'string' ? raw : '';
  if (req.method !== 'GET' || !ADDRESS.test(address)) {
    res.status(400).json({ error: 'invalid request' });
    return;
  }
  try {
    const r = await fetch(`https://api.dexscreener.com/token-pairs/v1/robinhood/${address}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) {
      res.status(502).json({ error: 'upstream unavailable' });
      return;
    }
    const data = (await r.json()) as Pair[];
    const pairs = (Array.isArray(data) ? data : []).slice(0, 30).map((p) => ({
      dex: String(p.dexId ?? ''),
      price: Number(p.priceUsd),
      liq: Number(p.liquidity?.usd ?? 0),
      vol: Number(p.volume?.h24 ?? 0),
      quote: String(p.quoteToken?.symbol ?? ''),
    }));
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    res.status(200).json({ pairs });
  } catch {
    res.status(502).json({ error: 'upstream unavailable' });
  }
}
