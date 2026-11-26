/** Node-only: ajv compiles with eval, which the site's CSP forbids in the browser. */
import { Ajv, type ValidateFunction } from 'ajv';
import policySchema from '../../policy/policy.schema.json';
import recordSchema from '../../policy/record.schema.json';
import type { Policy } from '../core/policy';

const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true });
const policyCheck = ajv.compile(policySchema);
const recordCheck = ajv.compile(recordSchema);

export interface Result {
  ok: boolean;
  errors: string[];
}
const run = (check: ValidateFunction, data: unknown): Result => {
  const ok = check(data) as boolean;
  return {
    ok,
    errors: ok ? [] : (check.errors ?? []).map((e) => `${e.instancePath} ${e.message}`),
  };
};

export function validatePolicy(data: unknown): Result {
  const r = run(policyCheck, data);
  if (!r.ok) {
    return r;
  }
  const p = data as Policy;
  // JSON Schema cannot compare two fields, so this rule lives in code.
  const errors = [...Object.entries(p.gap), ['trade', p.trade] as const]
    .filter(([, b]) => b.fairPct >= b.farPct)
    .map(([name]) => `${name}: fairPct must be below farPct`);
  return { ok: errors.length === 0, errors };
}

export const validateRow = (data: unknown): Result => run(recordCheck, data);
