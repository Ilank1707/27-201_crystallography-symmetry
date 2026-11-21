import { describe, expect, it } from 'vitest';
import { POINT_GROUPS, getGroup, groupOps, orbit } from '../src/math/pointGroups';
import { buildSteps, derive } from '../src/learn/steps';
import { gradePoints, newProblem, LEVELS, checklist } from '../src/practice/grade';
import { GENERAL_POINT } from '../src/math/checks';
import { project } from '../src/math/stereo';
import type { Vec3 } from '../src/math/linalg';

describe('walkthrough engine', () => {
  it('422 builds 1 → 4 → 5 → 8 points, matching the 9-step plan', () => {
    const g = getGroup('422');
    const steps = buildSteps(g);
    expect(steps.map((s) => s.kind)).toEqual(['intro', 'place', 'element', 'apply', 'element', 'apply', 'apply', 'complete', 'elements']);
    const counts = steps.map((_, i) => derive(g, steps, GENERAL_POINT, i, 999).points.length);
    expect(counts).toEqual([1, 1, 1, 4, 4, 5, 8, 8, 8]);
    const at6 = derive(g, steps, GENERAL_POINT, 5, 1).points;
    expect(project(at6[0].v).hemi).toBe('upper');
    expect(project(at6[4].v).hemi).toBe('lower'); // 180° about [100] changes hemisphere
  });
  it('every group’s walkthrough ends with exactly |G| points, all distinct', () => {
    for (const g of POINT_GROUPS) {
      const steps = buildSteps(g);
      const done = derive(g, steps, GENERAL_POINT, steps.length - 1, 0);
      expect(done.points.length, g.id).toBe(g.order);
      for (let i = 0; i < done.points.length; i++)
        for (let j = i + 1; j < done.points.length; j++)
          expect(Math.hypot(...([0, 1, 2].map((k) => done.points[i].v[k] - done.points[j].v[k]) as [number, number, number])), g.id).toBeGreaterThan(1e-6);
    }
  });
  it('one click per new point in apply steps', () => {
    const g = getGroup('4/m');
    const steps = buildSteps(g);
    const applyIdx = steps.findIndex((s) => s.kind === 'apply');
    expect(derive(g, steps, GENERAL_POINT, applyIdx, 0).points.length).toBe(1);
    expect(derive(g, steps, GENERAL_POINT, applyIdx, 2).points.length).toBe(3);
    expect(derive(g, steps, GENERAL_POINT, applyIdx, 3).done).toBe(true);
  });
});

describe('practice grading', () => {
  const g = getGroup('422');
  const start = GENERAL_POINT;
  const correct = orbit(groupOps(g), start).map((o) => o.v);
  it('a perfect answer scores full marks', () => {
    const r = gradePoints(g, start, correct.slice(1).map((v, i) => ({ id: i, v })), 7);
    expect(r.matched.length).toBe(7);
    expect(r.missing.length + r.extra.length + r.wrongHemi.length).toBe(0);
  });
  it('small click errors within tolerance still count', () => {
    const jitter = (v: Vec3): Vec3 => { const w: Vec3 = [v[0] + 0.03, v[1] - 0.02, v[2]]; const n = Math.hypot(...w); return [w[0] / n, w[1] / n, w[2] / n]; };
    const r = gradePoints(g, start, correct.slice(1).map((v, i) => ({ id: i, v: jitter(v) })), 7);
    expect(r.matched.length).toBe(7);
  });
  it('detects wrong hemisphere, missing and extra points', () => {
    const user = correct.slice(1, 5).map((v, i) => ({ id: i, v: (i === 0 ? [v[0], v[1], -v[2]] : v) as Vec3 }));
    user.push({ id: 9, v: [0, 0, 1] });
    const r = gradePoints(g, start, user, 7);
    expect(r.wrongHemi.length).toBe(1);
    expect(r.matched.length).toBe(3);
    expect(r.missing.length).toBe(3);
    expect(r.extra.length).toBe(1);
  });
  it('a mirror image in 422 is flagged as the in-plane 2-fold image in the wrong hemisphere, naming the mirror', () => {
    const mirrorImage: Vec3 = [start[0], -start[1], start[2]]; // m ⊥ [010] is not in 422
    const r = gradePoints(g, start, [{ id: 1, v: mirrorImage }], 7);
    expect(r.wrongHemi.length).toBe(1);
    expect(r.wrongHemi[0].hint).toMatch(/mirror/i);
  });
  it('names the wrong operation for a point that no operation of the group produces', () => {
    const c = Math.cos(Math.PI / 3), s6 = Math.sin(Math.PI / 3);
    const sixty: Vec3 = [c * start[0] - s6 * start[1], s6 * start[0] + c * start[1], start[2]]; // a 60° turn: not in 422
    const r = gradePoints(g, start, [{ id: 1, v: sixty }], 7);
    expect(r.extra.length).toBe(1);
    expect(r.extra[0].reason).toMatch(/60°/);
  });
  it('random problems use general positions and the checklist contains every real element', () => {
    for (const lv of Object.keys(LEVELS) as (keyof typeof LEVELS)[]) {
      for (let k = 0; k < 15; k++) {
        const p = newProblem(lv);
        const pg = getGroup(p.groupId);
        expect(orbit(groupOps(pg), p.start).length).toBe(pg.order);
        const items = checklist(pg);
        expect(items.filter((i) => i.present).length).toBeGreaterThan(0);
        expect(new Set(items.map((i) => i.label)).size).toBe(items.length);
      }
    }
  });
});

