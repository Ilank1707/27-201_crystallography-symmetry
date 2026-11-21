import { useMemo, useState } from 'react';
import { runChecks } from '../math/checks';
import { Card, Chip, Toggle } from '../components/ui';

export function Checks() {
  const results = useMemo(() => runChecks(), []);
  const [showAll, setShowAll] = useState(false);
  const failed = results.filter((r) => !r.pass);
  const list = showAll ? results : failed;
  return (
    <div className="flex flex-col gap-4">
      <Card title="Automatic self-checks">
        <div className="flex flex-wrap items-center gap-3">
          <Chip tone={failed.length ? 'bad' : 'ok'}>
            {results.length - failed.length} of {results.length} checks pass
          </Chip>
          <Toggle checked={showAll} onChange={setShowAll}>
            List every check
          </Toggle>
        </div>
        <p className="mt-3 max-w-[70ch] text-[15px] text-muted">
          These run every time the app loads, on the same code that draws the diagrams. For each of the 32 point groups they check: the group closes with the textbook order;
          every matrix is orthogonal with determinant ±1; there are no duplicate operations; a general point gives exactly |G| distinct positions; the rotation axes,
          rotoinversion axes, mirrors and inversion centre match the standard tables; the group is centrosymmetric exactly when it is a Laue group; each step of the
          walkthrough reaches its full set of points; coordinate triplets are integers in crystal axes; and every animation ends on the right image. They also check
          the projection itself (round trips, hemispheres, axis directions) and hand-worked cases such as 422 giving four upper and four lower points.
        </p>
      </Card>
      <Card title={showAll ? 'All checks' : failed.length ? 'Failing checks' : 'Failing checks: none'}>
        {list.length ? (
          <ul className="grid gap-x-6 gap-y-1 text-[14.5px] md:grid-cols-2">
            {list.map((r, i) => (
              <li key={i} className="flex gap-2 border-t border-line/60 py-1.5">
                <span className={`font-bold ${r.pass ? 'text-ok' : 'text-bad'}`}>{r.pass ? '✓' : '✗'}</span>
                <span>
                  {r.name}
                  {!r.pass && r.detail && <span className="block text-sm text-muted">{r.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-muted">Every check passes.</p>
        )}
      </Card>
    </div>
  );
}
