import { useEffect, useState } from 'react';
import { Coffee, Play, Square, Timer } from 'lucide-react';

const pad = (n) => String(n).padStart(2, '0');
const formatElapsed = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

const STOPPED = { state: 'stopped', running: false, workedMs: 0, startedAt: null, breakStartedAt: null };
// Accepts status objects from older desktop builds too (which only had running/startedAt).
const normalize = (s) => ({
  ...STOPPED,
  ...s,
  state: s?.state || (s?.running ? 'running' : 'stopped'),
});

// Desktop timer state from the Electron main process. isDesktop is false in a normal browser.
// Stays in sync when the timer is changed from the tray menu or stops on its own.
//   status.state: 'stopped' | 'running' | 'break'
export function useTimerStatus() {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  const isDesktop = !!api?.startTimer;
  const [status, setRawStatus] = useState(STOPPED);
  const setStatus = (s) => setRawStatus(normalize(s));

  useEffect(() => {
    if (!isDesktop) return undefined;
    api.getTimerStatus().then(setStatus).catch(() => {});
    return api.onTimerStatus(setStatus);
  }, [isDesktop]);

  return { api, isDesktop, status, setStatus };
}

// Start / Stop / Break control for the desktop work timer. Tracking (heartbeats + screenshots)
// runs in the Electron main process only while the timer is running; logging in alone does not
// start it. Pressing Stop offers "Stop for the day" or "Take a break" (break shows grey in the
// timeline and does not count as active time).
export default function WorkTimer() {
  const { api, isDesktop, status, setStatus } = useTimerStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [choosing, setChoosing] = useState(false); // showing the Stop / Break choice
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (status.state === 'stopped') return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status.state]);

  useEffect(() => {
    if (status.state !== 'running') setChoosing(false);
  }, [status.state]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    setChoosing(false);
    try {
      const next = await action();
      if (next?.error) setError(next.error);
      if (next) setStatus(next);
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

  const { state } = status;
  const worked = status.workedMs + (state === 'running' && status.startedAt ? now - status.startedAt : 0);
  const onBreakFor = state === 'break' && status.breakStartedAt ? now - status.breakStartedAt : 0;
  const canBreak = typeof api.takeBreak === 'function';

  const btn = 'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg font-medium transition-colors disabled:opacity-60';
  const styles = {
    running: 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800',
    break: 'bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600',
    stopped: 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700',
  };
  const message = {
    running: 'Timer running — activity and screenshots are being recorded',
    break: 'On a break — nothing is being recorded',
    stopped: 'Timer stopped — nothing is being recorded',
  };

  return (
    <div className={`rounded-xl border p-4 md:p-6 mb-6 md:mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${styles[state]}`}>
      <div>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">{message[state]}</p>
        <p
          className={`text-3xl md:text-4xl font-semibold tabular-nums ${
            state === 'running' ? 'text-green-700 dark:text-green-400' : 'text-gray-900 dark:text-white'
          }`}
          aria-live="polite"
        >
          {formatElapsed(worked)}
        </p>
        {state === 'break' && (
          <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 tabular-nums">
            Break: {formatElapsed(onBreakFor)}
          </p>
        )}
        {error && <p className="text-sm text-red-600 dark:text-red-400 mt-1">{error}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {state === 'stopped' && (
          <button type="button" disabled={busy} onClick={() => run(api.startTimer)} className={`${btn} text-white bg-green-600 hover:bg-green-700`}>
            <Play size={18} /> Start Timer
          </button>
        )}

        {state === 'running' && !choosing && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (canBreak ? setChoosing(true) : run(api.stopTimer))}
            className={`${btn} text-white bg-red-600 hover:bg-red-700`}
          >
            <Square size={18} /> Stop Timer
          </button>
        )}

        {state === 'running' && choosing && (
          <>
            <button type="button" disabled={busy} onClick={() => run(api.stopTimer)} className={`${btn} text-white bg-red-600 hover:bg-red-700`}>
              <Square size={18} /> Stop for the day
            </button>
            <button type="button" disabled={busy} onClick={() => run(api.takeBreak)} className={`${btn} text-white bg-gray-600 hover:bg-gray-700`}>
              <Coffee size={18} /> Take a break
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setChoosing(false)}
              className={`${btn} text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600`}
            >
              Cancel
            </button>
          </>
        )}

        {state === 'break' && (
          <>
            <button type="button" disabled={busy} onClick={() => run(api.startTimer)} className={`${btn} text-white bg-green-600 hover:bg-green-700`}>
              <Play size={18} /> Resume
            </button>
            <button type="button" disabled={busy} onClick={() => run(api.stopTimer)} className={`${btn} text-white bg-red-600 hover:bg-red-700`}>
              <Square size={18} /> Stop for the day
            </button>
          </>
        )}
      </div>
    </div>
  );
}
