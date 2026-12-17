import { describe, expect, it, vi } from 'vitest';
import type { AuthDeps, KeyValueStore } from './spotifyAuth';
import { getPlaybackState, NoDeviceError, NotSignedInError, pause, playTrack } from './spotifyPlayer';

function signedInStore(): KeyValueStore {
  const map = new Map([
    ['jj-randomizer.spotify', JSON.stringify({ accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 })],
  ]);
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const res = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

function deps(fetch: ReturnType<typeof vi.fn>, storage = signedInStore()): AuthDeps {
  return { fetch: fetch as unknown as typeof globalThis.fetch, storage, now: () => Date.now(), clientId: 'c' };
}

describe('playTrack', () => {
  it('plays the track from the start on the active device', async () => {
    const fetch = vi.fn().mockResolvedValue(res(204));
    await playTrack('abc', deps(fetch));
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.spotify.com/v1/me/player/play');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ uris: ['spotify:track:abc'], position_ms: 0 });
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('falls back to an open device (phone first) when none is active', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(res(404, { error: { status: 404, reason: 'NO_ACTIVE_DEVICE' } }))
      .mockResolvedValueOnce(
        res(200, {
          devices: [
            { id: 'laptop', type: 'Computer' },
            { id: 'phone', type: 'Smartphone' },
          ],
        }),
      )
      .mockResolvedValueOnce(res(204));
    await playTrack('abc', deps(fetch));
    expect(fetch.mock.calls[2][0]).toBe('https://api.spotify.com/v1/me/player/play?device_id=phone');
  });

  it('says so when Spotify is not open anywhere', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(res(404, { error: { status: 404, reason: 'NO_ACTIVE_DEVICE' } }))
      .mockResolvedValueOnce(res(200, { devices: [] }));
    await expect(playTrack('abc', deps(fetch))).rejects.toBeInstanceOf(NoDeviceError);
  });

  it('asks to sign in again when there is no sign-in', async () => {
    const empty: KeyValueStore = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    await expect(playTrack('abc', deps(vi.fn(), empty))).rejects.toBeInstanceOf(NotSignedInError);
  });
});

describe('pause', () => {
  it('pauses, and treats "nothing playing" as fine', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(res(204)).mockResolvedValueOnce(res(404, { error: { status: 404 } }));
    await pause(deps(fetch));
    await expect(pause(deps(fetch))).resolves.toBeUndefined();
    expect(fetch.mock.calls[0][0]).toBe('https://api.spotify.com/v1/me/player/pause');
  });
});

describe('getPlaybackState', () => {
  it('reads the current track', async () => {
    const fetch = vi.fn().mockResolvedValue(
      res(200, {
        is_playing: true,
        progress_ms: 12_000,
        device: { name: 'iPhone' },
        item: { id: 't1', name: 'Song', duration_ms: 200_000, artists: [{ name: 'A' }, { name: 'B' }] },
      }),
    );
    expect(await getPlaybackState(deps(fetch))).toEqual({
      isPlaying: true,
      trackId: 't1',
      title: 'Song',
      artist: 'A, B',
      progressMs: 12_000,
      durationMs: 200_000,
      deviceName: 'iPhone',
    });
  });

  it('returns null when nothing is playing', async () => {
    expect(await getPlaybackState(deps(vi.fn().mockResolvedValue(res(204))))).toBeNull();
  });
});

describe('playTrack with the in-app player', () => {
  it('plays on the in-app device when it is ready', async () => {
    const fetch = vi.fn().mockResolvedValue(res(204));
    expect(await playTrack('abc', deps(fetch), 'web-device')).toBe('in-app');
    expect(fetch.mock.calls[0][0]).toBe('https://api.spotify.com/v1/me/player/play?device_id=web-device');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to the Spotify app when the in-app device fails', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(res(404, { error: { status: 404, message: 'Device not found' } }))
      .mockResolvedValueOnce(res(204));
    expect(await playTrack('abc', deps(fetch), 'web-device')).toBe('spotify-app');
    expect(fetch.mock.calls[1][0]).toBe('https://api.spotify.com/v1/me/player/play');
  });
});
