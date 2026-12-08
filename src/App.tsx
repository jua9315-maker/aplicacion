import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cast, Moon, Sun } from 'lucide-react';
import { RemoteViewer } from './components/RemoteViewer';
import { HostConsole } from './components/HostConsole';

type ActiveTab = 'viewer' | 'host';

export const App: React.FC = () => {
  const [tab, setTab] = useState<ActiveTab>('viewer');
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });
  const [snack, setSnack] = useState<string | null>(null);
  const [hostPinHint, setHostPinHint] = useState<string | null>(null);
  const [viewerKey, setViewerKey] = useState(0);
  const snackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  // Fetch initial PIN hint once so the user can view it if needed
  useEffect(() => {
    fetch('/api/host')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { pin?: string } | null) => {
        if (d?.pin) setHostPinHint(d.pin);
      })
      .catch(() => {});
  }, []);

  const showSnack = useCallback((message: string) => {
    setSnack(message);
    if (snackTimerRef.current !== null) clearTimeout(snackTimerRef.current);
    snackTimerRef.current = window.setTimeout(() => setSnack(null), 2500);
  }, []);

  const connectWithHostPin = useCallback((pin: string) => {
    localStorage.setItem('pin', pin);
    setViewerKey((k) => k + 1);
    setTab('viewer');
  }, []);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--bg)] text-[var(--on)]">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-[var(--outline)]/40 px-6">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <Cast className="h-5 w-5 text-[var(--primary)]" />
          <span className="text-lg font-semibold tracking-tight">vitRemote</span>
        </div>

        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setTab('viewer')}
            className={`cursor-pointer py-1 whitespace-nowrap shrink-0 transition-colors ${
              tab === 'viewer'
                ? 'border-b-2 border-[var(--primary)] text-[var(--primary)]'
                : 'text-[var(--var)] hover:text-[var(--on)]'
            }`}
          >
            Remote Viewer
          </button>
          <button
            type="button"
            onClick={() => setTab('host')}
            className={`cursor-pointer py-1 whitespace-nowrap shrink-0 transition-colors ${
              tab === 'host'
                ? 'border-b-2 border-[var(--primary)] text-[var(--primary)]'
                : 'text-[var(--var)] hover:text-[var(--on)]'
            }`}
          >
            Host Console
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setDark((d) => !d)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--var)] transition-colors hover:bg-[var(--s1)]"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex min-h-0 flex-1 flex-col">
        {tab === 'viewer' ? (
          <RemoteViewer
            key={viewerKey}
            onSnack={showSnack}
            onOpenHostConsole={() => setTab('host')}
            hostPinHint={hostPinHint}
          />
        ) : (
          <HostConsole
            onSnack={showSnack}
            onPinUpdated={setHostPinHint}
            onConnectWithPin={connectWithHostPin}
          />
        )}
      </main>

      {/* Snackbar Toast */}
      <div
        className={`pointer-events-none fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-md bg-[var(--on)] px-4 py-3 text-sm text-[var(--bg)] shadow-lg transition-all duration-200 ${
          snack ? 'translate-y-0 opacity-100' : 'translate-y-5 opacity-0'
        }`}
      >
        {snack}
      </div>
    </div>
  );
};

export default App;
