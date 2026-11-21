// Stereographic projection onto the equatorial plane (the "primitive" circle has radius 1).
//
// Frame: x → bottom of the diagram, y → right, z → out of the paper (centre of the circle).
// Upper-hemisphere points (z > 0) are projected from the south pole: (x, y)/(1 + z).
// Lower-hemisphere points (z < 0) are projected from the north pole: (x, y)/(1 − z),
// which keeps them inside the primitive; they are drawn as open circles.
import {
  type Mat3,
  type Vec3,
  cross,
  dot,
  mv,
  norm,
  normalize,
  rotation,
  scale,
  sub,
} from './linalg';
import { classify } from './ops';

export const EQ_TOL = 1e-6;

export interface Proj {
  /** Component along x (down the page), within the unit primitive. */
  px: number;
  /** Component along y (right on the page). */
  py: number;
  hemi: 'upper' | 'lower' | 'equator';
}

export function project(v: Vec3): Proj {
  const n = normalize(v);
  if (n[2] > EQ_TOL) return { px: n[0] / (1 + n[2]), py: n[1] / (1 + n[2]), hemi: 'upper' };
  if (n[2] < -EQ_TOL) return { px: n[0] / (1 - n[2]), py: n[1] / (1 - n[2]), hemi: 'lower' };
  const r = Math.hypot(n[0], n[1]) || 1;
  return { px: n[0] / r, py: n[1] / r, hemi: 'equator' };
}

/** Inverse projection: a spot inside the primitive plus a hemisphere choice → unit vector. */
export function unproject(px: number, py: number, upper: boolean): Vec3 {
  let r2 = px * px + py * py;
  if (r2 > 1) {
    const r = Math.sqrt(r2);
    px /= r;
    py /= r;
    r2 = 1;
  }
  const z = (1 - r2) / (1 + r2);
  return [(2 * px) / (1 + r2), (2 * py) / (1 + r2), upper ? z : -z];
}

/** Map projected coordinates to SVG coordinates for a circle of radius R centred at (c, c). */
export const toSvg = (p: { px: number; py: number }, R: number, c: number): [number, number] => [
  c + R * p.py,
  c + R * p.px,
];
export const fromSvg = (sx: number, sy: number, R: number, c: number) => ({ px: (sy - c) / R, py: (sx - c) / R });

/** Orthonormal pair (a, b) spanning the plane ⊥ n, with a horizontal and b pointing upward. */
export function planeBasis(n: Vec3): [Vec3, Vec3] {
  const u = normalize(n);
  let a: Vec3;
  if (Math.hypot(u[0], u[1]) < 1e-9) a = [1, 0, 0];
  else a = normalize(cross(u, [0, 0, 1]));
  let b = normalize(cross(u, a));
  if (b[2] < 0) b = scale(b, -1);
  return [a, b];
}

/** SVG path of the upper-hemisphere half of the great circle ⊥ n (a mirror plane trace). */
export function greatCirclePath(n: Vec3, R: number, c: number, samples = 120): string {
  const u = normalize(n);
  if (Math.hypot(u[0], u[1]) < 1e-9) {
    return `M ${c - R} ${c} A ${R} ${R} 0 1 0 ${c + R} ${c} A ${R} ${R} 0 1 0 ${c - R} ${c} Z`;
  }
  const [a, b] = planeBasis(u);
  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = (Math.PI * i) / samples;
    const p: Vec3 = [a[0] * Math.cos(t) + b[0] * Math.sin(t), a[1] * Math.cos(t) + b[1] * Math.sin(t), a[2] * Math.cos(t) + b[2] * Math.sin(t)];
    const pr = p[2] < EQ_TOL ? { px: p[0], py: p[1] } : project(p);
    const [x, y] = toSvg(pr, R, c);
    pts.push(`${i ? 'L' : 'M'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

/* ------------------------------------------------------------------ */
/* Motion paths for animating an operation                             */
/* ------------------------------------------------------------------ */

export interface MotionSample {
  /** 3D position along the physical motion (may pass inside the sphere for reflections). */
  p: Vec3;
  /** Projected position for the stereogram, or null while undefined (passing the origin). */
  proj: Proj;
  phase: 'rotate' | 'reflect' | 'invert' | 'still';
}

/** Where the point v is when a fraction t ∈ [0, 1] of operation W has been carried out.
 *  Rotations move along small circles; reflections move straight through the mirror plane;
 *  inversion moves straight through the origin; rotoinversion = rotate, then invert. */
export function motion(W: Mat3, v: Vec3, t: number): MotionSample {
  const info = classify(W);
  const u = normalize(v);
  const tt = Math.max(0, Math.min(1, t));
  const invertPhase = (start: Vec3, s: number): MotionSample => {
    const p = scale(start, 1 - 2 * s);
    // The projected point travels straight through the centre of the stereogram.
    const a = project(start);
    const b = project(scale(start, -1));
    const proj: Proj = {
      px: a.px + (b.px - a.px) * s,
      py: a.py + (b.py - a.py) * s,
      hemi: s < 0.5 ? a.hemi : b.hemi,
    };
    return { p, proj, phase: 'invert' };
  };
  switch (info.kind) {
    case 'rotation': {
      const p = mv(rotation(info.axis!, info.angle * tt), u);
      return { p, proj: project(p), phase: 'rotate' };
    }
    case 'mirror': {
      const n = info.axis!;
      const p = sub(u, scale(n, 2 * tt * dot(u, n)));
      if (norm(p) < 1e-6) return { p, proj: project(tt < 0.5 ? u : scale(u, -1)), phase: 'reflect' };
      return { p, proj: project(p), phase: 'reflect' };
    }
    case 'inversion':
      return invertPhase(u, tt);
    case 'rotoinversion': {
      if (tt <= 0.5) {
        const p = mv(rotation(info.axis!, info.angle * tt * 2), u);
        return { p, proj: project(p), phase: 'rotate' };
      }
      const rotated = mv(rotation(info.axis!, info.angle), u);
      return invertPhase(rotated, (tt - 0.5) * 2);
    }
    default:
      return { p: u, proj: project(u), phase: 'still' };
  }
}

/** Outline of every direction within `deg` of `center`, drawn with the centre's hemisphere convention
 *  (the region where a click counts as that point). */
export function smallCirclePath(center: Vec3, deg: number, R: number, c: number, samples = 64): string {
  const u = normalize(center);
  const lower = u[2] < -EQ_TOL;
  const [a, b] = planeBasis(u);
  const t = (deg * Math.PI) / 180;
  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const f = (2 * Math.PI * i) / samples;
    const p: Vec3 = [0, 1, 2].map((k) => Math.cos(t) * u[k] + Math.sin(t) * (a[k] * Math.cos(f) + b[k] * Math.sin(f))) as Vec3;
    const d = lower ? 1 - p[2] : 1 + p[2];
    const [x, y] = toSvg({ px: p[0] / d, py: p[1] / d }, R, c);
    pts.push(`${i ? 'L' : 'M'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join(' ') + ' Z';
}
