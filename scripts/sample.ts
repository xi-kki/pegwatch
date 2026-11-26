/**
 * Records one drift sample per ticker into data/drift.jsonl.
 * Run: npx vite-node scripts/sample.ts NVDA TSLA SPY   (schedule every 15 minutes)
 */
import { appendFileSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { sessionOf } from '../src/core/depth';
import { toDriftRow, type DriftRow } from '../src/core/drift';
import { spreadPct } from '../src/core/spread';
import { validateRow } from '../src/node/validate';

const FILE = 'data/drift.jsonl';
const symbols = process.argv.slice(2).map((s) => s.toUpperCase());
if (!symbols.length) {
  symbols.push('NVDA', 'TSLA', 'AAPL', 'SPY');
}

const get = async (url: string): Promise<any> => {
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) {
    throw new Error(`${r.status} ${url}`);
  }
  return r.json();
};
const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

mkdirSync('data', { recursive: true });
// One handle for reading and appending: no gap between checking the file and using it.
const file = openSync(FILE, 'a+');
const seen = new Set(
  readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as DriftRow)
    .map((r) => `${r.token}|${r.bucket}`),
);

const { assets } = await get('https://api.robinhood.com/rhj/assets');
let failures = 0;
for (const symbol of symbols) {
  try {
    const asset = assets.find((a: any) => a.tokenSymbol === symbol);
    const token: string = asset.deployments.find((d: any) => d.chainId === 4663).contractAddress;
    const [prices, dex] = await Promise.all([
      get(`https://api.robinhood.com/rhj/prices/${symbol}`),
      get(`https://api.dexscreener.com/tokens/v1/robinhood/${token}`).catch(() => []),
    ]);
    const q = prices.quotes?.[0];
    const bid = num(q?.tokenBid);
    const ask = num(q?.tokenAsk);
    // Deepest pool where this token is the priced (base) side.
    const top = (dex as any[])
      .filter((p) => p.baseToken?.address?.toLowerCase() === token.toLowerCase())
      .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
    const at = new Date();
    const row = toDriftRow({
      at,
      token,
      symbol,
      reference: bid && ask ? (bid + ask) / 2 : null,
      referenceSpreadPct: spreadPct(bid, ask),
      market: num(top?.priceUsd),
      liquidityUsd: num(top?.liquidity?.usd),
      session: sessionOf(at),
      halted: Boolean(q?.isTradingHalt),
    });
    const check = validateRow(row);
    if (!check.ok) {
      throw new Error(`invalid row: ${check.errors.join('; ')}`);
    }
    if (seen.has(`${row.token}|${row.bucket}`)) {
      process.stdout.write(`${symbol} skipped, already sampled\n`);
      continue;
    }
    appendFileSync(file, `${JSON.stringify(row)}\n`);
    process.stdout.write(`${symbol} gap=${row.gapBps}bps ${row.level} ${row.session}\n`);
  } catch (e) {
    failures++;
    process.stderr.write(`${symbol} FAILED ${(e as Error).message}\n`);
  }
}
process.exitCode = failures ? 1 : 0;
