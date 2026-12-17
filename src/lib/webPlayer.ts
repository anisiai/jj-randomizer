/**
 * Spotify's Web Playback SDK: makes this page itself a Spotify device, so music plays
 * in the browser and the Spotify app doesn't have to be awake. Needs Premium and the
 * `streaming` scope. If it can't start, the app falls back to controlling the Spotify app.
 */
import { getAccessToken } from './spotifyAuth';

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
const PLAYER_NAME = 'J&J Randomizer';

type SpotifyPlayer = {
  connect(): Promise<boolean>;
  disconnect(): void;
  activateElement?(): Promise<void>;
  addListener(event: string, cb: (payload: any) => void): boolean;
};

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: { Player: new (options: unknown) => SpotifyPlayer };
  }
}

export type WebPlayerStatus = 'off' | 'loading' | 'ready' | 'failed';

let player: SpotifyPlayer | null = null;
let deviceId: string | null = null;
let status: WebPlayerStatus = 'off';
let failure: string | null = null;
let waiters: (() => void)[] = [];

function settle(next: WebPlayerStatus, message: string | null = null) {
  status = next;
  failure = message;
  waiters.forEach((w) => w());
  waiters = [];
}

function loadScript(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onerror = () => reject(new Error('Could not load Spotify’s player'));
    document.head.appendChild(script);
  });
}

/** Start the in-page player once. Safe to call repeatedly. */
export async function initWebPlayer(): Promise<void> {
  if (status === 'loading' || status === 'ready') return;
  status = 'loading';
  try {
    await loadScript();
    player = new window.Spotify!.Player({
      name: PLAYER_NAME,
      getOAuthToken: (cb: (token: string) => void) => {
        void getAccessToken().then((token) => token && cb(token));
      },
      volume: 0.9,
    });
    player.addListener('ready', ({ device_id }: { device_id: string }) => {
      deviceId = device_id;
      settle('ready');
    });
    player.addListener('not_ready', () => {
      deviceId = null;
      settle('failed', 'Spotify’s in-app player went offline');
    });
    for (const event of ['initialization_error', 'authentication_error', 'account_error']) {
      player.addListener(event, ({ message }: { message: string }) => settle('failed', message));
    }
    const connected = await player.connect();
    if (!connected) settle('failed', 'Spotify’s in-app player could not connect');
  } catch (error) {
    settle('failed', error instanceof Error ? error.message : String(error));
  }
}

/**
 * Must run inside a tap: mobile browsers only allow audio that a tap started.
 * Call it first thing in the click handler, before any `await`.
 */
export function activateWebPlayer(): void {
  try {
    void player?.activateElement?.();
  } catch {
    // older SDK builds have no activateElement; nothing to do
  }
}

/** The in-page device ID, waiting up to `ms` for the player to get ready. Null means: use the fallback. */
export function waitForWebDevice(ms = 4000): Promise<string | null> {
  if (status === 'ready') return Promise.resolve(deviceId);
  if (status !== 'loading') return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), ms);
    waiters.push(() => {
      window.clearTimeout(timer);
      resolve(status === 'ready' ? deviceId : null);
    });
  });
}

export function webPlayerState(): { status: WebPlayerStatus; failure: string | null } {
  return { status, failure };
}

export function stopWebPlayer(): void {
  player?.disconnect();
  player = null;
  deviceId = null;
  settle('off');
}
