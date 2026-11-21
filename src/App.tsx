import { useEffect, useMemo, useState } from 'react';
import { LearnMode } from './modes/LearnMode';
import { ExploreMode } from './modes/ExploreMode';
import { PracticeMode } from './modes/PracticeMode';
import { Reference } from './modes/Reference';
import { Checks } from './modes/Checks';
import { runChecks } from './math/checks';

type Tab = 'learn' | 'explore' | 'practice' | 'reference' | 'checks';
const TABS: { id: Tab; label: string }[] = [
  { id: 'learn', label: 'Learn step by step' },
  { id: 'explore', label: 'Explore' },
  { id: 'practice', label: 'Practice' },
  { id: 'reference', label: 'Reference' },
  { id: 'checks', label: 'Self-checks' },
];

const initialTab = (): Tab => {
  const h = typeof location !== 'undefined' ? location.hash.replace('#', '') : '';
  return (TABS.find((t) => t.id === h)?.id ?? 'learn') as Tab;
};

export default function App() {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [groupId, setGroupId] = useState('422');
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
  const checks = useMemo(() => runChecks(), []);
  const failed = checks.filter((c) => !c.pass).length;

  useEffect(() => {
    try {
      history.replaceState(null, '', `#${tab}`);
    } catch {
      /* sandboxed frames may refuse */
    }
    window.scrollTo({ top: 0 });
  }, [tab]);
  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'system') el.removeAttribute('data-theme');
    else el.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <div className="mr-auto">
            <h1 className="text-[21px] font-semibold tracking-tight">Crystallography Symmetry Trainer</h1>
            <p className="text-[13px] text-muted">Stereographic projections of the 32 crystallographic point groups · 27-201 Structure of Materials</p>
          </div>
          <button
            type="button"
            onClick={() => setTab('checks')}
            className={`min-h-9 rounded-full border px-3 text-[13px] font-semibold ${failed ? 'border-bad text-bad' : 'border-ok text-ok'}`}
            title="Automatic checks of the symmetry mathematics"
          >
            {failed ? `✗ ${failed} check${failed > 1 ? 's' : ''} failing` : `✓ ${checks.length} math checks pass`}
          </button>
          <select
            aria-label="Colour theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as typeof theme)}
            className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm text-muted"
          >
            <option value="system">System theme</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
        <nav className="mx-auto flex max-w-[1500px] gap-1 overflow-x-auto px-4 sm:px-6" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`min-h-11 shrink-0 border-b-[3px] px-3 text-[15px] font-medium transition-colors ${
                tab === t.id ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-[1500px] px-4 py-4 sm:px-6">
        {tab === 'learn' && <LearnMode key={`learn-${groupId}`} groupId={groupId} onGroup={setGroupId} />}
        {tab === 'explore' && <ExploreMode key={`explore-${groupId}`} groupId={groupId} onGroup={setGroupId} />}
        {tab === 'practice' && <PracticeMode />}
        {tab === 'reference' && (
          <Reference
            onOpen={(id) => {
              setGroupId(id);
              setTab('explore');
            }}
          />
        )}
        {tab === 'checks' && <Checks />}
      </main>
    </div>
  );
}
