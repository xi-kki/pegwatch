# Pegwatch verification plan

Pegwatch should warn people before they buy a Stock Token, then help them watch it afterwards. This document covers the eight upgrades: how each works, what can go wrong, how it is tested and what is still missing. Status is as of 26 November 2026.

## Ground rules

- Verdicts come from fixed rules. No LLM is in the verification path.
- Logic is pure TypeScript in `src/core`. Network code sits outside it.
- Unknown is a valid answer. Missing or doubtful data never becomes "fair".
- A signature shows who published data and that it did not change. It does not show the data is true, so we say **verifiable**, not trustless.
- Tracking a price is not proof that a token is backed.

## The whole system

```mermaid
flowchart TB
  U[User: ticker, token, wallet or trade] --> A[answer.ts]
  RH[Robinhood API: list, quotes, halts, actions] --> A
  W[Web price and safety sources] --> A
  CH[Robinhood Chain RPC via viem: balances, multiplier, feed, swap quotes, code] --> A
  P[Versioned policy file] --> J[judge]
  A --> J
  J --> S{Schema check}
  S -->|valid| OUT[Plain-language answer]
  S -->|invalid| UNK[Unknown]
  J -. library only .-> SIG[Signed verdict]
  J -. script only .-> HIST[Drift history]
```

## Status at a glance

| # | Upgrade | Status | Main gap |
|---|---|---|---|
| 1 | Signed token list | Library and tests | Not in the app, no signing key, Solidity not compiled |
| 2 | Signed verdict | Library and tests | No hosted feed |
| 3 | Trade-impact math | In the app, partial | One Uniswap v3 pool |
| 4 | Corporate actions | Partial | No history engine or published root |
| 5 | Market state | Built | Alpaca is a mock by design |
| 6 | Policy engine | Built | None for the verdict and cross-check limits |
| 7 | Drift history | Script | No schedule, hosted database or chart |
| 8 | Copycat evidence | In the app, partial | No similarity, deployer clusters or bad-deployer list. Proxy code is not followed |

"Built" or "in the app" describes the code. The README and releases say what is deployed.

## Checked facts

Checked on mainnet (chain 4663) on 26 November 2026:

