# Security Policy

## Scope

Pegwatch is a read-only web app. It holds no keys, takes no wallet connection and cannot move funds. The main risks are cross-site scripting, an open relay through the proxy routes, and misleading output.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private reporting: **Security tab, then "Report a vulnerability"** on this repository. Include steps to reproduce and the affected URL or file.

You can expect an acknowledgement within 7 days.

## Design choices that reduce risk

- Only three fixed Robinhood rewrites and four validated functions (`/api/pool`, `/api/dex`, `/api/security`, `/api/lighter`) reach upstreams. Any other path returns 404, bad input returns 400.
- Strict Content-Security-Policy with no inline scripts; HSTS, `nosniff`, `X-Frame-Options: DENY`, `no-referrer`.
- User text is parsed, never evaluated. External data is rendered with `textContent`.
- One runtime dependency (three.js, self-hosted). Dependabot watches dependencies and GitHub Actions.
- No secrets in the repository. CI fails on patterns that look like secrets.

## Not a financial product

Pegwatch gives estimates from public data that can be stale or wrong. Do not treat any output as advice.
