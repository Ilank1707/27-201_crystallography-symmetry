// Derive symmetry elements (axes, mirror planes, inversion centre) from the group operations.
import { type Mat3, type Vec3, INVERSION, eqM, mv, mul, cleanM } from './linalg';
import { type BasisKind, canonicalDir, classify, dirKey, dirText, directionIndices, positiveFirst, describe } from './ops';

/** Stereogram symbol for an axis: '2','3','4','6','-3','-4','-6','2/m','4/m','6/m'. */
export type AxisSymbol = '2' | '3' | '4' | '6' | '-3' | '-4' | '-6' | '2/m' | '4/m' | '6/m';

export interface AxisElement {
  type: 'axis';
  dir: Vec3; // canonical (upper hemisphere end)
  key: string;
  maxRot: number;
  symbol: AxisSymbol;
  /** Proper rotation order used for counting (2, 3, 4, 6), or 0 for a rotoinversion axis. */
  fold: number;
  /** Rotoinversion order for 3̄ / 4̄ / 6̄ axes, else 0. */
  roto: number;
}
export interface MirrorElement {
  type: 'mirror';
  normal: Vec3;
  key: string;
}
export interface Elements {
  axes: AxisElement[];
  mirrors: MirrorElement[];
  inversion: boolean;
}

export function extractElements(ops: Mat3[]): Elements {
  const axisMap = new Map<string, { dir: Vec3; maxRot: number; roto: Set<number>; mirrorPerp: boolean }>();
  const mirrors = new Map<string, Vec3>();
  let inversion = false;
  const entry = (d: Vec3) => {
    const k = dirKey(d);
    if (!axisMap.has(k)) axisMap.set(k, { dir: canonicalDir(d), maxRot: 1, roto: new Set(), mirrorPerp: false });
    return axisMap.get(k)!;
  };
  for (const W of ops) {
    const info = classify(W);
    if (info.kind === 'rotation') {
      const e = entry(info.axis!);
      e.maxRot = Math.max(e.maxRot, info.n);
    } else if (info.kind === 'rotoinversion') {
      entry(info.axis!).roto.add(info.n);
    } else if (info.kind === 'mirror') {
      mirrors.set(dirKey(info.axis!), canonicalDir(info.axis!));
      entry(info.axis!).mirrorPerp = true;
    } else if (info.kind === 'inversion') inversion = true;
  }
  const axes: AxisElement[] = [];
  for (const [key, e] of axisMap) {
    let symbol: AxisSymbol | null = null;
    let fold = 0;
    let roto = 0;
    if (e.roto.has(4) && e.maxRot === 2) {
      symbol = '-4';
      roto = 4;
    } else if (e.maxRot === 3 && e.roto.has(6)) {
      symbol = '-6';
      roto = 6;
    } else if (e.maxRot === 3 && e.roto.has(3)) {
      symbol = '-3';
      roto = 3;
    } else if (e.maxRot >= 2) {
      fold = e.maxRot;
      symbol = (e.mirrorPerp && e.maxRot !== 3 ? `${e.maxRot}/m` : `${e.maxRot}`) as AxisSymbol;
    }
    if (symbol) axes.push({ type: 'axis', dir: e.dir, key, maxRot: e.maxRot, symbol, fold, roto });
  }
  axes.sort((a, b) => b.maxRot - a.maxRot || b.dir[2] - a.dir[2]);
  return {
    axes,
    mirrors: [...mirrors.entries()].map(([key, normal]) => ({ type: 'mirror' as const, normal, key })),
    inversion,
  };
}

export function hasInversion(ops: Mat3[]): boolean {
  return ops.some((W) => eqM(W, INVERSION));
}

