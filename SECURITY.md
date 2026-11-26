# Security Policy

## Scope

Pegwatch is a read-only web app. It takes no wallet connection, signs nothing in the browser and cannot move funds. The main risks are misleading output, cross-site scripting, abuse of the proxy routes, leaking what users paste, and the software supply chain.

## Reporting a vulnerability

Please do not post exploit details in a public issue. If the repository's **Security** tab offers **Report a vulnerability**, use it. If it does not, open an issue that only asks for a private contact, with no details. A wrong verdict that could cost someone money counts as a security problem.

## What protects users

- Fixed rewrites for Robinhood's API and the Chainlink feed directory, and five validated functions (`/api/pool`, `/api/dex`, `/api/security`, `/api/lighter`, `/api/source`). Each takes only a strict address or ticker, and each upstream request has a 6-second limit.
- Content-Security-Policy: scripts only from this site, no `eval`. The browser may connect only to this site and the Robinhood Chain RPC. HSTS, `nosniff`, `X-Frame-Options: DENY`, `no-referrer`.
- User text is parsed, never evaluated. External data is rendered with `textContent`.
- Chain access is read-only.
- A wallet address is sent to the Robinhood Chain RPC and is not stored by Pegwatch. An address that cannot be shown to be a token is not sent to outside token services.
- Two runtime libraries (three.js and viem). CI audits dependencies, scans for secrets and runs CodeQL. Actions are pinned to commits.
- The optional signing key (`PEGWATCH_SIGNER_KEY`) is used only by a local script. Never commit it. Use a new key with no funds.

## Known limits

- This is a self-reviewed project. It has had no independent security audit or penetration test.
- The API functions have no rate limit of their own. They rely on caching and the host.
- Prices and flags come from outside services that can be wrong, late or unavailable.
- The Solidity verifier in `contracts/` is not compiled, tested, audited or deployed.

## Not a financial product

Pegwatch gives information from public data that can be stale or wrong. Do not treat any output as advice.
