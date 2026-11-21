// Step-by-step construction of a stereogram from a point group's generators.
import { type Mat3, type Vec3, I3, cleanM, eqV, mul, mv, normalize } from '../math/linalg';
import { type BasisKind, classify, describe, dirKey } from '../math/ops';
import { type PointGroupDef, basisFor, groupOps, SYMBOL_POSITIONS } from '../math/pointGroups';
import { type ElementClass, type Elements, elementClasses, extractElements } from '../math/elements';
import { project } from '../math/stereo';

export type Step =
  | { kind: 'intro' }
  | { kind: 'place' }
  | { kind: 'element'; gen: number }
  | { kind: 'apply'; gen: number; part: 'all' | 'first' | 'rest' }
  | { kind: 'complete' }
  | { kind: 'elements' };

export function buildSteps(g: PointGroupDef): Step[] {
  const s: Step[] = [{ kind: 'intro' }, { kind: 'place' }];
  g.gens.forEach((_, k) => {
    s.push({ kind: 'element', gen: k });
    if (k === 0) s.push({ kind: 'apply', gen: 0, part: 'all' });
    else {
      s.push({ kind: 'apply', gen: k, part: 'first' });
      s.push({ kind: 'apply', gen: k, part: 'rest' });
    }
  });
  s.push({ kind: 'complete' }, { kind: 'elements' });
  return s;
}

export const stepKey = (s: Step) =>
  s.kind === 'element' ? `element${s.gen}` : s.kind === 'apply' ? `apply${s.gen}${s.part === 'all' ? '' : s.part}` : s.kind;

export interface LPoint {
  v: Vec3;
  label: number;
  /** Total operation taking point 1 to this point. */
  W: Mat3;
  src: number | null;
  gen: number | null;
}

export interface NextApp {
  src: LPoint;
  v: Vec3;
}

const has = (pts: LPoint[], v: Vec3) => pts.some((p) => eqV(p.v, v, 1e-7));

export function nextApplication(points: LPoint[], G: Mat3, part: 'all' | 'first' | 'rest'): NextApp | null {
  if (!points.length) return null;
  if (part === 'first') {
    const v = mv(G, points[0].v);
    return has(points, v) ? null : { src: points[0], v };
  }
  for (const p of points) {
    const v = mv(G, p.v);
    if (!has(points, v)) return { src: p, v };
  }
  return null;
}

function applyNext(points: LPoint[], G: Mat3, gen: number, part: 'all' | 'first' | 'rest'): LPoint[] | null {
  const n = nextApplication(points, G, part);
  if (!n) return null;
  return [...points, { v: n.v, label: points.length + 1, W: cleanM(mul(G, n.src.W)), src: n.src.label, gen }];
}

export interface Derived {
  points: LPoint[];
  next: NextApp | null;
  done: boolean;
  /** Number of points the current apply step should end with. */
  target: number;
}

/** Points shown at step `idx` after `clicks` applications in that step. Earlier steps are complete. */
export function derive(g: PointGroupDef, steps: Step[], start: Vec3 | null, idx: number, clicks: number): Derived {
  if (!start) return { points: [], next: null, done: false, target: 0 };
  let pts: LPoint[] = [{ v: normalize(start), label: 1, W: I3, src: null, gen: null }];
  const finish = (s: Extract<Step, { kind: 'apply' }>) => {
    let guard = 0;
    for (;;) {
      const n = applyNext(pts, g.gens[s.gen], s.gen, s.part);
      if (!n || guard++ > 100) break;
      pts = n;
      if (s.part === 'first') break;
    }
  };
  for (let j = 0; j < idx && j < steps.length; j++) {
    const s = steps[j];
    if (s.kind === 'apply') finish(s);
  }
  const cur = steps[idx];
  if (cur?.kind !== 'apply') return { points: pts, next: null, done: true, target: pts.length };
  const before = pts.length;
  for (let c = 0; c < clicks; c++) {
    if (cur.part === 'first' && pts.length > before) break;
    const n = applyNext(pts, g.gens[cur.gen], cur.gen, cur.part);
    if (!n) break;
    pts = n;
  }
  const firstDone = cur.part === 'first' && pts.length > before;
  const next = firstDone ? null : nextApplication(pts, g.gens[cur.gen], cur.part);
  const sub = cur.part === 'first' ? before + 1 : expectedAfter(g, steps, idx, start);
  return { points: pts, next, done: !next, target: sub };
}