/** Element counts in the same shape as the standard-table expectations. */
export function elementCounts(el: Elements) {
  const c = { r2: 0, r3: 0, r4: 0, r6: 0, ri3: 0, ri4: 0, ri6: 0, m: el.mirrors.length, inv: el.inversion };
  for (const a of el.axes) {
    if (a.fold === 2) c.r2++;
    if (a.fold === 3) c.r3++;
    if (a.fold === 4) c.r4++;
    if (a.fold === 6) c.r6++;
    if (a.roto === 3) c.ri3++;
    if (a.roto === 4) c.ri4++;
    if (a.roto === 6) c.ri6++;
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* Classes of equivalent elements and readable descriptions            */
/* ------------------------------------------------------------------ */

export interface ElementClass {
  id: string;
  kind: 'axis' | 'mirror' | 'inversion';
  symbol: string; // axis symbol, 'm' or '-1'
  members: (AxisElement | MirrorElement)[];
  /** Directions in crystal notation, e.g. ["[100]", "[010]"]. */
  dirs: string[];
  label: string;
  where: string;
}

const axisWord: Record<AxisSymbol, [string, string]> = {
  '2': ['2-fold rotation axis', '2-fold rotation axes'],
  '3': ['3-fold rotation axis', '3-fold rotation axes'],
  '4': ['4-fold rotation axis', '4-fold rotation axes'],
  '6': ['6-fold rotation axis', '6-fold rotation axes'],
  '-3': ['$-3$ rotoinversion axis', '$-3$ rotoinversion axes'],
  '-4': ['$-4$ rotoinversion axis', '$-4$ rotoinversion axes'],
  '-6': ['$-6$ rotoinversion axis', '$-6$ rotoinversion axes'],
  '2/m': ['$2/m$ axis (2-fold with a mirror ⊥ to it)', '$2/m$ axes (2-fold with a mirror ⊥ to each)'],
  '4/m': ['$4/m$ axis (4-fold with a mirror ⊥ to it)', '$4/m$ axes (4-fold with a mirror ⊥ to each)'],
  '6/m': ['$6/m$ axis (6-fold with a mirror ⊥ to it)', '$6/m$ axes (6-fold with a mirror ⊥ to each)'],
};

export function axisName(s: AxisSymbol, plural = false): string {
  return axisWord[s][plural ? 1 : 0];
}

function whereOf(d: Vec3, kind: 'axis' | 'mirror'): string {
  const inPlane = Math.abs(d[2]) < 1e-6;
  const vertical = Math.hypot(d[0], d[1]) < 1e-6;
  if (kind === 'axis') {
    if (vertical) return 'perpendicular to the paper, at the centre of the circle';
    if (inPlane) return 'in the plane of the paper, with symbols at both ends on the primitive';
    return 'inclined, emerging inside the circle';
  }
  if (vertical) return 'the plane of the paper itself: the primitive is drawn as a solid line';
  if (inPlane) return 'a vertical plane containing [001], seen as a straight line through the centre';
  return 'an inclined plane, seen as a curved great-circle arc';
}

export function elementClasses(ops: Mat3[], el: Elements, basis: BasisKind): ElementClass[] {
  const classes: ElementClass[] = [];
  const fmtDir = (d: Vec3, sensed: boolean) => {
    const idx = directionIndices(d, basis);
    return dirText(sensed ? idx : positiveFirst(idx));
  };
  const group = <T extends AxisElement | MirrorElement>(items: T[], dirOf: (t: T) => Vec3, same: (a: T, b: T) => boolean) => {
    const seen = new Set<string>();
    const out: T[][] = [];
    for (const it of items) {
      if (seen.has(it.key)) continue;
      const cls: T[] = [];
      for (const other of items) {
        if (seen.has(other.key) || !same(it, other)) continue;
        const d = dirOf(it);
        const hit = ops.some((W) => dirKey(mv(W, d)) === other.key);
        if (hit) {
          cls.push(other);
          seen.add(other.key);
        }
      }
      out.push(cls);
    }
    return out;
  };
  group(el.axes, (a) => a.dir, (a, b) => a.symbol === b.symbol).forEach((cls, i) => {
    const s = cls[0].symbol;
    const dirs = cls.map((a) => fmtDir(a.dir, false));
    classes.push({
      id: `axis-${i}`,
      kind: 'axis',
      symbol: s,
      members: cls,
      dirs,
      label: `${cls.length > 1 ? `${cls.length} ` : ''}${axisName(s, cls.length > 1)} along ${dirs.join(', ')}`,
      where: whereOf(cls[0].dir, 'axis'),
    });
  });
  group(el.mirrors, (m) => m.normal, () => true).forEach((cls, i) => {
    const dirs = cls.map((m) => fmtDir(m.normal, false));
    classes.push({
      id: `mirror-${i}`,
      kind: 'mirror',
      symbol: 'm',
      members: cls,
      dirs,
      label: `${cls.length > 1 ? `${cls.length} mirror planes` : 'Mirror plane'} ⊥ ${dirs.join(', ')}`,
      where: whereOf(cls[0].normal, 'mirror'),
    });
  });
  if (el.inversion)
    classes.push({
      id: 'inversion',
      kind: 'inversion',
      symbol: '-1',
      members: [],
      dirs: [],
      label: 'Inversion centre $-1$ at the origin',
      where: 'at the centre of the sphere, drawn as a small open circle at the centre',
    });
  return classes;
}

/** Explain an operation as a product of two generator powers, e.g. "4⁺ after 2[100]". */
export function productOfGenerators(W: Mat3, gens: Mat3[], basis: BasisKind): string | null {
  const powers: { M: Mat3; g: number }[] = [];
  gens.forEach((G, gi) => {
    let P = G;
    for (let k = 0; k < 6; k++) {
      if (!powers.some((q) => eqM(q.M, P))) powers.push({ M: P, g: gi });
      P = cleanM(mul(G, P));
    }
  });
  if (powers.some((q) => eqM(q.M, W))) return null;
  for (const a of powers)
    for (const b of powers) {
      if (a.g === b.g) continue;
      if (eqM(cleanM(mul(a.M, b.M)), W)) {
        const da = describe(a.M, basis);
        const db = describe(b.M, basis);
        return `${opShort(da.symbol, da.dir)} applied after ${opShort(db.symbol, db.dir)}`;
      }
    }
  return null;
}

export function opShort(symbol: string, dir: string): string {
  return `$${symbol}$${dir ? ` ${dir}` : ''}`;
}
