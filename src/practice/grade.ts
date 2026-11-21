// Grading a hand-drawn stereogram against the true equivalent positions, with angular tolerances.
import { type Mat3, type Vec3, angleDeg, det, eqV, mv, normalize } from '../math/linalg';
import { type BasisKind, describe } from '../math/ops';
import { type PointGroupDef, basisFor, getGroup, groupOps, minSeparation, orbit, stabilizerSize } from '../math/pointGroups';
import { type ElementClass, elementClasses, extractElements } from '../math/elements';
import { project } from '../math/stereo';

export type Level = 'beginner' | 'intermediate' | 'exam';

export const LEVELS: Record<Level, { label: string; pool: string[]; tol: number; showElements: boolean; showCount: boolean; identify: boolean; blurb: string }> = {
  beginner: {
    label: 'Beginner',
    pool: ['-1', '2', 'm', '2/m', '222', 'mm2', '4', '-4', '3', '6'],
    tol: 18,
    showElements: true,
    showCount: true,
    identify: false,
    blurb: 'Symmetry elements are drawn for you and the number of points is given.',
  },
  intermediate: {
    label: 'Intermediate',
    pool: ['mmm', '4/m', '422', '4mm', '-42m', '-3', '32', '3m', '6/m', '-6', '622', '6mm'],
    tol: 15,
    showElements: true,
    showCount: false,
    identify: false,
    blurb: 'Symmetry elements are drawn, but you work out how many points there are.',
  },
  exam: {
    label: 'Exam',
    pool: ['2/m', 'mmm', '4/m', '422', '4mm', '-42m', '4/mmm', '-3', '32', '3m', '-3m', '-6', '6/m', '622', '6mm', '-6m2', '6/mmm', '23'],
    tol: 12,
    showElements: false,
    showCount: false,
    identify: true,
    blurb: 'Only the symbol is given. Draw every point and identify the symmetry elements.',
  },
};

export interface Problem {
  groupId: string;
  start: Vec3;
}

export function newProblem(level: Level, avoid?: string): Problem {
  const pool = LEVELS[level].pool.filter((id) => id !== avoid);
  const groupId = pool[Math.floor(Math.random() * pool.length)];
  const ops = groupOps(getGroup(groupId));
  // Keep equivalent points well apart so a generous click tolerance can't reach the wrong one.
  const need = Math.max(ops.length > 12 ? 11 : 16, 2 * LEVELS[level].tol + 2);
  let best: Vec3 = normalize([0.62, 0.27, 0.74]);
  let bestSep = -1;
  for (let i = 0; i < 400; i++) {
    const phi = Math.random() * 2 * Math.PI;
    const z = 0.3 + Math.random() * 0.55;
    const r = Math.sqrt(1 - z * z);
    const v: Vec3 = [r * Math.cos(phi), r * Math.sin(phi), z];
    if (stabilizerSize(ops, v) !== 1) continue;
    const sep = minSeparation(ops, v);
    if (sep > bestSep) {
      best = v;
      bestSep = sep;
    }
    if (sep >= need) break;
  }
  return { groupId, start: best };
}

export interface UserPoint {
  id: number;
  v: Vec3;
}

export interface PointGrade {
  matched: { user: number; correct: number }[];
  wrongHemi: { user: number; correct: number; hint: string | null }[];
  missing: number[];
  extra: { user: number; reason: string }[];
  correct: { v: Vec3; op: Mat3 }[];
}

const flipZ = (v: Vec3): Vec3 => [v[0], v[1], -v[2]];

/** Operations students commonly confuse with the real ones, each described in its own crystal basis. */
const refCache = new Map<string, { W: Mat3; basis: BasisKind }[]>();
function referenceOps(g: PointGroupDef): { W: Mat3; basis: BasisKind }[] {
  const hexFamily = basisFor(g) === 'hexagonal';
  const key = hexFamily ? 'hex' : 'cubic';
  if (!refCache.has(key)) {
    const cubic = groupOps(getGroup('m-3m')).map((W) => ({ W, basis: 'cartesian' as BasisKind }));
    const hex = groupOps(getGroup('6/mmm')).map((W) => ({ W, basis: 'hexagonal' as BasisKind }));
    refCache.set(key, hexFamily ? hex : [...cubic, ...hex.filter((h) => Math.abs(Math.abs(h.W[2][2]) - 1) < 1e-9)]);
  }
  return refCache.get(key)!;
}

function imposterText(g: PointGroupDef, start: Vec3, target: Vec3, tol: number): string | null {
  const ops = groupOps(g);
  // The operation whose image lands closest to the stray point, among those the group lacks.
  let best: { W: Mat3; basis: BasisKind; a: number } | null = null;
  for (const r of referenceOps(g)) {
    const img = mv(r.W, start);
    const a = angleDeg(img, target);
    if (a > tol || ops.some((Wg) => eqV(mv(Wg, start), img, 1e-6))) continue;
    if (!best || a < best.a - 1e-9) best = { ...r, a };
  }
  return best ? describe(best.W, best.basis).title.replace(/^./, (c) => c.toLowerCase()) : null;
}

