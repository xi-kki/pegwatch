# Changelog

All notable changes to this project are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/), versioning follows [SemVer](https://semver.org/).

## [Unreleased]

### Changed
- A price is no longer called fair when the pool is under $10,000, price sources disagree beyond the policy limits, or the pause flag cannot be read (policy 1.3.4)
- US market holidays and early closes through 2027
- Cross-check limits moved into the policy file

### Fixed
- A failed official-list load can no longer make a real token look unofficial
- Amounts such as "1,000" and "$1.5 billion" are read correctly, and unclear ones are refused
- Transaction hashes are no longer read as addresses
- Inactive official tokens, buy tax, missing safety scans and disguised tickers are reported

### Added
- Live sell quotes (token to USDG)
- Unlisted token contracts: Sourcify source and deployer records, and owner-power function names read from bytecode with whatsabi

### Added
- A plain-language guide to every label: on each result card, as a lesson, and in the docs
- Wallet paste: official Stock Tokens held and share exposure, no wallet connection
- Live Uniswap v3 swap quotes replace the constant-product estimate where a pool exists
- On-chain multiplier, oracle pause flag and Chainlink feed age
- Versioned, schema-checked verdict policy (1.2.1): 0.5% and 2% in every session; session-specific limits supported
- Bytecode evidence for addresses not on the official list
- EIP-712 signed verdicts and list snapshots, Merkle log, drift recorder (libraries and scripts)

### Fixed
- Wallet price checks go to the largest holdings, not the first 8 alphabetically

### Security
- Time limits on all API upstream requests; updated the test tool to clear 2 critical and 1 moderate development advisories
- CI actions pinned to commits, CodeQL added, security policy rewritten

### Fixed
- With a wide quote, a recent Chainlink reading can now raise a warning (policy 1.3.2)
- A wide overnight Robinhood quote no longer produces a false "Overpriced" verdict, and prices outside the whole quote range are still flagged (policy 1.3.1)
- Extended and overnight sessions no longer say the stock market is closed
- A busy price source is no longer reported as "no active pool"

### Planned
- Telegram bot on the same answer engine (planned)

## [0.2.0] - 2026-11-25

### Added
- Full-screen WebGL hero: two dotted busts (botanist, then a head with dotted glasses after scrolling away and back), cursor light, light and dark themes
- Token strip of Robinhood's official tokens, one tap to check
- Official trading sessions (tradingCapabilities) and upcoming corporate actions
- DexScreener cross-check, GoPlus safety flags for copycat tokens, Lighter order-book depth for large trades
- Closable lesson popups and one-at-a-time FAQ accordions
- Budget-phone mode: fewer dots, no dust, 1x pixels, frame-rate fallback, data-saver support

### Security
- Four validated server functions with strict input patterns, hard time limits on optional sources
- CSP without inline styles or scripts; 0 production vulnerabilities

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
