import type { Asset, Dex, Lighter, Pool, Quote, Security, SourceInfo } from './api';
import type { ChainDeps, ExactQuote, FeedPrice, TokenState } from './chain-types';
import { analyzeAddress, sourceEvidence } from './copycat';
import { dexDisagreementPct, feedDisagreementPct } from './cross-check';
import { claimsRobinhood, plainTicker } from './lookalike';
import { bandsFor, POLICY } from './policy';
import { walletAnswer } from './wallet-answer';
import { spreadPct } from './spread';
import { bookImpact, nextCorpAction, sessionLabel, sessionOf, type CorpAction } from './depth';
import { shareExposure } from './exposure';
import { TOPICS } from './learn';
import type { Intent } from './query';
import { judge, judgeTrade, maxTradeUsd, type Level, type TradeVerdict } from './verdict';

export interface Answer {
  title: string;
  level: Level | 'real' | 'fake' | 'info';
  lines: string[];
  facts: Array<[string, string]>;
  steps?: string[];
  logo?: string;
  /** One fact per row, for long values. */
  wide?: boolean;
  gapPct?: number | null;
}

export interface Deps {
  assets: Asset[];
  getQuote(symbol: string): Promise<Quote>;
  getPool(address: string): Promise<Pool>;
  now(): Date;
  /** Optional extra sources. Each may be missing or return null; answers still work. */
  getDex?(address: string): Promise<Dex | null>;
  getSecurity?(address: string): Promise<Security | null>;
  getSource?(address: string): Promise<SourceInfo | null>;
  getLighter?(symbol: string): Promise<Lighter | null>;
  corp?: CorpAction[];
  /** The app expects chain reads, so their absence is a failed check. */
  chainRequired?: boolean;
  /** On-chain reads. Without them, answers use web sources only. */
  chain?: ChainDeps;
}

