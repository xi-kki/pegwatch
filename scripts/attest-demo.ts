/**
 * Live demo: reads NVDA from mainnet, signs a verdict and a list snapshot, then verifies both offline.
 * Uses PEGWATCH_SIGNER_KEY if set, otherwise a throwaway key. The key is never printed.
 * Run: npx vite-node scripts/attest-demo.ts
 */
import type { Address, Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { chainDeps } from '../src/chain/reads';
import { signSnapshot, signVerdict, verifySnapshot, verifyVerdict } from '../src/core/attest';
import { sessionOf } from '../src/core/depth';
import { actionLeaf, merkleProof, merkleRoot, verifyProof } from '../src/core/merkle';
import { POLICY } from '../src/core/policy';
import { spreadPct } from '../src/core/spread';
import { judge } from '../src/core/verdict';

const say = (s: string) => process.stdout.write(`${s}\n`);
const get = async (u: string): Promise<any> =>
  (await fetch(u, { signal: AbortSignal.timeout(10_000) })).json();

const key = process.env.PEGWATCH_SIGNER_KEY as Hex | undefined;
const account = privateKeyToAccount(key ?? generatePrivateKey());
say(`signer ${account.address}${key ? '' : ' (throwaway demo key)'}`);

const { assets } = await get('https://api.robinhood.com/rhj/assets');
const addresses: Address[] = assets.map(
  (a: any) => a.deployments.find((d: any) => d.chainId === 4663).contractAddress,
);
const nvda = assets.find((a: any) => a.tokenSymbol === 'NVDA');
const token: Address = nvda.deployments[0].contractAddress;

const chain = chainDeps();
const [state, feed, quote, prices] = await Promise.all([
  chain.tokenState(token),
  chain.feed('NVDA'),
  chain.quote(token, 50_000),
  get('https://api.robinhood.com/rhj/prices/NVDA'),
]);
const dex = await get(`https://api.dexscreener.com/tokens/v1/robinhood/${token}`);
const top = dex
  .filter((p: any) => p.baseToken?.address?.toLowerCase() === token.toLowerCase())
  .sort((a: any, b: any) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
say(
  `chain state: ${state ? `multiplier ${Number(state.multiplier) / 1e18}, paused ${state.oraclePaused}` : 'n/a'}`,
);
say(
  `feed: ${feed ? `$${feed.price} age ${Math.round(Date.now() / 1000 - feed.updatedAt)}s` : 'n/a'}`,
);
say(
  `$50,000 buy: ${quote ? `impact ${quote.impactPct.toFixed(2)}% (pool fee ${quote.fee / 10_000}%), fair size $${quote.fairUsd}` : 'n/a'}`,
);

const at = new Date();
const session = sessionOf(at);
const q = prices.quotes[0];
const v = judge({
  market: Number(top?.priceUsd) || null,
  reference: (Number(q.tokenBid) + Number(q.tokenAsk)) / 2,
  halted: Boolean(q.isTradingHalt),
  oraclePaused: state?.oraclePaused,
  marketOpen: session === 'market',
  session,
  referenceSpreadPct: spreadPct(Number(q.tokenBid), Number(q.tokenAsk)),
});
const now = Math.floor(at.getTime() / 1000);
const signed = await signVerdict(account, 4663, {
  tokenAddress: token,
  isOfficial: true,
  status: v.level,
  // The signed field means an exact gap, so a minimum is not put in it.
  hasGap: v.gapPct !== null && !v.gapIsMinimum && !v.gapAgainst,
  pegGapBps: v.gapPct === null || v.gapIsMinimum || v.gapAgainst ? 0 : Math.round(v.gapPct * 100),
  fairTradeSizeUsd: BigInt(quote?.fairUsd ?? 0),
  marketState: session,
  policyVersion: POLICY.version,
  observedAt: BigInt(now),
  expiresAt: BigInt(now + 60),
});
const opts = { signer: account.address, chainId: 4663, now };
say(
  `verdict: ${v.level} ${v.gapPct?.toFixed(2)}% -> verify ${JSON.stringify(await verifyVerdict(signed, opts))}`,
);
say(
  `tampered -> ${JSON.stringify(await verifyVerdict({ ...signed, message: { ...signed.message, status: 'fair', pegGapBps: 9999 } }, opts))}`,
);

const snap = await signSnapshot(account, 4663, addresses, now, now + 86_400);
say(
  `snapshot: ${snap.message.count} tokens, root ${snap.message.root.slice(0, 18)}… -> ${JSON.stringify(await verifySnapshot(snap, addresses, opts))}`,
);

const { corpActions = [] } = await get('https://api.robinhood.com/rhj/corporate-actions');
if (corpActions.length) {
  const leaves = corpActions.map((a: any) =>
    actionLeaf({
      symbol: String(a.tokenSymbol),
      type: String(a.type),
      date: a.processDate
        ? `${a.processDate.year}-${a.processDate.month}-${a.processDate.day}`
        : '',
      detail: JSON.stringify(a.details ?? {}),
    }),
  );
  const root = merkleRoot(leaves);
  say(
    `corporate actions: ${leaves.length} logged, root ${root.slice(0, 18)}…, proof ok ${verifyProof(leaves[0], merkleProof(leaves, 0), root)}`,
  );
}