function expectedAfter(g: PointGroupDef, steps: Step[], idx: number, start: Vec3): number {
  const cur = steps[idx];
  if (cur.kind !== 'apply') return 0;
  const H = groupOpsPrefix(g, cur.gen + 1);
  const u = normalize(start);
  const out: Vec3[] = [];
  for (const W of H) {
    const q = mv(W, u);
    if (!out.some((o) => eqV(o, q, 1e-7))) out.push(q);
  }
  return out.length;
}

const prefixCache = new Map<string, Mat3[]>();
function groupOpsPrefix(g: PointGroupDef, k: number): Mat3[] {
  const key = `${g.id}:${k}`;
  if (!prefixCache.has(key)) {
    const ops: Mat3[] = [I3];
    let grew = true;
    while (grew) {
      grew = false;
      for (const a of [...ops])
        for (const G of g.gens.slice(0, k)) {
          const p = cleanM(mul(G, a));
          if (!ops.some((o) => o.every((r, i) => r.every((x, j) => Math.abs(x - p[i][j]) < 1e-6)))) {
            ops.push(p);
            grew = true;
          }
        }
    }
    prefixCache.set(key, ops);
  }
  return prefixCache.get(key)!;
}

/* ------------------------------------------------------------------ */
/* Which symmetry elements are visible at each step                    */
/* ------------------------------------------------------------------ */

export function opElementKey(W: Mat3): string | null {
  const i = classify(W);
  if (i.kind === 'rotation' || i.kind === 'rotoinversion') return `a:${dirKey(i.axis!)}`;
  if (i.kind === 'mirror') return `m:${dirKey(i.axis!)}`;
  if (i.kind === 'inversion') return 'inv';
  return null;
}

export function classKeys(c: ElementClass): string[] {
  if (c.kind === 'inversion') return ['inv'];
  return c.members.map((m) => (m.type === 'axis' ? `a:${m.key}` : `m:${m.key}`));
}

export function classOfGenerator(classes: ElementClass[], W: Mat3): ElementClass | undefined {
  const k = opElementKey(W);
  return classes.find((c) => classKeys(c).includes(k ?? ''));
}

/** Subset of the group's elements that has been introduced by step `idx`. */
export function visibleElements(g: PointGroupDef, steps: Step[], idx: number): Elements {
  const ops = groupOps(g);
  const all = extractElements(ops);
  if (steps[idx]?.kind === 'elements') return all;
  const classes = elementClasses(ops, all, basisFor(g));
  const keys = new Set<string>();
  for (let j = 0; j <= idx; j++) {
    const s = steps[j];
    if (s?.kind === 'element') {
      const c = classOfGenerator(classes, g.gens[s.gen]);
      if (c) classKeys(c).forEach((k) => keys.add(k));
    }
  }
  return {
    axes: all.axes.filter((a) => keys.has(`a:${a.key}`)),
    mirrors: all.mirrors.filter((m) => keys.has(`m:${m.key}`)),
    inversion: all.inversion && keys.has('inv'),
  };
}

/* ------------------------------------------------------------------ */
/* Explanations                                                        */
/* ------------------------------------------------------------------ */

export interface StepText {
  title: string;
  body: string;
  /** Extra line shown once the step's action is finished. */
  done?: string;
}

interface Ctx {
  g: PointGroupDef;
  basis: BasisKind;
  start: Vec3 | null;
  points: LPoint[];
  target: number;
}

const f2 = (x: number) => (x < -0.005 ? '−' : '+') + Math.abs(x).toFixed(2);

function axisPlacement(axis: Vec3): 'centre' | 'plane' | 'inclined' {
  if (Math.abs(Math.abs(axis[2]) - 1) < 1e-6) return 'centre';
  if (Math.abs(axis[2]) < 1e-6) return 'plane';
  return 'inclined';
}

