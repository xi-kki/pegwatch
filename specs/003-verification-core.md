# Spec 003: Verification core

## Goal
Warn before a buy, help after it. Every verdict is deterministic, versioned and reproducible. No LLM.

## Facts checked on 2026-11-26 (mainnet 4663)
- 205 official assets; all share one bytecode hash and one EIP-1967 beacon. `uiMultiplier()` matched the API on all 205.
- The NVDA pools seen are Uniswap v3/v4 and Aerodrome Slipstream (concentrated liquidity).
- QuoterV2 `0x33e885eD0Ec9bF04EcfB19341582aADCb4c8A9E7` reports the same factory as the checked NVDA v3 pool.
- Chainlink feed prices already include the multiplier (docs.robinhood.com/chain/oracles-and-price-feeds). Feeds are 24/5.
- No sequencer uptime feed address found: report it as unknown.

## Tasks (tests first, pure logic in src/core)
1. Policy: `policy/policy-v1.0.json` (old behaviour) and `policy-v1.2.json` (1.2.1: strict in every session, session bands supported), JSON Schema, ajv.
2. Market state: halt or paused oracle is never "fair". Ex-dividend adds a note only.
3. Chain reads with viem: multiplier, pending change, oracle pause, feed price and age, balances.
4. Trade quotes: on-chain Uniswap v3 QuoterV2. The old estimate stays only as a labelled fallback.
5. Copycat evidence from bytecode: facts, never "scam" by heuristic alone. Missing data is "no data".
6. Corporate actions: Merkle log, proofs.
7. EIP-712 signed list snapshot and verdict, with chain ID, expiry, policy version.
8. Drift history: SQL schema, sampler script.

## Acceptance
- v1.0 policy reproduces the previous verdict thresholds.
- Wallet paste shows holdings and share exposure with no wallet connection and no storage.
- Any failed optional read degrades to unknown or the labelled fallback.
- Lint, typecheck, tests and build pass. Live check against mainnet.

## Out of scope tonight
Deploy (needs approval), Telegram bot, on-chain contract deployment, v4 and Slipstream quotes.
