import { useState, useMemo, useEffect } from 'react';
import { Clock, Activity, Calendar, Camera, AlertCircle } from 'lucide-react';
import { formatTime, getPresence, PRESENCE_LABELS, PRESENCE_STYLES } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import WorkTimer, { useTimerStatus } from '../components/WorkTimer.jsx';

export default function UserDashboard() {
  const { user: authUser, logout } = useAuth();
  const [timeFilter, setTimeFilter] = useState('today');
  const [screenshots, setScreenshots] = useState([]);
  const [metrics, setMetrics] = useState({ todayTime: 0, productivity: 0 });
  const [activityTimeline, setActivityTimeline] = useState([]);
  const [presence, setPresence] = useState(null);
  const [error, setError] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);

  useEffect(() => {
    const fetchScreenshots = async () => {
      try {
        const baseUrl = import.meta.env.VITE_API_URL || 'https://team-logger.onrender.com';
        const token = localStorage.getItem('team-logger-token');
        if (!token) return;

        const res = await fetch(`${baseUrl}/api/screenshots/me?days=7`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });

        if (res.ok) {
          const data = await res.json();
          setScreenshots(Array.isArray(data) ? data : []);
        } else {
          console.error('Failed to fetch screenshots:', res.status, await res.text().catch(() => ''));
        }
      } catch (err) {
        setError(err.message);
      }
    };

    const fetchActivityData = async () => {
      try {
        const baseUrl = import.meta.env.VITE_API_URL || 'https://team-logger.onrender.com';
        const token = localStorage.getItem('team-logger-token');
        if (!token || !authUser?.id) return;

        // Fetch online status (last_seen is updated by the desktop app's heartbeat)
        const uRes = await fetch(`${baseUrl}/api/users/${authUser.id}`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (uRes.status === 401) {
          // Session expired: log out (also clears the token so Electron stops tracking).
          logout();
          return;
        }
        if (uRes.ok) {
          setPresence(await uRes.json());
        }

        // Fetch metrics
        const mRes = await fetch(`${baseUrl}/api/users/${authUser.id}/metrics`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (mRes.ok) {
          const mData = await mRes.json();
          setMetrics({ todayTime: mData.todayTime, productivity: mData.productivity });
        }

        // Fetch activity timeline
        const aRes = await fetch(`${baseUrl}/api/users/${authUser.id}/activity`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (aRes.ok) {
          const aData = await aRes.json();
          setActivityTimeline(Array.isArray(aData) ? aData : []);
        }
      } catch (err) {
        console.error('Failed to fetch activity data:', err);
      }
    };

    const refresh = () => {
      fetchScreenshots();
      fetchActivityData();
    };
    refresh();

    // Refresh screenshots and activity every 30s (matches the admin view). The desktop app
    // uploads its first screenshot right after the timer starts, i.e. after this page loaded,
    // so a one-time fetch on mount would never show it.
    const interval = setInterval(refresh, 30000);
    return () => clearInterval(interval);
  }, [authUser?.id]);

  const filteredScreenshots = useMemo(() => {
    if (!screenshots) return [];
    
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    
    if (timeFilter === 'today') {
      return screenshots.filter(s => {
        const d = new Date(s.timestamp).getTime();
        return d >= startOfToday;
      });
    } else {
      // Last 7 days
      const sevenDaysAgo = now.getTime() - (7 * 24 * 60 * 60 * 1000);
      return screenshots.filter(s => {
        const d = new Date(s.timestamp).getTime();
        return d >= sevenDaysAgo;
      });
    }
  }, [screenshots, timeFilter]);

  // In the desktop app the badge follows the local timer instantly (running = Active Now,
  // stopped = Away); in a browser it uses the server's presence.
  const { isDesktop, status: timerStatus } = useTimerStatus();
  const myPresence = isDesktop ? (timerStatus.running ? 'online' : 'away') : getPresence(presence);

  const activeTime = activityTimeline.filter((s) => s.status === 'active').reduce((sum, s) => sum + (s.duration || 0), 0);
  const idleTime = activityTimeline.filter((s) => s.status === 'idle').reduce((sum, s) => sum + (s.duration || 0), 0);
  
  // Calculate display idle time based on productivity if explicit idle segments don't exist
  // This ensures summary matches the metrics even if gaps weren't explicitly filled
  const displayIdleTime = idleTime > 0 
    ? idleTime 
    : (metrics.productivity < 100 && metrics.todayTime > 0 
        ? Math.round((metrics.todayTime / (metrics.productivity / 100)) - metrics.todayTime) 
        : 0);

  return (
    <div className="p-4 md:p-6 lg:p-8">
      <div className="mb-6 md:mb-8">
        <h1 className="text-2xl md:text-3xl font-semibold text-gray-900 dark:text-white mb-2">My Dashboard</h1>
        <p className="text-sm md:text-base text-gray-500 dark:text-gray-400">Track your activity and productivity</p>
      </div>

      <WorkTimer />

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 md:p-6 mb-6 md:mb-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3 md:gap-4">
            <div className="w-12 h-12 md:w-16 md:h-16 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center text-lg md:text-xl font-medium flex-shrink-0">
              {authUser?.avatar ?? '?'}
            </div>
            <div>
              <h2 className="text-xl md:text-2xl font-semibold text-gray-900 dark:text-white">{authUser?.name ?? 'Unknown User'}</h2>
              <p className="text-sm md:text-base text-gray-500 dark:text-gray-400">{authUser?.email ?? '—'}</p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 md:px-4 py-2 rounded-full font-medium text-sm ${PRESENCE_STYLES[myPresence].badge}`}
          >
            <span className={`w-2 md:w-2.5 h-2 md:h-2.5 rounded-full ${PRESENCE_STYLES[myPresence].dot}`} />
            {PRESENCE_LABELS[myPresence]}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-6">
          <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center">
                <Clock className="text-blue-600 dark:text-blue-400" size={20} />
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Time Today</p>
            </div>
            <p className="text-2xl md:text-3xl font-semibold text-gray-900 dark:text-white">
              {formatTime(metrics.todayTime ?? 0)}
            </p>
          </div>

          <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-lg bg-green-50 dark:bg-green-900/30 flex items-center justify-center">
                <Activity className="text-green-600 dark:text-green-400" size={20} />
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Productivity</p>
            </div>
            <div className="flex items-baseline gap-2">
              <p className="text-2xl md:text-3xl font-semibold text-gray-900 dark:text-white">{(metrics.productivity ?? 0)}%</p>
              <div className="flex-1 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden max-w-[80px]">
                <div
                  className={`h-full rounded-full ${
                    (metrics.productivity ?? 0) >= 80
                      ? 'bg-green-500 dark:bg-green-400'
                      : (metrics.productivity ?? 0) >= 60
                      ? 'bg-yellow-500 dark:bg-yellow-400'
                      : 'bg-red-500 dark:bg-red-400'
                  }`}
                  style={{ width: `${(metrics.productivity ?? 0)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-lg bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center">
                <Calendar className="text-purple-600 dark:text-purple-400" size={20} />
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Screenshots</p>
            </div>
            <p className="text-2xl md:text-3xl font-semibold text-gray-900 dark:text-white">{filteredScreenshots.length}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {timeFilter === 'today' ? 'Today' : 'Last 7 days'}
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 md:p-6 mb-6 md:mb-8">
        <h2 className="text-base md:text-lg font-semibold text-gray-900 dark:text-white mb-4">Today's Activity Timeline</h2>

        <div className="mb-4 flex flex-wrap items-center gap-4 md:gap-6 text-xs md:text-sm">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 md:w-4 md:h-4 bg-green-500 dark:bg-green-400 rounded"></div>
            <span className="text-gray-600 dark:text-gray-400">Active: {formatTime(activeTime)}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 md:w-4 md:h-4 bg-red-400 dark:bg-red-500 rounded"></div>
            <span className="text-gray-600 dark:text-gray-400">Idle: {formatTime(displayIdleTime)}</span>
          </div>
        </div>

        {activityTimeline.length === 0 ? (
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 text-sm text-gray-600 dark:text-gray-400">
            No activity yet
          </div>
        ) : (
          <div className="space-y-2">
            {(() => {
              const getMinutes = (timeStr) => {
                const [h, m] = timeStr.split(':').map(Number);
                return h * 60 + m;
              };

              // Fixed range: 09:00 to 00:00 (midnight)
              const dayStart = 9 * 60;
              const dayEnd = 24 * 60;
              const dayDuration = dayEnd - dayStart;

              return (
                <>
                  <div className="flex text-[10px] md:text-xs text-gray-400 dark:text-gray-500 mb-1 justify-between px-1">
                    <span>09:00</span>
                    <span>12:00</span>
                    <span>15:00</span>
                    <span>18:00</span>
                    <span>21:00</span>
                    <span>00:00</span>
                  </div>

                  <div className="relative h-10 md:h-12 bg-red-400/20 dark:bg-red-500/10 rounded-lg overflow-hidden border border-gray-100 dark:border-gray-700">
                    {/* Render idle background for the entire range */}
                    <div className="absolute inset-0 bg-red-400 dark:bg-red-500 opacity-20" />

                    {activityTimeline.map((segment, index) => {
                      // Prefer the ISO timestamp so the bar uses the viewer's local time,
                      // whatever timezone the server runs in.
                      const timeStr = segment.timestamp
                        ? new Date(segment.timestamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
                        : (segment.time || '00:00');
                      const startMinutes = getMinutes(timeStr);
                      
                      // Calculate position relative to the fixed range
                      const left = ((startMinutes - dayStart) / dayDuration) * 100;
                      const width = ((segment.duration || 0) / dayDuration) * 100;

                      // Only render if within 09:00 - 24:00
                      if (left + width < 0 || left > 100) return null;

                      return (
                        <div
                          key={index}
                          className={`absolute top-0 h-full ${segment.status === 'active' ? 'bg-green-500 dark:bg-green-400' : 'bg-red-400 dark:bg-red-500'}`}
                          style={{ 
                            left: `${Math.max(0, left)}%`, 
                            width: `${Math.min(100 - left, width)}%`,
                            zIndex: segment.status === 'active' ? 2 : 1
                          }}
                          title={`${timeStr} - ${segment.status} (${segment.duration || 0}m)`}
                        />
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 md:p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-base md:text-lg font-semibold text-gray-900 dark:text-white">My Screenshots</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Auto-captured every 10 minutes</p>
          </div>

          <Tabs value={timeFilter} onValueChange={(v) => setTimeFilter(v)}>
            <TabsList className="dark:bg-gray-900">
              <TabsTrigger value="today" className="dark:data-[state=active]:bg-gray-700 dark:text-gray-400 dark:data-[state=active]:text-white">
                Today
              </TabsTrigger>
              <TabsTrigger value="week" className="dark:data-[state=active]:bg-gray-700 dark:text-gray-400 dark:data-[state=active]:text-white">
                Last 7 Days
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-900/30 rounded-lg p-4 mb-6 flex items-start gap-3">
          <Activity className="text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" size={20} />
          <div>
            <p className="text-sm font-medium text-blue-900 dark:text-blue-300">Screenshot Retention Policy</p>
            <p className="text-sm text-blue-700 dark:text-blue-400 mt-1">Screenshots are automatically deleted after 7 days to save storage space.</p>
          </div>
        </div>

        {filteredScreenshots.length === 0 ? (
          <div className="text-center py-8 md:py-12">
            <div className="w-12 h-12 md:w-16 md:h-16 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
              <Calendar size={24} className="text-gray-400 dark:text-gray-500 md:w-8 md:h-8" />
            </div>
            <h3 className="text-base md:text-lg font-medium text-gray-900 dark:text-white mb-2">No screenshots yet</h3>
            <p className="text-sm md:text-base text-gray-500 dark:text-gray-400">
              {myPresence === 'online' ? 'Screenshots will appear here as they are captured.' : 'No screenshots available'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
          {filteredScreenshots.map((screenshot) => (
            <div key={screenshot.id} className="group relative cursor-pointer" onClick={() => setSelectedImage(screenshot.image_url)}>
              <div className="aspect-video bg-gray-100 dark:bg-gray-700 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-600">
                <img
                  src={screenshot.image_url}
                  alt={`Screenshot at ${new Date(screenshot.timestamp).toLocaleTimeString()}`}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                <p className="font-medium text-gray-700 dark:text-gray-300">
                  {new Date(screenshot.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </p>
                <p>{new Date(screenshot.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</p>
              </div>
            </div>
          ))}
        </div>
        )}
      </div>

      {selectedImage && (
        <div 
          className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
        >
          <img 
            src={selectedImage} 
            alt="Selected screenshot" 
            className="max-w-full max-h-full rounded-lg shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
