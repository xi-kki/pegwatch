/** Turns an Alpaca-shaped snapshot into the inputs the verdict engine takes. Only a test mock feeds it. */
import type { Session } from './depth';

export interface AlpacaSnapshot {
  clock: { timestamp: string; is_open: boolean };
  extended: 'pre' | 'post' | null;
  trading_status: 'trading' | 'halted';
  /** YYYY-MM-DD */
  ex_dividend_date: string | null;
}

export type MarketState = 'pre' | 'regular' | 'post' | 'closed' | 'halted';

export interface Market {
  state: MarketState;
  exDividend: boolean;
  judgeInput: { halted: boolean; marketOpen: boolean; session: Session };
}

export function fromAlpaca(s: AlpacaSnapshot): Market {
  const halted = s.trading_status === 'halted';
  const clockState: MarketState = s.clock.is_open ? 'regular' : (s.extended ?? 'closed');
  const session: Session = s.clock.is_open ? 'market' : s.extended ? 'extended' : 'closed';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(
    new Date(s.clock.timestamp),
  );
  return {
    state: halted ? 'halted' : clockState,
    // Reported only. Limits are not widened until recorded history supports it.
    exDividend: s.ex_dividend_date === today,
    judgeInput: { halted, marketOpen: s.clock.is_open, session },
  };
}