import { checkCommas } from '../src/practice/grade';
import { det } from '../src/math/linalg';
describe('comma convention grading', () => {
  it('4/m: images from improper operations need commas, rotations do not', () => {
    const g = getGroup('4/m');
    const orb = orbit(groupOps(g), GENERAL_POINT);
    const ops = groupOps(g);
    const user = orb.slice(1).map((o, i) => ({ id: i, v: o.v }));
    const right = orb.slice(1).map((o) => det(ops[o.op]) < 0);
    const pg = gradePoints(g, GENERAL_POINT, user, 7);
    expect(right.filter(Boolean).length).toBe(4); // m, -1, -4+, -4- : half of 8 operations
    expect(checkCommas(pg, right).filter((c) => c.expected !== c.given).length).toBe(0);
    const oneWrong = [...right];
    oneWrong[0] = !oneWrong[0];
    expect(checkCommas(pg, oneWrong).filter((c) => c.expected !== c.given).length).toBe(1);
  });
  it('422 has only rotations, so no point should carry a comma', () => {
    const g = getGroup('422');
    const orb = orbit(groupOps(g), GENERAL_POINT);
    const pg = gradePoints(g, GENERAL_POINT, orb.slice(1).map((o, i) => ({ id: i, v: o.v })), 7);
    expect(checkCommas(pg, orb.slice(1).map(() => false)).every((c) => !c.expected && !c.given)).toBe(true);
  });
});

describe('practice tolerance', () => {
  it('a click 14° off the true direction counts at Intermediate (tolerance 15°)', () => {
    const g = getGroup('2');
    const orb = orbit(groupOps(g), GENERAL_POINT);
    const target = orb[1].v;
    const t = (14 * Math.PI) / 180;
    // tilt the target by 14° towards [001]
    const perp: [number, number, number] = [-target[0] * target[2], -target[1] * target[2], 1 - target[2] * target[2]];
    const n = Math.hypot(...perp);
    const off: [number, number, number] = [0, 1, 2].map((k) => Math.cos(t) * target[k] + (Math.sin(t) * perp[k]) / n) as [number, number, number];
    expect(gradePoints(g, GENERAL_POINT, [{ id: 1, v: off }], LEVELS.intermediate.tol).matched.length).toBe(1);
    expect(gradePoints(g, GENERAL_POINT, [{ id: 1, v: off }], 9).matched.length).toBe(0);
  });
});

describe('stray-point hints', () => {
  it('a point exactly opposite through the centre in group 4 is explained as inversion', () => {
    const g = getGroup('4');
    const inv: [number, number, number] = [-GENERAL_POINT[0], -GENERAL_POINT[1], -GENERAL_POINT[2]];
    const r = gradePoints(g, GENERAL_POINT, [{ id: 1, v: inv }], LEVELS.beginner.tol);
    const text = r.extra[0]?.reason ?? r.wrongHemi[0]?.hint ?? '';
    expect(text).toMatch(/inversion \$-1\$/i);
  });
});