- All 205 assets on the official list had the same bytecode hash and the same EIP-1967 beacon. `uiMultiplier()` matched the API for all 205.
- The NVDA pools we saw run on Uniswap v3, Uniswap v4 and Aerodrome Slipstream.
- The Uniswap QuoterV2 reports the same factory as the NVDA v3 pool we checked.
- [Robinhood's oracle docs](https://docs.robinhood.com/chain/oracles-and-price-feeds/) say feed prices already include the multiplier and stock feeds update 24/5.
- Overnight, Robinhood's bid and ask for NVDA were about 12% apart. The midpoint produced a false "Overpriced" verdict.
- We have no address for a sequencer uptime feed, so that check is not made.

---

## 1. Signed, versioned list

**How.** A snapshot signs a Merkle root of the official addresses with EIP-712, plus the count, issue time and expiry. A client that has the list recomputes the root and checks the signature against a publisher address it **already trusts**.

```mermaid
sequenceDiagram
  participant R as Robinhood API
  participant P as Publisher
  participant C as Client
  R->>P: asset list
  P->>P: Merkle root, sign with key from env
  P->>C: list and signed snapshot
  C->>C: check chain, expiry, root, signature
```

```ts
import { signSnapshot, verifySnapshot } from '../src/core/attest';

const snapshot = await signSnapshot(account, 4663, addresses, issuedAt, expiresAt);
const result = await verifySnapshot(snapshot, addresses, {
  signer: TRUSTED_PUBLISHER, // pinned by the client, never read from the payload
  chainId: 4663,
  now: Math.floor(Date.now() / 1000),
});
```

**On-chain.** `contracts/PegwatchVerifier.sol` verifies signed **verdicts**. A snapshot verifier is not written. The contract is a reference: not compiled, tested, audited or deployed.

| Can fail | Effect | Guard |
|---|---|---|
| The upstream list is wrong | Wrong data is signed | Call it a Pegwatch snapshot, never "official". Compare with chain facts before signing |
| Signing key leaks | Anyone can publish as Pegwatch | Keep the key in a secret store. Plan rotation and revocation before publishing (not designed yet) |
| Old snapshot reused | Stale list accepted | `expiresAt` |
| Reused on another chain | False acceptance | Chain ID in the signing domain, checked by the client |

**Tests** (`tests/core2.test.ts`): a valid list passes in any order; a changed list fails. Merkle tests cover odd counts, forged entries and an empty log.

## 2. Signed verdict

**How.** `signVerdict` signs a typed message. `verifyVerdict` works offline with only the trusted address. The signature sits outside the signed message.

| Field | Note |
|---|---|
| `tokenAddress`, `isOfficial` | What was judged |
| `status` | `fair`, `slight`, `far` or `unknown` |
| `hasGap`, `pegGapBps` | If `hasGap` is false, ignore the number |
| `fairTradeSizeUsd` | Whole US dollars; 0 means unknown |
| `marketState`, `policyVersion` | Context needed to read the verdict |
| `observedAt`, `expiresAt` | Unix seconds |

The chain ID travels beside the message and is part of the signing domain.

```mermaid
flowchart LR
  V[Verdict] --> K[Sign EIP-712] --> D[Deliver by any route] --> W{Wallet verifies}
  W -->|chain, time, signer all pass| SHOW[Show verdict]
  W -->|any check fails| DROP[Discard]
```

```ts
const check = await verifyVerdict(signed, { signer: TRUSTED_PUBLISHER, chainId: 4663, now });
if (!check.ok) showNothing(check.reason); // showNothing is the wallet's own code
```

A wallet does not call our server to verify. It still has to receive the verdict from somewhere.

| Can fail | Guard |
|---|---|
| Replay of an old "fair" | Short expiry (the demo uses 60 seconds) |
| Verdict for another token | The wallet must compare `tokenAddress` with the token it is showing; the verifier does not |
| `isOfficial` set wrongly by the signer | A signature cannot catch this. The inputs need to be reproducible |
| Client trusts a signer named in the payload | The API requires the trusted address as an argument |

**Tests:** offline success; tampering, wrong signer, wrong chain, expiry and a malformed signature all fail. `npx vite-node scripts/attest-demo.ts` runs it on live data with a temporary key.

## 3. Trade-impact math

**How.** Instead of rebuilding concentrated-liquidity math, Pegwatch asks Uniswap's on-chain quoter through a read-only call. It compares the average price of the requested buy with a $10 probe in the same pool. It tries four fee tiers and keeps the one returning the most tokens. A bisection finds the largest buy within the policy limit.

```mermaid
flowchart LR
  T[Buy size] --> Q[Quote 4 fee tiers] --> B[Pick most tokens out] --> I[Compare with $10 probe]
  I --> M[Search largest fair size]
  Q -->|no quote| R[Rough estimate, labelled]
```

```ts
export function priceImpactPct(probe: Fill, trade: Fill): number | null {
  // returns null for missing or non-positive inputs
  return Math.max(0, (trade.usd / trade.tokens / (probe.usd / probe.tokens) - 1) * 100);
}
```

One live run showed a $500,000 NVDA buy about 7% worse than a tiny buy. Our calculation with the old constant-product formula and that pool's reserve gave about 34%. This is one observation, not a general error rate.

| Can fail | Guard or limit |
|---|---|
| Liquidity is on v4, Aerodrome or split across pools | Not included; the answer says so |
| Sell orders | Quoted token to USDG; the probe size comes from a $10 buy quote |
| Price moves after the quote, gas, MEV | Wording says it is not a promise |
| RPC fails | Falls back to the labelled rough estimate |
| Search assumes impact rises with size | Expected within one pool at one block; the calls are not pinned to one block |

**Missing:** v4 and Aerodrome quotes, routing across pools, and the standalone tick-data function your prompt asked for.

**Tests:** impact arithmetic, bad inputs, pool choice, size search, and the labelled fallback.

## 4. Corporate-actions decoder

**How.** Share exposure is `balance × uiMultiplier ÷ 1e18`, computed in integers from the on-chain multiplier. Actions can be hashed into a Merkle log, so one entry can be proved against a root.

```mermaid
flowchart LR
  BAL[Raw balance] --> X[multiply by on-chain multiplier] --> SH[Share exposure]
  CA[Robinhood corporate actions] --> L[Hash each entry] --> ROOT[Merkle root]
  ROOT -. not yet .-> PUB[Publish where it cannot be quietly rewritten]
```

```ts
const shares = formatUnits((raw * multiplier) / 10n ** 18n, 18);
const ok = verifyProof(actionLeaf(entry), merkleProof(leaves, i), merkleRoot(leaves));
```

| Can fail | Guard or limit |
|---|---|
| Applying the multiplier to a feed price twice | The feed already includes it; Pegwatch only displays the feed price |
| Oracle paused during an action | Verdict becomes unknown |
| We rewrite our own log | A root proves nothing about history until it is published independently |
| An action is missing upstream | A Merkle proof cannot reveal it |

**Missing:** rebuilding the multiplier over time (check whether past on-chain events allow it), append-only checks between roots, and publishing roots.

**Tests:** integer exposure, proofs for every leaf, forged entry rejected.

## 5. Market-state-aware tolerance

**How.** The live app uses Robinhood's trading capabilities and halt flag, the token's `oraclePaused()` flag, and the New York clock (holidays are not modelled). `fromAlpaca` shows how an Alpaca-shaped source would map in; its only data comes from `tests/mocks/alpaca.ts`.

```mermaid
flowchart TD
  P{Feed paused or halt?} -->|yes| U[Unknown]
  P -->|no| W{Quote more than 1% wide?}
  W -->|no| S[Compare with midpoint] --> V[Verdict]
  W -->|yes| O{0.5% or more outside the whole range?}
  O -->|yes| M[Warn with minimum gap]
  O -->|no| N[Unclear, show possible gap range]
```

**Where this differs from your prompt, on purpose:**

- A halt gives **unknown**, which is stricter than a 0.1% limit.
- Limits are **0.5% and 2% in every session**. The engine supports different limits per session, but you chose strict until recorded history supports a change.
- Ex-dividend days add information only and do not widen limits.
- A wide reference quote is never "fair". At 1% wide, the midpoint can be off by about 0.5%, which is the whole fair band.
- With a wide quote, a price 0.5% or more outside the whole range is still flagged, as "at least X%". This assumes the real price lies between bid and ask.
- While the quote is wide, a Chainlink reading under an hour old that differs by 0.5% or more raises a warning, labelled "vs Chainlink". It never clears a price. **Blind spot:** with no recent reading, or when the feed and pool agree, overpricing inside the range cannot be detected.
- History and signed verdicts store no gap number when only a minimum is known.

| Can fail | Guard or limit |
|---|---|
| Market holiday | Not modelled for the session label |
| Reference is old while markets are closed | The closed-market note says so |
| Mock reaches production | It lives under `tests/` and no app code imports it |
| Real Alpaca fields differ from the mock | The mock is not verified against the real API |

**Tests** (`tests/gaps56.test.ts` and others): pre-market, regular, post-market, closed, halt, paused feed, ex-dividend and the real wide-quote numbers.

## 6. Versioned policy engine

**How.** Verdict limits are in `policy/policy-v1.3.json` (version 1.3.4) with a changelog; v1.0 keeps the original gap and trade limits. `ajv` validates policies in tests, plus a code rule that the fair limit is below the far limit. Every verdict is stamped with the policy version, then checked against `policy/verdict.schema.json` using a validator compiled ahead of time, because the site forbids `eval`.

```mermaid
flowchart LR
  F[policy JSON] --> T[Schema and rule tests]
  F --> E[Engine] --> V[Verdict] --> C{Precompiled check}
  C -->|pass| O[Show]
  C -->|fail| N[Unknown: Check failed]
```

```ts
export function judge(input: JudgeInput, policy: Policy = POLICY): Verdict {
  return checkVerdict(evaluate(input, policy));
}
```

To change a rule: edit the policy, raise the version, add a changelog line, update tests.

| Can fail | Guard or limit |
|---|---|
| Rule changes without a version bump | Review only; no automatic check yet |
| Schema changes but the validator is stale | A test compares the committed file with fresh output |
| Schema accepts a wrong but well-formed verdict | Behaviour tests cover the rules; a schema checks shape |
| `NaN` passes JSON Schema | Rejected in code |

**Cross-checks:** the DexScreener and Chainlink limits (1% each, `crossCheck` in the policy file) add warnings and do not set the verdict level. The one-hour freshness window for Chainlink is still in code. Trade-size verdicts are not schema-checked.

## 7. Continuous drift history

**How.** `scripts/sample.ts` stores the price inputs, session, verdict and policy version in 15-minute slots. (token, slot) is unique. Rows are validated before saving to `data/drift.jsonl`. `db/schema.sql` is the PostgreSQL form; TimescaleDB is optional. The script does not read the oracle pause flag.

```mermaid
flowchart LR
  CRON[Scheduler: not set up] -.-> S[sample.ts] --> V{Row valid?}
  V -->|yes| F[Local file]
  V -->|no| E[Report failure]
  F -. next .-> DB[(PostgreSQL)] -.-> CH[Context chart]
```

```sql
SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY abs(gap_bps)), count(*)
FROM drift_sample
WHERE token = $1 AND gap_bps IS NOT NULL AND bucket > now() - interval '30 days';
```

At 100 tokens every 15 minutes this is about 3.5 million rows a year.

| Can fail | Guard or limit |
|---|---|
| Missed runs | No gap monitoring yet |
| Repeated run | Duplicate slot skipped. Two runs at the same moment could both write to the file; the database key prevents that |
| Claiming a pattern from little data | `gapContext` needs 96 samples over 7 days |
| Source terms forbid reuse or resale | Not checked; check before publishing or selling data |

**Missing:** schedule, hosted storage, chart. Thirty-day context needs thirty days of samples.

**Tests:** time slots, unknown stored as null rather than zero, spread recorded, thin history refused.

## 8. Copycat evidence

**How.** First the official list decides whether an address is official. For other addresses, Pegwatch reads bytecode. It recognises wallets (including EIP-7702 delegation), EIP-1167 minimal proxies, the official code hash and the official beacon. An address that cannot be shown to be a token is treated as a possible smart wallet, and is not sent to outside token services.

```mermaid
flowchart TD
  A[Address] --> O{On official list?}
  O -->|yes| R[Official]
  O -->|no| C{Has code?}
  C -->|no| W[Wallet: read holdings]
  C -->|yes| T{Behaves like a token?}
  T -->|no or unreadable| SW[Holdings from chain only]
  T -->|yes| E[Show code evidence and safety flags]
```

```ts
const EIP1167 = /^0x363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3$/;
```

| Can fail | Guard or limit |
|---|---|
| Matching code mistaken for official | Anyone can copy code; the answer says it is not on the list |
| Different code mistaken for a scam | Shown as a fact, not a scam label |
| Official contracts get new code | The stored fingerprint must be rechecked |
| A non-token answers like a token | It would be sent to token services |
| No deployer data | Shown as "no deployer data", never "safe" |

**Source and functions.** For unlisted contracts that behave like tokens, Pegwatch asks Sourcify (it lists chain 4663) for verified source and the recorded deployer. Wallets are never sent. `whatsabi` reads function selectors, which are matched against a short list of owner powers. Proxies are reported as not read. A missing Sourcify answer is shown as "no data". The deployer is only available when Sourcify has it.

**Missing:** bytecode similarity and deployer clusters. We have not searched for a trusted list of bad deployers.

**Tests:** proxy target, wallets, wrappers, copied code, no "safe" wording, smart wallets.

---

## Running the tests

```bash
npm test                                      # unit tests, no network
npx vite-node scripts/attest-demo.ts          # live sign and verify demo
npx vite-node scripts/sample.ts NVDA TSLA     # live drift samples
npx vite-node scripts/gen-validators.ts --write
```

## What comes next

1. **Record history on a schedule.** Later features depend on it.
2. **Telegram watch alerts** (gap or liquidity changes). Needs a bot token, stored state and a scheduler.
3. **Signed feed and a "verify this verdict" view.** Needs a signing key and a rotation plan.
4. **Compile and test the Solidity verifier**, locally or on testnet. Any mainnet use needs a security review.
5. **Wider trade quotes, action history and deeper copycat checks.**

Useful signs that this works: people add a watch, keep alerts on and come back; a wallet developer asks for the signed feed. Neither has been tested yet.
