import { Fragment, type ReactNode } from 'react';

/** Hermann–Mauguin / ITA symbol: '-' before a digit is an overbar, a trailing +/− is a superscript sense. */
export function HM({ s, className = '' }: { s: string; className?: string }) {
  const out: ReactNode[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '-' && /\d/.test(s[i + 1] ?? '')) {
      out.push(
        <span key={i} className="ob">
          {s[i + 1]}
        </span>,
      );
      i++;
    } else if ((ch === '+' || ch === '−') && i > 0 && /\d/.test(s[i - 1])) {
      out.push(
        <sup key={i} className="text-[0.62em]">
          {ch}
        </sup>,
      );
    } else out.push(<Fragment key={i}>{ch}</Fragment>);
  }
  return <span className={`math whitespace-nowrap ${className}`}>{out}</span>;
}

/** Direction / plane indices with overbars for negative indices, e.g. [1-10] or (001). */
export function Indices({ text }: { text: string }) {
  const open = text[0];
  const close = text[text.length - 1];
  const body = text.slice(1, -1);
  const parts: ReactNode[] = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '-' && /\d/.test(body[i + 1] ?? '')) {
      parts.push(
        <span key={i} className="ob">
          {body[i + 1]}
        </span>,
      );
      i++;
    } else parts.push(<Fragment key={i}>{body[i]}</Fragment>);
  }
  return (
    <span className="math whitespace-nowrap">
      {open}
      {parts}
      {close}
    </span>
  );
}

const TOKEN = /(\*\*[^*]+\*\*|\$[^$]+\$|\[[-\d ]+\]|⟨[-\d ]+⟩|\((?:-?\d){3,4}\))/g;

/** Lightweight markup: **bold**, $HM symbol$, [uvw], ⟨uvw⟩, (hkl). */
export function Rich({ text }: { text: string }) {
  // split() with a capturing group puts the matched tokens at the odd indices.
  const pieces = text.split(TOKEN);
  return (
    <>
      {pieces.map((p, i) => {
        if (!p) return null;
        if (i % 2 === 0) return <Fragment key={i}>{p}</Fragment>;
        if (p.startsWith('**')) return <strong key={i} className="font-semibold"><Rich text={p.slice(2, -2)} /></strong>;
        if (p.startsWith('$')) return <HM key={i} s={p.slice(1, -1)} />;
        return <Indices key={i} text={p} />;
      })}
    </>
  );
}

export function Paragraphs({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`space-y-2.5 ${className}`}>
      {text
        .split(/\n\n+/)
        .filter(Boolean)
        .map((t, i) =>
          t.startsWith('- ') ? (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {t.split('\n').map((li, j) => (
                <li key={j}>
                  <Rich text={li.replace(/^- /, '')} />
                </li>
              ))}
            </ul>
          ) : (
            <p key={i}>
              <Rich text={t} />
            </p>
          ),
        )}
    </div>
  );
}

type BtnVariant = 'primary' | 'default' | 'ghost' | 'accent';
export function Btn({
  children,
  onClick,
  variant = 'default',
  disabled,
  pressed,
  title,
  className = '',
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: BtnVariant;
  disabled?: boolean;
  pressed?: boolean;
  title?: string;
  className?: string;
  type?: 'button' | 'submit';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[15px] font-medium leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-45 min-h-10';
  const styles: Record<BtnVariant, string> = {
    primary: 'bg-ink text-surface hover:opacity-90',
    accent: 'bg-accent text-white hover:opacity-90',
    default: 'border border-line bg-surface text-ink hover:border-muted',
    ghost: 'text-muted hover:text-ink hover:bg-soft',
  };
  const pressedCls = pressed ? '!bg-ink !text-surface !border-ink' : '';
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      aria-pressed={pressed}
      onClick={onClick}
      className={`${base} ${styles[variant]} ${pressedCls} ${className}`}
    >
      {children}
    </button>
  );
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
  small,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-xl border border-line bg-soft p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg ${small ? 'px-2.5 py-1 text-sm' : 'px-3 py-1.5 text-[15px]'} min-h-9 font-medium transition-colors ${
            o.value === value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Card({ children, className = '', title, aside }: { children: ReactNode; className?: string; title?: ReactNode; aside?: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-line bg-surface p-4 ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h3 className="text-[13px] font-semibold uppercase tracking-[0.07em] text-muted">{title}</h3>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Chip({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'ok' | 'bad' | 'proper' | 'improper' | 'accent' }) {
  const tones = {
    plain: 'border-line text-muted',
    ok: 'border-ok text-ok',
    bad: 'border-bad text-bad',
    proper: 'border-axis text-axis',
    improper: 'border-roto text-roto',
    accent: 'border-accent text-accent',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${tones[tone]}`}>{children}</span>;
}

export function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm text-muted select-none">
      <input type="checkbox" className="h-4 w-4 accent-[var(--ink)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

export const fmt = (x: number, d = 2) => {
  const v = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x;
  return (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
};
export const fmtVec = (v: number[], d = 2) => `(${v.map((x) => fmt(x, d)).join(', ')})`;
