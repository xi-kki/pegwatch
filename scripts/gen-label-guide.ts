/** Writes docs/what-the-labels-mean.md from the app's glossary: npx vite-node scripts/gen-label-guide.ts --write */
import { writeFileSync } from 'node:fs';
import { GLOSSARY, type Group } from '../src/core/glossary';

const MAP = `\`\`\`mermaid
flowchart TD
  A[What did you paste?] -->|a ticker| P{Can the price be used?}
  A -->|a token address| R{On the official list?}
  A -->|a wallet| W[What you actually hold]
  A -->|a trade such as buy $500 of NVDA| T{How much does your trade move the price?}
  R -->|yes| REAL[Real]
  R -->|no| NO[Fake lookalike, or Not an official Stock Token]
  P -->|halt or paused feed| STOP[Trading is paused / Price feed is paused]
  P -->|missing data| MISS[Pool price unavailable / No reference price]
  P -->|Robinhood quote is close| G{Gap}
  G -->|under 0.5%| F[Fair price]
  G -->|0.5% to 2%| S[A little off]
  G -->|2% or more| O[Overpriced or Underpriced]
  P -->|Robinhood quote is wide| X{0.5% or more outside the whole quote?}
  X -->|yes| AL[Warning with at least]
  X -->|no| C{Recent Chainlink price differs by 0.5% or more?}
  C -->|yes| CW[Warning vs Chainlink]
  C -->|no| U[Reference price unclear]
  T -->|under 0.5%| T1[Fine for this pool]
  T -->|0.5% to 2%| T2[Split it up]
  T -->|2% or more| T3[Too big for one swap]
\`\`\``;

export function labelGuide(): string {
  const groups = [...new Set(GLOSSARY.map((e) => e.group))] as Group[];
  const tables = groups.map((g) =>
    [
      `## ${g}`,
      '',
      '| You see | What it means | What to do |',
      '|---|---|---|',
      ...GLOSSARY.filter((e) => e.group === g).map(
        (e) => `| **${e.label}** | ${e.meaning} | ${e.action} |`,
      ),
    ].join('\n'),
  );
  return [
    '# What the labels mean',
    '',
    'Pegwatch gives information, not financial advice. This page is generated from the app.',
    '',
    '## The map',
    '',
    MAP,
    '',
    tables.join('\n\n'),
    '',
  ].join('\n');
}

if (process.argv.includes('--write')) {
  writeFileSync('docs/what-the-labels-mean.md', labelGuide());
}
