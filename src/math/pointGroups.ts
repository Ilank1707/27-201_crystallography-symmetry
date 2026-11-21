// The 32 crystallographic point groups, built from generator matrices and closed into full groups.
import {
  type Mat3,
  type Vec3,
  I3,
  INVERSION,
  angleDeg,
  cleanM,
  eqV,
  keyM,
  mirror,
  mul,
  mv,
  normalize,
  rotation,
  rotoinversion,
} from './linalg';
import type { BasisKind } from './ops';

export type CrystalSystem =
  | 'triclinic'
  | 'monoclinic'
  | 'orthorhombic'
  | 'tetragonal'
  | 'trigonal'
  | 'hexagonal'
  | 'cubic';

/** Expected symmetry-element counts from the standard tables (used by the self-checks). */
export interface ExpectedElements {
  r2?: number;
  r3?: number;
  r4?: number;
  r6?: number;
  ri3?: number;
  ri4?: number;
  ri6?: number;
  m?: number;
  inv?: boolean;
}

export interface PointGroupDef {
  id: string;
  /** Short Hermann–Mauguin symbol; '-' before a digit means an overbar. */
  hm: string;
  full: string;
  schoenflies: string;
  system: CrystalSystem;
  order: number;
  laue: string;
  /** Generators, applied in this order in the learning walkthrough. */
  gens: Mat3[];
  expected: ExpectedElements;
}

const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const D110: Vec3 = [1, 1, 0];
const D1m10: Vec3 = [1, -1, 0];
const D111: Vec3 = [1, 1, 1];
const R = (n: number, axis: Vec3) => cleanM(rotation(axis, 360 / n));
const RI = (n: number, axis: Vec3) => cleanM(rotoinversion(axis, 360 / n));
const M = (normal: Vec3) => cleanM(mirror(normal));
const INV = INVERSION;

type Def = Omit<PointGroupDef, 'order'> & { order: number };
const def = (d: Def): PointGroupDef => d;