export function genName(g: PointGroupDef, k: number): string {
  const d = describe(g.gens[k], basisFor(g));
  const i = d.info;
  if (i.kind === 'rotation') return i.n === 2 ? `2-fold axis along ${d.dir}` : `${i.n}-fold axis along ${d.dir}`;
  if (i.kind === 'rotoinversion') return `$-${i.n}$ axis along ${d.dir}`;
  if (i.kind === 'mirror') return `mirror plane ⊥ ${d.dir}`;
  if (i.kind === 'inversion') return 'inversion centre';
  return 'identity';
}

export function applyLabel(g: PointGroupDef, k: number): string {
  const d = describe(g.gens[k], basisFor(g));
  const i = d.info;
  if (i.kind === 'rotation') return i.n === 2 ? `2 ${d.dir} (180°)` : `$${d.symbol}$ ${d.dir} (${i.angle > 0 ? '+' : '−'}${Math.round(Math.abs(i.angle))}°)`;
  if (i.kind === 'rotoinversion') return `$${d.symbol}$ ${d.dir}`;
  if (i.kind === 'mirror') return `m ⊥ ${d.dir}`;
  return '$-1$';
}

function elementText(g: PointGroupDef, k: number): StepText {
  const basis = basisFor(g);
  const d = describe(g.gens[k], basis);
  const i = d.info;
  const name = genName(g, k);
  const title = `The ${name}`;
  if (i.kind === 'rotation') {
    const place = axisPlacement(i.axis!);
    const turn = `A ${i.n}-fold rotation turns everything by 360°/${i.n} = ${360 / i.n}° about this axis.`;
    const glyph = { 2: 'a lens', 3: 'a filled triangle', 4: 'a filled square', 6: 'a filled hexagon' }[i.n] ?? 'a symbol';
    if (place === 'centre')
      return {
        title,
        body: `${turn} The axis points straight out of the paper, so it sits at the centre of the circle, drawn as ${glyph}.\n\nBecause the axis is perpendicular to the paper, a point just swings around the centre at a fixed distance. Its z coordinate never changes, so it stays in the same hemisphere.`,
      };
    if (place === 'plane')
      return {
        title,
        body: `${turn} This axis lies **in the plane of the paper**, so it is drawn as ${glyph} at both ends, where it pierces the primitive.\n\nRotating about an axis in the paper flips the sphere over like a coin. The coordinate along the axis is kept and the other two change sign, and one of those is z, so a point in the upper hemisphere lands in the lower one.`,
      };
    return {
      title,
      body: `${turn} This axis is inclined: it comes out of the upper hemisphere at the ${glyph.replace('a filled ', '')} symbol inside the circle.\n\nTurning about it moves a point on a small circle around that symbol. Along the way the point can cross the primitive, so some images change hemisphere.`,
    };
  }
  if (i.kind === 'mirror') {
    const n = i.axis!;
    if (Math.abs(Math.abs(n[2]) - 1) < 1e-6)
      return {
        title,
        body: `A mirror perpendicular to [001] is the equatorial plane itself: the plane of the paper. It is shown by drawing the primitive as a bold solid line.\n\nReflection keeps x and y and flips z: (x, y, z) → (x, y, −z). On the stereogram the point doesn't move. It only switches hemisphere, so a mirror pair is drawn as ⊙, a dot inside a circle.`,
      };
    if (Math.abs(n[2]) < 1e-6)
      return {
        title,
        body: `This mirror is a vertical plane containing [001]. Seen from above it is edge-on, so it appears as a straight line through the centre of the stereogram.\n\nReflection flips a point across that line. The plane contains z, so z is unchanged and the point stays in its hemisphere.`,
      };
    return {
      title,
      body: `This mirror plane is inclined, so its trace on the stereogram is a curved great-circle arc. Reflection carries a point to the other side of that arc; points on the far side of the plane can land in the other hemisphere.`,
    };
  }
  if (i.kind === 'rotoinversion') {
    const n = i.n;
    const extra =
      n === 4
        ? 'Applying $-4$ twice gives a plain 2-fold rotation, which is why its symbol is an open square with a lens inside.'
        : n === 3
          ? '$-3$ contains a 3-fold rotation and an inversion centre, so its symbol is a triangle with a small circle inside.'
          : '$-6$ is the same as a 3-fold axis with a mirror perpendicular to it (3/m), so the primitive is also a mirror. Its symbol is a hexagon with a triangle inside.';
    return {
      title,
      body: `$-${n}$ means: rotate by 360°/${n} = ${360 / n}° about the axis, **then** invert through the origin. Neither step on its own has to be a symmetry; only the combination is. Each application switches the hemisphere.\n\n${extra}`,
    };
  }
  return {
    title: 'The inversion centre',
    body: 'An inversion centre at the origin sends every direction to its opposite: (x, y, z) → (−x, −y, −z). On the stereogram a point jumps straight through the centre to the diametrically opposite spot and switches hemisphere: a filled dot becomes an open circle.',
  };
}