const usd = (n: number) =>
  `$${n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 4 : 2 })}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const deepest = (d: Dex | null | undefined) => {
  const best = d?.pairs?.filter((p) => p.liq > 0).sort((a, b) => b.liq - a.liq)[0];
  return best ?? null;
};
/** If GeckoTerminal gave no price (rate limit), fall back to DexScreener's deepest pair. */
export const withDexFallback = (pool: Pool, dex: Dex | null | undefined): Pool => {
  if (pool.priceUsd) {
    return pool;
  }
  const top = deepest(dex);
  return top && top.price > 0
    ? { ...pool, priceUsd: top.price, reserveUsd: pool.reserveUsd ?? top.liq }
    : pool;
};

export const HELP: Answer = {
  title: 'What I can check',
  level: 'info',
  lines: [
    'Paste your wallet address to see which official Stock Tokens you hold and what they stand for. No wallet connection.',
    'Paste a token address and I tell you if it is the real Robinhood Stock Token or a copy.',
    'Type a ticker like NVDA and I tell you if the token price is fair versus the real stock.',
    'Say "I hold 10 TSLA" and I show how many shares that really stands for.',
    'Planning a trade? Say "buy $50,000 of NVDA" and I estimate the price impact and the biggest size that stays fair.',
    'New here? Ask "what is Robinhood", "what is a stock token", "what is a fair price" or "how do I buy".',
    'Stock Tokens are not shares. They are debt securities that track the price. I cannot give financial advice.',
  ],
  facts: [],
};

function notOfficial(symbol: string): Answer {
  return {
    ...HELP,
    title: `${symbol} is not on the official list`,
    level: 'fake',
    lines: ['No official Robinhood Stock Token has that ticker.'],
  };
}

export const LIST_UNAVAILABLE: Answer = {
  title: 'Official list unavailable',
  level: 'unknown',
  lines: [
    'I could not load Robinhood’s official Stock Token list, so I cannot say what is real or fake. Try again in a moment.',
  ],
  facts: [],
};

const isActive = (a: Asset) => a.status === 'ASSET_STATUS_ACTIVE';

function inactive(asset: Asset): Answer {
  return {
    title: `${asset.tokenSymbol}: Official, but not active`,
    level: 'unknown',
    lines: [
      'This token is on Robinhood’s official list, but the list does not show it as active. I will not judge its price or trade size. Check Robinhood before you do anything.',
    ],
    facts: [['Contract', short(asset.contract)]],
    logo: asset.logoUrl,
  };
}

const UNREADABLE = {
  number: 'I could not tell how big that number is. Write it like 1000, 1,000, 1.5k or $2 million.',
  address:
    'That is not a whole address. A token or wallet address is 0x plus 40 characters, 42 characters in total. A longer one is usually a transaction ID.',
};

type Side = 'buy' | 'sell';

const fairLabel = (q: ExactQuote, side: Side = 'buy') =>
  `Fair ${side === 'buy' ? 'buy' : 'sell'} size (under ${POLICY.trade.fairPct}% impact, ${q.fee / 10_000}% v3 pool)`;

function judgeLive(size: number, q: ExactQuote, side: Side): TradeVerdict {
  const { fairPct, farPct } = POLICY.trade;
  const level = q.impactPct < fairPct ? 'fair' : q.impactPct < farPct ? 'slight' : 'far';
  const chunks =
    level === 'fair' || q.fairUsd <= 0 ? 1 : Math.min(100, Math.ceil(size / q.fairUsd));
  return {
    level,
    impactPct: q.impactPct,
    maxUsd: q.fairUsd,
    chunks,
    headline: { fair: 'Fine for this pool', slight: 'Split it up', far: 'Too big for one swap' }[
      level
    ],
    detail: `A ${side === 'buy' ? 'buy' : 'sale'} this size would make this pool’s average price about ${q.impactPct.toFixed(2)}% worse than a tiny ${side === 'buy' ? 'buy' : 'sale'}. The ${q.fee / 10_000}% pool fee is extra.${level === 'fair' ? '' : ' Consider smaller swaps spread over time, so the pool can rebalance.'}`,
  };
}

/** A feed reading counts as recent for one hour. It holds its last price while markets are closed. */
export const recentPrice = (feed: FeedPrice | null, now: Date): number | null =>
  feed && now.getTime() / 1000 - feed.updatedAt < 3600 ? feed.price : null;

const ago = (seconds: number) =>
  seconds < 3600
    ? `${Math.max(0, Math.round(seconds / 60))} min ago`
    : `${(seconds / 3600).toFixed(1)} h ago`;

function addChainFacts(
  facts: Array<[string, string]>,
  lines: string[],
  state: TokenState | null,
  feed: FeedPrice | null,
  reference: number | null,
  now: Date,
): void {
  if (feed) {
    const age = now.getTime() / 1000 - feed.updatedAt;
    facts.push(['Chainlink feed (on-chain)', `${usd(feed.price)}, updated ${ago(age)}`]);
    // Compare only a recent feed: it holds its last price while stock markets are closed.
    if (age < 3600 && feedDisagreementPct(feed.price, reference) !== null) {
      lines.push(
        `The on-chain feed and Robinhood’s price differ by more than ${POLICY.crossCheck.feedPct}%. Check again before you trade.`,
      );
    }
  }
  if (state) {
    facts.push(['Multiplier (on-chain)', (Number(state.multiplier) / 1e18).toFixed(6)]);
    if (state.newMultiplier !== state.multiplier && state.effectiveAt * 1000 > now.getTime()) {
      facts.push([
        'Scheduled multiplier',
        `${(Number(state.newMultiplier) / 1e18).toFixed(6)} from ${new Date(state.effectiveAt * 1000).toISOString().slice(0, 16)} UTC`,
      ]);
    }
  }
}

export async function answer(intent: Intent, deps: Deps): Promise<Answer> {
  const bySymbol = (s: string) => {
    const same = deps.assets.filter((a) => a.tokenSymbol === s);
    return same.find(isActive) ?? same[0];
  };
  if (!deps.assets.length && intent.kind !== 'help' && intent.kind !== 'topic') {
    return LIST_UNAVAILABLE;
  }

  switch (intent.kind) {
    case 'help':
      return HELP;

    case 'unknown':
      return {
        ...HELP,
        title: 'I did not catch that',
        lines: [
          intent.reason
            ? UNREADABLE[intent.reason]
            : 'Try a ticker (NVDA), a token address (0x…), "I hold 10 TSLA", or "how do I buy".',
        ],
      };

    case 'topic': {
      const t = TOPICS[intent.topic];
      if (!t) {
        return HELP;
      }
      return {
        title: t.title,
        level: 'info',
        lines: t.lines,
        steps: t.steps,
        facts: t.facts ?? [],
      };
    }

    case 'wallet':
      return walletAnswer(intent.address, deps);

    case 'address': {
      const lower = intent.address.toLowerCase();
      const hit = deps.assets.find((a) => a.contract.toLowerCase() === lower);
      if (hit && !isActive(hit)) {
        return inactive(hit);
      }
      if (hit) {
        return {
          title: `Real: ${hit.tokenSymbol}`,
          level: 'real',
          lines: [
            `This is the official Robinhood Stock Token for ${hit.tokenName.replace(' • Robinhood Token', '')}.`,
          ],
          facts: [
            ['Contract', short(hit.contract)],
            ['Status', 'On Robinhood’s official list'],
          ],
          logo: hit.logoUrl,
        };
      }
      // Find out what this is first: a wallet address must not go to token-scanning services.
      const info = deps.chain ? await deps.chain.codeInfo(intent.address) : null;
      if (deps.chain && !info) {
        return {
          title: 'Not on the official list',
          level: 'fake',
          lines: [
            'This address is NOT an official Robinhood Stock Token. The chain did not answer, so I could not check whether it is a wallet or a contract. Try again soon.',
          ],
          facts: [['Contract', short(intent.address)]],
        };
      }
      const analysis = info
        ? analyzeAddress({
            code: info.code,
            beaconSlot: info.beaconSlot,
            implSlot: info.implSlot,
            official: new Set(deps.assets.map((a) => a.contract.toLowerCase())),
          })
        : null;
      if (analysis?.kind === 'wallet') {
        return walletAnswer(intent.address, deps);
      }
      if (info && !info.isToken) {
        // Likely a smart wallet. Read holdings from the chain only.
        const held = await walletAnswer(intent.address, deps);
        return {
          ...held,
          lines: [
            'This address is a contract that I could not read as a token, so it is not a token I can check. It is not an official Stock Token. If it is your smart wallet, your holdings are below.',
            ...held.lines,
          ],
        };
      }
      const [pool, sec, dex, source] = await Promise.all([
        deps.getPool(intent.address),
        deps.getSecurity?.(intent.address) ?? Promise.resolve(null),
        deps.getDex?.(intent.address) ?? Promise.resolve(null),
        deps.getSource?.(intent.address) ?? Promise.resolve(null),
      ]);
      // The chain's own answer comes first, so this works when price services are down.
      const copycat = [info?.symbol, pool.symbol]
        .map((s) => (s ? bySymbol(plainTicker(s)) : undefined))
        .find(Boolean);
      const claims = claimsRobinhood(info?.name) || claimsRobinhood(pool.name);
      const lines = [
        'This address is NOT on Robinhood’s official Stock Token list. Do not treat it as the real stock.',
      ];
      if (copycat) {
        lines.push(
          `It uses the ticker ${copycat.tokenSymbol}, but the real one is ${short(copycat.contract)}. This looks like a copy.`,
        );
      }
      if (claims) {
        lines.push('Its name says it is a Robinhood Token, but its address is not on the list.');
      }
      if (analysis) {
        lines.push(...analysis.evidence);
      }
      if (deps.getSource) {
        lines.push(...sourceEvidence(source));
      }
      const facts: Array<[string, string]> = [
        ['Contract', short(intent.address)],
        ['Name it claims', info?.name ?? pool.name ?? 'unknown'],
        ['Official match', copycat ? copycat.contract : 'none'],
      ];
      if (sec?.known) {
        const flags: string[] = [];
        if (sec.honeypot) {
          flags.push('honeypot (you may not be able to sell)');
        }
        if (sec.cannotSellAll) {
          flags.push('cannot sell all');
        }
        for (const [side, tax] of [
          ['buy', sec.buyTax],
          ['sell', sec.sellTax],
        ] as const) {
          if (tax && tax > 0) {
            flags.push(`${side} tax ${Number((tax * 100).toFixed(2))}%`);
          }
        }
        if (sec.hiddenOwner) {
          flags.push('hidden owner');
        }
        if (sec.mintable) {
          flags.push('owner can mint more');
        }
        if (sec.canTakeBackOwnership) {
          flags.push('owner can take back control');
        }
        if (flags.length) {
          lines.push(`Safety scan (GoPlus) warns: ${flags.join(', ')}.`);
        }
        facts.push([
          'Safety scan (GoPlus)',
          flags.length
            ? `${flags.length} warning(s)`
            : 'No warnings from this scan (not proof it is trustworthy)',
        ]);
        if (sec.holders) {
          facts.push(['Holders', sec.holders.toLocaleString('en-US')]);
        }
      } else if (deps.getSecurity) {
        facts.push(['Safety scan (GoPlus)', 'No data (the scan gave no result)']);
      }
      const top = deepest(dex);
      if (top) {
        facts.push(['Liquidity (DexScreener)', usd(top.liq)]);
      }
      return {
        title: copycat ? 'Fake: lookalike ticker' : 'Not an official Stock Token',
        // Anything unlisted is red: missing a copycat costs more than a false alarm.
        level: 'fake',
        lines,
        facts,
      };
    }

    case 'ticker': {
      const asset = bySymbol(intent.ticker);
      if (!asset) {
        return notOfficial(intent.ticker);
      }
      if (!isActive(asset)) {
        return inactive(asset);
      }
      const [quote, pool0, dex, state, feed, fair] = await Promise.all([
        deps.getQuote(asset.tokenSymbol),
        deps.getPool(asset.contract),
        deps.getDex?.(asset.contract) ?? Promise.resolve(null),
        deps.chain?.tokenState(asset.contract) ?? Promise.resolve(null),
        deps.chain?.feed(asset.tokenSymbol) ?? Promise.resolve(null),
        deps.chain?.quote(asset.contract, 1000) ?? Promise.resolve(null),
      ]);
      const pool = withDexFallback(pool0, dex);
      const now = deps.now();
      const session = sessionOf(now);
      const unclear =
        (spreadPct(quote.bid, quote.ask) ?? 0) > (POLICY.maxQuoteSpreadPct ?? Infinity);
      const top = deepest(dex);
      const recent = recentPrice(feed, now);
      const known = [top?.liq, pool.reserveUsd].filter((n): n is number => typeof n === 'number');
      const v = judge({
        liquidityUsd: known.length ? Math.max(...known) : null,
        disagreementPct:
          dexDisagreementPct(pool.priceUsd, top?.price) ??
          (unclear ? null : feedDisagreementPct(recent, quote.tokenMid)),
        pauseUnchecked: Boolean(deps.chain || deps.chainRequired) && !state,
        market: pool.priceUsd,
        reference: quote.tokenMid,
        halted: quote.halted,
        marketOpen: session === 'market',
        session,
        oraclePaused: state?.oraclePaused,
        referenceSpreadPct: spreadPct(quote.bid, quote.ask),
        secondReference: recent,
      });
      const reserve = top?.liq ?? pool.reserveUsd;
      const tradableNow =
        asset.caps && session !== 'closed'
          ? asset.caps[session]
            ? ', tradable'
            : ', not tradable'
          : '';
      const facts: Array<[string, string]> = [
        unclear
          ? ['Robinhood quote (bid to ask)', `${usd(quote.bid!)} to ${usd(quote.ask!)}`]
          : ['Real stock (token-adjusted)', quote.tokenMid ? usd(quote.tokenMid) : 'n/a'],
        ['Token market price', pool.priceUsd ? usd(pool.priceUsd) : 'n/a'],
        ['Robinhood session', `${sessionLabel(session)}${tradableNow}`],
        ['Pool liquidity', pool.reserveUsd ? usd(pool.reserveUsd) : 'n/a'],
      ];
      const lines = [v.detail];
      if (top) {
        facts.push(['Deepest pool (DexScreener)', `${usd(top.liq)} on ${top.dex}`]);
        if (pool.priceUsd && top.price > 0) {
          const diff = (top.price / pool.priceUsd - 1) * 100;
          facts.push([
            'DexScreener price',
            `${usd(top.price)} (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%)`,
          ]);
          const apart = dexDisagreementPct(pool.priceUsd, top.price);
          if (apart !== null) {
            lines.push(
              `Two price sources disagree by ${apart.toFixed(2)}%. Check again before you trade.`,
            );
          }
        }
      }
      facts.push(
        fair
          ? [fairLabel(fair), usd(fair.fairUsd)]
          : [
              `Fair trade size (under ${POLICY.trade.fairPct}% impact, rough)`,
              reserve ? usd(Math.round(maxTradeUsd(reserve))) : 'n/a',
            ],
      );
      addChainFacts(facts, lines, state, feed, unclear ? null : quote.tokenMid, now);
      const bands = bandsFor(session);
      facts.push([
        'Rules used',
        `Policy ${v.policyVersion}: fair under ${bands.fairPct}% gap, far from ${bands.farPct}% (${sessionLabel(session).toLowerCase()})`,
      ]);
      const corp = nextCorpAction(deps.corp ?? [], asset.tokenSymbol, now);
      if (corp) {
        facts.push(['Next corporate action', corp]);
        if (corp.endsWith(now.toISOString().slice(0, 10))) {
          lines.push('A corporate action is dated today, so prices may jump or lag.');
        }
      }
      facts.push(['Contract', short(asset.contract)]);
      if (v.level === 'slight' || v.level === 'far') {
        lines.push(
          'Ask "what is a fair price" to see why gaps happen and how to avoid overpaying.',
        );
      }
      return {
        title: `${asset.tokenSymbol}: ${v.headline}`,
        level: v.level,
        lines,
        facts,
        // The gauge shows an exact gap, so it is hidden when only a minimum is known.
        gapPct: v.gapIsMinimum || v.gapAgainst ? null : v.gapPct,
        logo: asset.logoUrl,
      };
    }

    case 'trade': {
      const asset = bySymbol(intent.ticker);
      if (!asset) {
        return notOfficial(intent.ticker);
      }
      if (!isActive(asset)) {
        return inactive(asset);
      }
      const [quote, pool0, dex, book] = await Promise.all([
        deps.getQuote(asset.tokenSymbol),
        deps.getPool(asset.contract),
        deps.getDex?.(asset.contract) ?? Promise.resolve(null),
        deps.getLighter?.(asset.tokenSymbol) ?? Promise.resolve(null),
      ]);
      const pool = withDexFallback(pool0, dex);
      const price = pool.priceUsd ?? quote.tokenMid;
      const size = intent.usd ?? (intent.tokens && price ? intent.tokens * price : undefined);
      if (!size) {
        return {
          title: `${asset.tokenSymbol}: no price to size this trade`,
          level: 'unknown',
          lines: ['Could not read a price, so I cannot size the trade. Try again soon.'],
          facts: [],
        };
      }
      const top = deepest(dex);
      const reserve = top?.liq ?? pool.reserveUsd;
      const side: Side = intent.side ?? 'buy';
      const live =
        (await (side === 'sell'
          ? deps.chain?.quote(asset.contract, size, 'sell')
          : deps.chain?.quote(asset.contract, size))) ?? null;
      const t = live ? judgeLive(size, live, side) : judgeTrade(size, reserve);
      const lines = [t.detail];
      const facts: Array<[string, string]> = [
        ['Trade size', usd(size)],
        ['Pool liquidity', pool.reserveUsd ? usd(pool.reserveUsd) : 'n/a'],
        [
          live ? 'Price impact (live quote)' : 'Est. price impact',
          t.impactPct === null ? 'n/a' : `${t.impactPct.toFixed(2)}%`,
        ],
        [
          live ? fairLabel(live, side) : `Fair trade size (under ${POLICY.trade.fairPct}% impact)`,
          t.maxUsd === null ? 'n/a' : usd(Math.round(t.maxUsd)),
        ],
        ['Swaps to split into', String(t.chunks)],
      ];
      if (book && book.bids.length && book.asks.length) {
        const b = bookImpact(book.bids, book.asks, size, side);
        facts.push([
          `Lighter ${book.type || 'market'} (${asset.tokenSymbol})`,
          b.impactPct === null
            ? `Visible book covers ${usd(Math.round(b.coveredUsd))}`
            : `${b.impactPct.toFixed(2)}% impact`,
        ]);
        lines.push(
          b.impactPct === null
            ? 'The visible Lighter order book is too thin for this size. Split the order.'
            : `On Lighter's ${asset.tokenSymbol} ${book.type || 'market'} the same size would move the price about ${b.impactPct.toFixed(2)}%. That is a derivative market, not the token itself.`,
        );
      } else if (t.level === 'far' || size >= 100_000) {
        lines.push(
          'For very large sizes, split the order over time, use limit orders, or look at a deeper venue such as the Lighter order book.',
        );
      }
      lines.push(
        live
          ? `Quoted on-chain as ${side === 'buy' ? 'a buy with USDG' : 'a sale for USDG'} in one Uniswap v3 pool, before gas. Other pools (including v4 and Aerodrome) are not included, and prices move. This is not a promise.`
          : 'This is a rough estimate from total pool liquidity and can be far from the real result. Real depth can differ.',
      );
      return {
        title: `${asset.tokenSymbol}: ${t.headline}`,
        level: t.level,
        lines,
        facts,
        logo: asset.logoUrl,
      };
    }

    case 'holding': {
      const asset = bySymbol(intent.ticker);
      if (!asset) {
        return notOfficial(intent.ticker);
      }
      const shares = shareExposure(intent.amount, asset.currentMultiplier);
      const quote = await deps.getQuote(asset.tokenSymbol).catch(() => null);
      const facts: Array<[string, string]> = [
        ['Tokens you hold', String(intent.amount)],
        ['Multiplier', Number(asset.currentMultiplier).toFixed(6)],
        ['Shares of exposure', shares.toFixed(6)],
      ];
      const wideQuote =
        (spreadPct(quote?.bid, quote?.ask) ?? 0) > (POLICY.maxQuoteSpreadPct ?? Infinity);
      if (quote && wideQuote) {
        facts.push([
          'Value (quote is wide)',
          `${usd(intent.amount * quote.bid!)} to ${usd(intent.amount * quote.ask!)}`,
        ]);
      } else if (quote?.tokenMid) {
        facts.push(['Value at reference price', usd(intent.amount * quote.tokenMid)]);
      }
      const corp = nextCorpAction(deps.corp ?? [], asset.tokenSymbol, deps.now());
      if (corp) {
        facts.push(['Next corporate action', corp]);
      }
      const lines = [
        `${intent.amount} ${asset.tokenSymbol} tokens stand for ${shares.toFixed(6)} shares. Dividends and splits change the multiplier, not your token count.`,
      ];
      if (asset.pendingMultiplier) {
        lines.push(
          'A multiplier change is scheduled. Your exposure will update when it takes effect.',
        );
      }
      return {
        title: `${asset.tokenSymbol}: what you actually hold`,
        level: 'info',
        lines,
        facts,
        logo: asset.logoUrl,
      };
    }
  }
}
