# Pegwatch

Plain-language checker for Robinhood Chain **Stock Tokens**. Paste a token address or a ticker and get a straight answer:

- **Real or fake?** Matches the address against Robinhood's official list and flags lookalike tickers.
- **Fair price?** Compares the token's market price with the real stock and warns when US markets are closed.
- **What do I own?** Turns your token count into real share exposure after dividends and splits (ERC-8056 multiplier).

Read-only. No wallet connect, no keys, no LLM. Not financial advice. Not affiliated with Robinhood.

## Why

Stock Tokens look like stocks but are debt securities that only *track* a price. Copycat tickers cost holders a median of about 52% in one documented case, weekend prices drift, and dividends arrive as a multiplier change instead of new tokens. General rug scanners treat Stock Tokens as just another token and sometimes flag the real ones. Pegwatch is Stock-Token-only and exact about it.

## How it works

| Piece | Source |
|---|---|
| Official list, multiplier, reference price | `https://api.robinhood.com/rhj/assets`, `/rhj/prices/{symbol}` (public, no key) |
| Token market price | GeckoTerminal (`robinhood` network), cached |
| Hosting | Static site on Vercel; `vercel.json` rewrites `/rh/*` and `/gt/*` to the upstreams (no server code) |

Verdict thresholds (`src/core/verdict.ts`): under 0.5% fair, 0.5-2% a little off, over 2% far off. Market hours are US regular session; holidays are not modelled.

## Develop

```bash
npm install
npm run dev        # vite dev server with the same proxies
npm test           # unit tests (no network)
LIVE=1 npx vitest run tests/live   # real upstream check
npm run build
```

## Layout

```
src/core/   query parser, verdict, exposure, api, answer (pure, tested)
src/ui/     peg gauge
specs/      build specs (plan-then-build)
tests/      vitest
```

## Limits

- Chain: Robinhood Chain (id 4663). Stock Tokens are not available to US, Canadian, UK or Swiss persons; check eligibility yourself.
- Pool price depends on GeckoTerminal; thin or empty pools return "no live market price".
- Prices can be stale. Always verify before trading.

MIT licensed.