function motionText(W: Mat3, src: Vec3, dst: Vec3): string {
  const i = classify(W);
  const ps = project(src);
  const pd = project(dst);
  const hemi = (h: string) => (h === 'lower' ? 'lower hemisphere (open circle)' : 'upper hemisphere (filled dot)');
  const zLine = `z goes from ${f2(src[2])} to ${f2(dst[2])}, so the point ${ps.hemi === pd.hemi ? `stays in the ${hemi(pd.hemi)}` : `moves to the ${hemi(pd.hemi)}`}.`;
  let picture = '';
  if (i.kind === 'rotation') {
    const place = axisPlacement(i.axis!);
    picture =
      place === 'centre'
        ? `On the drawing it swings ${Math.round(Math.abs(i.angle))}° around the centre.`
        : place === 'plane'
          ? 'On the drawing it lands at the mirror-image spot across the axis line, but in the other hemisphere. It looks like a reflection, yet the hemisphere change shows it is a rotation.'
          : 'On the drawing it moves along a small circle around the axis symbol.';
  } else if (i.kind === 'mirror') {
    picture =
      Math.abs(Math.abs(i.axis![2]) - 1) < 1e-6
        ? 'On the drawing it stays on the same spot, so the two points are drawn together as ⊙.'
        : 'On the drawing it reflects across the mirror line.';
  } else if (i.kind === 'inversion') picture = 'On the drawing it jumps straight through the centre to the opposite side.';
  else if (i.kind === 'rotoinversion')
    picture = `On the drawing the net effect is a turn by ${Math.round(Math.abs(i.angle))}° + 180° about the centre and a change of hemisphere.`;
  return `${zLine} ${picture}`;
}

export function stepText(step: Step, ctx: Ctx): StepText {
  const { g } = ctx;
  const custom = CUSTOM[g.id]?.[stepKey(step)];
  const base = genericText(step, ctx);
  if (!custom) return base;
  const c = custom(ctx);
  return { title: c.title ?? base.title, body: c.body ?? base.body, done: c.done ?? base.done };
}

