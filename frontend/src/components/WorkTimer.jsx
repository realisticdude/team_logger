import { useEffect, useState } from 'react';
import { Play, Square, Timer } from 'lucide-react';

const pad = (n) => String(n).padStart(2, '0');
const formatElapsed = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

// Desktop timer state from the Electron main process. isDesktop is false in a normal browser.
// Stays in sync when the timer is changed from the tray menu or stops on its own.
export function useTimerStatus() {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  const isDesktop = !!api?.startTimer;
  const [status, setStatus] = useState({ running: false, startedAt: null });

  useEffect(() => {
    if (!isDesktop) return undefined;
    api.getTimerStatus().then(setStatus).catch(() => {});
    return api.onTimerStatus(setStatus);
  }, [isDesktop]);

  return { api, isDesktop, status, setStatus };
}

// Start/Stop control for the desktop work timer. Tracking (heartbeats + screenshots) runs in the
// Electron main process only between Start and Stop; logging in alone does not start it.
export default function WorkTimer() {
  const { api, isDesktop, status, setStatus } = useTimerStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!status.running) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status.running]);

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      const next = status.running ? await api.stopTimer() : await api.startTimer();
      if (next?.error) setError(next.error);
      setStatus({ running: !!next?.running, startedAt: next?.startedAt ?? null });
    } catch (e) {
      setError(e?.message || 'Could not change the timer.');
    } finally {
      setBusy(false);
    }
  };

  if (!isDesktop) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 md:p-6 mb-6 md:mb-8 flex items-center gap-3">
        <Timer className="text-gray-400" size={20} />
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Open the Team Logger desktop app to start your work timer.
        </p>
      </div>
    );
  }

  const running = status.running;
  return (
    <div
      className={`rounded-xl border p-4 md:p-6 mb-6 md:mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
        running
          ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
          : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700'
      }`}
    >
      <div>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">
          {running ? 'Timer running — activity and screenshots are being recorded' : 'Timer stopped — nothing is being recorded'}
        </p>
        <p
          className={`text-3xl md:text-4xl font-semibold tabular-nums ${
            running ? 'text-green-700 dark:text-green-400' : 'text-gray-900 dark:text-white'
          }`}
          aria-live="polite"
        >
          {running && status.startedAt ? formatElapsed(now - status.startedAt) : '00:00:00'}
        </p>
        {error && <p className="text-sm text-red-600 dark:text-red-400 mt-1">{error}</p>}
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className={`inline-flex items-center gap-2 px-6 py-3 rounded-lg font-medium text-white transition-colors disabled:opacity-60 ${
          running ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'
        }`}
      >
        {running ? <Square size={18} /> : <Play size={18} />}
        {running ? 'Stop Timer' : 'Start Timer'}
      </button>
    </div>
  );
}
