/** Read-only viem adapter for Robinhood Chain. No signing, no wallet connection. */
import {
  createPublicClient,
  getAddress,
  http,
  parseAbi,
  type Address,
  type PublicClient,
} from 'viem';
import type { ChainDeps, ExactQuote, FeedPrice } from '../core/chain-types';
import { POLICY } from '../core/policy';
import { bestQuote, maxFairUsd, priceImpactPct, type PoolOut } from '../core/quote';

export const CHAIN_ID = 4663;
export const RPC_URL = 'https://rpc.mainnet.chain.robinhood.com';
export const FEEDS_URL = 'https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json';

// Checked on-chain 2026-11-26: the quoter's factory() equals the factory of the NVDA/USDG v3 pool.
const QUOTER: Address = '0x33e885eD0Ec9bF04EcfB19341582aADCb4c8A9E7';
const USDG: Address = '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168'; // 6 decimals
const MULTICALL3: Address = '0xcA11bde05977b3631167028862bE2a173976CA11';
const BEACON_SLOT = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const FEE_TIERS = [100, 500, 3000, 10000];
const PROBE_USD = 10;

const tokenAbi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function symbol() view returns (string)',
  'function name() view returns (string)',
  'function uiMultiplier() view returns (uint256)',
  'function newUIMultiplier() view returns (uint256)',
  'function effectiveAt() view returns (uint256)',
  'function oraclePaused() view returns (bool)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
]);
const feedAbi = parseAbi([
  'function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)',
  'function decimals() view returns (uint8)',
]);
const quoterAbi = parseAbi([
  'function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256,uint160,uint32,uint256)',
]);

export const makeClient = (): PublicClient =>
  createPublicClient({
    transport: http(RPC_URL, { timeout: 8000, retryCount: 1, batch: { batchSize: 20, wait: 10 } }),
  });

const orNull = async <T>(work: () => Promise<T>): Promise<T | null> => {
  try {
    return await work();
  } catch {
    return null;
  }
};

interface FeedEntry {
  name: string;
  proxyAddress: string;
}

/** The standard 24/5 feed for a ticker. The separate "(24/7)" custom feeds are not used. */
export function findFeed(list: FeedEntry[], symbol: string): Address | null {
  const names = [`Robinhood ${symbol} / USD`, `Robinhood ${symbol}-USD`];
  const hit = list.find((f) => names.includes(f.name));
  return hit ? getAddress(hit.proxyAddress) : null;
}

