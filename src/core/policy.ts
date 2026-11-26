import v10 from '../../policy/policy-v1.0.json';
import v13 from '../../policy/policy-v1.3.json';
import type { Session } from './depth';

export interface Bands {
  fairPct: number;
  farPct: number;
}
export interface Policy {
  version: string;
  effective: string;
  changelog: string[];
  gap: Record<Session, Bands>;
  trade: Bands;
  /** Widest reference bid-to-ask spread that still allows a price verdict. Absent: no limit. */
  maxQuoteSpreadPct?: number;
  /** Price gaps above these, in percent, add a "sources disagree" warning. */
  crossCheck: { dexPct: number; feedPct: number };
  /** A pool smaller than this (USD) is never called fairly priced. Absent: no limit. */
  minPoolUsd?: number;
}

/** Validated against policy/policy.schema.json in tests and in Node jobs (never with eval in the browser). */
export const POLICY: Policy = v13;
export const POLICY_V1_0: Policy = v10;

export const bandsFor = (session: Session, policy: Policy = POLICY): Bands => policy.gap[session];
