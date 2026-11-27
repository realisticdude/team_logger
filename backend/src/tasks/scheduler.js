import { runCleanupIfDue } from '../services/cleanupService.js';

// Render's free plan sleeps the server when idle, so a fixed-time cron job (e.g. 3 AM) may never fire.
// Instead: clean up as soon as the server starts (every wake-up is a fresh start), then re-check
// every hour and run again once 24 hours have passed. Incoming requests also trigger the check
// (see server.js), so a server that wakes and stays busy is covered too.
export const startSchedulers = () => {
  runCleanupIfDue();
  setInterval(runCleanupIfDue, 60 * 60 * 1000).unref();
  console.log('Cleanup scheduler started: runs on startup and every 24 hours.');
};
