/**
 * Controls playback on your Spotify app (phone, laptop or speaker) through the Web API.
 * The Web API plays nothing itself: a Spotify device has to be open somewhere.
 */
import { defaultDeps, getAccessToken, type AuthDeps } from './spotifyAuth';

const API = 'https://api.spotify.com/v1';

export class NotSignedInError extends Error {
  constructor() {
    super('Spotify sign-in has expired. Connect Spotify again.');
  }
}
export class NoDeviceError extends Error {
  constructor() {
    super('No Spotify device found. Open Spotify on your phone, then try again.');
  }
}
export class PremiumRequiredError extends Error {
  constructor() {
    super('Spotify playback controls need a Premium account.');
  }
}
export class PlaybackError extends Error {}

export type PlaybackState = {
  isPlaying: boolean;
  trackId: string | null;
  title: string;
  artist: string;
  progressMs: number;
  durationMs: number;
  deviceName: string | null;
};

async function call(
  deps: AuthDeps,
  path: string,
  init: RequestInit = {},
  retried = false,
): Promise<Response> {
  const token = await getAccessToken(deps, { forceRefresh: retried });
  if (!token) throw new NotSignedInError();
  const response = await deps.fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  });
  if (response.status === 401 && !retried) return call(deps, path, init, true);
  if (response.status === 401) throw new NotSignedInError();
  return response;
}

async function readError(response: Response): Promise<{ status: number; reason?: string; message?: string }> {
  const data = await response.json().catch(() => ({}));
  return { status: response.status, reason: data?.error?.reason, message: data?.error?.message };
}

function throwFor(error: { status: number; reason?: string; message?: string }): never {
  if (error.status === 404 || error.reason === 'NO_ACTIVE_DEVICE') throw new NoDeviceError();
  if (error.status === 403 && error.reason === 'PREMIUM_REQUIRED') throw new PremiumRequiredError();
  throw new PlaybackError(error.message ?? `Spotify answered ${error.status}`);
}

/**
 * Plays one track from the start.
 * 1. On `preferredDeviceId` (this page's own in-app player) when given.
 * 2. Otherwise, or if that fails, on whatever Spotify device is active.
 * 3. If none is active but Spotify is open somewhere, on that device (the phone first).
 * Returns where it ended up playing.
 */
export async function playTrack(
  trackId: string,
  deps: AuthDeps = defaultDeps(),
  preferredDeviceId?: string | null,
): Promise<'in-app' | 'spotify-app'> {
  const body = JSON.stringify({ uris: [`spotify:track:${trackId}`], position_ms: 0 });

  if (preferredDeviceId) {
    const inApp = await call(deps, `/me/player/play?device_id=${encodeURIComponent(preferredDeviceId)}`, {
      method: 'PUT',
      body,
    });
    if (inApp.ok) return 'in-app';
    // fall through to the Spotify app
  }

  let response = await call(deps, '/me/player/play', { method: 'PUT', body });
  if (response.ok) return 'spotify-app';

  const error = await readError(response);
  if (error.status !== 404 && error.reason !== 'NO_ACTIVE_DEVICE') throwFor(error);

  const devicesResponse = await call(deps, '/me/player/devices');
  const devices: { id: string | null; type: string; is_restricted?: boolean }[] = devicesResponse.ok
    ? ((await devicesResponse.json()).devices ?? [])
    : [];
  const usable = devices.filter((d) => d.id && !d.is_restricted);
  const device = usable.find((d) => d.type === 'Smartphone') ?? usable[0];
  if (!device) throw new NoDeviceError();

  response = await call(deps, `/me/player/play?device_id=${encodeURIComponent(device.id!)}`, { method: 'PUT', body });
  if (!response.ok) throwFor(await readError(response));
  return 'spotify-app';
}

export async function pause(deps: AuthDeps = defaultDeps()): Promise<void> {
  const response = await call(deps, '/me/player/pause', { method: 'PUT' });
  // Already paused or nothing playing: that's the state we wanted.
  if (!response.ok && response.status !== 403 && response.status !== 404) throwFor(await readError(response));
}

export async function resume(deps: AuthDeps = defaultDeps()): Promise<void> {
  const response = await call(deps, '/me/player/play', { method: 'PUT' });
  if (!response.ok) throwFor(await readError(response));
}

export async function restart(deps: AuthDeps = defaultDeps()): Promise<void> {
  const response = await call(deps, '/me/player/seek?position_ms=0', { method: 'PUT' });
  if (!response.ok) throwFor(await readError(response));
}

/** What's playing right now, or null when nothing is. */
export async function getPlaybackState(deps: AuthDeps = defaultDeps()): Promise<PlaybackState | null> {
  const response = await call(deps, '/me/player');
  if (response.status === 204 || !response.ok) return null;
  const data = await response.json().catch(() => null);
  if (!data) return null;
  const item = data.item;
  return {
    isPlaying: Boolean(data.is_playing),
    trackId: item?.id ?? null,
    title: item?.name ?? 'Unknown track',
    artist: (item?.artists ?? []).map((a: { name: string }) => a.name).join(', '),
    progressMs: data.progress_ms ?? 0,
    durationMs: item?.duration_ms ?? 0,
    deviceName: data.device?.name ?? null,
  };
}
