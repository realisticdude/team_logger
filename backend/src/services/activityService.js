import { supabase } from '../config/supabase.js';

const MINUTES_PER_SCREENSHOT = 10;
const IDLE_THRESHOLD_MINUTES = 15;
const toHourMinute = (date) =>
  date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

// Helper to format minutes into hours and minutes
const formatTime = (minutes) => {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m > 0 ? `${m}m` : ''}`.trim();
};

// Heartbeat statuses sent by the desktop app (every 30s while it is open):
//   active / idle -> timer running (idle = no keyboard/mouse for 5+ min). Requires tracking=true.
//   break         -> employee pressed Stop -> "Take a break". Shown grey in the timeline.
//   away          -> app open, timer stopped. Logged as idle so total time keeps growing
//                    (idle before the first Start of the day is not counted).
//   offline       -> app quitting / user logged out. Presence only.
// users.status (presence shown in the UI): online | idle | break | away | offline
const PRESENCE = { active: 'online', idle: 'idle', break: 'break', away: 'away', offline: 'offline' };
// What each heartbeat adds to the activity log (the source of the timeline and all totals).
const LOGGED_AS = { active: 'active', idle: 'idle', break: 'break', away: 'idle' };

export const recordHeartbeat = async (userId, status = 'active', tracking = false) => {
  // Desktop builds from before the Start/Stop button don't send `tracking` and start tracking
  // without consent (and a hidden old copy can keep running). Their timer heartbeats are ignored
  // so they can't add active time.
  if ((status === 'active' || status === 'idle') && tracking !== true) {
    return { ignored: true };
  }
  const presence = PRESENCE[status];
  if (!presence) return { ignored: true };

  const now = new Date().toISOString();

  // 1. Update last seen + current presence
  const { error: userError } = await supabase
    .from('users')
    .update({ last_seen: now, status: presence })
    .eq('id', userId);
  if (userError) console.error('Error updating user presence:', userError.message);

  // 2. Activity log (offline is presence only)
  const logged = LOGGED_AS[status];
  if (logged) {
    const { error } = await supabase
      .from('activity_logs')
      .insert({ user_id: userId, status: logged, timestamp: now });
    if (error) console.error('Error logging activity heartbeat:', error.message);
  }
  return { ignored: false };
};

export const updateUserStatus = async (userId, status) => {
  const { error } = await supabase.from('users').update({ status }).eq('id', userId);
  if (error) throw error;
};

export const getActivityToday = async (userId) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // 1. Fetch heartbeats from activity_logs
  const { data: heartbeats, error: logError } = await supabase
    .from('activity_logs')
    .select('status, timestamp')
    .eq('user_id', userId)
    .gte('timestamp', today.toISOString())
    .order('timestamp', { ascending: true });

  if (!logError && heartbeats && heartbeats.length > 0) {
    // Build segments from heartbeats (~30s each). A gap of more than 2 minutes (app closed,
    // PC asleep, no network) becomes idle, or break if the employee was on a break on both sides.
    const timeline = [];
    let currentSegment = null;

    for (let i = 0; i < heartbeats.length; i++) {
      const hb = heartbeats[i];
      const hbDate = new Date(hb.timestamp);
      const time = toHourMinute(hbDate);

      if (i > 0) {
        const prev = heartbeats[i - 1];
        const prevTimestamp = new Date(prev.timestamp);
        const gapMinutes = (hbDate - prevTimestamp) / (1000 * 60);

        if (gapMinutes > 2) {
          if (currentSegment) timeline.push(currentSegment);
          const gapStartDate = new Date(prevTimestamp.getTime() + 30000);
          timeline.push({
            time: toHourMinute(gapStartDate),
            timestamp: gapStartDate.toISOString(),
            status: prev.status === 'break' && hb.status === 'break' ? 'break' : 'idle',
            duration: gapMinutes - 0.5,
          });
          currentSegment = { time, timestamp: hbDate.toISOString(), status: hb.status, duration: 0.5 };
          continue;
        }
      }

      if (!currentSegment || currentSegment.status !== hb.status) {
        if (currentSegment) timeline.push(currentSegment);
        currentSegment = { time, timestamp: hbDate.toISOString(), status: hb.status, duration: 0.5 };
      } else {
        currentSegment.duration += 0.5;
      }
    }
    if (currentSegment) timeline.push(currentSegment);

    // Merge neighbouring segments of the same kind (e.g. break | gap during break | break).
    for (let i = timeline.length - 1; i > 0; i--) {
      if (timeline[i].status === timeline[i - 1].status) {
        timeline[i - 1].duration += timeline[i].duration;
        timeline.splice(i, 1);
      }
    }

    // The working day starts at the first Start: drop idle/break recorded before it
    // (e.g. the app was opened at 9:00 but the timer started at 9:30).
    const firstActive = timeline.findIndex((s) => s.status === 'active');
    const day = firstActive === -1 ? [] : timeline.slice(firstActive);

    const sum = (status) => day.filter((s) => s.status === status).reduce((t, s) => t + s.duration, 0);
    const activeMinutes = sum('active');
    const idleMinutes = sum('idle');
    const breakMinutes = sum('break');
    // Breaks don't lower productivity: it is active time out of active + idle.
    const productivity = activeMinutes + idleMinutes > 0
      ? Math.round((activeMinutes / (activeMinutes + idleMinutes)) * 100)
      : 0;

    return {
      timeTracked: Math.round(activeMinutes),
      idleMinutes: Math.round(idleMinutes),
      breakMinutes: Math.round(breakMinutes),
      totalMinutes: Math.round(activeMinutes + idleMinutes + breakMinutes),
      productivity,
      timeline: day.map((s) => ({ ...s, duration: Math.round(s.duration) })),
    };
  }

  // Fallback to screenshot-based calculation if no logs exist (legacy/missing table)
  const { data: screenshots, error } = await supabase
    .from('screenshots')
    .select('created_at')
    .eq('user_id', userId)
    .gte('created_at', today.toISOString())
    .order('created_at', { ascending: true });

  if (error) throw error;

  // New logic: 2 screenshots per 15 minutes cycle
  // Each screenshot represents roughly 7.5 minutes of activity in its cycle
  const MINUTES_PER_SCREENSHOT_RANDOM = 7.5;
  const activeMinutes = Math.round(screenshots.length * MINUTES_PER_SCREENSHOT_RANDOM);

  const totalPossibleMinutes = (new Date().getHours() - 9) * 60; // Assuming a 9am start
  const productivity = totalPossibleMinutes > 0 ? Math.min(100, Math.round((activeMinutes / totalPossibleMinutes) * 100)) : 0;

  const timeline = [];
  if (screenshots.length > 0) {
    const firstShotDate = new Date(screenshots[0].created_at);
    timeline.push({
      time: toHourMinute(firstShotDate),
      timestamp: firstShotDate.toISOString(),
      status: 'active',
      duration: Math.round(MINUTES_PER_SCREENSHOT_RANDOM)
    });

    for (let i = 1; i < screenshots.length; i++) {
      const prevTimestamp = new Date(screenshots[i - 1].created_at);
      const currentTimestamp = new Date(screenshots[i].created_at);
      const gapMinutes = (currentTimestamp - prevTimestamp) / (1000 * 60);

      if (gapMinutes > IDLE_THRESHOLD_MINUTES) {
        const idleStartDate = new Date(prevTimestamp.getTime() + 60000);
        timeline.push({
          time: toHourMinute(idleStartDate),
          timestamp: idleStartDate.toISOString(),
          status: 'idle',
          duration: Math.round(gapMinutes)
        });
      }

      timeline.push({
        time: toHourMinute(currentTimestamp),
        timestamp: currentTimestamp.toISOString(),
        status: 'active',
        duration: Math.round(MINUTES_PER_SCREENSHOT_RANDOM)
      });
    }
  }

  return {
    timeTracked: activeMinutes,
    productivity,
    timeline,
  };
};
