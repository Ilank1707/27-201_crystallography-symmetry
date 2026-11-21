import { useCallback, useEffect, useRef, useState } from 'react';
import { type Mat3, type Vec3, mv, normalize } from '../math/linalg';
import { type BasisKind, classify, crystalMatrix, describe } from '../math/ops';
import { type MotionSample, motion, project } from '../math/stereo';
import type { MovingPoint } from './Stereogram';
import { Chip, HM, Rich, fmt, fmtVec } from './ui';

export const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface AnimState {
  W: Mat3;
  v: Vec3;
  t: number;
}

export function durationFor(W: Mat3): number {
  const i = classify(W);
  if (i.kind === 'rotation') return 650 + (Math.abs(i.angle) / 180) * 900;
  if (i.kind === 'rotoinversion') return 2100;
  return 1300;
}

/** Drives one operation animation at a time. */
export function useAnimator() {
  const [anim, setAnim] = useState<AnimState | null>(null);
  const raf = useRef(0);
  const cancel = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setAnim(null);
  }, []);
  const run = useCallback((W: Mat3, v: Vec3, opts: { duration?: number; onDone?: () => void } = {}) => {
    cancelAnimationFrame(raf.current);
    const dur = reduceMotion() ? 1 : (opts.duration ?? durationFor(W));
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      setAnim({ W, v, t: e });
      if (t < 1) raf.current = requestAnimationFrame(step);
      else {
        setAnim(null);
        opts.onDone?.();
      }
    };
    raf.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return { anim, run, cancel, busy: anim !== null };
}

/** Samples of the motion so far, for the moving marker and its trail in both views. */
export function motionViews(a: AnimState | null): { stereo: MovingPoint; sphere: { p: Vec3; trail: Vec3[] }; now: MotionSample } | null {
  if (!a) return null;
  const N = 48;
  const samples: MotionSample[] = [];
  for (let i = 0; i <= N; i++) samples.push(motion(a.W, a.v, (a.t * i) / N));
  const now = samples[samples.length - 1];
  return {
    stereo: { proj: now.proj, trail: samples.map((s) => s.proj) },
    sphere: { p: now.p, trail: samples.map((s) => s.p) },
    now,
  };
}

/** Element of an operation in the shape the 3D view expects. */
export function activeElement(W: Mat3 | null) {
  if (!W) return null;
  const i = classify(W);
  if (i.kind === 'rotation' || i.kind === 'rotoinversion') return { axis: i.axis!, inversion: i.kind === 'rotoinversion' };
  if (i.kind === 'mirror') return { mirror: i.axis! };
  if (i.kind === 'inversion') return { inversion: true };
  return null;
}

/** Explains one application: rule, numbers, hemisphere and handedness. */
export function OpCard({ W, src, basis, srcLabel, dstLabel }: { W: Mat3; src: Vec3; basis: BasisKind; srcLabel?: string; dstLabel?: string }) {
  const d = describe(W, basis);
  const a = normalize(src);
  const b = mv(W, a);
  const ha = project(a).hemi;
  const hb = project(b).hemi;
  const hemiWord = (h: string) => (h === 'lower' ? 'lower ○' : h === 'upper' ? 'upper ●' : 'equator');
  const Wc = basis === 'hexagonal' ? crystalMatrix(W, basis) : W;
  return (
    <div className="rounded-xl border border-line bg-bg/60 p-3.5 text-[15px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[22px] font-semibold">
          <HM s={d.symbol} />
        </span>
        <span className="font-medium">
          <Rich text={d.title} />
        </span>
      </div>
      <div className="math mt-2 text-[21px] leading-snug">
        (<i>x</i>, <i>y</i>, <i>z</i>) → (<Triplet t={d.triplet} />)
        {basis === 'hexagonal' && <span className="ml-2 align-middle font-sans text-xs text-muted">hexagonal axes a₁, a₂, c</span>}
      </div>
      <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm tabular-nums text-muted">
        <span>{srcLabel ?? 'Before'}</span>
        <span>
          {fmtVec(a)} · {hemiWord(ha)}
        </span>
        <span>{dstLabel ?? 'After'}</span>
        <span className="font-semibold text-ink">
          {fmtVec(b)} · {hemiWord(hb)}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">Cartesian components of the unit direction; z &gt; 0 is the upper hemisphere.</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Chip tone={d.info.proper ? 'proper' : 'improper'}>{d.info.proper ? 'Proper · det +1' : 'Improper · det −1'}</Chip>
        <span className="text-sm text-muted">{d.handedness}</span>
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Matrix</summary>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <MatrixView M={Wc} />
          <span className="text-xs text-muted">{basis === 'hexagonal' ? 'in hexagonal crystal axes' : 'in crystal (= Cartesian) axes'}, acting on column vectors</span>
        </div>
      </details>
      {ha !== hb && <p className="mt-2 text-sm font-medium text-accent">z changed sign: {fmt(a[2])} → {fmt(b[2])}, so the point switched hemisphere.</p>}
    </div>
  );
}

/** Coordinate triplet with italic variables, e.g. "x, −y, −z". */
export function Triplet({ t }: { t: string }) {
  return (
    <>
      {t.split('').map((ch, i) =>
        /[xyz]/.test(ch) ? <i key={i}>{ch}</i> : ch === '+' || ch === '−' ? <span key={i}>{i > 0 && t[i - 1] !== ' ' ? ` ${ch} ` : ch}</span> : <span key={i}>{ch}</span>,
      )}
    </>
  );
}

export function MatrixView({ M }: { M: Mat3 }) {
  return (
    <span className="math relative inline-grid grid-cols-3 gap-x-3 px-3 py-1 text-[17px] tabular-nums before:absolute before:inset-y-0 before:left-0 before:w-2 before:border-y-[1.5px] before:border-l-[1.5px] before:border-ink after:absolute after:inset-y-0 after:right-0 after:w-2 after:border-y-[1.5px] after:border-r-[1.5px] after:border-ink">
      {M.flat().map((x, i) => (
        <span key={i} className="text-center">
          {fmtEntry(x)}
        </span>
      ))}
    </span>
  );
}

function fmtEntry(x: number): string {
  const c = Math.abs(x) < 1e-9 ? 0 : x;
  if (Math.abs(c - Math.round(c)) < 1e-9) return (c < 0 ? '−' : '') + Math.abs(Math.round(c));
  if (Math.abs(Math.abs(c) - 0.5) < 1e-9) return (c < 0 ? '−' : '') + '½';
  if (Math.abs(Math.abs(c) - Math.sqrt(3) / 2) < 1e-9) return (c < 0 ? '−' : '') + '√3/2';
  return fmt(c, 3);
}
