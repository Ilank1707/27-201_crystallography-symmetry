import { useMemo, useState } from 'react';
import { type Mat3, type Vec3, det, eqM, mv, norm, normalize } from '../math/linalg';
import { basisFor, getGroup, groupOps, minSeparation, stabilizerSize, FEATURED } from '../math/pointGroups';
import { elementClasses, extractElements, productOfGenerators } from '../math/elements';
import { project, unproject } from '../math/stereo';
import { type BasisKind, describe } from '../math/ops';
import {
  type LPoint,
  applyLabel,
  buildSteps,
  classKeys,
  derive,
  opElementKey,
  stepText,
  suggestedStart,
  visibleElements,
} from '../learn/steps';
import { Stereogram, type StereoPoint } from '../components/Stereogram';
import { Sphere3D } from '../components/Sphere3D';
import { OpCard, activeElement, motionViews, useAnimator } from '../components/anim';
import { GroupPicker, Legend, Split, StereoFrame } from '../components/common';
import { Btn, Card, Chip, HM, Paragraphs, Rich, Seg, Toggle } from '../components/ui';

export function LearnMode({ groupId, onGroup }: { groupId: string; onGroup: (id: string) => void }) {
  const g = getGroup(groupId);
  const basis = basisFor(g);
  const ops = groupOps(g);
  const steps = useMemo(() => buildSteps(g), [g]);
  const [idx, setIdx] = useState(0);
  const [clicks, setClicks] = useState(0);
  const [start, setStart] = useState<Vec3 | null>(null);
  const [hemi, setHemi] = useState<'upper' | 'lower'>('upper');
  const [msg, setMsg] = useState<string | null>(null);
  const [selClass, setSelClass] = useState<string | null>(null);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [last, setLast] = useState<{ W: Mat3; src: LPoint; dst: number } | null>(null);
  const [showCommas, setShowCommas] = useState(true);
  const [showSigns, setShowSigns] = useState(true);
  const animator = useAnimator();

  const step = steps[idx];
  const der = useMemo(() => derive(g, steps, start, idx, clicks), [g, steps, start, idx, clicks]);
  const text = stepText(step, { g, basis, start, points: der.points, target: der.target });
  const shown = useMemo(() => visibleElements(g, steps, idx), [g, steps, idx]);
  const allEls = useMemo(() => extractElements(ops), [ops]);
  const classes = useMemo(() => elementClasses(ops, allEls, basis), [ops, allEls, basis]);
  const G = step.kind === 'apply' || step.kind === 'element' ? g.gens[step.gen] : null;
  const completeIdx = steps.findIndex((s) => s.kind === 'complete');
  const mvViews = motionViews(animator.anim);

  const ok = (v: Vec3) => stabilizerSize(ops, v) === 1 && minSeparation(ops, v) > 14;

  /* ---------- actions ---------- */
  const go = (i: number, complete: boolean) => {
    animator.cancel();
    setIdx(i);
    setClicks(complete ? 999 : 0);
    setLast(null);
    setMsg(null);
    setConfirmReveal(false);
    setSelClass(null);
  };
  const reset = () => {
    go(0, false);
    setStart(null);
  };
  const place = (v: Vec3) => {
    const stab = stabilizerSize(ops, v);
    if (stab > 1) {
      setMsg(`That spot lies on a symmetry element of $${g.hm}$, so it would give only ${g.order / stab} positions instead of ${g.order}. Pick a spot away from the centre and the special lines.`);
      return;
    }
    setStart(v);
    const sep = minSeparation(ops, v);
    setMsg(
      sep < 8
        ? 'Placed, but close to a symmetry element: some equivalent points will crowd together. You can continue, or tap again to move it.'
        : 'Placed at a general position. Tap again to move it, or press Next.',
    );
  };
  const applyOne = () => {
    if (!G || !der.next || animator.busy) return;
    const nx = der.next;
    const dst = der.points.length + 1;
    animator.run(G, nx.src.v, {
      onDone: () => {
        setClicks((c) => c + 1);
        setLast({ W: G, src: nx.src, dst });
      },
    });
  };
  const applyAll = () => {
    if (!G || animator.busy) return;
    let c = clicks;
    const chain = () => {
      const d = derive(g, steps, start, idx, c);
      if (!d.next) return;
      const nx = d.next;
      const dst = d.points.length + 1;
      animator.run(G, nx.src.v, {
        duration: 700,
        onDone: () => {
          c += 1;
          setClicks(c);
          setLast({ W: G, src: nx.src, dst });
          chain();
        },
      });
    };
    chain();
  };
  const reveal = () => {
    if (!start) setStart(suggestedStart(ok));
    go(completeIdx, false);
  };

  const canNext =
    idx < steps.length - 1 && (step.kind === 'place' ? !!start : step.kind === 'apply' ? der.done && !animator.busy : true);

  /* ---------- what to draw ---------- */
  const newest = step.kind === 'apply' && clicks > 0 ? der.points.length : -1;
  const points: StereoPoint[] = der.points.map((p) => ({
    id: `p${p.label}`,
    v: p.v,
    label: String(p.label),
    tone: p.label === newest ? 'accent' : 'ink',
    ring: p.label === 1,
    improper: det(p.W) < 0,
  }));
  const highlight = new Set<string>();
  if (G) {
    const k = opElementKey(G);
    if (k) highlight.add(k);
  }
  if (step.kind === 'elements' && selClass) {
    const c = classes.find((x) => x.id === selClass);
    c && classKeys(c).forEach((k) => highlight.add(k));
  }
  const movingP = mvViews?.now.p;
  const construct = movingP && norm(movingP) > 0.25 ? normalize(movingP) : last ? mv(last.W, last.src.v) : (start ?? null);

  /* ---------- step-specific controls ---------- */
  let action: React.ReactNode = null;
  if (step.kind === 'place') {
    action = (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Seg
            label="Hemisphere of the starting point"
            value={hemi}
            onChange={(h) => {
              setHemi(h);
              if (start) setStart([start[0], start[1], h === 'upper' ? Math.abs(start[2]) : -Math.abs(start[2])]);
            }}
            options={[
              { value: 'upper', label: '● Upper hemisphere' },
              { value: 'lower', label: '○ Lower hemisphere' },
            ]}
          />
          <Btn onClick={() => place(suggestedStart(ok))}>Use a suggested point</Btn>
        </div>
        {start && (
          <p className="text-sm tabular-nums text-muted">
            Point 1: direction ({start.map((x) => x.toFixed(2).replace('-', '−')).join(', ')}), {project(start).hemi} hemisphere.
          </p>
        )}
      </div>
    );
  } else if (step.kind === 'apply') {
    const label = applyLabel(g, step.gen);
    action = (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Btn variant="primary" onClick={applyOne} disabled={der.done || animator.busy}>
            <span>
              Apply <Rich text={label} />
              {der.next && ` to point ${der.next.src.label}`}
            </span>
          </Btn>
          {step.part === 'rest' && (
            <Btn onClick={applyAll} disabled={der.done || animator.busy}>
              Apply to all remaining
            </Btn>
          )}
          {!der.done && (
            <Btn variant="ghost" onClick={() => go(idx, true)}>
              Do this step for me
            </Btn>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Chip tone={der.done ? 'ok' : 'plain'}>
            {der.points.length} of {der.target} points
          </Chip>
          {der.done && text.done && <span className="font-medium text-ink">{text.done}</span>}
        </div>
      </div>
    );
  } else if (step.kind === 'complete') {
    const up = der.points.filter((p) => project(p.v).hemi !== 'lower').length;
    action = (
      <div className="flex flex-wrap gap-2">
        <Chip tone={der.points.length === g.order ? 'ok' : 'bad'}>
          {der.points.length} positions = order {g.order}
        </Chip>
        <Chip>{up} upper ●</Chip>
        <Chip>{der.points.length - up} lower ○</Chip>
      </div>
    );
  } else if (step.kind === 'elements') {
    action = (
      <ul className="flex flex-col gap-2">
        {classes.map((c) => {
          const cand = ops.filter((W) => classKeys(c).includes(opElementKey(W) ?? ''));
          const fromGen = g.gens.some((Gm) => classKeys(c).includes(opElementKey(Gm) ?? ''));
          let origin = 'You applied this element directly.';
          if (!fromGen) {
            const prod = cand.map((W) => productOfGenerators(W, g.gens, basis)).find(Boolean);
            origin = prod ? `Appears automatically: ${prod}.` : 'Appears automatically from combining the generators.';
          }
          const on = selClass === c.id;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setSelClass(on ? null : c.id)}
                aria-pressed={on}
                className={`w-full rounded-xl border p-3 text-left transition-colors ${on ? 'border-accent bg-soft' : 'border-line hover:border-muted'}`}
              >
                <div className="font-semibold">
                  <Rich text={c.label} />
                </div>
                <div className="mt-0.5 text-sm text-muted">Drawn {c.where}.</div>
                <div className={`mt-1 text-sm ${fromGen ? 'text-muted' : 'font-medium text-accent'}`}>
                  <Rich text={origin} />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  const left = (
    <StereoFrame
      footer={
        <div className="flex flex-col gap-2">
          <Legend />
          <div className="flex flex-wrap gap-x-4">
            <Toggle checked={showSigns} onChange={setShowSigns}>
              Show + / − labels
            </Toggle>
            <Toggle checked={showCommas} onChange={setShowCommas}>
              Mark opposite handedness (commas)
            </Toggle>
          </div>
        </div>
      }
    >
      <Stereogram
        basis={basis}
        points={points}
        elements={shown}
        highlight={highlight}
        dimOthers={step.kind === 'elements' && !!selClass}
        moving={mvViews?.stereo ?? null}
        showSigns={showSigns}
        showCommas={showCommas}
        onPick={step.kind === 'place' ? (px, py) => place(unproject(px, py, hemi === 'upper')) : undefined}
        pickHemi={hemi}
        ariaLabel={`Stereographic projection for point group ${g.hm}, step ${idx + 1}`}
      />
    </StereoFrame>
  );

  const right = (
    <>
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <GroupPicker
            value={groupId}
            onChange={(id) => {
              onGroup(id);
            }}
          />
          <div className="text-right text-sm text-muted">
            {FEATURED.includes(groupId) ? 'Detailed walkthrough' : 'Walkthrough generated from the group’s generators'}
          </div>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="text-[13px] font-semibold uppercase tracking-[0.07em] text-muted">
            Step {idx + 1} of {steps.length}
          </span>
          <div className="flex flex-wrap justify-end gap-1" aria-label="Steps">
            {steps.map((_, i) => (
              <button
                key={i}
                type="button"
                disabled={i >= idx}
                onClick={() => go(i, true)}
                aria-label={`Go back to step ${i + 1}`}
                className={`h-2.5 w-2.5 rounded-full ${i === idx ? 'bg-accent' : i < idx ? 'bg-ink hover:opacity-70' : 'bg-line'}`}
              />
            ))}
          </div>
        </div>
        <h2 className="text-[22px] leading-snug font-semibold text-balance">
          <Rich text={text.title} />
        </h2>
        <Paragraphs text={text.body} className="mt-3 text-[15.5px] leading-relaxed" />
        {msg && (
          <p className="mt-3 rounded-lg bg-soft px-3 py-2 text-sm">
            <Rich text={msg} />
          </p>
        )}
        {action && <div className="mt-4">{action}</div>}

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Btn onClick={() => go(idx - 1, true)} disabled={idx === 0}>
            ← Previous step
          </Btn>
          <Btn variant="primary" onClick={() => go(idx + 1, false)} disabled={!canNext}>
            Next step →
          </Btn>
          <Btn variant="ghost" onClick={reset}>
            Reset
          </Btn>
          {idx < completeIdx &&
            (confirmReveal ? (
              <span className="flex flex-wrap items-center gap-2 text-sm">
                Reveal the finished diagram?
                <Btn variant="accent" onClick={reveal}>
                  Yes, show it
                </Btn>
                <Btn variant="ghost" onClick={() => setConfirmReveal(false)}>
                  Keep working
                </Btn>
              </span>
            ) : (
              <Btn variant="ghost" onClick={() => setConfirmReveal(true)} className="ml-auto">
                Show full answer
              </Btn>
            ))}
        </div>
      </Card>

      <Card title="3D view" aside={<span className="text-xs text-muted">Drag to rotate</span>}>
        <Sphere3D
          points={der.points.map((p) => ({ v: p.v, tone: p.label === newest ? 'accent' : 'ink', label: String(p.label) }))}
          elements={shown}
          active={activeElement(G)}
          moving={mvViews?.sphere ?? null}
          construct={construct}
        />
        <p className="mt-2 text-sm text-muted">
          The dashed line runs from the point on the sphere to the opposite pole. Where it crosses the equatorial plane (◆) is the point you see on the stereogram.
        </p>
      </Card>
      {last && step.kind === 'apply' && (
        <Card title={`Point ${last.src.label} → point ${last.dst}`}>
          <OpCard W={last.W} src={last.src.v} basis={basis} srcLabel={`Point ${last.src.label}`} dstLabel={`Point ${last.dst}`} />
          {(() => {
            const total = der.points.find((p) => p.label === last.dst)?.W;
            if (!total || eqM(total, last.W)) return null;
            return (
              <p className="mt-2 text-sm text-muted">
                Starting from point 1, point {last.dst} is reached by a single operation of <HM s={g.hm} />:{' '}
                <OpTitle W={total} basis={basis} />.
              </p>
            );
          })()}
        </Card>
      )}

    </>
  );

  return <Split left={left} right={right} />;
}

function OpTitle({ W, basis }: { W: Mat3; basis: BasisKind }) {
  return <Rich text={describe(W, basis).title.replace(/^./, (c) => c.toLowerCase())} />;
}
