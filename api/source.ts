/** Sourcify source and deployer record for a Robinhood Chain (4663) contract. Strict 0x address only. */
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
  const raw = req.query?.address;
  const address = typeof raw === 'string' ? raw : '';
  if (req.method !== 'GET' || !ADDRESS.test(address)) {
    res.status(400).json({ error: 'invalid request' });
    return;
  }
  try {
    const r = await fetch(
      `https://sourcify.dev/server/v2/contract/4663/${address}?fields=deployment`,
      { signal: AbortSignal.timeout(6000) },
    );
    const body = (await r.json()) as {
      chainId?: string;
      match?: string | null;
      deployment?: { deployer?: unknown } | null;
    };
    // Only a well-formed contract record counts. Anything else is "no data", never "not verified".
    const verified = r.status === 200 && typeof body.match === 'string';
    const missing = r.status === 404 && body.match === null;
    if (body.chainId !== '4663' || !(verified || missing)) {
      res.status(502).json({ error: 'upstream unavailable' });
      return;
    }
    const d = body.deployment?.deployer;
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1200');
    res
      .status(200)
      .json({ verified, deployer: typeof d === 'string' && ADDRESS.test(d) ? d : null });
  } catch {
    res.status(502).json({ error: 'upstream unavailable' });
  }
}
