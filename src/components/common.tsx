import type { ReactNode } from 'react';
import { POINT_GROUPS, SYSTEM_ORDER, FEATURED } from '../math/pointGroups';
import { AxisGlyph } from './Stereogram';

/** Plain-text HM symbol for <option> labels (combining overline for bars). */
export const hmPlain = (s: string) => s.replace(/-(\d)/g, '$1̅');

export function GroupPicker({ value, onChange, ids, label = 'Point group' }: { value: string; onChange: (id: string) => void; ids?: string[]; label?: string }) {
  const allowed = ids ? new Set(ids) : null;
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[13px] font-semibold uppercase tracking-[0.07em] text-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="math min-h-11 rounded-lg border border-line bg-surface px-3 text-[19px] text-ink"
      >
        {!ids && (
          <optgroup label="Detailed walkthroughs">
            {FEATURED.map((id) => (
              <option key={`f-${id}`} value={id}>
                {hmPlain(id)}
              </option>
            ))}
          </optgroup>
        )}
        {SYSTEM_ORDER.map((sys) => {
          const gs = POINT_GROUPS.filter((g) => g.system === sys && (!allowed || allowed.has(g.id)));
          if (!gs.length) return null;
          return (
            <optgroup key={sys} label={sys[0].toUpperCase() + sys.slice(1)}>
              {gs.map((g) => (
                <option key={g.id} value={g.id}>
                  {hmPlain(g.hm)}   ({g.order} positions)
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </label>
  );
}

export function Split({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(380px,480px)]">
      <div className="min-w-0 lg:sticky lg:top-3">{left}</div>
      <div className="flex min-w-0 flex-col gap-4">{right}</div>
    </div>
  );
}

/** Square frame that keeps the stereogram as large as the viewport allows. */
export function StereoFrame({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-2 sm:p-3">
      <div className="mx-auto aspect-square w-full max-w-[min(100%,max(320px,56dvh))] lg:max-w-[min(100%,max(420px,calc(100dvh-190px)))]">
        {children}
      </div>
      {footer && <div className="border-t border-line px-2 pt-2.5 pb-1">{footer}</div>}
    </section>
  );
}

export function Legend({ compact }: { compact?: boolean }) {
  const item = (icon: ReactNode, text: ReactNode, key: string) => (
    <span key={key} className="inline-flex items-center gap-1.5">
      <svg width="22" height="22" viewBox="-11 -11 22 22" aria-hidden="true">
        {icon}
      </svg>
      <span>{text}</span>
    </span>
  );
  return (
    <div className={`flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted ${compact ? '' : 'leading-tight'}`}>
      {item(<circle r="6" fill="var(--ink)" />, 'upper (+)', 'u')}
      {item(<circle r="6" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />, 'lower (−)', 'l')}
      {item(
        <>
          <circle r="8.5" fill="none" stroke="var(--ink)" strokeWidth="2" />
          <circle r="4.5" fill="var(--ink)" />
        </>,
        'both, same spot',
        'b',
      )}
      {item(<AxisGlyph symbol="4" x={0} y={0} s={6.5} color="var(--axis)" />, 'rotation axis', 'r')}
      {item(<AxisGlyph symbol="-4" x={0} y={0} s={6.5} color="var(--roto)" />, 'rotoinversion axis', 'ri')}
      {item(<line x1="-9" y1="0" x2="9" y2="0" stroke="var(--mirror)" strokeWidth="3" strokeLinecap="round" />, 'mirror plane', 'm')}
      {item(<circle r="5" fill="var(--surface)" stroke="var(--inv)" strokeWidth="2.5" />, 'inversion centre', 'i')}
      {item(
        <text x="-3" y="7" fontSize="20" fontWeight="700" fill="var(--ink)">
          ,
        </text>,
        'opposite handedness',
        'c',
      )}
      {item(<circle r="6" fill="var(--accent)" />, 'current point', 'a')}
    </div>
  );
}
