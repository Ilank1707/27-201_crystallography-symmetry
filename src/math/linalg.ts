// Small 3D linear-algebra kit. Matrices are row-major and act on column vectors: v' = M v.

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export const EPS = 1e-9;

export const I3: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export function mul(A: Mat3, B: Mat3): Mat3 {
  const C: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
  return C;
}

export function mv(M: Mat3, v: Vec3): Vec3 {
  return [
    M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
    M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
    M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
  ];
}

export function transpose(M: Mat3): Mat3 {
  return [
    [M[0][0], M[1][0], M[2][0]],
    [M[0][1], M[1][1], M[2][1]],
    [M[0][2], M[1][2], M[2][2]],
  ];
}

export function det(M: Mat3): number {
  return (
    M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) -
    M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) +
    M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0])
  );
}

export function inverse(M: Mat3): Mat3 {
  const d = det(M);
  const c = (r1: number, c1: number, r2: number, c2: number) => M[r1][c1] * M[r2][c2] - M[r1][c2] * M[r2][c1];
  return [
    [c(1, 1, 2, 2) / d, -c(0, 1, 2, 2) / d, c(0, 1, 1, 2) / d],
    [-c(1, 0, 2, 2) / d, c(0, 0, 2, 2) / d, -c(0, 0, 1, 2) / d],
    [c(1, 0, 2, 1) / d, -c(0, 0, 2, 1) / d, c(0, 0, 1, 1) / d],
  ];
}

export const scaleM = (M: Mat3, s: number): Mat3 => M.map((r) => r.map((x) => x * s)) as Mat3;
export const trace = (M: Mat3) => M[0][0] + M[1][1] + M[2][2];

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const neg = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export function normalize(a: Vec3): Vec3 {
  const n = norm(a);
  return n < EPS ? [0, 0, 0] : [a[0] / n, a[1] / n, a[2] / n];
}

/** Angle between two directions, in degrees. */
export function angleDeg(a: Vec3, b: Vec3): number {
  const c = dot(normalize(a), normalize(b));
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

/** Floating-point cleanup: tiny values become 0 (never -0), near-integers become integers. */
export function clean(x: number, tol = 1e-9): number {
  if (Math.abs(x) < tol) return 0;
  const r = Math.round(x);
  return Math.abs(x - r) < tol ? r + 0 : x;
}
export const cleanM = (M: Mat3): Mat3 => M.map((r) => r.map((x) => clean(x))) as Mat3;
export const cleanV = (v: Vec3): Vec3 => v.map((x) => clean(x)) as Vec3;

export function eqM(A: Mat3, B: Mat3, tol = 1e-6): boolean {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (Math.abs(A[i][j] - B[i][j]) > tol) return false;
  return true;
}
export function eqV(a: Vec3, b: Vec3, tol = 1e-6): boolean {
  return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
}

/** Stable string key for a matrix (used to deduplicate group elements). */
export function keyM(M: Mat3): string {
  return M.flat()
    .map((x) => clean(Math.round(x * 1e6) / 1e6).toString())
    .join(',');
}

/** Active rotation of column vectors by `deg` about `axis`, right-hand rule (Rodrigues). */
export function rotation(axis: Vec3, deg: number): Mat3 {
  const [x, y, z] = normalize(axis);
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const C = 1 - c;
  return [
    [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
    [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
    [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
  ];
}

/** Reflection across the plane through the origin whose normal is `normal`. */
export function mirror(normal: Vec3): Mat3 {
  const n = normalize(normal);
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? 1 : 0) - 2 * n[i] * n[j])) as Mat3;
}

export const INVERSION: Mat3 = [
  [-1, 0, 0],
  [0, -1, 0],
  [0, 0, -1],
];

/** Rotoinversion n̄: rotate by `deg` about `axis`, then invert through the origin. */
export function rotoinversion(axis: Vec3, deg: number): Mat3 {
  return scaleM(rotation(axis, deg), -1);
}

export function isOrthogonal(M: Mat3, tol = 1e-6): boolean {
  return eqM(mul(transpose(M), M), I3, tol);
}
