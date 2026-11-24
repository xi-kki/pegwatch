<div align="center">

# Pegwatch

**Plain-language checker for Robinhood Chain Stock Tokens.**
Is it the real token? Is the price fair? How big a trade can the pool take?

[![CI](https://github.com/xi-kki/pegwatch/actions/workflows/ci.yml/badge.svg)](https://github.com/xi-kki/pegwatch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Runtime deps](https://img.shields.io/badge/runtime%20deps-0-brightgreen)
![Network](https://img.shields.io/badge/Robinhood%20Chain-mainnet%20(4663)-5fe3a6)

**[Live app](https://pegwatch-rust.vercel.app)**

<img src="docs/screenshot-desktop.jpg" alt="Pegwatch hero on desktop: a dotted botanist bust with the search bar" width="760"><br><br><img src="docs/screenshot-male.jpg" alt="After scrolling down and back up, the hero swaps to a dotted bust with glasses" width="760"><br><br><img src="docs/screenshot-mobile.jpg" alt="Pegwatch on a phone" width="300">

</div>

---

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
| `0x...` (a token address) | Real or fake, with the official match if it is a copy |
| `buy $50,000 of TSLA` | Estimated price impact, how many swaps to split into, where deeper liquidity may exist |
| `I hold 10 NVDA` | Shares of real exposure after the multiplier |
| `what is a fair price` | A plain-English lesson |

## How it works

```mermaid
flowchart LR
  U[Browser] -->|same-origin| V[Vercel<br/>2 read-only rewrites + 1 validated function]
  V -->|/rh/rhj/assets<br/>/rh/rhj/prices/:symbol| R[Robinhood public API]
  V -->|/api/pool?address=0x...| G[GeckoTerminal]
  U --> C[src/core<br/>query, verdict, trade, answer]
```

- **No backend code and no LLM.** Answers come from deterministic rules in `src/core` (pure, fully tested). Cost per question is zero.
- **No secrets.** Every upstream is a public, read-only endpoint. The app never holds keys and never moves funds.
- **Official data first.** The token list, multiplier and reference price come from Robinhood's own API. Pool price and liquidity come from GeckoTerminal.

### Verdict rules

| Gap vs real stock | Verdict |
|---|---|
| under 0.5% | Fair price |
| 0.5% to 2% | A little off |
| over 2% | Far off |

| Estimated impact of your trade | Verdict |
|---|---|
| under 0.5% | Fine for this pool |
| 0.5% to 2% | Split it up |
| over 2% | Too big for one swap |

Trade impact is a constant-product estimate from total pool liquidity. Concentrated-liquidity pools can be deeper and liquidity can be spread across venues, so treat it as a guide, not a quote.

## Security

- Two fixed read-only rewrites and one validated function (`/api/pool` accepts only a strict `0x` + 40 hex address). Everything else returns 404 (verified on the live site).
- Strict `Content-Security-Policy` (`script-src 'self'`, no inline scripts, fonts and images only from self and `cdn.robinhood.com`), plus HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`.
- All user input is parsed by regex, never evaluated. All output is rendered with `textContent`, never `innerHTML` for external data.
- Zero runtime dependencies. `npm audit --omit=dev` reports 0 vulnerabilities.
- See [SECURITY.md](SECURITY.md) to report a problem.

## Run it locally

Requires Node 20 or newer.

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
- [x] Fair-price verdict with closed-market warning
- [x] Trade-size impact estimate
- [x] Multiplier-aware exposure
- [x] Plain-English lessons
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