export function gradePoints(g: PointGroupDef, start: Vec3, user: UserPoint[], tol: number): PointGrade {
  const ops = groupOps(g);
  const correct = orbit(ops, start).map((o) => ({ v: o.v, op: ops[o.op] }));
  // Point 1 (index 0) is given, so it never counts as missing; a user dot on it is a duplicate.
  const pairs: { u: number; c: number; a: number }[] = [];
  user.forEach((u, ui) => correct.forEach((c, ci) => ci > 0 && pairs.push({ u: ui, c: ci, a: angleDeg(u.v, c.v) })));
  pairs.sort((a, b) => a.a - b.a);
  const usedU = new Set<number>();
  const usedC = new Set<number>([0]);
  const matched: PointGrade['matched'] = [];
  for (const p of pairs) {
    if (p.a > tol) break;
    if (usedU.has(p.u) || usedC.has(p.c)) continue;
    usedU.add(p.u);
    usedC.add(p.c);
    matched.push({ user: p.u, correct: p.c });
  }
  const wrongHemi: PointGrade['wrongHemi'] = [];
  user.forEach((u, ui) => {
    if (usedU.has(ui)) return;
    const ci = correct.findIndex((c, k) => !usedC.has(k) && angleDeg(flipZ(u.v), c.v) <= tol);
    if (ci >= 0) {
      usedU.add(ui);
      usedC.add(ci);
      const imposter = imposterText(g, start, u.v, tol);
      const hint = imposter ? `Your dot is where ${imposter} would put point 1, but $${g.hm}$ doesn’t have that operation.` : null;
      wrongHemi.push({ user: ui, correct: ci, hint });
    }
  });
  const extra: PointGrade['extra'] = [];
  user.forEach((u, ui) => {
    if (usedU.has(ui)) return;
    let reason = `Not equivalent to point 1 under any operation of $${g.hm}$.`;
    if (angleDeg(u.v, start) <= tol) reason = 'This is point 1 itself, which was already given.';
    else if (correct.some((c) => angleDeg(u.v, c.v) <= tol)) reason = 'A second dot on a position you already marked.';
    else {
      const wrongOp = imposterText(g, start, u.v, tol);
      if (wrongOp) reason = `This is where ${wrongOp} would send point 1, but $${g.hm}$ has no such operation.`;
    }
    extra.push({ user: ui, reason });
  });
  const missing = correct.map((_, i) => i).filter((i) => !usedC.has(i));
  return { matched, wrongHemi, missing, extra, correct };
}

export interface CommaCheck {
  user: number;
  correct: number;
  /** True when the point comes from an improper operation (opposite handedness to point 1). */
  expected: boolean;
  given: boolean;
}

/** Comma convention: a point gets a comma exactly when an improper operation (det −1) makes it from point 1. */
export function checkCommas(pg: PointGrade, commas: boolean[]): CommaCheck[] {
  return [...pg.matched, ...pg.wrongHemi].map((m) => ({
    user: m.user,
    correct: m.correct,
    expected: det(pg.correct[m.correct].op) < 0,
    given: !!commas[m.user],
  }));
}

export function hemiWord(v: Vec3) {
  const h = project(v).hemi;
  return h === 'lower' ? 'lower hemisphere, open circle ○' : h === 'upper' ? 'upper hemisphere, filled dot ●' : 'on the primitive';
}

/* ---------- symmetry-element checklist (exam level) ---------- */

const HOLOHEDRY: Record<string, string> = {
  triclinic: '-1',
  monoclinic: '2/m',
  orthorhombic: 'mmm',
  tetragonal: '4/mmm',
  trigonal: '6/mmm',
  hexagonal: '6/mmm',
  cubic: 'm-3m',
};

export interface ChecklistItem {
  label: string;
  present: boolean;
  cls: ElementClass;
}

export function checklist(g: PointGroupDef): ChecklistItem[] {
  const basis = basisFor(g);
  const ops = groupOps(g);
  const actual = elementClasses(ops, extractElements(ops), basis);
  const holo = getGroup(HOLOHEDRY[g.system]);
  const hOps = groupOps(holo);
  const distract = elementClasses(hOps, extractElements(hOps), basis);
  const items: ChecklistItem[] = actual.map((c) => ({ label: c.label, present: true, cls: c }));
  for (const c of distract) if (!items.some((i) => i.label === c.label)) items.push({ label: c.label, present: false, cls: c });
  // Stable pseudo-random order so the true items aren't always first.
  const seed = [...g.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
  return items
    .map((it, i) => ({ it, k: Math.sin(seed + i * 12.9898) * 43758.5453 }))
    .sort((a, b) => (a.k - Math.floor(a.k)) - (b.k - Math.floor(b.k)))
    .map((x) => x.it);
}
