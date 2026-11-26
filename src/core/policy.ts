import v10 from '../../policy/policy-v1.0.json';
import v12 from '../../policy/policy-v1.2.json';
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
}

/** Validated against policy/policy.schema.json in tests and in Node jobs (never with eval in the browser). */
export const POLICY: Policy = v12;
export const POLICY_V1_0: Policy = v10;

export const bandsFor = (session: Session, policy: Policy = POLICY): Bands => policy.gap[session];
