import { describe, expect, it } from 'vitest';
import { runChecks } from '../src/math/checks';

describe('symmetry self-checks', () => {
  const results = runChecks();
  it('runs a substantial set of checks', () => {
    expect(results.length).toBeGreaterThan(300);
  });
  for (const r of results) {
    it(r.name, () => {
      expect(r.pass, r.detail).toBe(true);
    });
  }
});
