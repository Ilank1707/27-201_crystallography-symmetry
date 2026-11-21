import { useRef, useState, type ReactNode } from 'react';
import { type Vec3, cross, dot, normalize, scale } from '../math/linalg';
import type { Elements } from '../math/elements';
import { planeBasis, project } from '../math/stereo';
import { AxisGlyph, type Tone } from './Stereogram';

export interface SpherePoint {
  v: Vec3;
  tone?: Tone;
  label?: string;
}

const toneColor: Record<Tone, string> = {
  ink: 'var(--ink)',
  accent: 'var(--accent)',
  ok: 'var(--ok)',
  bad: 'var(--bad)',
  ghost: 'var(--muted)',
  missing: 'var(--accent)',
};

const SZ = 360;
const CC = SZ / 2;
const S = 118;

interface Props {
  points: SpherePoint[];
  elements: Elements | null;
  /** The element of the operation being demonstrated. */
  active?: { axis?: Vec3; mirror?: Vec3; inversion?: boolean; symbol?: string } | null;
  moving?: { p: Vec3; trail: Vec3[] } | null;
  /** Show the projection line for this point (sphere point → opposite pole → equatorial plane). */
  construct?: Vec3 | null;
}

export function Sphere3D({ points, elements, active, moving, construct }: Props) {
  const [view, setView] = useState({ az: (18 * Math.PI) / 180, el: (24 * Math.PI) / 180 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { az, el } = view;
  const d: Vec3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
  const u: Vec3 = [-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)];
  const r = cross(u, d);
  const sc = (p: Vec3): [number, number] => [CC + S * dot(p, r), CC - S * dot(p, u)];
  const depth = (p: Vec3) => dot(p, d);

  const circleRuns = (n: Vec3, samples = 96) => {
    const [a, b] = planeBasis(n);
    const pts: { xy: [number, number]; front: boolean }[] = [];
    for (let i = 0; i <= samples; i++) {
      const t = (2 * Math.PI * i) / samples;
      const p: Vec3 = [a[0] * Math.cos(t) + b[0] * Math.sin(t), a[1] * Math.cos(t) + b[1] * Math.sin(t), a[2] * Math.cos(t) + b[2] * Math.sin(t)];
      pts.push({ xy: sc(p), front: depth(p) >= 0 });
    }
    const runs: { front: boolean; pts: [number, number][] }[] = [];
    for (const p of pts) {
      const last = runs[runs.length - 1];
      if (last && last.front === p.front) last.pts.push(p.xy);
      else runs.push({ front: p.front, pts: last ? [last.pts[last.pts.length - 1], p.xy] : [p.xy] });
    }
    return { runs, all: pts.map((p) => p.xy) };
  };

  const ring = (n: Vec3, color: string, fill: string, fillOpacity: number, width: number, key: string): ReactNode => {
    const { runs, all } = circleRuns(n);
    return (
      <g key={key}>
        <polygon points={all.map((p) => p.join(',')).join(' ')} fill={fill} opacity={fillOpacity} />
        {runs.map((rr, i) => (
          <polyline
            key={i}
            points={rr.pts.map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={rr.front ? width : width * 0.7}
            strokeDasharray={rr.front ? undefined : '4 5'}
            opacity={rr.front ? 1 : 0.55}
          />
        ))}
      </g>
    );
  };

  const nodes: ReactNode[] = [];
  // Equatorial plane = the projection plane.
  nodes.push(ring([0, 0, 1], 'var(--ink)', 'var(--soft)', 0.55, 1.6, 'equator'));

  // Symmetry elements (faint), plus the active one (bold).
  if (elements) {
    for (const m of elements.mirrors) {
      const isActive = active?.mirror && Math.abs(Math.abs(dot(normalize(active.mirror), m.normal)) - 1) < 1e-6;
      nodes.push(ring(m.normal, 'var(--mirror)', 'var(--mirror)', isActive ? 0.16 : 0.05, isActive ? 2.6 : 1.2, `m-${m.key}`));
    }
    for (const a of elements.axes) {
      const isActive = active?.axis && Math.abs(Math.abs(dot(normalize(active.axis), a.dir)) - 1) < 1e-6;
      const color = a.symbol.startsWith('-') ? 'var(--roto)' : 'var(--axis)';
      const [x1, y1] = sc(scale(a.dir, -1.32));
      const [x2, y2] = sc(scale(a.dir, 1.32));
      nodes.push(
        <g key={`a-${a.key}`} opacity={isActive ? 1 : 0.4}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={isActive ? 3 : 1.6} />
          <AxisGlyph symbol={a.symbol} x={x2} y={y2} s={isActive ? 9 : 7} color={color} />
        </g>,
      );
    }
  } else if (active?.mirror) {
    nodes.push(ring(normalize(active.mirror), 'var(--mirror)', 'var(--mirror)', 0.16, 2.6, 'active-m'));
  }
  if (active?.axis && !elements?.axes.some((a) => Math.abs(Math.abs(dot(normalize(active.axis!), a.dir)) - 1) < 1e-6)) {
    const n = normalize(active.axis);
    const [x1, y1] = sc(scale(n, -1.32));
    const [x2, y2] = sc(scale(n, 1.32));
    nodes.push(<line key="active-axis" x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--axis)" strokeWidth={3} />);
  }
  if (active?.inversion || elements?.inversion) {
    nodes.push(<circle key="inv" cx={CC} cy={CC} r={active?.inversion ? 6 : 4} fill="var(--surface)" stroke="var(--inv)" strokeWidth={2.5} />);
  }

  // Coordinate axes.
  (
    [
      [[1, 0, 0], 'x'],
      [[0, 1, 0], 'y'],
      [[0, 0, 1], 'z'],
    ] as [Vec3, string][]
  ).forEach(([v, name]) => {
    const [x, y] = sc(scale(v, 1.18));
    const [lx, ly] = sc(scale(v, 1.3));
    nodes.push(
      <g key={`ax-${name}`}>
        <line x1={CC} y1={CC} x2={x} y2={y} stroke="var(--muted)" strokeWidth={1.2} />
        <text x={lx} y={ly + 5} textAnchor="middle" fontSize={15} fontStyle="italic" fill="var(--muted)" className="math">
          {name}
        </text>
      </g>,
    );
  });

  // Projection construction.
  if (construct) {
    const v = normalize(construct);
    const pr = project(v);
    const pole: Vec3 = pr.hemi === 'lower' ? [0, 0, 1] : [0, 0, -1];
    const q: Vec3 = [pr.px, pr.py, 0];
    const [px, py] = sc(v);
    const [sx, sy] = sc(pole);
    const [qx, qy] = sc(q);
    nodes.push(
      <g key="construct">
        <line x1={px} y1={py} x2={sx} y2={sy} stroke="var(--accent)" strokeWidth={1.6} strokeDasharray="5 4" />
        <circle cx={sx} cy={sy} r={3.5} fill="var(--muted)" />
        <text x={sx + 7} y={sy + 4} fontSize={12} fill="var(--muted)">
          {pr.hemi === 'lower' ? 'N pole' : 'S pole'}
        </text>
        <rect x={qx - 5} y={qy - 5} width={10} height={10} transform={`rotate(45 ${qx} ${qy})`} fill="var(--accent)" />
      </g>,
    );
  }

  // Points, back to front.
  const sorted = [...points].sort((a, b) => depth(a.v) - depth(b.v));
  sorted.forEach((p, i) => {
    const v = normalize(p.v);
    const [x, y] = sc(v);
    const back = depth(v) < 0;
    const lower = v[2] < -1e-6;
    const color = toneColor[p.tone ?? 'ink'];
    nodes.push(
      <g key={`p-${i}`} opacity={back ? 0.35 : 1}>
        <circle cx={x} cy={y} r={6} fill={lower ? 'var(--surface)' : color} stroke={color} strokeWidth={2} />
        {p.label && (
          <text x={x + 8} y={y - 7} fontSize={12} fontWeight={600} fill="var(--muted)">
            {p.label}
          </text>
        )}
      </g>,
    );
  });

  if (moving) {
    const tr = moving.trail.map((t) => sc(t).join(',')).join(' ');
    const [mx, my] = sc(moving.p);
    nodes.push(
      <g key="moving">
        <polyline points={tr} fill="none" stroke="var(--accent)" strokeWidth={2.4} opacity={0.85} />
        <circle cx={mx} cy={my} r={7} fill={moving.p[2] < -1e-6 ? 'var(--surface)' : 'var(--accent)'} stroke="var(--accent)" strokeWidth={2.5} />
      </g>,
    );
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${SZ} ${SZ}`}
        className="touch-none-svg block w-full cursor-grab select-none active:cursor-grabbing"
        role="img"
        aria-label="3D sphere view. Drag to rotate."
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          const dy = e.clientY - drag.current.y;
          drag.current = { x: e.clientX, y: e.clientY };
          setView((v) => ({ az: v.az - dx * 0.01, el: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, v.el + dy * 0.01)) }));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <circle cx={CC} cy={CC} r={S} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.6} />
        {nodes}
      </svg>
      <div className="mt-1 flex flex-wrap gap-1.5">
        <button
          type="button"
          className="min-h-9 rounded-lg border border-line px-2.5 py-1 text-sm text-muted hover:text-ink"
          onClick={() => setView({ az: (18 * Math.PI) / 180, el: (24 * Math.PI) / 180 })}
        >
          Tilted view
        </button>
        <button
          type="button"
          className="min-h-9 rounded-lg border border-line px-2.5 py-1 text-sm text-muted hover:text-ink"
          onClick={() => setView({ az: 0, el: Math.PI / 2 })}
          title="Look straight down [001]: the same orientation as the stereogram"
        >
          Look down [001]
        </button>
        <button
          type="button"
          className="min-h-9 rounded-lg border border-line px-2.5 py-1 text-sm text-muted hover:text-ink"
          onClick={() => setView({ az: 0, el: 0 })}
          title="Look along [100]: the equator is edge-on"
        >
          Side view
        </button>
      </div>
    </div>
  );
}
