import { useRef, useState, type ReactNode } from 'react';
import type { Vec3 } from '../math/linalg';
import type { BasisKind } from '../math/ops';
import type { AxisElement, Elements } from '../math/elements';
import { type Proj, greatCirclePath, project, toSvg, fromSvg } from '../math/stereo';

export const VB = 640;
export const C = VB / 2;
export const RAD = 258;

export type Tone = 'ink' | 'accent' | 'ok' | 'bad' | 'ghost' | 'missing';

export interface StereoPoint {
  id: string;
  v: Vec3;
  label?: string;
  tone?: Tone;
  improper?: boolean;
  ring?: boolean;
}

export interface MovingPoint {
  proj: Proj;
  trail: Proj[];
}

const toneColor: Record<Tone, string> = {
  ink: 'var(--ink)',
  accent: 'var(--accent)',
  ok: 'var(--ok)',
  bad: 'var(--bad)',
  ghost: 'var(--muted)',
  missing: 'var(--accent)',
};

export const elKey = {
  axis: (a: AxisElement) => `a:${a.key}`,
  mirror: (key: string) => `m:${key}`,
  inversion: 'inv',
};

/* ---------- symmetry-element glyphs ---------- */

function poly(n: number, r: number, rot = -90) {
  return Array.from({ length: n }, (_, i) => {
    const a = ((rot + (360 * i) / n) * Math.PI) / 180;
    return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}
function lensPath(s: number) {
  const r = 1.25 * s;
  return `M 0 ${-s} A ${r} ${r} 0 0 1 0 ${s} A ${r} ${r} 0 0 1 0 ${-s} Z`;
}

export function AxisGlyph({ symbol, x, y, angle = 0, s = 13, color }: { symbol: string; x: number; y: number; angle?: number; s?: number; color: string }) {
  const surface = 'var(--surface)';
  let body: ReactNode = null;
  const dot = <circle r={s * 0.3} fill={surface} />;
  switch (symbol) {
    case '2':
    case '2/m':
      body = (
        <>
          <path d={lensPath(s)} fill={color} />
          {symbol === '2/m' && dot}
        </>
      );
      break;
    case '3':
      body = <polygon points={poly(3, s * 1.2)} fill={color} />;
      break;
    case '4':
    case '4/m':
      body = (
        <>
          <rect x={-s * 0.85} y={-s * 0.85} width={s * 1.7} height={s * 1.7} fill={color} />
          {symbol === '4/m' && dot}
        </>
      );
      break;
    case '6':
    case '6/m':
      body = (
        <>
          <polygon points={poly(6, s * 1.1, 0)} fill={color} />
          {symbol === '6/m' && dot}
        </>
      );
      break;
    case '-3':
      body = (
        <>
          <polygon points={poly(3, s * 1.25)} fill={color} />
          <circle r={s * 0.3} cy={s * 0.1} fill={surface} />
        </>
      );
      break;
    case '-4':
      body = (
        <>
          <rect x={-s * 0.9} y={-s * 0.9} width={s * 1.8} height={s * 1.8} fill={surface} stroke={color} strokeWidth={2.4} />
          <path d={lensPath(s * 0.6)} fill={color} />
        </>
      );
      break;
    case '-6':
      body = (
        <>
          <polygon points={poly(6, s * 1.2, 0)} fill={surface} stroke={color} strokeWidth={2.4} />
          <polygon points={poly(3, s * 0.62)} fill={color} />
        </>
      );
      break;
    default:
      break;
  }
  return <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(1)})`}>{body}</g>;
}

const isRoto = (s: string) => s.startsWith('-');

/** Put a point's label on the side facing away from the centre, where neighbours are least likely. */
function labelPos(x: number, y: number, extra = 0) {
  const dx = x - C;
  const dy = y - C;
  const r = Math.hypot(dx, dy);
  if (r < 30) return { x: x + 14, y: y - 12, textAnchor: 'start' as const };
  const ux = dx / r;
  const uy = dy / r;
  const lx = x + ux * (22 + extra);
  const ly = y + uy * (22 + extra) + 5;
  return { x: lx, y: ly, textAnchor: (ux > 0.35 ? 'start' : ux < -0.35 ? 'end' : 'middle') as 'start' | 'end' | 'middle' };
}

/* ---------- main component ---------- */

export interface StereogramProps {
  basis: BasisKind;
  points: StereoPoint[];
  elements: Elements | null;
  highlight?: Set<string>;
  dimOthers?: boolean;
  moving?: MovingPoint | null;
  showSigns?: boolean;
  showNumbers?: boolean;
  showCommas?: boolean;
  onPick?: (px: number, py: number) => void;
  /** Hemisphere of the hover preview while picking. */
  pickHemi?: 'upper' | 'lower' | 'erase' | 'comma';
  ariaLabel: string;
  children?: ReactNode;
}

export function Stereogram({
  basis,
  points,
  elements,
  highlight,
  dimOthers,
  moving,
  showSigns = true,
  showNumbers = true,
  showCommas = false,
  onPick,
  pickHemi = 'upper',
  ariaLabel,
  children,
}: StereogramProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);

  const local = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const inside = (p: { x: number; y: number }) => Math.hypot(p.x - C, p.y - C) <= RAD * 1.04;

  const hl = highlight ?? new Set<string>();
  const dim = (key: string) => (dimOthers && hl.size && !hl.has(key) ? 0.28 : 1);

  /* elements */
  const elementNodes: ReactNode[] = [];
  const horizontalMirror = elements?.mirrors.find((m) => Math.abs(Math.abs(m.normal[2]) - 1) < 1e-6);
  if (elements) {
    for (const m of elements.mirrors) {
      if (m === horizontalMirror) continue;
      const k = elKey.mirror(m.key);
      elementNodes.push(
        <path
          key={k}
          d={greatCirclePath(m.normal, RAD, C)}
          fill="none"
          stroke="var(--mirror)"
          strokeWidth={hl.has(k) ? 5 : 3}
          strokeLinecap="round"
          opacity={dim(k)}
        />,
      );
    }
    for (const a of elements.axes) {
      const k = elKey.axis(a);
      const color = isRoto(a.symbol) ? 'var(--roto)' : 'var(--axis)';
      const inPlane = Math.abs(a.dir[2]) < 1e-6;
      const ends: Vec3[] = inPlane ? [a.dir, [-a.dir[0], -a.dir[1], -a.dir[2]]] : [a.dir];
      const op = dim(k);
      if (inPlane) {
        const [x1, y1] = toSvg(project(ends[0]), RAD, C);
        const [x2, y2] = toSvg(project(ends[1]), RAD, C);
        elementNodes.push(
          <line key={`${k}-line`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={1.5} strokeDasharray="2 7" strokeLinecap="round" opacity={0.6 * op} />,
        );
      }
      ends.forEach((d, i) => {
        const [x, y] = toSvg(project(d), RAD, C);
        const atCentre = Math.hypot(x - C, y - C) < 1;
        const ang = atCentre ? 0 : (Math.atan2(y - C, x - C) * 180) / Math.PI - 90;
        elementNodes.push(
          <g key={`${k}-${i}`} opacity={op}>
            {hl.has(k) && <circle cx={x} cy={y} r={22} fill="none" stroke="var(--accent)" strokeWidth={3} />}
            <AxisGlyph symbol={a.symbol} x={x} y={y} angle={ang} color={color} />
          </g>,
        );
      });
    }
    const centreAxis = elements.axes.find((a) => Math.abs(a.dir[2] - 1) < 1e-6);
    const centreImpliesInv = centreAxis && ['2/m', '4/m', '6/m', '-3'].includes(centreAxis.symbol);
    if (elements.inversion && !centreImpliesInv) {
      elementNodes.push(
        <g key="inv" opacity={dim(elKey.inversion)}>
          {hl.has(elKey.inversion) && <circle cx={C} cy={C} r={18} fill="none" stroke="var(--accent)" strokeWidth={3} />}
          <circle cx={C} cy={C} r={7} fill="var(--surface)" stroke="var(--inv)" strokeWidth={3} />
        </g>,
      );
    }
  }

  /* points, merged where an upper and a lower point project to the same spot */
  type Cluster = { x: number; y: number; items: { p: StereoPoint; hemi: Proj['hemi'] }[] };
  const clusters: Cluster[] = [];
  for (const p of points) {
    const pr = project(p.v);
    const [x, y] = toSvg(pr, RAD, C);
    const near = clusters.find((c) => Math.hypot(c.x - x, c.y - y) < 0.6);
    if (near) near.items.push({ p, hemi: pr.hemi });
    else clusters.push({ x, y, items: [{ p, hemi: pr.hemi }] });
  }
  const PR = 9;
  const pointNodes = clusters.map((c, ci) => {
    const up = c.items.filter((i) => i.hemi !== 'lower');
    const lo = c.items.filter((i) => i.hemi === 'lower');
    const upTone = up[0]?.p.tone ?? 'ink';
    const loTone = lo[0]?.p.tone ?? 'ink';
    const ring = c.items.some((i) => i.p.ring);
    const ghost = c.items.every((i) => i.p.tone === 'ghost');
    const missing = c.items.every((i) => i.p.tone === 'missing');
    const both = up.length > 0 && lo.length > 0;
    const eq = up.some((i) => i.hemi === 'equator');
    const labels = c.items.map((i) => i.p.label).filter(Boolean).join(',');
    const sign = both || eq ? '±' : lo.length ? '−' : '+';
    const improper = c.items.some((i) => i.p.improper);
    const dash = missing ? '4 4' : undefined;
    return (
      <g key={`pt-${ci}`} opacity={ghost ? 0.45 : 1}>
        {ring && <circle cx={c.x} cy={c.y} r={PR + 9} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeDasharray="5 4" />}
        {lo.length > 0 && (
          <circle
            cx={c.x}
            cy={c.y}
            r={both ? PR + 4.5 : PR}
            fill={both ? 'none' : 'var(--surface)'}
            stroke={toneColor[loTone]}
            strokeWidth={2.4}
            strokeDasharray={dash}
          />
        )}
        {up.length > 0 && (
          <circle cx={c.x} cy={c.y} r={both ? PR - 2 : PR} fill={missing ? 'none' : toneColor[upTone]} stroke={missing ? toneColor[upTone] : 'none'} strokeWidth={2.4} strokeDasharray={dash} />
        )}
        {eq && <circle cx={c.x} cy={c.y} r={PR + 4.5} fill="none" stroke={toneColor[upTone]} strokeWidth={1.6} />}
        {showCommas && improper && (
          <text x={c.x + PR + 1} y={c.y + PR + 9} fontSize={24} fontWeight={700} fill={toneColor[lo.length ? loTone : upTone]} className="math">
            ,
          </text>
        )}
        {(showNumbers && labels) || showSigns ? (
          <text {...labelPos(c.x, c.y, showCommas && improper ? 16 : 0)} fontSize={15} fill="var(--muted)" fontWeight={600}>
            {showNumbers && labels}
            {showSigns && <tspan fill={toneColor[lo.length && !up.length ? loTone : upTone]}>{(showNumbers && labels ? ' ' : '') + sign}</tspan>}
          </text>
        ) : null}
      </g>
    );
  });

  /* moving point during an animation */
  let movingNode: ReactNode = null;
  if (moving) {
    const runs: { hemi: string; pts: [number, number][] }[] = [];
    for (const t of moving.trail) {
      const xy = toSvg(t, RAD, C);
      const h = t.hemi === 'lower' ? 'lower' : 'upper';
      const last = runs[runs.length - 1];
      if (last && last.hemi === h) last.pts.push(xy);
      else runs.push({ hemi: h, pts: last ? [last.pts[last.pts.length - 1], xy] : [xy] });
    }
    const [mx, my] = toSvg(moving.proj, RAD, C);
    const lower = moving.proj.hemi === 'lower';
    movingNode = (
      <g>
        {runs.map((r, i) => (
          <polyline
            key={i}
            points={r.pts.map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2.5}
            strokeDasharray={r.hemi === 'lower' ? '6 6' : undefined}
            opacity={0.85}
          />
        ))}
        <circle cx={mx} cy={my} r={PR + 1} fill={lower ? 'var(--surface)' : 'var(--accent)'} stroke="var(--accent)" strokeWidth={3} />
      </g>
    );
  }

  /* reference axes and labels */
  const refDirs: { d: Vec3; label: string; sub?: string }[] =
    basis === 'hexagonal'
      ? [
          { d: [1, 0, 0], label: 'a₁' },
          { d: [-0.5, Math.sqrt(3) / 2, 0], label: 'a₂' },
          { d: [-0.5, -Math.sqrt(3) / 2, 0], label: 'a₃' },
        ]
      : [
          { d: [1, 0, 0], label: 'x', sub: '[100]' },
          { d: [0, 1, 0], label: 'y', sub: '[010]' },
          { d: [-1, 0, 0], label: '−x' },
          { d: [0, -1, 0], label: '−y' },
        ];
  const refLines: [Vec3, Vec3][] =
    basis === 'hexagonal'
      ? refDirs.map((r) => [r.d, [-r.d[0], -r.d[1], 0]])
      : [
          [
            [1, 0, 0],
            [-1, 0, 0],
          ],
          [
            [0, 1, 0],
            [0, -1, 0],
          ],
        ];

  const hoverNode =
    onPick && hover && inside(hover) ? (
      pickHemi === 'erase' ? (
        <g opacity={0.6}>
          <circle cx={hover.x} cy={hover.y} r={16} fill="none" stroke="var(--bad)" strokeWidth={2} />
        </g>
      ) : pickHemi === 'comma' ? (
        <g opacity={0.55}>
          <circle cx={hover.x} cy={hover.y} r={16} fill="none" stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="3 4" />
          <text x={hover.x + PR + 1} y={hover.y + PR + 9} fontSize={24} fontWeight={700} fill="var(--ink)" className="math">
            ,
          </text>
        </g>
      ) : (
        <circle
          cx={hover.x}
          cy={hover.y}
          r={PR}
          fill={pickHemi === 'upper' ? 'var(--ink)' : 'var(--surface)'}
          stroke="var(--ink)"
          strokeWidth={2}
          opacity={0.35}
        />
      )
    ) : null;

  return (
    <svg
      ref={svgRef}
      viewBox={`-40 -40 ${VB + 80} ${VB + 80}`}
      role="img"
      aria-label={ariaLabel}
      className={`block h-full w-full select-none ${onPick ? 'touch-none-svg cursor-crosshair' : ''}`}
      onPointerDown={(e) => {
        if (!onPick) return;
        down.current = local(e);
      }}
      onPointerMove={(e) => {
        if (!onPick || e.pointerType === 'touch') return;
        setHover(local(e));
      }}
      onPointerLeave={() => setHover(null)}
      onPointerUp={(e) => {
        if (!onPick || !down.current) return;
        const p = local(e);
        const d = down.current;
        down.current = null;
        if (Math.hypot(p.x - d.x, p.y - d.y) > 12 || !inside(p)) return;
        const pr = fromSvg(p.x, p.y, RAD, C);
        const r = Math.hypot(pr.px, pr.py);
        const k = r > 0.995 ? 0.995 / r : 1;
        onPick(pr.px * k, pr.py * k);
      }}
    >
      <circle cx={C} cy={C} r={RAD} fill="var(--surface)" />
      {refLines.map(([a, b], i) => {
        const [x1, y1] = toSvg(project(a), RAD, C);
        const [x2, y2] = toSvg(project(b), RAD, C);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--line)" strokeWidth={1.5} />;
      })}
      {refDirs.map((r, i) => {
        const pr = project(r.d);
        const [x, y] = toSvg({ px: pr.px * 1.09, py: pr.py * 1.09 }, RAD, C);
        const dx = x - C;
        const anchor = dx > 20 ? 'start' : dx < -20 ? 'end' : 'middle';
        const dy = y - C > 20 ? 20 : y - C < -20 ? -6 : 7;
        return (
          <text key={i} x={x + (anchor === 'start' ? 10 : anchor === 'end' ? -10 : 0)} y={y + dy} textAnchor={anchor} fontSize={20} fill="var(--muted)" className="math" fontStyle="italic">
            {r.label}
            {r.sub && (
              <tspan fontSize={14} fontStyle="normal" dx={4}>
                {r.sub}
              </tspan>
            )}
          </text>
        );
      })}
      <circle
        cx={C}
        cy={C}
        r={RAD}
        fill="none"
        stroke={horizontalMirror ? 'var(--mirror)' : 'var(--ink)'}
        strokeWidth={horizontalMirror ? (hl.has(elKey.mirror(horizontalMirror.key)) ? 6.5 : 5) : 2}
        opacity={horizontalMirror ? dim(elKey.mirror(horizontalMirror.key)) : 1}
      />
      {elementNodes}
      {pointNodes}
      {movingNode}
      {hoverNode}
      {children}
    </svg>
  );
}
