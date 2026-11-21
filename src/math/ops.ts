// Classify symmetry operations and describe them in crystallographic language.
import {
  type Mat3,
  type Vec3,
  I3,
  clean,
  det,
  eqM,
  inverse,
  mul,
  normalize,
  scaleM,
  trace,
  mv,
} from './linalg';

export type OpKind = 'identity' | 'rotation' | 'inversion' | 'mirror' | 'rotoinversion';

export interface OpInfo {
  kind: OpKind;
  /** det = +1: preserves handedness. */
  proper: boolean;
  /** n for an n-fold rotation or an n̄ rotoinversion (mirror = 2̄, inversion = 1̄). */
  n: number;
  /** +1 / −1 sense for n > 2 (ITA 4⁺ vs 4⁻); 0 when the sense is irrelevant. */
  sense: 1 | -1 | 0;
  /** Canonical axis (rotation / rotoinversion axis, or mirror normal). */
  axis: Vec3 | null;
  /** Signed rotation angle of the proper part about `axis`, in degrees. */
  angle: number;
}

/** Canonical sign for a direction: point into the upper hemisphere; on the equator prefer +x, then +y. */
export function canonicalDir(v: Vec3): Vec3 {
  const u = normalize(v);
  const t = 1e-7;
  if (u[2] > t) return u;
  if (u[2] < -t) return [-u[0], -u[1], -u[2]];
  if (u[0] > t) return [u[0], u[1], 0];
  if (u[0] < -t) return [-u[0], -u[1], 0];
  return [0, Math.abs(u[1]), 0];
}

export function dirKey(v: Vec3): string {
  return canonicalDir(v)
    .map((x) => clean(Math.round(x * 1e5) / 1e5))
    .join(',');
}

/** Axis and signed angle of a proper rotation matrix. */
function rotationAxisAngle(R: Mat3): { axis: Vec3 | null; angle: number } {
  const c = Math.max(-1, Math.min(1, (trace(R) - 1) / 2));
  const theta = (Math.acos(c) * 180) / Math.PI;
  if (theta < 1e-6) return { axis: null, angle: 0 };
  let axis: Vec3;
  if (Math.abs(theta - 180) < 1e-6) {
    // R = 2uuᵀ − I  →  uuᵀ = (R + I)/2; take the column with the largest diagonal.
    const B = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (R[i][j] + (i === j ? 1 : 0)) / 2));
    const k = [0, 1, 2].reduce((best, i) => (B[i][i] > B[best][best] ? i : best), 0);
    axis = normalize([B[0][k], B[1][k], B[2][k]]);
  } else {
    axis = normalize([R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]]);
  }
  const can = canonicalDir(axis);
  const sameSign = can[0] * axis[0] + can[1] * axis[1] + can[2] * axis[2] > 0;
  return { axis: can, angle: sameSign ? theta : -theta };
}

export function classify(W: Mat3): OpInfo {
  const d = det(W);
  const proper = d > 0;
  const R = proper ? W : scaleM(W, -1);
  const { axis, angle } = rotationAxisAngle(R);
  const fold = axis ? Math.round(360 / Math.abs(angle)) : 1;
  const sense: 1 | -1 | 0 = fold > 2 ? (angle > 0 ? 1 : -1) : 0;
  if (proper) {
    if (!axis) return { kind: 'identity', proper, n: 1, sense: 0, axis: null, angle: 0 };
    return { kind: 'rotation', proper, n: fold, sense, axis, angle };
  }
  if (!axis) return { kind: 'inversion', proper, n: 1, sense: 0, axis: null, angle: 0 };
  if (fold === 2) return { kind: 'mirror', proper, n: 2, sense: 0, axis, angle };
  // −R(360/n) is the rotoinversion n̄ (rotate, then invert).
  return { kind: 'rotoinversion', proper, n: fold, sense, axis, angle };
}

/* ------------------------------------------------------------------ */
/* Crystal bases. Cartesian frame: x → bottom of the stereogram,      */
/* y → right, z → out of the paper (centre).                          */
/* ------------------------------------------------------------------ */

const S3 = Math.sqrt(3) / 2;
/** Columns are a1, a2, c in Cartesian coordinates. */
export const HEX_BASIS: Mat3 = [
  [1, -0.5, 0],
  [0, S3, 0],
  [0, 0, 1],
];

export type BasisKind = 'cartesian' | 'hexagonal';

export function basisMatrix(kind: BasisKind): Mat3 {
  return kind === 'hexagonal' ? HEX_BASIS : I3;
}

