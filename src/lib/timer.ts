/**
 * Seconds left in a round, worked out from when it started rather than by counting ticks.
 * Phones slow down timers in background tabs (for example while Spotify is in front),
 * so counting ticks drifts; comparing clock times does not.
 */
export function secondsLeft(startedAt: number, now: number, roundSec: number): number {
  const elapsed = Math.max(0, now - startedAt) / 1000;
  return Math.max(0, Math.ceil(roundSec - elapsed));
}

export function formatClock(totalSec: number): string {
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
