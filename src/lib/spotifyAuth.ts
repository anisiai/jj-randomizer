/**
 * Spotify sign-in in the browser (Authorization Code with PKCE).
 * No Client Secret: the Client ID is public by design.
 * Tokens live in localStorage, so you sign in once per browser; refresh tokens expire
 * 6 months after sign-in, after which `getAccessToken` returns null and the app asks again.
 */

export const SPOTIFY_CLIENT_ID: string =
  import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? '3bf719747814460a9f1c3bc305d6dfce';

/**
 * Only playback: see what's playing, control it, and play inside this page (`streaming`,
 * which Spotify's in-browser player also needs `user-read-email` and `user-read-private` for).
 * No library or playlist access.
 */
export const PLAYER_SCOPES =
  'user-read-playback-state user-modify-playback-state streaming user-read-email user-read-private';

const TOKEN_KEY = 'jj-randomizer.spotify';
const PENDING_KEY = 'jj-randomizer.spotify-pending';
const EXPIRY_MARGIN_MS = 60_000;

export type StoredTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms since epoch
  scope?: string; // what Spotify actually granted (missing on sign-ins from before in-app playback)
};

/** Minimal storage interface, so tests can pass an in-memory one. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type AuthDeps = {
  fetch: typeof fetch;
  storage: KeyValueStore;
  now: () => number;
  clientId: string;
};

export function defaultDeps(): AuthDeps {
  return {
    fetch: (...args) => fetch(...args),
    storage: safeStorage(() => window.localStorage),
    now: () => Date.now(),
    clientId: SPOTIFY_CLIENT_ID,
  };
}

/** localStorage can throw (private mode, blocked storage): fall back to memory. */
export function safeStorage(get: () => Storage): KeyValueStore {
  const memory = new Map<string, string>();
  const tryGet = () => {
    try {
      return get();
    } catch {
      return null;
    }
  };
  return {
    getItem: (k) => {
      try {
        return tryGet()?.getItem(k) ?? memory.get(k) ?? null;
      } catch {
        return memory.get(k) ?? null;
      }
    },
    setItem: (k, v) => {
      memory.set(k, v);
      try {
        tryGet()?.setItem(k, v);
      } catch {
        // memory copy is enough for this visit
      }
    },
    removeItem: (k) => {
      memory.delete(k);
      try {
        tryGet()?.removeItem(k);
      } catch {
        // nothing to remove
      }
    },
  };
}

/** The address Spotify sends you back to: this page, without query or hash. */
export function redirectUri(location: Pick<Location, 'origin' | 'pathname'>): string {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

export function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomString(byteLength = 64): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

/** PKCE S256 challenge for a verifier (RFC 7636). */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export function buildAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  challenge: string;
  state: string;
}): string {
  const url = new URL('https://accounts.spotify.com/authorize');
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: params.clientId,
    scope: PLAYER_SCOPES,
    redirect_uri: params.redirectUri,
    code_challenge_method: 'S256',
    code_challenge: params.challenge,
    state: params.state,
  }).toString();
  return url.toString();
}

/** Step 1: go to Spotify's consent screen. */
export async function startLogin(deps: AuthDeps = defaultDeps()): Promise<void> {
  const verifier = randomString();
  const state = randomString(16);
  deps.storage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }));
  const url = buildAuthorizeUrl({
    clientId: deps.clientId,
    redirectUri: redirectUri(window.location),
    challenge: await codeChallenge(verifier),
    state,
  });
  window.location.assign(url);
}

export type RedirectResult = 'none' | 'signed-in' | 'declined' | 'failed';

/** Step 2: back from Spotify. Exchanges the code for tokens and cleans the address bar. */
export async function handleRedirect(
  href: string,
  deps: AuthDeps = defaultDeps(),
  cleanUrl: (url: string) => void = (url) => window.history.replaceState(null, '', url),
): Promise<RedirectResult> {
  const url = new URL(href);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  if (!code && !error) return 'none';

  const cleaned = url.origin + url.pathname + url.hash;
  const pendingRaw = deps.storage.getItem(PENDING_KEY);
  deps.storage.removeItem(PENDING_KEY);
  cleanUrl(cleaned);

  if (error) return 'declined';
  let pending: { verifier: string; state: string } | null = null;
  try {
    pending = pendingRaw ? JSON.parse(pendingRaw) : null;
  } catch {
    pending = null;
  }
  if (!pending || pending.state !== url.searchParams.get('state')) return 'failed';

  const response = await deps.fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: code!,
      redirect_uri: redirectUri(url),
      client_id: deps.clientId,
      code_verifier: pending.verifier,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token || !data.refresh_token) return 'failed';
  saveTokens(deps, data, null);
  return 'signed-in';
}

export function loadTokens(storage: KeyValueStore): StoredTokens | null {
  try {
    const raw = storage.getItem(TOKEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as StoredTokens) : null;
    return parsed?.accessToken && parsed.refreshToken ? parsed : null;
  } catch {
    return null;
  }
}

function saveTokens(
  deps: AuthDeps,
  data: { access_token: string; refresh_token?: string; expires_in?: number; scope?: string },
  previousRefresh: string | null,
  previousScope?: string,
): StoredTokens {
  const tokens: StoredTokens = {
    accessToken: data.access_token,
    // PKCE refresh responses usually rotate the refresh token: always keep the newest.
    refreshToken: data.refresh_token ?? previousRefresh ?? '',
    expiresAt: deps.now() + (data.expires_in ?? 3600) * 1000,
    scope: data.scope ?? previousScope,
  };
  deps.storage.setItem(TOKEN_KEY, JSON.stringify(tokens));
  return tokens;
}

export function signOut(storage: KeyValueStore = defaultDeps().storage): void {
  storage.removeItem(TOKEN_KEY);
}

/** True when the sign-in allows playing inside this page (needs `streaming`). */
export function canPlayInBrowser(storage: KeyValueStore = defaultDeps().storage): boolean {
  return (loadTokens(storage)?.scope ?? '').split(' ').includes('streaming');
}

export function isSignedIn(storage: KeyValueStore = defaultDeps().storage): boolean {
  return loadTokens(storage) !== null;
}

let refreshing: Promise<string | null> | null = null;

/**
 * A valid access token, refreshed when it is about to expire.
 * Returns null when there is no sign-in or it has expired (invalid_grant): the caller shows "Connect Spotify".
 */
export async function getAccessToken(
  deps: AuthDeps = defaultDeps(),
  options: { forceRefresh?: boolean } = {},
): Promise<string | null> {
  const tokens = loadTokens(deps.storage);
  if (!tokens) return null;
  if (!options.forceRefresh && tokens.expiresAt - EXPIRY_MARGIN_MS > deps.now()) return tokens.accessToken;

  // One refresh at a time: two parallel refreshes would race on a rotating refresh token.
  refreshing ??= (async () => {
    try {
      const response = await deps.fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokens.refreshToken,
          client_id: deps.clientId,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (data.error === 'invalid_grant' || response.status === 400) {
        // Expired (6 months) or revoked: forget it; never retry with the same token.
        signOut(deps.storage);
        return null;
      }
      if (!response.ok || !data.access_token) return null; // temporary problem: keep the sign-in
      return saveTokens(deps, data, tokens.refreshToken, tokens.scope).accessToken;
    } catch {
      return null; // offline: keep the sign-in, try again later
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}