/** Smallest integer indices [uvw] of a Cartesian direction in the given crystal basis. */
export function directionIndices(v: Vec3, kind: BasisKind): number[] {
  const c = mv(inverse(basisMatrix(kind)), v);
  const nz = c.filter((x) => Math.abs(x) > 1e-6).map(Math.abs);
  if (!nz.length) return [0, 0, 0];
  const base = Math.min(...nz);
  for (let m = 1; m <= 12; m++) {
    const s = c.map((x) => (x / base) * m);
    if (s.every((x) => Math.abs(x - Math.round(x)) < 1e-4)) {
      const ints = s.map((x) => clean(Math.round(x)));
      const g = ints.reduce((a, b) => gcd(a, Math.abs(b)), 0) || 1;
      return ints.map((x) => clean(x / g));
    }
  }
  return c.map((x) => Math.round(x * 100) / 100);
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Make the first nonzero index positive (for lines whose sense doesn't matter). */
export function positiveFirst(idx: number[]): number[] {
  const f = idx.find((x) => x !== 0) ?? 1;
  return f < 0 ? idx.map((x) => clean(-x)) : idx;
}

/** Text form of a direction, e.g. "[1-10]" (the UI renders '-' before a digit as an overbar). */
export function dirText(idx: number[], open = '[', close = ']'): string {
  if (idx.some((x) => !Number.isInteger(x))) return `${open}${idx.map((x) => (x < 0 ? '−' : '') + Math.abs(x).toFixed(2)).join(', ')}${close}`;
  const sep = idx.some((x) => Math.abs(x) > 9) ? ' ' : '';
  return open + idx.map((x) => (x < 0 ? `-${-x}` : `${x}`)).join(sep) + close;
}

/** Operation matrix expressed in crystal axes (integer entries for all 32 point groups). */
export function crystalMatrix(W: Mat3, kind: BasisKind): Mat3 {
  const A = basisMatrix(kind);
  const Wc = mul(inverse(A), mul(W, A));
  return Wc.map((r) => r.map((x) => clean(Math.round(x * 1e6) / 1e6))) as Mat3;
}

/** Coordinate triplet such as "x, −y, −z" (in crystal axes). */
export function triplet(W: Mat3, kind: BasisKind): string {
  const Wc = crystalMatrix(W, kind);
  const vars = ['x', 'y', 'z'];
  return Wc.map((row) => {
    let s = '';
    row.forEach((c, k) => {
      if (Math.abs(c) < 1e-9) return;
      const a = Math.abs(c);
      const coef = Math.abs(a - 1) < 1e-9 ? '' : `${clean(a)}`;
      if (!s) s = (c < 0 ? '−' : '') + coef + vars[k];
      else s += (c < 0 ? '−' : '+') + coef + vars[k];
    });
    return s || '0';
  }).join(', ');
}

export interface OpDescription {
  info: OpInfo;
  /** ITA-style symbol, e.g. "4+", "-4-", "2", "m", "-1" ('-' before a digit = overbar). */
  symbol: string;
  /** Direction of the axis / mirror normal, e.g. "[001]". */
  dir: string;
  /** Short title, e.g. "4⁺ rotation, +90° about [001]". */
  title: string;
  /** "x, y, z → −y, x, z" style mapping in crystal axes. */
  triplet: string;
  /** Plain-language effect on handedness. */
  handedness: string;
}

export function describe(W: Mat3, kind: BasisKind): OpDescription {
  const info = classify(W);
  const senseMark = info.sense > 0 ? '+' : info.sense < 0 ? '−' : '';
  let dirIdx = info.axis ? directionIndices(info.axis, kind) : [0, 0, 0];
  if (info.axis && info.sense === 0) dirIdx = positiveFirst(dirIdx);
  const dir = info.axis ? dirText(dirIdx) : '';
  let symbol = '1';
  let title = 'Identity: leave every point where it is';
  const ang = `${info.angle > 0 ? '+' : '−'}${Math.round(Math.abs(info.angle))}°`;
  switch (info.kind) {
    case 'rotation':
      symbol = `${info.n}${senseMark}`;
      title = info.n === 2 ? `2-fold rotation: 180° about ${dir}` : `$${symbol}$ rotation: ${ang} about ${dir}`;
      break;
    case 'inversion':
      symbol = '-1';
      title = 'Inversion $-1$ through the origin';
      break;
    case 'mirror':
      symbol = 'm';
      title = `Mirror reflection across the plane ⊥ ${dir}`;
      break;
    case 'rotoinversion':
      symbol = `-${info.n}${senseMark}`;
      title = `$${symbol}$ rotoinversion: rotate ${ang} about ${dir}, then invert`;
      break;
    default:
      break;
  }
  return {
    info,
    symbol,
    dir,
    title,
    triplet: triplet(W, kind),
    handedness: info.proper
      ? 'Preserves handedness (det = +1): a right hand stays a right hand.'
      : 'Reverses handedness (det = −1): a right hand becomes a left hand.',
  };
}

export const isIdentity = (W: Mat3) => eqM(W, I3);