function genericText(step: Step, ctx: Ctx): StepText {
  const { g, basis, points } = ctx;
  const ops = groupOps(g);
  switch (step.kind) {
    case 'intro': {
      const pos = SYMBOL_POSITIONS[g.system];
      return {
        title: `Point group $${g.hm}$`,
        body:
          `$${g.hm}$ (Schoenflies ${g.schoenflies}) is a ${g.system} point group with ${g.order} symmetry operation${g.order > 1 ? 's' : ''}, so a general point has ${g.order} equivalent position${g.order > 1 ? 's' : ''}.\n\n` +
          `A stereogram is a map of directions. Put the crystal at the centre of a sphere: every direction pierces the sphere at one point, and that point is projected onto the equatorial plane, the big circle called the **primitive**.\n\n` +
          `- [001] (z) points straight at you, at the centre.\n- ${basis === 'hexagonal' ? 'a₁ = [100] points to the bottom; a₂ and a₃ are at 120°.' : '[100] (x) points to the bottom of the circle and [010] (y) to the right.'}\n- Upper hemisphere (z > 0): filled dot ●. Lower hemisphere (z < 0): open circle ○.\n\n` +
          `The symbol positions of a ${g.system} group refer to: ${pos.join('; ')}.`,
      };
    }
    case 'place':
      return {
        title: 'Place your starting point',
        body: 'Tap anywhere inside the circle to place point 1. Choose a **general position**: away from the centre, the primitive and the reference lines, so it doesn’t sit on a symmetry element. The switch below picks the upper (●) or lower (○) hemisphere.',
      };
    case 'element':
      return elementText(g, step.gen);
    case 'apply': {
      const W = g.gens[step.gen];
      const d = describe(W, basis);
      const label = applyLabel(g, step.gen);
      const rule = `The rule is (x, y, z) → (${d.triplet})${basis === 'hexagonal' ? ' in hexagonal axes' : ''}.`;
      if (step.part === 'all') {
        const order = classify(W).n;
        const proper = classify(W).proper;
        return {
          title: order === 2 || d.info.kind === 'inversion' ? `Apply ${label}` : `Apply ${label} again and again`,
          body: `Each press applies ${d.title.replace(/^./, (c) => c.toLowerCase())} to the next point. ${rule}\n\n${
            proper
              ? 'This is a proper operation: it keeps handedness.'
              : 'This is an improper operation: each image has the opposite handedness (marked with a comma).'
          } Keep pressing until the operation stops producing new points.`,
          done: `Done: ${points.length} point${points.length > 1 ? 's' : ''}. One more application would only land on a point you already have.`,
        };
      }
      if (step.part === 'first') {
        const p1 = points[0];
        const img = p1 ? mv(W, p1.v) : null;
        return {
          title: `Apply ${label} to point 1`,
          body: `${rule} Watch both views as point 1 moves.${p1 && img ? `\n\n${motionText(W, p1.v, img)}` : ''}`,
          done: 'This operation acts on every point, not just point 1. Next you’ll apply it to the others.',
        };
      }
      return {
        title: `Apply ${label} to the remaining points`,
        body: `Apply the same operation to each point you already have. Every new image is another equivalent position. When nothing new appears, you have all ${ctx.target} points generated so far.`,
        done: `Complete: ${points.length} points.`,
      };
    }
    case 'complete': {
      const up = points.filter((p) => project(p.v).hemi !== 'lower').length;
      const lo = points.length - up;
      const pairs = countPairs(points);
      return {
        title: `The completed stereogram: ${points.length} positions`,
        body:
          `A general position in $${g.hm}$ has ${g.order} equivalent positions, one for each of its ${g.order} symmetry operations, and you have ${points.length}. ${up} are in the upper hemisphere (●) and ${lo} in the lower (○).` +
          (pairs ? `\n\n${pairs} spot${pairs > 1 ? 's hold' : ' holds'} both a ● and a ○, drawn as ⊙: that happens when a mirror coincides with the plane of the paper.` : '') +
          `\n\n${ops.some((W) => classify(W).proper === false) ? 'The group contains improper operations, so half of the positions have the opposite handedness (commas).' : 'Every operation is a proper rotation, so all positions have the same handedness.'}`,
      };
    }
    case 'elements':
      return {
        title: `Every symmetry element in $${g.hm}$`,
        body: 'Tap an element to highlight it on the stereogram. Elements marked “appears automatically” were not among the operations you applied: combining the generators creates them.',
      };
  }
}

function countPairs(points: LPoint[]): number {
  let n = 0;
  const pr = points.map((p) => project(p.v));
  for (let i = 0; i < pr.length; i++)
    for (let j = i + 1; j < pr.length; j++)
      if (Math.hypot(pr[i].px - pr[j].px, pr[i].py - pr[j].py) < 1e-6 && pr[i].hemi !== pr[j].hemi) n++;
  return n;
}

/* ------------------------------------------------------------------ */
/* Hand-written walkthroughs for the five featured groups              */
/* ------------------------------------------------------------------ */

