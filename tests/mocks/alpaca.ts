/**
 * MOCK of the Alpaca fields Pegwatch would need. It lives under tests/ so it cannot reach live verdicts.
 * Field names are modelled on Alpaca's clock and corporate-action data and are not verified against
 * the real API. No holidays.
 */
import { sessionOf } from '../../src/core/depth';
import type { AlpacaSnapshot } from '../../src/core/market-state';

export function mockAlpaca(
  now: Date,
  over: { halted?: boolean; exDate?: string } = {},
): AlpacaSnapshot {
  const session = sessionOf(now);
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      hour12: false,
    }).format(now),
  );
  return {
    clock: { timestamp: now.toISOString(), is_open: session === 'market' },
    extended: session !== 'extended' ? null : hour < 12 ? 'pre' : 'post',
    trading_status: over.halted ? 'halted' : 'trading',
    ex_dividend_date: over.exDate ?? null,
  };
}
