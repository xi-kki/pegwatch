import { describe, expect, it } from 'vitest';
import { shareExposure } from '../src/core/exposure';

describe('shareExposure', () => {
  it('multiplies balance by multiplier', () => {
    expect(shareExposure(10, '1.0115')).toBeCloseTo(10.115, 6);
  });
  it('1.0 multiplier keeps balance', () => {
    expect(shareExposure(3, '1.000000000000000000')).toBe(3);
  });
  it('bad multiplier falls back to 1', () => {
    expect(shareExposure(5, '')).toBe(5);
  });
});
