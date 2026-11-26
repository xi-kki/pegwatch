/**
 * Read-only pool lookup for a Robinhood Chain token (GeckoTerminal).
 * Accepts only a strict 0x + 40 hex address, so it cannot be used as an open relay.
 */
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

export default async function handler(req: Req, res: Res): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method not allowed' });
    return;
  }
  const raw = req.query?.address;
  const address = typeof raw === 'string' ? raw : '';
  if (!ADDRESS.test(address)) {
    res.status(400).json({ error: 'invalid address' });
    return;
  }
  try {
    const upstream = await fetch(
      `https://api.geckoterminal.com/api/v2/networks/robinhood/tokens/${address}`,
      {
        headers: { accept: 'application/json;version=20230302' },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!upstream.ok) {
      res.status(502).json({ error: 'upstream unavailable' });
      return;
    }
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    res.status(200).json(await upstream.json());
  } catch {
    res.status(502).json({ error: 'upstream unavailable' });
  }
}