export function chainDeps(client: PublicClient = makeClient(), feedsUrl = FEEDS_URL): ChainDeps {
  let feeds: Promise<FeedEntry[]> | null = null;
  const loadFeeds = () => {
    feeds ??= fetch(feedsUrl, { signal: AbortSignal.timeout(8000) })
      .then((r) => {
        if (!r.ok) {
          throw new Error(`feeds ${r.status}`);
        }
        return r.json() as Promise<FeedEntry[]>;
      })
      .catch((e) => {
        feeds = null; // allow a retry on the next question
        throw e;
      });
    return feeds;
  };

  const swapOut = (token: Address, usd: number, fee: number): Promise<PoolOut | null> =>
    orNull(async () => {
      const { result } = await client.simulateContract({
        address: QUOTER,
        abi: quoterAbi,
        functionName: 'quoteExactInputSingle',
        args: [
          {
            tokenIn: USDG,
            tokenOut: token,
            amountIn: BigInt(Math.round(usd * 1e6)),
            fee,
            sqrtPriceLimitX96: 0n,
          },
        ],
      });
      return { fee, out: result[0] };
    });

  /** Token to USDG. `out` is in USDG's 6 decimals. */
  const sellOut = (token: Address, amountIn: bigint, fee: number): Promise<PoolOut | null> =>
    orNull(async () => {
      const { result } = await client.simulateContract({
        address: QUOTER,
        abi: quoterAbi,
        functionName: 'quoteExactInputSingle',
        args: [{ tokenIn: token, tokenOut: USDG, amountIn, fee, sqrtPriceLimitX96: 0n }],
      });
      return { fee, out: result[0] };
    });

  const sellQuote = async (token: Address, usd: number): Promise<ExactQuote> => {
    // A tiny buy tells us how many tokens a probe's worth of dollars is.
    const sized = bestQuote(await Promise.all(FEE_TIERS.map((f) => swapOut(token, PROBE_USD, f))));
    if (!sized) {
      throw new Error('no v3 USDG pool');
    }
    const tokensFor = (size: number) =>
      (sized.out * BigInt(Math.round(size * 100))) / BigInt(PROBE_USD * 100);
    const best = bestQuote(
      await Promise.all(FEE_TIERS.map((f) => sellOut(token, tokensFor(usd), f))),
    );
    const probe = best ? await sellOut(token, sized.out, best.fee) : null;
    if (!best || !probe) {
      throw new Error('no sell quote');
    }
    const fill = (tokens: bigint, usdgOut: bigint) => ({
      usd: Number(usdgOut) / 1e6,
      tokens: Number(tokens) / 1e18,
    });
    const impactAt = async (size: number, out?: bigint) => {
      const amount = tokensFor(size);
      const o = out ?? (await sellOut(token, amount, best.fee))?.out;
      return o ? priceImpactPct(fill(sized.out, probe.out), fill(amount, o), 'sell') : null;
    };
    const impactPct = await impactAt(usd, best.out);
    if (impactPct === null) {
      throw new Error('no sell impact');
    }
    return { impactPct, fee: best.fee, fairUsd: await maxFairUsd(impactAt, POLICY.trade.fairPct) };
  };

  return {
    tokenState: (contract) =>
      orNull(async () => {
        const address = getAddress(contract);
        const read = <
          F extends 'uiMultiplier' | 'newUIMultiplier' | 'effectiveAt' | 'oraclePaused',
        >(
          functionName: F,
        ) => client.readContract({ address, abi: tokenAbi, functionName });
        const [multiplier, newMultiplier, effectiveAt, oraclePaused] = await Promise.all([
          read('uiMultiplier'),
          read('newUIMultiplier'),
          read('effectiveAt'),
          read('oraclePaused'),
        ]);
        return {
          multiplier: multiplier as bigint,
          newMultiplier: newMultiplier as bigint,
          effectiveAt: Number(effectiveAt),
          oraclePaused: oraclePaused as boolean,
        };
      }),

    feed: (symbol) =>
      orNull(async (): Promise<FeedPrice> => {
        const address = findFeed(await loadFeeds(), symbol);
        if (!address) {
          throw new Error('no feed');
        }
        const [round, decimals] = await Promise.all([
          client.readContract({ address, abi: feedAbi, functionName: 'latestRoundData' }),
          client.readContract({ address, abi: feedAbi, functionName: 'decimals' }),
        ]);
        const price = Number(round[1]) / 10 ** decimals;
        const updatedAt = Number(round[3]);
        if (!(price > 0) || !(updatedAt > 0)) {
          throw new Error('bad round');
        }
        return { price, updatedAt };
      }),

    quote: (contract, usd, side = 'buy') =>
      orNull(async (): Promise<ExactQuote> => {
        const token = getAddress(contract);
        if (side === 'sell') {
          return sellQuote(token, usd);
        }
        const best = bestQuote(await Promise.all(FEE_TIERS.map((f) => swapOut(token, usd, f))));
        if (!best) {
          throw new Error('no v3 USDG pool');
        }
        const probe = await swapOut(token, PROBE_USD, best.fee);
        const impactAt = async (size: number, out?: bigint) => {
          const o = out ?? (await swapOut(token, size, best.fee))?.out;
          return probe && o
            ? priceImpactPct(
                { usd: PROBE_USD, tokens: Number(probe.out) / 1e18 },
                { usd: size, tokens: Number(o) / 1e18 },
              )
            : null;
        };
        const impactPct = await impactAt(usd, best.out);
        if (impactPct === null) {
          throw new Error('no probe quote');
        }
        const fairUsd = await maxFairUsd(impactAt, POLICY.trade.fairPct);
        return { impactPct, fee: best.fee, fairUsd };
      }),

    codeInfo: (address) =>
      orNull(async () => {
        const a = getAddress(address.toLowerCase());
        const [code, slot, implSlot, isToken] = await Promise.all([
          client.getCode({ address: a }),
          client.getStorageAt({ address: a, slot: BEACON_SLOT }),
          client.getStorageAt({ address: a, slot: IMPL_SLOT }),
          // If this cannot be shown to be a token, its address is not sent to outside services.
          Promise.all([
            client.readContract({ address: a, abi: tokenAbi, functionName: 'decimals' }),
            client.readContract({ address: a, abi: tokenAbi, functionName: 'totalSupply' }),
          ]).then(
            () => true,
            () => false,
          ),
        ]);
        const claim = (functionName: 'symbol' | 'name') =>
          client.readContract({ address: a, abi: tokenAbi, functionName }).then(
            (v) => String(v).slice(0, 80),
            () => undefined,
          );
        const [symbol, name] = isToken
          ? await Promise.all([claim('symbol'), claim('name')])
          : [undefined, undefined];
        return {
          symbol,
          name,
          code: code ?? '0x',
          beaconSlot: slot ?? '0x',
          implSlot: implSlot ?? '0x',
          isToken,
        };
      }),

    holdings: (wallet, assets) =>
      orNull(async () => {
        const owner = getAddress(wallet.toLowerCase());
        const tokens = assets.map((a) => getAddress(a.contract));
        const results = await client.multicall({
          multicallAddress: MULTICALL3,
          allowFailure: true,
          batchSize: 4096,
          contracts: tokens.flatMap((address) => [
            { address, abi: tokenAbi, functionName: 'balanceOf', args: [owner] } as const,
            { address, abi: tokenAbi, functionName: 'uiMultiplier' } as const,
          ]),
        });
        let failed = 0;
        const balances = assets.flatMap((a, i) => {
          const bal = results[2 * i];
          const mult = results[2 * i + 1];
          if (bal?.status !== 'success' || mult?.status !== 'success') {
            failed++;
            return [];
          }
          return [
            {
              symbol: a.tokenSymbol,
              contract: a.contract,
              raw: bal.result as bigint,
              multiplier: mult.result as bigint,
            },
          ];
        });
        if (failed === assets.length) {
          throw new Error('every read failed');
        }
        return { balances, failed };
      }),
  };
}
