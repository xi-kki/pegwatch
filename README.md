<div align="center">

# Pegwatch

**Check a Robinhood Chain Stock Token before you trade it.**
Is it the real one? Is the price fair? Will your trade move the price? In plain words, with no wallet connection.

[![CI](https://github.com/xi-kki/pegwatch/actions/workflows/ci.yml/badge.svg)](https://github.com/xi-kki/pegwatch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Network](https://img.shields.io/badge/Robinhood%20Chain-mainnet%20(4663)-5fe3a6)

**[Open the live app](https://pegwatch-in.vercel.app)** · [What the labels mean](docs/what-the-labels-mean.md) · [Design and status](docs/verification-plan.md)

<img src="docs/screenshot-desktop.jpg" alt="Pegwatch hero on desktop: a dotted botanist bust with the search bar" width="760"><br><br><img src="docs/screenshot-mobile.jpg" alt="Pegwatch on a phone" width="300">

</div>

---

## The problem

A Stock Token looks like a stock, but it is not a share. It is a debt security that tracks a price. Before buying one, a newcomer has to answer questions that a token screen may not explain:

- **Is this the real token?** Anyone can deploy a token that uses a real ticker.
- **Is the price fair?** A pool price can drift from the stock, and stock markets are not always open.
- **What will my trade cost?** A large trade in a thin pool moves the price against you.
- **What do I actually hold?** A multiplier changes how many shares each token stands for.

## What Pegwatch does

Pegwatch puts those checks in one search box, before you act.

| Your question | What you get |
|---|---|
| Is it real? | A match against Robinhood's official asset list. For other addresses: lookalike ticker, bytecode, source record and safety-scan evidence |
| Is the price fair? | The pool price against Robinhood's quote, with the market session. If the quote is too wide to tell, it says so |
| Can I trade this size? | An on-chain Uniswap v3 quote (one USDG pool) for buys and sells, and the largest size under the impact limit |
| What do I hold? | Official Stock Tokens in a wallet, converted to share exposure |
| What does this mean? | Short plain-English lessons and a guide to every label |

**Who it is for:** people holding or about to buy Stock Tokens. **Where it could go (not built, not yet tested with partners):** the same checks as a feed that wallets and trading apps call before a user confirms.

Pegwatch gives evidence, not guarantees. It never calls a token safe, and a price match does not prove a token is backed.

## Demo

20-second launch video: [demo/pegwatch-demo.mp4](demo/pegwatch-demo.mp4) (recorded before the newest features)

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

- **No database and no LLM.** Answers come from deterministic, tested rules in `src/core`. A few small serverless functions in `api/` pass validated requests to public data sources.
- **No secrets.** Every upstream is a public, read-only endpoint. The app never holds keys and never moves funds.
- **Official data first.** The token list, multiplier and reference price come from Robinhood's own API. Pool price and liquidity come from GeckoTerminal.

### Verdict rules

Limits live in versioned, schema-checked files in [policy/](policy/). Every price verdict carries its policy version. When Robinhood's bid and ask are more than 1% apart, a price is never called fair. If it is outside the whole quote range by 0.5% or more, it is still flagged with the smallest possible gap; otherwise the verdict is unclear. The current rules (`policy/policy-v1.3.json`, version 1.3.4) are strict: 0.5% and 2% in every market session. Limits can differ by session, but will not be widened until recorded history supports it. A trading halt or paused price feed is never "fair".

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
- Three runtime libraries (three.js, viem and whatsabi). CI audits dependencies, scans for secrets (gitleaks) and runs CodeQL. GitHub secret scanning, push protection and Dependabot are on, and `main` blocks force-pushes and deletion.
- Self-reviewed only: no independent audit or penetration test.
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
src/chain/   read-only chain access (viem)
src/main.ts  chat UI wiring
api/         validated serverless proxies
policy/      versioned verdict limits and schema
contracts/   reference verifier (not compiled or deployed)
tests/       Vitest suites (unit + one optional live check)
specs/       build specs (plan before code)
docs/        design, label guide, screenshots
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
- Market sessions are estimated from New York time, with NYSE holidays and early closes listed through 2027 (`policy/holidays.json`).
- A lookalike is named when its ticker matches after removing disguises such as look-alike letters. Close spellings are not matched. Any other unlisted address is still shown as not official.
- Owner-power checks read function names in bytecode. Proxy code is not followed.
- Pegwatch is an independent project. It is not affiliated with, endorsed by or sponsored by Robinhood. It is not financial advice.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Commits follow Conventional Commits.

## License

[MIT](LICENSE)