type Custom = Record<string, (ctx: Ctx) => Partial<StepText>>;

const CONVENTIONS =
  '- [001] (z) points straight at you, at the centre.\n- [100] (x) points to the bottom of the circle, [010] (y) to the right.\n- Upper hemisphere (z > 0): filled dot ●. Lower hemisphere (z < 0): open circle ○.';

const FOUR_FOLD_ELEMENT =
  'The first symbol position, 4, is a 4-fold rotation axis along [001]. [001] points straight out of the paper, so the axis sits at the centre of the stereogram and is drawn as a filled square ■.\n\nA 4-fold rotation turns everything by 360°/4 = 90° about that axis. Because the axis is perpendicular to the paper, a point simply swings around the centre at a fixed distance. Its z coordinate never changes, so it never leaves its hemisphere.';

const FOUR_FOLD_APPLY =
  'Press **Apply** to rotate by +90° about [001]. Each press acts on the newest point: 1 → 2 → 3 → 4. The rule is (x, y, z) → (−y, x, z).\n\nThe right-hand rule sets the direction: point your right thumb along [001] (towards you) and your fingers curl counterclockwise on the page.';

const MIRROR_Z_ELEMENT =
  'A mirror perpendicular to [001] is the equatorial plane itself: the plane of the paper. It is drawn by making the primitive a bold solid line.\n\nReflection keeps x and y and flips z: (x, y, z) → (x, y, −z). So on the stereogram the point does not move at all. It only switches hemisphere, and the pair is drawn as ⊙, a dot inside a circle.';