// Conventions: x → bottom of the stereogram, y → right, z → centre (out of the paper).
// Monoclinic groups use the unique axis along z. Hexagonal/trigonal: a1 = x, 2-fold axes and
// mirror normals of the secondary set along a1.
export const POINT_GROUPS: PointGroupDef[] = [
  def({ id: '1', hm: '1', full: '1', schoenflies: 'C₁', system: 'triclinic', order: 1, laue: '-1', gens: [], expected: {} }),
  def({ id: '-1', hm: '-1', full: '-1', schoenflies: 'Cᵢ', system: 'triclinic', order: 2, laue: '-1', gens: [INV], expected: { inv: true } }),
  def({ id: '2', hm: '2', full: '2', schoenflies: 'C₂', system: 'monoclinic', order: 2, laue: '2/m', gens: [R(2, Z)], expected: { r2: 1 } }),
  def({ id: 'm', hm: 'm', full: 'm', schoenflies: 'Cₛ', system: 'monoclinic', order: 2, laue: '2/m', gens: [M(Z)], expected: { m: 1 } }),
  def({ id: '2/m', hm: '2/m', full: '2/m', schoenflies: 'C₂ₕ', system: 'monoclinic', order: 4, laue: '2/m', gens: [R(2, Z), M(Z)], expected: { r2: 1, m: 1, inv: true } }),
  def({ id: '222', hm: '222', full: '222', schoenflies: 'D₂', system: 'orthorhombic', order: 4, laue: 'mmm', gens: [R(2, Z), R(2, X)], expected: { r2: 3 } }),
  def({ id: 'mm2', hm: 'mm2', full: 'mm2', schoenflies: 'C₂ᵥ', system: 'orthorhombic', order: 4, laue: 'mmm', gens: [M(X), M(Y)], expected: { r2: 1, m: 2 } }),
  def({ id: 'mmm', hm: 'mmm', full: '2/m 2/m 2/m', schoenflies: 'D₂ₕ', system: 'orthorhombic', order: 8, laue: 'mmm', gens: [M(X), M(Y), M(Z)], expected: { r2: 3, m: 3, inv: true } }),
  def({ id: '4', hm: '4', full: '4', schoenflies: 'C₄', system: 'tetragonal', order: 4, laue: '4/m', gens: [R(4, Z)], expected: { r4: 1 } }),
  def({ id: '-4', hm: '-4', full: '-4', schoenflies: 'S₄', system: 'tetragonal', order: 4, laue: '4/m', gens: [RI(4, Z)], expected: { ri4: 1 } }),
  def({ id: '4/m', hm: '4/m', full: '4/m', schoenflies: 'C₄ₕ', system: 'tetragonal', order: 8, laue: '4/m', gens: [R(4, Z), M(Z)], expected: { r4: 1, m: 1, inv: true } }),
  def({ id: '422', hm: '422', full: '422', schoenflies: 'D₄', system: 'tetragonal', order: 8, laue: '4/mmm', gens: [R(4, Z), R(2, X)], expected: { r4: 1, r2: 4 } }),
  def({ id: '4mm', hm: '4mm', full: '4mm', schoenflies: 'C₄ᵥ', system: 'tetragonal', order: 8, laue: '4/mmm', gens: [R(4, Z), M(X)], expected: { r4: 1, m: 4 } }),
  def({ id: '-42m', hm: '-42m', full: '-42m', schoenflies: 'D₂d', system: 'tetragonal', order: 8, laue: '4/mmm', gens: [RI(4, Z), R(2, X)], expected: { ri4: 1, r2: 2, m: 2 } }),
  def({ id: '4/mmm', hm: '4/mmm', full: '4/m 2/m 2/m', schoenflies: 'D₄ₕ', system: 'tetragonal', order: 16, laue: '4/mmm', gens: [R(4, Z), M(Z), M(X)], expected: { r4: 1, r2: 4, m: 5, inv: true } }),
  def({ id: '3', hm: '3', full: '3', schoenflies: 'C₃', system: 'trigonal', order: 3, laue: '-3', gens: [R(3, Z)], expected: { r3: 1 } }),
  def({ id: '-3', hm: '-3', full: '-3', schoenflies: 'C₃ᵢ', system: 'trigonal', order: 6, laue: '-3', gens: [RI(3, Z)], expected: { ri3: 1, inv: true } }),
  def({ id: '32', hm: '32', full: '32', schoenflies: 'D₃', system: 'trigonal', order: 6, laue: '-3m', gens: [R(3, Z), R(2, X)], expected: { r3: 1, r2: 3 } }),
  def({ id: '3m', hm: '3m', full: '3m', schoenflies: 'C₃ᵥ', system: 'trigonal', order: 6, laue: '-3m', gens: [R(3, Z), M(X)], expected: { r3: 1, m: 3 } }),
  def({ id: '-3m', hm: '-3m', full: '-3 2/m', schoenflies: 'D₃d', system: 'trigonal', order: 12, laue: '-3m', gens: [RI(3, Z), M(X)], expected: { ri3: 1, r2: 3, m: 3, inv: true } }),
  def({ id: '6', hm: '6', full: '6', schoenflies: 'C₆', system: 'hexagonal', order: 6, laue: '6/m', gens: [R(6, Z)], expected: { r6: 1 } }),
  def({ id: '-6', hm: '-6', full: '-6', schoenflies: 'C₃ₕ', system: 'hexagonal', order: 6, laue: '6/m', gens: [RI(6, Z)], expected: { ri6: 1, m: 1 } }),
  def({ id: '6/m', hm: '6/m', full: '6/m', schoenflies: 'C₆ₕ', system: 'hexagonal', order: 12, laue: '6/m', gens: [R(6, Z), M(Z)], expected: { r6: 1, m: 1, inv: true } }),
  def({ id: '622', hm: '622', full: '622', schoenflies: 'D₆', system: 'hexagonal', order: 12, laue: '6/mmm', gens: [R(6, Z), R(2, X)], expected: { r6: 1, r2: 6 } }),
  def({ id: '6mm', hm: '6mm', full: '6mm', schoenflies: 'C₆ᵥ', system: 'hexagonal', order: 12, laue: '6/mmm', gens: [R(6, Z), M(X)], expected: { r6: 1, m: 6 } }),
  def({ id: '-6m2', hm: '-6m2', full: '-6m2', schoenflies: 'D₃ₕ', system: 'hexagonal', order: 12, laue: '6/mmm', gens: [RI(6, Z), M(X)], expected: { ri6: 1, m: 4, r2: 3 } }),
  def({ id: '6/mmm', hm: '6/mmm', full: '6/m 2/m 2/m', schoenflies: 'D₆ₕ', system: 'hexagonal', order: 24, laue: '6/mmm', gens: [R(6, Z), M(Z), M(X)], expected: { r6: 1, r2: 6, m: 7, inv: true } }),
  def({ id: '23', hm: '23', full: '23', schoenflies: 'T', system: 'cubic', order: 12, laue: 'm-3', gens: [R(2, Z), R(2, X), R(3, D111)], expected: { r2: 3, r3: 4 } }),
  def({ id: 'm-3', hm: 'm-3', full: '2/m -3', schoenflies: 'Tₕ', system: 'cubic', order: 24, laue: 'm-3', gens: [M(X), M(Y), M(Z), R(3, D111)], expected: { r2: 3, ri3: 4, m: 3, inv: true } }),
  def({ id: '432', hm: '432', full: '432', schoenflies: 'O', system: 'cubic', order: 24, laue: 'm-3m', gens: [R(4, Z), R(2, D110), R(3, D111)], expected: { r4: 3, r3: 4, r2: 6 } }),
  def({ id: '-43m', hm: '-43m', full: '-43m', schoenflies: 'T_d', system: 'cubic', order: 24, laue: 'm-3m', gens: [RI(4, Z), M(D1m10), R(3, D111)], expected: { ri4: 3, r3: 4, m: 6 } }),
  def({ id: 'm-3m', hm: 'm-3m', full: '4/m -3 2/m', schoenflies: 'Oₕ', system: 'cubic', order: 48, laue: 'm-3m', gens: [R(4, Z), M(Z), M(X), R(3, D111)], expected: { r4: 3, ri3: 4, r2: 6, m: 9, inv: true } }),
];

