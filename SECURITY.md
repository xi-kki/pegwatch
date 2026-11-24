# Security Policy

## Scope

Pegwatch is a read-only web app. It holds no keys, takes no wallet connection and cannot move funds. The main risks are cross-site scripting, an open relay through the proxy routes, and misleading output.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private reporting: **Security tab, then "Report a vulnerability"** on this repository. Include steps to reproduce and the affected URL or file.

You can expect an acknowledgement within 7 days.

## Design choices that reduce risk

- Only three fixed upstream routes are proxied. Any other path returns 404.
- Strict Content-Security-Policy with no inline scripts; HSTS, `nosniff`, `X-Frame-Options: DENY`, `no-referrer`.
- User text is parsed, never evaluated. External data is rendered with `textContent`.
- No runtime dependencies. Dependabot watches dev dependencies and GitHub Actions.
- No secrets in the repository. CI fails on patterns that look like secrets.

## Not a financial product

Pegwatch gives estimates from public data that can be stale or wrong. Do not treat any output as advice.