const CUSTOM: Record<string, Custom> = {
  '422': {
    intro: () => ({
      body: `$422$ (Schoenflies D₄) is a tetragonal point group with 8 operations. Read the symbol position by position:\n\n- **4** along [001]\n- **2** along ⟨100⟩: [100] and [010]\n- **2** along ⟨110⟩: [110] and [1-10]\n\nThere are no mirrors and no inversion centre. Every operation is a proper rotation, so all 8 positions have the same handedness.\n\nStereogram conventions:\n\n${CONVENTIONS}`,
    }),
    element0: () => ({ title: 'The 4-fold axis along [001]', body: FOUR_FOLD_ELEMENT }),
    apply0: () => ({
      title: 'Rotate by 90° three times',
      body: FOUR_FOLD_APPLY,
      done: 'You have 4 points, all in the same hemisphere as point 1. A fourth turn would bring point 4 back onto point 1, because 4 × 90° = 360°.',
    }),
    element1: () => ({
      title: 'The 2-fold axes lie in the plane of the paper',
      body: 'The second and third symbol positions are 2-fold axes, along ⟨100⟩ ([100] and [010]) and along ⟨110⟩ ([110] and [1-10]). Unlike the 4-fold axis, these lie **in** the plane of the paper. Each one is drawn as a lens at both ends, where it pierces the primitive.\n\nThat placement changes everything. Turning about the axis perpendicular to the paper only moves points around the centre. Turning 180° about an axis lying in the paper flips the sphere over like a coin, so a point in the upper hemisphere ends up in the lower one.\n\nYou only need one of these axes. We’ll use the one along [100]; the axes along [110] and [1-10] will appear on their own.',
    }),
    apply1first: () => ({
      title: 'Rotate point 1 by 180° about [100]',
      body: 'A 2-fold rotation about [100] keeps the coordinate along the axis and flips the other two: (x, y, z) → (x, −y, −z).\n\nBecause z changes sign, point 1 moves from the upper to the lower hemisphere. On the drawing x stays the same and y changes sign, so the image sits at the mirror-image spot across the vertical [100] line, drawn as an open circle. It looks like a reflection, but the hemisphere change gives it away: it is a rotation.',
    }),
    apply1rest: () => ({
      title: 'Build the other four points',
      body: 'The 2-fold axis acts on every point, not just point 1. Apply it to points 2, 3 and 4. Each one flips into the lower hemisphere.',
      done: 'Complete: 8 points, 4 filled and 4 open.',
    }),
    complete: ({ points }) => ({
      body: `$422$ has 8 operations, so a general point has 8 equivalent positions: you have ${points.length}. Four are filled (upper hemisphere) and four are open (lower).\n\nNo ● sits directly on top of a ○, because the group has no mirror in the plane of the paper. The open circles fall between the filled ones, each one rotated across an in-plane 2-fold axis.`,
    }),
  },
  '4/m': {
    intro: () => ({
      body: `$4/m$ (Schoenflies C₄ₕ) is a tetragonal point group with 8 operations: a 4-fold axis along [001] with a mirror plane perpendicular to it. “n/m” always means “a mirror ⊥ to the n-fold axis”.\n\nAn even-fold axis with a perpendicular mirror automatically creates an inversion centre, so $4/m$ is centrosymmetric.\n\nStereogram conventions:\n\n${CONVENTIONS}`,
    }),
    element0: () => ({ title: 'The 4-fold axis along [001]', body: FOUR_FOLD_ELEMENT }),
    apply0: () => ({
      title: 'Rotate by 90° three times',
      body: FOUR_FOLD_APPLY,
      done: 'Four points, all in the upper hemisphere. Next, the mirror doubles them.',
    }),
    element1: () => ({
      title: 'The mirror ⊥ [001]: the “/m”',
      body: MIRROR_Z_ELEMENT + '\n\nA reflection reverses handedness (det = −1): if point 1 is a right hand, its mirror image is a left hand.',
    }),
    apply1first: () => ({
      title: 'Reflect point 1 through the plane of the paper',
      body: '(x, y, z) → (x, y, −z). The image lies directly below point 1, so on the drawing it occupies the same spot as an open circle. Together they make ⊙.',
    }),
    apply1rest: () => ({
      title: 'Reflect the other three points',
      body: 'Apply the mirror to points 2, 3 and 4. Each gains a partner directly below it.',
      done: 'Complete: 8 points drawn as four ⊙ symbols.',
    }),
    complete: ({ points }) => ({
      body: `$4/m$ has 8 operations and you have ${points.length} positions, drawn as four ⊙ pairs. Four are upper (●) and four lower (○).\n\nThe inversion centre was never applied, but it is there: rotating 180° about [001] and then reflecting in the paper sends (x, y, z) → (−x, −y, −z). Check it on your drawing: every ● has a ○ diametrically opposite it.`,
    }),
  },
  m: {
    intro: () => ({
      body: `$m$ (Schoenflies Cₛ) is a monoclinic point group with just 2 operations: the identity and one mirror reflection.\n\nHere the mirror is perpendicular to [001], so it is the plane of the paper (unique axis along [001]). If the unique axis were [010] instead, the mirror would be a vertical line through the centre of the drawing.\n\nStereogram conventions:\n\n${CONVENTIONS}`,
    }),
    element0: () => ({ title: 'The mirror plane ⊥ [001]', body: MIRROR_Z_ELEMENT }),
    apply0: () => ({
      title: 'Reflect point 1',
      body: '(x, y, z) → (x, y, −z). The image lies directly below point 1: same spot on the drawing, other hemisphere.\n\nA reflection is an improper operation (det = −1). It reverses handedness, so point 2 is the mirror image of point 1, like a left hand and a right hand.',
      done: 'Done: 2 points drawn together as ⊙. Reflecting again only returns to point 1.',
    }),
    complete: () => ({
      body: 'The group has 2 operations and the general position has 2 equivalent points: one ● and one ○ at the same spot, drawn as ⊙.',
    }),
  },
  '2': {
    intro: () => ({
      body: `$2$ (Schoenflies C₂) is a monoclinic point group with 2 operations: the identity and a 180° rotation. Here the 2-fold axis is along [001] (unique axis c).\n\nStereogram conventions:\n\n${CONVENTIONS}`,
    }),
    element0: () => ({
      title: 'The 2-fold axis along [001]',
      body: 'A 2-fold rotation turns everything by 360°/2 = 180°. The axis points straight out of the paper, so its lens-shaped symbol sits at the centre of the circle.\n\nRotating about an axis perpendicular to the paper never changes z, so the point stays in its hemisphere.',
    }),
    apply0: () => ({
      title: 'Rotate point 1 by 180°',
      body: '(x, y, z) → (−x, −y, z). The point swings halfway around the centre to the opposite side and stays in the upper hemisphere.\n\nCompare this with inversion, (x, y, z) → (−x, −y, −z): it lands on the same spot of the drawing but in the other hemisphere. The filled-vs-open symbol is the only thing that tells them apart.',
      done: 'Done: 2 points, both filled. Another 180° turn returns to point 1.',
    }),
    complete: () => ({
      body: 'The group has 2 operations and you have 2 equivalent positions, both in the same hemisphere, on opposite sides of the centre. A rotation is proper, so both have the same handedness.',
    }),
  },
  '-42m': {
    intro: () => ({
      body: `$-42m$ (Schoenflies D₂d) is a tetragonal point group with 8 operations. Read the symbol position by position:\n\n- **$-4$** along [001]: a rotoinversion axis, not a 4-fold rotation axis\n- **2** along ⟨100⟩: [100] and [010]\n- **m** ⊥ ⟨110⟩: mirror planes perpendicular to [110] and [1-10]\n\nStereogram conventions:\n\n${CONVENTIONS}`,
    }),
    element0: () => ({
      title: 'The $-4$ axis along [001]',
      body: '$-4$ means: rotate by 90° about [001], **then** invert through the origin. Neither step alone is a symmetry of this crystal; only the combination is. The rule is (x, y, z) → (y, −x, −z).\n\nApplying $-4$ twice gives an ordinary 2-fold rotation about [001], so the symbol is an open square with a lens inside.',
    }),
    apply0: () => ({
      title: 'Apply $-4$ three times',
      body: 'Each press applies $-4$ to the newest point. Because every application ends with an inversion, the points alternate hemispheres: 2 is open, 3 is filled, 4 is open.\n\nPoint 3 is $-4$ applied twice, which is a plain 180° rotation about [001], so it is back in the upper hemisphere, directly opposite point 1.',
      done: 'Four points, alternating ● ○ ● ○ around the centre. Every second one has the opposite handedness.',
    }),
    element1: () => ({
      title: 'The 2-fold axes along [100] and [010]',
      body: 'The second symbol position is a 2-fold rotation axis along ⟨100⟩. These axes lie in the plane of the paper, drawn as lenses at both ends of the [100] and [010] lines.\n\nA 180° turn about an axis in the paper flips the sphere over: (x, y, z) → (x, −y, −z) for the axis along [100]. The point changes hemisphere.',
    }),
    apply1first: () => ({
      title: 'Rotate point 1 by 180° about [100]',
      body: '(x, y, z) → (x, −y, −z). Point 1 lands at the mirror-image spot across the [100] line, in the lower hemisphere.',
    }),
    apply1rest: () => ({
      title: 'Build the other three points',
      body: 'Apply the same 2-fold rotation to points 2, 3 and 4.',
      done: 'Complete: 8 points.',
    }),
    complete: ({ points }) => ({
      body: `$-42m$ has 8 operations, and you have ${points.length} positions: four ● and four ○.\n\nThe mirrors in the third symbol position were never applied, yet they are present: $-4$ after the 2-fold about [100] is a reflection across the plane ⊥ [110]. Look for pairs of points that are mirror images across the diagonal lines and stay in the same hemisphere.`,
    }),
  },
};

export function suggestedStart(ok: (v: Vec3) => boolean): Vec3 {
  const tries: [number, number][] = [
    [0.38, 0.47],
    [0.3, 0.55],
    [0.45, 0.2],
    [0.52, 0.33],
    [0.25, 0.6],
    [0.6, 0.15],
  ];
  for (const [px, py] of tries) {
    const r2 = px * px + py * py;
    const v: Vec3 = [(2 * px) / (1 + r2), (2 * py) / (1 + r2), (1 - r2) / (1 + r2)];
    if (ok(v)) return v;
  }
  return normalize([0.62, 0.27, 0.74]);
}
