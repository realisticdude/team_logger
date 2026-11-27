import { supabase } from '../config/supabase.js';

const BUCKET_NAME = process.env.SUPABASE_BUCKET || 'screenshots';
const RETENTION_DAYS = parseInt(process.env.SCREENSHOT_RETENTION_DAYS || '7', 10);
const CHECK_EVERY_MS = 24 * 60 * 60 * 1000; // at most one cleanup per 24 hours
const BATCH_SIZE = 500;

let lastRunAt = 0;      // in memory: a fresh process (e.g. Render waking up) always runs once
let running = null;     // the in-flight cleanup promise, so runs never overlap

// Storage path for a screenshot: prefer the saved storage_path, fall back to parsing the public URL.
const storagePathOf = (s) => {
  if (s.storage_path) return s.storage_path;
  try {
    return new URL(s.image_url).pathname.split(`/${BUCKET_NAME}/`)[1] || null;
  } catch {
    return null;
  }
};

export const cleanupOldScreenshots = async () => {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  console.log(`[cleanup] Deleting screenshots older than ${RETENTION_DAYS} days (before ${cutoff})...`);
  let total = 0;

  // Work in batches so a large backlog never exceeds Supabase's row limit.
  for (;;) {
    const { data: batch, error: selectError } = await supabase
      .from('screenshots')
      .select('id, image_url, storage_path')
      .lt('created_at', cutoff)
      .order('created_at', { ascending: true })
      .limit(BATCH_SIZE);

    if (selectError) {
      console.error('[cleanup] Error fetching old screenshots:', selectError.message);
      break;
    }
    if (!batch || batch.length === 0) break;

    const paths = batch.map(storagePathOf).filter(Boolean);
    if (paths.length > 0) {
      const { error: storageError } = await supabase.storage.from(BUCKET_NAME).remove(paths);
      if (storageError) {
        // Keep the rows so the files can be retried next run instead of becoming orphaned.
        console.error('[cleanup] Error deleting files from storage:', storageError.message);
        break;
      }
    }

    const { error: deleteError } = await supabase
      .from('screenshots')
      .delete()
      .in('id', batch.map((s) => s.id));
    if (deleteError) {
      console.error('[cleanup] Error deleting rows:', deleteError.message);
      break;
    }

    total += batch.length;
    if (batch.length < BATCH_SIZE) break;
  }

  console.log(`[cleanup] Done. Deleted ${total} old screenshot(s).`);
  return total;
};

// Runs the cleanup if it has not run in the last 24 hours (or ever, in this process).
// Safe to call often: it returns immediately when a run is not due or already in progress.
export const runCleanupIfDue = () => {
  if (running || Date.now() - lastRunAt < CHECK_EVERY_MS) return running;
  lastRunAt = Date.now();
  running = cleanupOldScreenshots()
    .catch((err) => console.error('[cleanup] Failed:', err?.message || err))
    .finally(() => { running = null; });
  return running;
};
