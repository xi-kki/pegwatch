# Spec 001: Pegwatch MVP checker

## Objective
Read-only chat page that answers: is this Stock Token real, is its price fair, what do I own.

## Core four
- Context: Robinhood `/rhj/assets` + `/rhj/prices/{symbol}`, GeckoTerminal token price.
- Model: none. Deterministic rules (zero LLM cost).
- Prompt: `parseQuery` intent parser (address, ticker, holding, help).
- Tools: Vercel rewrites `/rh/*`, `/gt/*` as CORS-safe proxies with cache headers.

## Tasks
1. Pure core: query, verdict, exposure, answer (tests first).
2. API layer + proxies.
3. UI: chat, answer cards, peg gauge, reduced-motion safe.
4. Live gate against real upstreams (`LIVE=1`).
5. Repo, CI, README, deploy.

## Acceptance
- Official address -> "Real"; unknown address -> "Not official" (+ lookalike ticker note when detectable).
- Ticker -> verdict with gap %, closed-market note.
- "I hold N TICKER" -> shares = N x multiplier.
- No user text rendered as HTML.
- `npm run typecheck && npm test && npm run build` green.

## Out of scope (next specs)
Telegram bot, tax-ready history, alerts, wallet connect.
