/** GoPlus token-security flags for a Robinhood Chain (4663) token. Strict 0x address only. */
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
const flag = (v: unknown) => v === '1' || v === 1 || v === true;
const num = (v: unknown) => {
  if (v === '' || v === null || v === undefined) {
    return null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export default async function handler(req: Req, res: Res): Promise<void> {
  const raw = req.query?.address;
  const address = typeof raw === 'string' ? raw : '';
  if (req.method !== 'GET' || !ADDRESS.test(address)) {
    res.status(400).json({ error: 'invalid request' });
    return;
  }
  try {
    const r = await fetch(
      `https://api.gopluslabs.io/api/v1/token_security/4663?contract_addresses=${address}`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!r.ok) {
      res.status(502).json({ error: 'upstream unavailable' });
      return;
    }
    const body = (await r.json()) as { result?: Record<string, Record<string, unknown>> };
    const t = body.result ? Object.values(body.result)[0] : undefined;
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
    if (!t) {
      res.status(200).json({ known: false });
      return;
    }
    res.status(200).json({
      known: true,
      honeypot: flag(t.is_honeypot),
      cannotSellAll: flag(t.cannot_sell_all),
      buyTax: num(t.buy_tax),
      sellTax: num(t.sell_tax),
      hiddenOwner: flag(t.hidden_owner),
      mintable: flag(t.is_mintable),
      canTakeBackOwnership: flag(t.can_take_back_ownership),
      openSource: flag(t.is_open_source),
      proxy: flag(t.is_proxy),
      holders: num(t.holder_count),
    });
  } catch {
    res.status(502).json({ error: 'upstream unavailable' });
  }
}
