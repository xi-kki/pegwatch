import type { Session } from './depth';
import { POLICY, type Policy } from './policy';
import { judge, type Level } from './verdict';

export interface DriftInput {
  at: Date;
  token: string;
  symbol: string;
  reference: number | null;
  referenceSpreadPct?: number | null;
  market: number | null;
  liquidityUsd: number | null;
  session: Session;
  halted: boolean;
}
export interface DriftRow extends Omit<DriftInput, 'at'> {
  /** Sample slot. (token, bucket) is unique, so a repeated run cannot duplicate a sample. */
  bucket: string;
  observedAt: string;
  gapBps: number | null;
  level: Level;
  policyVersion: string;
}

const BUCKET_MS = 15 * 60_000;

/** Stores the inputs with the verdict, so any past verdict can be recomputed. */
export function toDriftRow(input: DriftInput, policy: Policy = POLICY): DriftRow {
  // The stored row replays from Robinhood data only, so no second reference is used here.
  const { at, ...rest } = input;
  delete (rest as { secondReference?: number }).secondReference;
  const v = judge({ ...rest, marketOpen: rest.session === 'market' }, policy);
  return {
    ...rest,
    bucket: new Date(Math.floor(at.getTime() / BUCKET_MS) * BUCKET_MS).toISOString(),
    observedAt: at.toISOString(),
    // Only exact gaps go into history; a minimum would distort later percentiles.
    gapBps: v.gapPct === null || v.gapIsMinimum || v.gapAgainst ? null : Math.round(v.gapPct * 100),
    level: v.level,
    policyVersion: policy.version,
  };
}

const MIN_SAMPLES = 96;
const MIN_DAYS = 7;

/** Where today's gap sits among past gaps. Null until there is enough history to say anything. */
export function gapContext(
  pastAbsBps: number[],
  currentAbsBps: number,
  daysCovered: number,
): { percentile: number; samples: number; days: number } | null {
  if (pastAbsBps.length < MIN_SAMPLES || daysCovered < MIN_DAYS) {
    return null;
  }
  const below = pastAbsBps.filter((g) => g <= currentAbsBps).length;
  return {
    percentile: Math.round((below / pastAbsBps.length) * 100),
    samples: pastAbsBps.length,
    days: Math.floor(daysCovered),
  };
}
