// Automatic self-checks. They run in the app (Checks tab) and in `npm test`.
import { type Mat3, type Vec3, I3, cleanM, det, eqM, eqV, isOrthogonal, keyM, mul, normalize } from './linalg';
import { classify, triplet, crystalMatrix } from './ops';
import { POINT_GROUPS, basisFor, chainStepIsProduct, groupOps, orbit, getGroup } from './pointGroups';
import { elementCounts, extractElements } from './elements';
import { motion, project, unproject } from './stereo';

export interface CheckResult {
  name: string;
  pass: boolean;
  detail: string;
}

// A deliberately general direction (not on any symmetry element of any of the 32 groups).
export const GENERAL_POINT: Vec3 = normalize([0.62, 0.27, 0.74]);

export function runChecks(): CheckResult[] {
  const out: CheckResult[] = [];
  const add = (name: string, pass: boolean, detail = '') => out.push({ name, pass, detail });

  // 1. Every group closes with the textbook order and valid orthogonal matrices.
  for (const g of POINT_GROUPS) {
    const ops = groupOps(g);
    add(`${g.id}: order ${g.order}`, ops.length === g.order, `generated ${ops.length} operations`);
    const allOrth = ops.every((W) => isOrthogonal(W) && Math.abs(Math.abs(det(W)) - 1) < 1e-9);
    add(`${g.id}: all matrices orthogonal, det ±1`, allOrth);
    const keys = new Set(ops.map(keyM));
    add(`${g.id}: no duplicate operations`, keys.size === ops.length);
    let closed = true;
    for (const A of ops) for (const B of ops) if (!keys.has(keyM(cleanM(mul(A, B))))) closed = false;
    add(`${g.id}: closed under composition`, closed);
    add(`${g.id}: contains identity`, ops.some((W) => eqM(W, I3)));

    // 2. A general position gives |G| distinct equivalent points; no duplicates.
    const orb = orbit(ops, GENERAL_POINT);
    add(`${g.id}: general position → ${g.order} equivalent points`, orb.length === g.order, `got ${orb.length}`);

    // 3. Symmetry elements match the standard tables.
    const c = elementCounts(extractElements(ops));
    const e = g.expected;
    const fields: (keyof typeof c)[] = ['r2', 'r3', 'r4', 'r6', 'ri3', 'ri4', 'ri6', 'm'];
    const bad = fields.filter((f) => (c[f] as number) !== ((e as Record<string, number | undefined>)[f] ?? 0));
    if (c.inv !== !!e.inv) bad.push('inv');
    add(
      `${g.id}: symmetry elements match the standard table`,
      bad.length === 0,
      bad.length ? `mismatch in ${bad.join(', ')}: got ${JSON.stringify(c)}` : JSON.stringify(c),
    );

    // 4. Centrosymmetric exactly for the 11 Laue groups.
    const laueIds = ['-1', '2/m', 'mmm', '4/m', '4/mmm', '-3', '-3m', '6/m', '6/mmm', 'm-3', 'm-3m'];
    add(`${g.id}: inversion centre iff Laue group`, c.inv === laueIds.includes(g.id));

    // 5. The walkthrough's generator chain reaches the full orbit at each step.
    for (let k = 1; k <= g.gens.length; k++)
      add(`${g.id}: walkthrough step ${k} reaches its full set of points`, chainStepIsProduct(g, k));

    // 6. Crystal-axis matrices are integer (ITA-style coordinate triplets exist).
    const basis = basisFor(g);
    const intOK = ops.every((W) => crystalMatrix(W, basis).flat().every((x) => Number.isInteger(x)));
    add(`${g.id}: coordinate triplets are integer in crystal axes`, intOK);

    // 7. Animation paths end exactly at the image point.
    const pathOK = ops.every((W) => {
      const end = motion(W, GENERAL_POINT, 1);
      const target = normalize(mulV(W, GENERAL_POINT));
      return eqV(normalize(end.p), target, 1e-6) && sameProj(end.proj, project(target));
    });
    add(`${g.id}: animations end at the correct image`, pathOK);
  }
  add('32 point groups defined', POINT_GROUPS.length === 32, `${POINT_GROUPS.length}`);
  add('Total of group orders = 32 groups, 11 centrosymmetric', POINT_GROUPS.filter((g) => extractElements(groupOps(g)).inversion).length === 11);

  // 8. Projection round trip and hemisphere handling.
  let rtOK = true;
  for (let i = 0; i < 200; i++) {
    const v = normalize([Math.sin(i * 1.7), Math.cos(i * 2.3), Math.sin(i * 0.9 + 1)] as Vec3);
    const p = project(v);
    if (p.hemi === 'equator') continue;
    const back = unproject(p.px, p.py, p.hemi === 'upper');
    if (!eqV(back, v, 1e-9)) rtOK = false;
    if (Math.hypot(p.px, p.py) > 1 + 1e-12) rtOK = false;
  }
  add('Stereographic projection round-trips (upper and lower hemispheres)', rtOK);
  const up = project([0.3, 0.2, 0.9]);
  const down = project([0.3, 0.2, -0.9]);
  add('Mirror-image points (z ↔ −z) project to the same spot', Math.abs(up.px - down.px) < 1e-12 && up.hemi === 'upper' && down.hemi === 'lower');
  add('Centre of the circle is [001]; bottom is [100]; right is [010]', proj0([0, 0, 1], 0, 0) && proj0([1, 0, 0], 1, 0) && proj0([0, 1, 0], 0, 1));

  // 9. Spot checks against hand-worked results.
  const g422 = getGroup('422');
  const o422 = orbit(groupOps(g422), GENERAL_POINT).map((o) => project(o.v).hemi);
  add('422: 4 points above and 4 below the equator', o422.filter((h) => h === 'upper').length === 4 && o422.filter((h) => h === 'lower').length === 4);
  add('2 ∥ [100] maps (x, y, z) → (x, −y, −z)', triplet(findOp('422', (W) => classify(W).kind === 'rotation' && classify(W).n === 2 && eqV(classify(W).axis!, [1, 0, 0])), 'cartesian') === 'x, −y, −z');
  add('4⁺ ∥ [001] maps (x, y, z) → (−y, x, z)', triplet(findOp('4', (W) => classify(W).sense === 1), 'cartesian') === '−y, x, z');
  const elM = extractElements(groupOps(getGroup('-42m')));
  add('-42m: 2-fold axes along [100] and [010]', elM.axes.filter((a) => a.symbol === '2').every((a) => Math.abs(a.dir[2]) < 1e-9 && (Math.abs(a.dir[0]) < 1e-9 || Math.abs(a.dir[1]) < 1e-9)));
  add('-42m: mirror normals along [110] and [1-10]', elM.mirrors.every((m) => Math.abs(Math.abs(m.normal[0]) - Math.abs(m.normal[1])) < 1e-9 && Math.abs(m.normal[2]) < 1e-9));
  add('-42m: [001] is a 4̄ axis, not a 4-fold', elM.axes.some((a) => a.symbol === '-4' && Math.abs(a.dir[2] - 1) < 1e-9));
  const mPts = orbit(groupOps(getGroup('m')), GENERAL_POINT).map((o) => project(o.v));
  add('m (⊥ [001]): the two points coincide on the drawing, one above and one below', mPts.length === 2 && Math.abs(mPts[0].px - mPts[1].px) < 1e-12 && mPts[0].hemi !== mPts[1].hemi);
  add('-6m2: 2-fold axes lie in the vertical mirror planes', (() => {
    const el = extractElements(groupOps(getGroup('-6m2')));
    return el.axes.filter((a) => a.symbol === '2').every((a) => el.mirrors.some((m) => Math.abs(m.normal[0] * a.dir[0] + m.normal[1] * a.dir[1] + m.normal[2] * a.dir[2]) < 1e-9 && Math.abs(m.normal[2]) < 1e-9));
  })());
  return out;
}

function mulV(W: Mat3, v: Vec3): Vec3 {
  return [0, 1, 2].map((i) => W[i][0] * v[0] + W[i][1] * v[1] + W[i][2] * v[2]) as Vec3;
}
function sameProj(a: { px: number; py: number; hemi: string }, b: { px: number; py: number; hemi: string }) {
  return Math.abs(a.px - b.px) < 1e-6 && Math.abs(a.py - b.py) < 1e-6 && a.hemi === b.hemi;
}
function proj0(v: Vec3, px: number, py: number) {
  const p = project(v);
  return Math.abs(p.px - px) < 1e-12 && Math.abs(p.py - py) < 1e-12;
}
function findOp(id: string, pred: (W: Mat3) => boolean): Mat3 {
  const W = groupOps(getGroup(id)).find(pred);
  if (!W) throw new Error(`no matching operation in ${id}`);
  return W;
}
