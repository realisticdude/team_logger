export const mockUsers = [
  { id: '1', name: 'Sarah Johnson', email: 'sarah.j@company.com', status: 'active', todayTime: 435, productivity: 87, avatar: 'SJ' },
  { id: '2', name: 'Michael Chen', email: 'michael.c@company.com', status: 'active', todayTime: 398, productivity: 92, avatar: 'MC' },
  { id: '3', name: 'Emily Rodriguez', email: 'emily.r@company.com', status: 'offline', todayTime: 0, productivity: 0, avatar: 'ER' },
  { id: '4', name: 'James Wilson', email: 'james.w@company.com', status: 'active', todayTime: 412, productivity: 78, avatar: 'JW' },
  { id: '5', name: 'Lisa Anderson', email: 'lisa.a@company.com', status: 'active', todayTime: 456, productivity: 95, avatar: 'LA' },
  { id: '6', name: 'David Kim', email: 'david.k@company.com', status: 'offline', todayTime: 0, productivity: 0, avatar: 'DK' },
  { id: '7', name: 'Jessica Martinez', email: 'jessica.m@company.com', status: 'active', todayTime: 389, productivity: 84, avatar: 'JM' },
  { id: '8', name: 'Robert Taylor', email: 'robert.t@company.com', status: 'active', todayTime: 421, productivity: 89, avatar: 'RT' },
];

export const generateActivityTimeline = (userId) => {
  const timeline = [];
  const startHour = 9;
  const endHour = 17;
  for (let hour = startHour; hour < endHour; hour++) {
    const segments = Math.floor(Math.random() * 3) + 2;
    for (let i = 0; i < segments; i++) {
      const minute = Math.floor(Math.random() * 60);
      const duration = Math.floor(Math.random() * 20) + 5;
      const status = Math.random() > 0.3 ? 'active' : 'idle';
      timeline.push({
        time: `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`,
        status,
        duration,
      });
    }
  }
  return timeline.sort((a, b) => a.time.localeCompare(b.time));
};

export const generateScreenshots = (userId, days = 1) => {
  const screenshots = [];
  const now = new Date();
  const screenshotImages = [
    'https://images.unsplash.com/photo-1567641091594-71640a68f847?w=800',
    'https://images.unsplash.com/photo-1623251606108-512c7c4a3507?w=800',
    'https://images.unsplash.com/photo-1649760052916-2286857f82d3?w=800',
    'https://images.unsplash.com/photo-1659449538037-41550dc1ec45?w=800',
    'https://images.unsplash.com/photo-1542831371-29b0f74f9713?w=800',
    'https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=800',
    'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=800',
    'https://images.unsplash.com/photo-1504639725590-34d0984388bd?w=800',
  ];
  for (let day = 0; day < days; day++) {
    const date = new Date(now);
    date.setDate(date.getDate() - day);
    for (let hour = 9; hour < 17; hour++) {
      for (let minute = 0; minute < 60; minute += 10) {
        const timestamp = new Date(date);
        timestamp.setHours(hour, minute, 0, 0);
        if (timestamp > now) continue;
        screenshots.push({
          id: `${userId}-${timestamp.getTime()}`,
          userId,
          timestamp,
          imageUrl: screenshotImages[Math.floor(Math.random() * screenshotImages.length)],
        });
      }
    }
  }
  return screenshots.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
};

// Presence from the desktop app's heartbeats (sent every 30s while the app is open):
//   online  -> timer running            idle    -> timer running, no input for 5+ min
//   away    -> app open, timer stopped  offline -> app closed / logged out / no heartbeat for 2 min
const PRESENCE_TIMEOUT_MS = 2 * 60 * 1000;
export const getPresence = (user) => {
  if (!user?.last_seen) return 'offline';
  if (Date.now() - new Date(user.last_seen).getTime() > PRESENCE_TIMEOUT_MS) return 'offline';
  return ['online', 'idle', 'break', 'away'].includes(user.status) ? user.status : 'offline';
};

export const PRESENCE_LABELS = { online: 'Active Now', idle: 'Idle', break: 'On Break', away: 'Away', offline: 'Offline' };

// Timeline segment colours: active = working, idle = timer running with no input / stopped with
// the app open, break = employee pressed "Take a break" (grey).
export const SEGMENT_COLORS = {
  active: 'bg-green-500 dark:bg-green-400',
  idle: 'bg-red-400 dark:bg-red-500',
  break: 'bg-gray-400 dark:bg-gray-500',
};
export const segmentColor = (status) => SEGMENT_COLORS[status] || SEGMENT_COLORS.idle;
export const sumSegments = (timeline, status) =>
  (timeline || []).filter((s) => s.status === status).reduce((sum, s) => sum + (s.duration || 0), 0);

// Tailwind classes per presence: badge background/text and the small dot.
export const PRESENCE_STYLES = {
  online: { badge: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400', dot: 'bg-green-500 dark:bg-green-400' },
  idle: { badge: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400', dot: 'bg-yellow-500 dark:bg-yellow-400' },
  break: { badge: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300', dot: 'bg-slate-500 dark:bg-slate-400' },
  away: { badge: 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400', dot: 'bg-orange-500 dark:bg-orange-400' },
  offline: { badge: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400', dot: 'bg-gray-400 dark:bg-gray-500' },
};

export const formatTime = (minutes) => {
  if (typeof minutes !== 'number' || isNaN(minutes)) return '0h 0m';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}h ${mins}m`;
};
