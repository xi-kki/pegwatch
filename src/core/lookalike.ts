/** Reduces a token's claimed ticker to plain letters, so disguised copies still match. */
const CONFUSABLE: Record<string, string> = {
  // Cyrillic
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  Х: 'X',
  У: 'Y',
  І: 'I',
  Ѕ: 'S',
  Ј: 'J',
  // Greek
  Α: 'A',
  Β: 'B',
  Ε: 'E',
  Ζ: 'Z',
  Η: 'H',
  Ι: 'I',
  Κ: 'K',
  Μ: 'M',
  Ν: 'N',
  Ο: 'O',
  Ρ: 'P',
  Τ: 'T',
  Υ: 'Y',
  Χ: 'X',
};

export function plainTicker(symbol: string): string {
  return [...symbol.normalize('NFKC').toUpperCase()]
    .map((c) => CONFUSABLE[c] ?? c)
    .join('')
    .replace(/[^A-Z0-9.]/g, '');
}

/** True if a token name says it is a Robinhood Token. Only listed addresses can be one. */
export const claimsRobinhood = (name: string | null | undefined): boolean =>
  /robinhood\s*token/i.test((name ?? '').normalize('NFKC'));
