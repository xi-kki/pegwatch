# Changelog

All notable changes to this project are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/), versioning follows [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Telegram bot on the same answer engine (planned)

## [0.1.0] - 2026-11-24

### Added
- Real-or-fake token check against Robinhood's official asset list, with lookalike ticker detection
- Fair-price verdict with gap against the real stock and a closed-market warning
- Trade-size estimate: price impact from pool depth, fair trade size, number of swaps to split into
- Multiplier-aware share exposure for dividends and splits
- Plain-English lessons: what Robinhood Chain is, what a Stock Token is, how to buy, what a fair price is, what can go wrong
- Light and dark themes, self-hosted fonts, reduced-motion support
- Token logos from Robinhood's official asset list

### Security
- Three fixed read-only proxy routes; all other paths return 404
- Strict CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`
- Zero runtime dependencies
