import { useMemo, useState } from 'react';
import { type Vec3, det, eqV, mv, norm, normalize } from '../math/linalg';
import { describe } from '../math/ops';
import { basisFor, getGroup, groupOps, orbit, prefixGroup, stabilizerSize, minSeparation } from '../math/pointGroups';
import { elementClasses, extractElements } from '../math/elements';
import { unproject } from '../math/stereo';
import { classKeys, applyLabel, opElementKey, suggestedStart } from '../learn/steps';
import { Stereogram, type StereoPoint } from '../components/Stereogram';
import { Sphere3D } from '../components/Sphere3D';
import { OpCard, Triplet, activeElement, motionViews, useAnimator } from '../components/anim';
import { GroupPicker, Legend, Split, StereoFrame } from '../components/common';
import { Btn, Card, Chip, HM, Rich, Seg, Toggle } from '../components/ui';

export function ExploreMode({ groupId, onGroup }: { groupId: string; onGroup: (id: string) => void }) {
  const g = getGroup(groupId);
  const basis = basisFor(g);
  const ops = groupOps(g);
  const els = useMemo(() => extractElements(ops), [ops]);
  const classes = useMemo(() => elementClasses(ops, els, basis), [ops, els, basis]);
  const [hemi, setHemi] = useState<'upper' | 'lower'>('upper');
  const [start, setStart] = useState<Vec3>(() => suggestedStart((v) => stabilizerSize(ops, v) === 1 && minSeparation(ops, v) > 14));
  const [applied, setApplied] = useState<Set<number>>(new Set([0]));
  const [selOp, setSelOp] = useState<number | null>(null);
  const [selClass, setSelClass] = useState<string | null>(null);
  const [showEls, setShowEls] = useState(true);
  const [showSigns, setShowSigns] = useState(true);
  const [showCommas, setShowCommas] = useState(true);
  const animator = useAnimator();
  const mvViews = motionViews(animator.anim);

  const stab = stabilizerSize(ops, start);
  const distinct = orbit(ops, start).length;
  const points: StereoPoint[] = [];
  [...applied].sort((a, b) => a - b).forEach((i) => {
    const v = mv(ops[i], start);
    if (points.some((p) => eqV(p.v, v, 1e-7) && (p.label = `${p.label},${i + 1}`))) return;
    points.push({ id: `op${i}`, v, label: String(i + 1), tone: selOp === i ? 'accent' : 'ink', ring: i === 0, improper: det(ops[i]) < 0 });
  });

  const applyOp = (i: number) => {
    setSelOp(i);
    if (applied.has(i) || animator.busy) return;
    animator.run(ops[i], start, { onDone: () => setApplied((s) => new Set(s).add(i)) });
  };
  const generateAll = () => {
    animator.cancel();
    setApplied(new Set(ops.map((_, i) => i)));
  };

  const breakdown = g.gens.map((G, k) => ({ label: applyLabel(g, k), n: orbit(prefixGroup(g, k + 1), start).length, G }));

  const highlight = new Set<string>();
  if (selOp !== null) {
    const k = opElementKey(ops[selOp]);
    if (k) highlight.add(k);
  }
  if (selClass) {
    const c = classes.find((x) => x.id === selClass);
    c && classKeys(c).forEach((k) => highlight.add(k));
  }

  const left = (
    <StereoFrame
      footer={
        <div className="flex flex-col gap-2">
          <Legend />
          <div className="flex flex-wrap gap-x-4">
            <Toggle checked={showEls} onChange={setShowEls}>
              Symmetry elements
            </Toggle>
            <Toggle checked={showSigns} onChange={setShowSigns}>
              + / − labels
            </Toggle>
            <Toggle checked={showCommas} onChange={setShowCommas}>
              Handedness commas
            </Toggle>
          </div>
        </div>
      }
    >
      <Stereogram
        basis={basis}
        points={points}
        elements={showEls ? els : null}
        highlight={highlight}
        dimOthers={highlight.size > 0}
        moving={mvViews?.stereo ?? null}
        showSigns={showSigns}
        showCommas={showCommas}
        onPick={(px, py) => {
          animator.cancel();
          setStart(unproject(px, py, hemi === 'upper'));
        }}
        pickHemi={hemi}
        ariaLabel={`Stereogram of point group ${g.hm}. Tap to move the starting point.`}
      />
    </StereoFrame>
  );

  const movingP = mvViews?.now.p;
  const right = (
    <>
      <Card>
        <div className="flex flex-col gap-3">
          <GroupPicker
            value={groupId}
            onChange={(id) => {
              animator.cancel();
              setApplied(new Set([0]));
              setSelOp(null);
              setSelClass(null);
              onGroup(id);
            }}
          />
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[28px] font-semibold">
              <HM s={g.hm} />
            </span>
            <span className="text-muted">
              {g.full !== g.hm && (
                <>
                  full symbol <HM s={g.full} /> ·{' '}
                </>
              )}
              {g.schoenflies} · {g.system} · order {g.order} · Laue class <HM s={g.laue} />
            </span>
          </div>
          <p className="text-[15px]">
            Tap the circle to move the starting point (it becomes point 1). Apply operations one at a time from the list below, or generate them all.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Seg
              label="Hemisphere for the starting point"
              value={hemi}
              onChange={(h) => {
                setHemi(h);
                setStart([start[0], start[1], h === 'upper' ? Math.abs(start[2]) : -Math.abs(start[2])]);
              }}
              options={[
                { value: 'upper', label: '● Upper' },
                { value: 'lower', label: '○ Lower' },
              ]}
            />
            <Btn variant="primary" onClick={generateAll}>
              Generate all equivalent positions
            </Btn>
            <Btn
              variant="ghost"
              onClick={() => {
                animator.cancel();
                setApplied(new Set([0]));
                setSelOp(null);
              }}
            >
              Clear
            </Btn>
          </div>
          <div className="rounded-xl bg-soft px-3.5 py-3 text-[15px]">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={stab === 1 ? 'ok' : 'accent'}>{distinct} distinct positions</Chip>
              <span className="text-muted">
                = order {g.order} ÷ {stab} operation{stab > 1 ? 's' : ''} that leave{stab > 1 ? '' : 's'} point 1 fixed
              </span>
            </div>
            {stab > 1 && (
              <p className="mt-2 text-sm">
                Point 1 lies on a symmetry element (a <strong>special position</strong>), so several operations send it to the same place.
              </p>
            )}
            <ol className="mt-2.5 flex flex-col gap-1 text-sm">
              {breakdown.map((b, k) => (
                <li key={k} className="flex flex-wrap items-center gap-x-2">
                  <span className="text-muted">{k === 0 ? 'Apply' : 'Then add'}</span>
                  <Rich text={b.label} />
                  <span className="text-muted">→</span>
                  <strong className="tabular-nums">{b.n} positions</strong>
                  {k > 0 && <span className="text-muted">(×{b.n / breakdown[k - 1].n})</span>}
                </li>
              ))}
              {!breakdown.length && <li className="text-muted">Only the identity: 1 position.</li>}
            </ol>
          </div>
        </div>
      </Card>

      {selOp !== null && (
        <Card title={`Operation ${selOp + 1} applied to point 1`}>
          <OpCard W={ops[selOp]} src={start} basis={basis} srcLabel="Point 1" dstLabel={`Image`} />
        </Card>
      )}

      <Card title={`All ${ops.length} operations`} aside={<span className="text-xs text-muted">Tap one to apply it to point 1</span>}>
        <ul className="-mx-1 flex flex-col">
          {ops.map((W, i) => {
            const d = describe(W, basis);
            const on = selOp === i;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => applyOp(i)}
                  aria-pressed={on}
                  className={`grid w-full grid-cols-[2.2rem_3.2rem_minmax(0,1fr)] items-baseline gap-x-2 rounded-lg px-1.5 py-2 text-left ${on ? 'bg-soft' : 'hover:bg-soft/60'}`}
                >
                  <span className="text-sm tabular-nums text-muted">{i + 1}</span>
                  <span className="text-[19px] font-semibold">
                    <HM s={d.symbol} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px]">
                      <Rich text={d.title} />
                    </span>
                    <span className="math block text-[16px] text-muted">
                      → (<Triplet t={d.triplet} />){' '}
                      <span className={`font-sans text-xs font-semibold ${d.info.proper ? 'text-axis' : 'text-roto'}`}>{d.info.proper ? 'proper' : 'improper'}</span>
                      {applied.has(i) && <span className="ml-2 font-sans text-xs text-ok">shown</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Symmetry elements">
        <ul className="flex flex-col gap-1.5">
          {classes.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={selClass === c.id}
                onClick={() => setSelClass(selClass === c.id ? null : c.id)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-[15px] ${selClass === c.id ? 'border-accent bg-soft' : 'border-line hover:border-muted'}`}
              >
                <Rich text={c.label} />
                <span className="block text-sm text-muted">Drawn {c.where}.</span>
              </button>
            </li>
          ))}
          {!classes.length && <li className="text-muted">No symmetry elements besides the identity.</li>}
        </ul>
      </Card>

      <Card title="3D view" aside={<span className="text-xs text-muted">Drag to rotate</span>}>
        <Sphere3D
          points={points.map((p) => ({ v: p.v, tone: p.tone, label: p.label }))}
          elements={showEls ? els : null}
          active={selOp !== null ? activeElement(ops[selOp]) : null}
          moving={mvViews?.sphere ?? null}
          construct={movingP && norm(movingP) > 0.25 ? normalize(movingP) : selOp !== null ? mv(ops[selOp], start) : start}
        />
      </Card>
    </>
  );
  return <Split left={left} right={right} />;
}