export const SYSTEM_ORDER: CrystalSystem[] = [
  'triclinic',
  'monoclinic',
  'orthorhombic',
  'tetragonal',
  'trigonal',
  'hexagonal',
  'cubic',
];

export const FEATURED = ['422', '4/m', 'm', '2', '-42m'];

export function getGroup(id: string): PointGroupDef {
  const g = POINT_GROUPS.find((p) => p.id === id);
  if (!g) throw new Error(`Unknown point group ${id}`);
  return g;
}

export function basisFor(g: PointGroupDef): BasisKind {
  return g.system === 'hexagonal' || g.system === 'trigonal' ? 'hexagonal' : 'cartesian';
}

/** What each position of the Hermann–Mauguin symbol refers to, per crystal system. */
export const SYMBOL_POSITIONS: Record<CrystalSystem, string[]> = {
  triclinic: ['no special direction: the symbol describes the whole crystal'],
  monoclinic: ['the unique axis (here [001], perpendicular to the paper)'],
  orthorhombic: ['[100]', '[010]', '[001]'],
  tetragonal: ['[001], the 4-fold direction', '⟨100⟩: [100] and [010]', '⟨110⟩: [110] and [1-10]'],
  trigonal: ['[001], the 3-fold direction', '⟨100⟩: the three hexagonal a axes'],
  hexagonal: ['[001], the 6-fold direction', '⟨100⟩: the three a axes', '⟨1-10⟩: the directions between the a axes'],
  cubic: ['⟨100⟩: the cube edges', '⟨111⟩: the body diagonals', '⟨110⟩: the face diagonals'],
};

/* ------------------------------------------------------------------ */
/* Group closure, orbits, stabilisers                                  */
/* ------------------------------------------------------------------ */

const cache = new Map<string, Mat3[]>();

/** Close a set of generators into the full group (all products, including combinations). */
export function generate(gens: Mat3[]): Mat3[] {
  const out: Mat3[] = [I3];
  const keys = new Set([keyM(I3)]);
  let frontier: Mat3[] = [I3];
  while (frontier.length) {
    const next: Mat3[] = [];
    for (const a of frontier)
      for (const g of gens) {
        const p = cleanM(mul(g, a));
        const k = keyM(p);
        if (!keys.has(k)) {
          keys.add(k);
          out.push(p);
          next.push(p);
        }
      }
    frontier = next;
    if (out.length > 200) throw new Error('Group did not close (more than 200 elements)');
  }
  return out;
}

export function groupOps(g: PointGroupDef): Mat3[] {
  let ops = cache.get(g.id);
  if (!ops) {
    ops = generate(g.gens);
    cache.set(g.id, ops);
  }
  return ops;
}

/** Subgroup generated by the first k generators. */
export function prefixGroup(g: PointGroupDef, k: number): Mat3[] {
  return generate(g.gens.slice(0, k));
}

export const SAME_POINT_DEG = 1e-4;

export interface OrbitPoint {
  v: Vec3;
  /** Index into the group's operation list of one operation that produces this point. */
  op: number;
}

/** Distinct images of p under all operations (the equivalent positions). */
export function orbit(ops: Mat3[], p: Vec3): OrbitPoint[] {
  const out: OrbitPoint[] = [];
  const u = normalize(p);
  ops.forEach((W, i) => {
    const q = mv(W, u);
    if (!out.some((o) => eqV(o.v, q, 1e-7))) out.push({ v: q, op: i });
  });
  return out;
}

export function stabilizerSize(ops: Mat3[], p: Vec3): number {
  const u = normalize(p);
  return ops.filter((W) => eqV(mv(W, u), u, 1e-7)).length;
}

/** Smallest angle between distinct equivalent positions (how "general" a starting point is). */
export function minSeparation(ops: Mat3[], p: Vec3): number {
  const pts = orbit(ops, p).map((o) => o.v);
  let best = 180;
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) best = Math.min(best, angleDeg(pts[i], pts[j]));
  return best;
}

/** True if repeatedly applying generator k to all points from step k−1 reaches the full orbit
 *  (i.e. the set ⟨g_k⟩·H_{k−1} equals H_k). The walkthrough relies on this. */
export function chainStepIsProduct(g: PointGroupDef, k: number): boolean {
  const H = prefixGroup(g, k - 1);
  const Hk = prefixGroup(g, k);
  const cyc = generate([g.gens[k - 1]]);
  const keys = new Set<string>();
  for (const c of cyc) for (const h of H) keys.add(keyM(cleanM(mul(c, h))));
  return keys.size === Hk.length;
}
