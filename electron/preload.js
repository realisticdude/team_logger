const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Work timer: tracking (heartbeats + screenshots) runs only between start and stop.
  startTimer: () => ipcRenderer.invoke('timer:start'), // also resumes after a break
  takeBreak: () => ipcRenderer.invoke('timer:break'),
  stopTimer: () => ipcRenderer.invoke('timer:stop'),
  getTimerStatus: () => ipcRenderer.invoke('timer:status'),
  // Called whenever the timer changes (also from the tray menu). Returns an unsubscribe function.
  onTimerStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('timer:status', listener);
    return () => ipcRenderer.removeListener('timer:status', listener);
  },
});
