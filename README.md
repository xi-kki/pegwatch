<div align="center">

# Pegwatch

**Plain-language checker for Robinhood Chain Stock Tokens.**
Is it the real token? Is the price fair? How big a trade can the pool take?

[![CI](https://github.com/xi-kki/pegwatch/actions/workflows/ci.yml/badge.svg)](https://github.com/xi-kki/pegwatch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Network](https://img.shields.io/badge/Robinhood%20Chain-mainnet%20(4663)-5fe3a6)

**[Live app](https://pegwatch-rust.vercel.app)** · [pegwatch-in.vercel.app](https://pegwatch-in.vercel.app)

<img src="docs/screenshot-desktop.jpg" alt="Pegwatch hero on desktop: a dotted botanist bust with the search bar" width="760"><br><br><img src="docs/screenshot-mobile.jpg" alt="Pegwatch on a phone" width="300">

</div>

---

## Demo

20-second launch video: [demo/pegwatch-demo.mp4](demo/pegwatch-demo.mp4)

## Why this exists

Robinhood Chain Stock Tokens look like stocks but are not shares. They are debt securities that track a price, they can drift from the real stock, and anyone can deploy a copycat token with a real ticker. Existing tools are built for traders and developers, and general rug scanners treat Stock Tokens as just another token.

Pegwatch is for the person holding one. It answers in plain words, with no wallet connection and no jargon.

| Problem | What Pegwatch does |
|---|---|
| Copycat tickers (hundreds of fake "GME" contracts were documented) | Matches the address against Robinhood's official asset list and flags lookalikes |
| Prices drift when US markets are closed, and pools can be thin | Compares the token price with the real stock, warns when the market is closed |
| "How much can I trade without moving the price?" | Estimates price impact from pool depth and shows the largest fair trade size |
| Dividends and splits arrive as a hidden multiplier | Converts your token count into real share exposure |
| Newcomers do not know what any of this is | Built-in plain-English lessons: what Robinhood Chain is, what a Stock Token is, how to buy, what a fair price is, what can go wrong |

## Try it

| Ask | You get |
|---|---|
| `NVDA` | Fair-price verdict, gap against the real stock, pool liquidity, fair trade size |
| `0x...` (a token address) | Real or not official, with bytecode evidence if it is not on the list |
| `0x...` (a wallet address) | Official Stock Tokens held, share exposure, price gap. Type `wallet 0x...` for a smart wallet |
| `buy $50,000 of TSLA` | Estimated price impact, how many swaps to split into, where deeper liquidity may exist |
| `I hold 10 NVDA` | Shares of real exposure after the multiplier |
| `what is a fair price` | A plain-English lesson |

## How it works

```mermaid
flowchart LR
  U[Browser] -->|same origin| V[Vercel<br/>3 read-only rewrites + 4 validated functions]
  V -->|/rh/rhj/assets, prices, corporate-actions| R[Robinhood public API]
  V -->|/api/pool| G[GeckoTerminal]
  V -->|/api/dex| D[DexScreener]
  V -->|/api/security| P[GoPlus]
  V -->|/api/lighter| L[Lighter order books]
  V -->|/api/source| S[Sourcify]
  U -->|read-only viem calls| N[Robinhood Chain RPC<br/>balances, multiplier, price feed, swap quotes]
  V -->|/cl/feeds| F[Chainlink feed directory]
  U --> C[src/core<br/>query, verdict, policy, answer]
```

- **No backend code and no LLM.** Answers come from deterministic rules in `src/core` (pure, fully tested). Cost per question is zero.
- **No secrets.** Every upstream is a public, read-only endpoint. The app never holds keys and never moves funds.
- **Official data first.** The token list, multiplier and reference price come from Robinhood's own API. Pool price and liquidity come from GeckoTerminal.

### Verdict rules

Limits live in versioned, schema-checked files in [policy/](policy/). Every price verdict carries its policy version. When Robinhood's bid and ask are more than 1% apart, a price is never called fair. If it is outside the whole quote range by 0.5% or more, it is still flagged with the smallest possible gap; otherwise the verdict is unclear. The current rules (`policy/policy-v1.3.json`, version 1.3.0) are strict: 0.5% and 2% in every market session. Limits can differ by session, but will not be widened until recorded history supports it. A trading halt or paused price feed is never "fair".

Trade impact comes from an on-chain quote by the Uniswap v3 quoter against one USDG pool, for buys and sells. Uniswap v4 and Aerodrome pools are not included. If no quote is available, a clearly labelled rough estimate from pool liquidity is shown instead.

## Verification building blocks

| Piece | Status |
|---|---|
| EIP-712 signed verdicts and token-list snapshots (`src/core/attest.ts`) | Library and tests, mainnet demo script. No hosted signed feed yet |
| Solidity verifier (`contracts/`) | Reference only: not compiled, tested, audited or deployed |
| Merkle log of corporate actions (`src/core/merkle.ts`) | Library, tests and demo. Root is not published anywhere yet |
| Drift history (`scripts/sample.ts`, `db/schema.sql`) | Records to a local file when run. Not scheduled; database not connected |

A signature shows who published data and that it was not changed. It does not show the data is true. Price tracking is not proof that a token is backed.

```bash
npx vite-node scripts/attest-demo.ts          # live reads, sign, verify, tamper check
npx vite-node scripts/sample.ts NVDA TSLA     # record one drift sample each
```

Every label in plain words: [docs/what-the-labels-mean.md](docs/what-the-labels-mean.md).

Full design, diagrams, failure modes and honest status: [docs/verification-plan.md](docs/verification-plan.md).

## Data sources

| Source | Used for | Official |
|---|---|---|
| Robinhood `/rhj/assets` | The official token list, multiplier, trading sessions, logos | Yes |
| Robinhood `/rhj/prices` | Reference price of the real stock, trading halts | Yes |
| Robinhood `/rhj/corporate-actions` | Upcoming dividends and splits | Yes |
| Robinhood Chain RPC | Balances, multiplier, oracle pause flag, swap quotes, bytecode | Yes (chain) |
| Chainlink feeds and directory | On-chain price cross-check | No (Chainlink) |
| GeckoTerminal | Token market price and pool liquidity | No |
| DexScreener | Price cross-check and deepest pool | No |
| GoPlus | Safety flags for copycat tokens (honeypot, taxes, hidden owner) | No |
| Sourcify | Verified-source and deployer records for unlisted token contracts | No |
| Lighter | Order-book depth for large trades | No |

Every optional source has a hard time limit and fails to nothing, so a slow or down source never blocks an answer.

## Security

- Three fixed read-only rewrites and five validated functions (`/api/pool`, `/api/dex`, `/api/security`, `/api/lighter`, `/api/source`). Each accepts only a strict `0x` + 40 hex address or a short ticker. Everything else returns 404 or 400 (the first four verified on the live site).
- Strict `Content-Security-Policy` (`script-src 'self'`, no inline scripts or styles, fonts and models from self, images only from self and `cdn.robinhood.com`), plus HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`.
- All user input is parsed by regex, never evaluated, and fuzz-tested against hostile strings. External data is rendered with `textContent`. The only `innerHTML` is a static loading skeleton.
- Wallet addresses are sent to the Robinhood Chain RPC to read balances and are not stored by Pegwatch. If the address type cannot be read, it is not forwarded to token-scanning services.
- Two runtime dependencies (three.js and viem, bundled). `npm audit --omit=dev` reports 0 vulnerabilities. CI runs a secrets scan (gitleaks), Dependabot watches the rest.
- See [SECURITY.md](SECURITY.md) to report a problem.

## Run it locally

Requires Node 22.12 or newer.

```bash
git clone https://github.com/xi-kki/pegwatch.git
cd pegwatch
npm install
npm run dev          # Vite dev server with the same proxies as production
npm test             # unit tests, no network needed
LIVE=1 npx vitest run tests/live   # optional: hits the real upstream APIs
npm run build        # typecheck + production build into dist/
npm run check-all    # lint, format check, typecheck, tests, build (same as CI)
```

Deploy to Vercel with `vercel deploy --prod`. `vercel.json` carries the rewrites and security headers.

## Project layout

```
src/core/    pure logic: query parser, verdict, trade sizing, lessons, answers, API client
src/ui/      peg gauge component
src/main.ts  chat UI wiring
tests/       Vitest suites (unit + one optional live check)
specs/       build specs (plan before code)
docs/        screenshots
```

## Roadmap

- [x] Real or fake token check against the official list
- [x] Fair-price verdict with the real Robinhood trading session
- [x] Trade-size impact from pool depth, with Lighter order-book depth
- [x] Multiplier-aware exposure and upcoming corporate actions
- [x] Safety flags for copycat tokens, price cross-check
- [x] Plain-English lessons, light and dark themes, budget-phone mode
- [x] On-chain reads: Chainlink feed age, multiplier, oracle pause, live swap quotes
- [x] Wallet paste: holdings and share exposure, no wallet connection
- [ ] Hosted signed verdict feed
- [ ] Scheduled drift recorder with a database
- [ ] Sequencer uptime check (no feed address found yet)
- [ ] Telegram bot on the same answer engine
- [ ] Price-gap alerts
- [ ] Tax-ready history that understands the multiplier

## Limits

- Stock Tokens are not offered to persons in the US, Canada, the UK or Switzerland, and availability varies elsewhere. Check your own eligibility.
- Pool price and liquidity depend on GeckoTerminal. Thin or empty pools return "no live market price".
- US market hours use the regular session only and ignore holidays.
- Pegwatch is an independent project. It is not affiliated with, endorsed by or sponsored by Robinhood. It is not financial advice.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Commits follow Conventional Commits.

## License

[MIT](LICENSE)
