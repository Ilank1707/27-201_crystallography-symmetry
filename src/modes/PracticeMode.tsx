import { useMemo, useState } from 'react';
import { type Vec3, det } from '../math/linalg';
import { basisFor, getGroup, groupOps } from '../math/pointGroups';
import { extractElements } from '../math/elements';
import { project, smallCirclePath, unproject } from '../math/stereo';
import { describe } from '../math/ops';
import { type CommaCheck, type Level, LEVELS, type PointGrade, checkCommas, checklist, gradePoints, hemiWord, newProblem } from '../practice/grade';
import { C, RAD, Stereogram, type StereoPoint } from '../components/Stereogram';
import { Legend, Split, StereoFrame } from '../components/common';
import { Btn, Card, Chip, HM, Rich, Seg, Toggle } from '../components/ui';

type Tool = 'upper' | 'lower' | 'comma' | 'erase';
type UserPt = { id: number; v: Vec3; comma: boolean };

const COMMA_KEY = 'cst-comma-mode';
const loadCommaMode = () => {
  try {
    return localStorage.getItem(COMMA_KEY) === '1';
  } catch {
    return false;
  }
};

const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());

export function PracticeMode() {
  const [level, setLevel] = useState<Level>('beginner');
  const [problem, setProblem] = useState(() => newProblem('beginner'));
  const [pts, setPts] = useState<UserPt[]>([]);
  const [nextId, setNextId] = useState(1);
  const [tool, setTool] = useState<Tool>('upper');
  const [commaMode, setCommaModeState] = useState(loadCommaMode);
  const [commaNew, setCommaNew] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<{
    points: PointGrade;
    commas: CommaCheck[] | null;
    elements: { missed: string[]; wrong: string[]; right: number } | null;
  } | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);

  const L = LEVELS[level];
  const g = getGroup(problem.groupId);
  const basis = basisFor(g);
  const ops = groupOps(g);
  const els = useMemo(() => extractElements(ops), [ops]);
  const items = useMemo(() => checklist(g), [g]);
  const hasImproper = ops.some((W) => det(W) < 0);

  const setCommaMode = (on: boolean) => {
    setCommaModeState(on);
    setResult(null);
    if (!on && tool === 'comma') setTool('upper');
    try {
      localStorage.setItem(COMMA_KEY, on ? '1' : '0');
    } catch {
      /* storage unavailable: the choice just won't be remembered */
    }
  };

  const fresh = (lv: Level, avoid?: string) => {
    setProblem(newProblem(lv, avoid));
    setPts([]);
    setTicked(new Set());
    setResult(null);
    setShowAnswer(false);
  };

  const onPick = (px: number, py: number) => {
    if (result) setResult(null);
    const near = (v: Vec3) => {
      const a = project(v);
      return Math.hypot(a.px - px, a.py - py) < 0.055;
    };
    if (tool === 'erase' || tool === 'comma') {
      const hit = [...pts].reverse().find((p) => near(p.v));
      if (!hit) return;
      if (tool === 'erase') setPts(pts.filter((p) => p !== hit));
      else setPts(pts.map((p) => (p === hit ? { ...p, comma: !p.comma } : p)));
      return;
    }
    const v = unproject(px, py, tool === 'upper');
    const same = pts.find((p) => near(p.v) && project(p.v).hemi === tool);
    if (same) {
      setPts(pts.filter((p) => p !== same));
      return;
    }
    setPts([...pts, { id: nextId, v, comma: commaMode && commaNew }]);
    setNextId(nextId + 1);
  };

  const submit = () => {
    const pg = gradePoints(g, problem.start, pts, L.tol);
    let elements = null;
    if (L.identify) {
      const missed = items.filter((i) => i.present && !ticked.has(i.label)).map((i) => i.label);
      const wrong = items.filter((i) => !i.present && ticked.has(i.label)).map((i) => i.label);
      elements = { missed, wrong, right: items.filter((i) => i.present && ticked.has(i.label)).length };
    }
    const commas = commaMode ? checkCommas(pg, pts.map((p) => p.comma)) : null;
    setResult({ points: pg, commas, elements });
  };

  /* grading status per user point, and letters for the ones the feedback talks about */
  const pr = result?.points;
  const commaWrong = result?.commas?.filter((c) => c.expected !== c.given) ?? [];
  const status = new Map<number, 'ok' | 'bad'>();
  const letter = new Map<number, string>();
  if (pr) {
    pr.matched.forEach((m) => status.set(m.user, 'ok'));
    commaWrong.forEach((c) => status.set(c.user, 'bad'));
    pr.wrongHemi.forEach((m) => status.set(m.user, 'bad'));
    pr.extra.forEach((m) => status.set(m.user, 'bad'));
    const flagged = [...new Set([...pr.wrongHemi.map((w) => w.user), ...commaWrong.map((c) => c.user), ...pr.extra.map((e) => e.user)])].sort((a, b) => a - b);
    flagged.forEach((u, i) => letter.set(u, String.fromCharCode(65 + (i % 26))));
  }
  const tag = (u: number) => (letter.has(u) ? <strong className="text-bad">Point {letter.get(u)}: </strong> : null);

  const drawn: StereoPoint[] = [
    { id: 'start', v: problem.start, label: '1', ring: true, tone: 'accent' },
    ...pts.map((p, i) => ({
      id: `u${p.id}`,
      v: p.v,
      label: letter.get(i),
      improper: p.comma,
      tone: (status.get(i) ?? 'ink') as StereoPoint['tone'],
    })),
  ];
  if (pr && showAnswer)
    pr.missing.forEach((ci) => drawn.push({ id: `miss${ci}`, v: pr.correct[ci].v, tone: 'missing', improper: det(pr.correct[ci].op) < 0 }));

  const total = g.order;
  const userCount = pts.length + 1;
  const allPointsRight = pr && pr.missing.length === 0 && pr.extra.length === 0 && pr.wrongHemi.length === 0;
  const allCommasRight = commaWrong.length === 0;
  const allElementsRight = !result?.elements || (result.elements.missed.length === 0 && result.elements.wrong.length === 0);
  const commaTotal = result?.commas?.length ?? 0;

  const left = (
    <StereoFrame
      footer={
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Seg
              label="Drawing tool"
              value={tool}
              onChange={setTool}
              options={[
                { value: 'upper', label: '● Upper (+)' },
                { value: 'lower', label: '○ Lower (−)' },
                ...(commaMode ? [{ value: 'comma' as Tool, label: 'Comma on/off', title: 'Tap a point to add or remove its comma' }] : []),
                { value: 'erase', label: 'Eraser' },
              ]}
            />
            <Btn variant="ghost" onClick={() => setPts(pts.slice(0, -1))} disabled={!pts.length}>
              Undo
            </Btn>
            <Btn
              variant="ghost"
              onClick={() => {
                setPts([]);
                setResult(null);
              }}
              disabled={!pts.length}
            >
              Clear
            </Btn>
          </div>
          <div className="flex flex-wrap items-center gap-x-5">
            <Toggle checked={commaMode} onChange={setCommaMode}>
              Comma convention (mark handedness)
            </Toggle>
            {commaMode && (
              <Toggle checked={commaNew} onChange={setCommaNew}>
                New points get a comma
              </Toggle>
            )}
          </div>
          <p className="text-sm text-muted">
            Tap to place a point; tap it again with the same tool to remove it.
            {commaMode && ' Use “Comma on/off” to add or remove a comma on a point you already placed.'} Works with a finger, mouse or Apple Pencil.
          </p>
          <Legend />
        </div>
      }
    >
      <Stereogram
        basis={basis}
        points={drawn}
        elements={L.showElements || showAnswer ? els : null}
        showNumbers
        showSigns={false}
        showCommas={commaMode}
        onPick={onPick}
        pickHemi={tool}
        ariaLabel={`Practice stereogram for point group ${g.hm}. Tap to place points.`}
      >
        {pr && showAnswer && (
          <g pointerEvents="none">
            <defs>
              <clipPath id="primitive-clip">
                <circle cx={C} cy={C} r={RAD} />
              </clipPath>
            </defs>
            {pr.correct.slice(1).map((c, i) => (
              <path
                key={i}
                d={smallCirclePath(c.v, L.tol, RAD, C)}
                fill="var(--accent)"
                fillOpacity={0.07}
                stroke="var(--accent)"
                strokeOpacity={0.55}
                strokeWidth={1.5}
                strokeDasharray="3 5"
                clipPath="url(#primitive-clip)"
              />
            ))}
          </g>
        )}
      </Stereogram>
    </StereoFrame>
  );

  const right = (
    <>
      <Card>
        <div className="flex flex-col gap-3">
          <Seg
            label="Difficulty"
            value={level}
            onChange={(lv) => {
              setLevel(lv);
              fresh(lv);
            }}
            options={(Object.keys(LEVELS) as Level[]).map((k) => ({ value: k, label: LEVELS[k].label }))}
          />
          <p className="text-sm text-muted">
            {L.blurb} A click counts if it is within {L.tol}° of the right direction.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[13px] font-semibold uppercase tracking-[0.07em] text-muted">Point group</span>
            <span className="text-[34px] leading-none font-semibold">
              <HM s={g.hm} />
            </span>
            <Btn onClick={() => fresh(level, g.id)} className="ml-auto">
              New problem
            </Btn>
          </div>
          <p className="text-[15.5px]">
            Point 1 is given (ringed, in the upper hemisphere). Draw every position equivalent to it under <HM s={g.hm} />, choosing ● or ○ for each
            {commaMode ? ', with or without a comma' : ''}.
            {L.showCount && (
              <>
                {' '}
                There are <strong>{total}</strong> in total, including point 1.
              </>
            )}
          </p>
          {commaMode && (
            <div className="rounded-xl bg-soft px-3.5 py-3 text-[14.5px]">
              <strong>Comma rule.</strong> Point 1 has no comma. A point made from point 1 by a <strong>rotation</strong> (det +1) keeps the same handedness: no comma. A
              point made by a <strong>mirror, inversion or rotoinversion</strong> (det −1) has the opposite handedness: draw a comma next to it.
              {L.showCount && !hasImproper && (
                <>
                  {' '}
                  <HM s={g.hm} /> contains only rotations, so none of its points get a comma.
                </>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Chip>{userCount} placed (incl. point 1)</Chip>
            {L.showCount && <Chip tone={userCount === total ? 'ok' : 'plain'}>target {total}</Chip>}
            {commaMode && <Chip>{pts.filter((p) => p.comma).length} with a comma</Chip>}
          </div>
        </div>
      </Card>

      {L.identify && (
        <Card title="Which symmetry elements does it have?">
          <ul className="flex flex-col gap-1.5">
            {items.map((it) => {
              const on = ticked.has(it.label);
              const graded = result?.elements;
              const verdict = graded ? (it.present === on ? 'ok' : 'bad') : null;
              return (
                <li key={it.label}>
                  <label
                    className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-[15px] ${
                      verdict === 'ok' ? 'border-ok' : verdict === 'bad' ? 'border-bad' : on ? 'border-ink' : 'border-line'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 accent-[var(--ink)]"
                      checked={on}
                      onChange={(e) => {
                        const s = new Set(ticked);
                        if (e.target.checked) s.add(it.label);
                        else s.delete(it.label);
                        setTicked(s);
                        setResult(null);
                      }}
                    />
                    <span>
                      <Rich text={it.label} />
                      {graded && verdict === 'bad' && (
                        <span className="block text-sm text-bad">{it.present ? 'Present: you missed it.' : `Not in this group.`}</span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap gap-2">
          <Btn variant="primary" onClick={submit}>
            Submit for grading
          </Btn>
          {result && (
            <Toggle checked={showAnswer} onChange={setShowAnswer}>
              Show the correct answer
            </Toggle>
          )}
        </div>
        {pr && (
          <div className="mt-4 flex flex-col gap-3 text-[15px]">
            <div className={`rounded-xl px-3.5 py-3 ${allPointsRight && allCommasRight && allElementsRight ? 'bg-ok/12' : 'bg-soft'}`}>
              <p className="font-semibold">
                {allPointsRight && allCommasRight && allElementsRight
                  ? 'All correct.'
                  : `${pr.matched.length + 1} of ${pr.correct.length} positions correct (counting point 1).`}
              </p>
              {result?.commas && (
                <p className="mt-1 font-semibold">
                  Commas: {commaTotal - commaWrong.length} of {commaTotal} right.
                </p>
              )}
              <p className="mt-1 text-sm text-muted">
                <HM s={g.hm} /> has {g.order} operations, so a general point has {g.order} equivalent positions. You placed {userCount}. Clicks within {L.tol}° of the true direction count as correct{showAnswer ? ' (the dashed circles show that area)' : ''}.
                {letter.size > 0 && ' Points with a problem are lettered on the stereogram.'}
              </p>
            </div>
            {commaWrong.length > 0 && (
              <Feedback title="Comma mistakes" tone="bad">
                {commaWrong.map((c) => {
                  const d = describe(pr.correct[c.correct].op, basis);
                  return (
                    <li key={c.user}>
                      {tag(c.user)}
                      {c.expected ? (
                        <>
                          needs a comma. It comes from <Rich text={lower(d.title)} />, an improper operation (det −1), so it has the opposite handedness to point 1.
                        </>
                      ) : (
                        <>
                          should not have a comma. It comes from <Rich text={lower(d.title)} />, a proper rotation (det +1), so it has the same handedness as point 1.
                        </>
                      )}
                    </li>
                  );
                })}
              </Feedback>
            )}
            {pr.wrongHemi.length > 0 && (
              <Feedback title="Right spot, wrong hemisphere" tone="bad">
                {pr.wrongHemi.map((w) => (
                  <li key={w.user}>
                    {tag(w.user)}
                    should be in the <strong>{hemiWord(pr.correct[w.correct].v)}</strong>. It comes from{' '}
                    <Rich text={lower(describe(pr.correct[w.correct].op, basis).title)} />. Check whether that operation changes the sign of z.
                    {w.hint && (
                      <span className="block text-sm text-muted">
                        <Rich text={w.hint} />
                      </span>
                    )}
                  </li>
                ))}
              </Feedback>
            )}
            {pr.missing.length > 0 && (
              <Feedback title={`Missing ${pr.missing.length} position${pr.missing.length > 1 ? 's' : ''}`} tone="accent">
                {pr.missing.map((ci) => {
                  const d = describe(pr.correct[ci].op, basis);
                  const improper = det(pr.correct[ci].op) < 0;
                  return (
                    <li key={ci}>
                      The image of point 1 under <Rich text={lower(d.title)} />, (x, y, z) → ({d.triplet}). It belongs in the {hemiWord(pr.correct[ci].v)}
                      {commaMode ? (improper ? ', with a comma' : ', no comma') : ''}.
                    </li>
                  );
                })}
              </Feedback>
            )}
            {pr.extra.length > 0 && (
              <Feedback title="Points that don’t belong" tone="bad">
                {pr.extra.map((e) => (
                  <li key={e.user}>
                    {tag(e.user)}
                    <Rich text={lower(e.reason)} />
                  </li>
                ))}
              </Feedback>
            )}
            {result?.elements && (
              <Feedback title={`Symmetry elements: ${result.elements.right} of ${items.filter((i) => i.present).length} found`} tone={allElementsRight ? 'ok' : 'bad'}>
                {result.elements.missed.map((m) => {
                  const it = items.find((i) => i.label === m)!;
                  return (
                    <li key={m}>
                      Missed: <Rich text={m} />. It is drawn {it.cls.where}.
                    </li>
                  );
                })}
                {result.elements.wrong.map((m) => (
                  <li key={m}>
                    Not in <HM s={g.hm} />: <Rich text={m} />.
                  </li>
                ))}
                {allElementsRight && <li>Every element identified, and nothing extra.</li>}
              </Feedback>
            )}
          </div>
        )}
      </Card>
    </>
  );

  return <Split left={left} right={right} />;
}

function Feedback({ title, tone, children }: { title: string; tone: 'ok' | 'bad' | 'accent'; children: React.ReactNode }) {
  const color = tone === 'ok' ? 'border-ok' : tone === 'bad' ? 'border-bad' : 'border-accent';
  return (
    <div className={`border-l-4 ${color} pl-3`}>
      <h4 className="font-semibold">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-[14.5px]">{children}</ul>
    </div>
  );
}
