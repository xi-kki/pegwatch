# Contributing

Thanks for helping. Keep changes small and tested.

## Setup

```bash
npm install
npm run dev
```

Node 22.12 or newer.

## Before you open a pull request

```bash
npm run typecheck
npm test
npm run build
```

All three must pass. New behaviour needs a test first (tests live in `tests/`). Pure logic belongs in `src/core` so it can be tested without a browser.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/), lower-case subject:

```
feat(trade): add fair trade size to ticker answers
fix(proxy): lock rewrites to read-only routes
docs(readme): explain verdict thresholds
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`, `ci`.

## Branches

`feature/<name>`, `fix/<name>`, `docs/<name>`, `chore/<name>`. Open a pull request into `main`.

## Style

- TypeScript strict mode. No `any` unless an external API shape forces it.
- Plain words in anything a user reads. No jargon without an explanation.
- Render external data with `textContent`, never `innerHTML`.
- No new runtime dependencies without a strong reason.

## Reporting bugs and ideas

Use the issue templates. For security problems use the private route in [SECURITY.md](SECURITY.md).
