/**
 * Keeps the screen on during a round, where the browser supports it.
 * Browsers drop the lock when the tab is hidden, so call `acquire` again when it becomes visible.
 */
export function createWakeLock() {
  let sentinel: WakeLockSentinel | null = null;

  return {
    async acquire() {
      if (!('wakeLock' in navigator) || sentinel) return;
      try {
        sentinel = await navigator.wakeLock.request('screen');
        sentinel.addEventListener('release', () => {
          sentinel = null;
        });
      } catch {
        // Not allowed right now (e.g. low battery mode): the round still works.
      }
    },
    async release() {
      try {
        await sentinel?.release();
      } catch {
        // already released
      }
      sentinel = null;
    },
  };
}
