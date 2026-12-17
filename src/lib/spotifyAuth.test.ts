import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  buildAuthorizeUrl,
  codeChallenge,
  getAccessToken,
  handleRedirect,
  loadTokens,
  redirectUri,
  type AuthDeps,
  type KeyValueStore,
} from './spotifyAuth';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function deps(overrides: Partial<AuthDeps> = {}): AuthDeps {
  return {
    fetch: vi.fn(),
    storage: memoryStore(),
    now: () => 1_000_000,
    clientId: 'client-123',
    ...overrides,
  };
}

const TOKEN_KEY = 'jj-randomizer.spotify';
const PENDING_KEY = 'jj-randomizer.spotify-pending';

describe('PKCE', () => {
  it('makes the S256 challenge: base64url(sha256(verifier)), checked against Node crypto', async () => {
    for (const verifier of ['abc', 'dBjftJeZ4CVP-mJ92K9pnRDB-jtSj0z8VDPqFnfBwHg', 'x'.repeat(128)]) {
      const expected = createHash('sha256').update(verifier).digest('base64url');
      expect(await codeChallenge(verifier)).toBe(expected);
    }
  });

  it('asks only for playback scopes, with S256', () => {
    const url = new URL(
      buildAuthorizeUrl({ clientId: 'c', redirectUri: 'https://x.test/app/', challenge: 'ch', state: 'st' }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(url.searchParams.get('scope')).toBe(
      'user-read-playback-state user-modify-playback-state streaming user-read-email user-read-private',
    );
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe('https://x.test/app/');
  });

  it('uses this page as the redirect address', () => {
    expect(redirectUri({ origin: 'https://anisiai.github.io', pathname: '/jj-randomizer/' })).toBe(
      'https://anisiai.github.io/jj-randomizer/',
    );
    expect(redirectUri({ origin: 'https://anisiai.github.io', pathname: '/jj-randomizer/index.html' })).toBe(
      'https://anisiai.github.io/jj-randomizer/',
    );
  });
});

describe('handleRedirect', () => {
  it('exchanges the code, stores tokens and cleans the address', async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse({ access_token: 'a1', refresh_token: 'r1', expires_in: 3600 }));
    const storage = memoryStore({ [PENDING_KEY]: JSON.stringify({ verifier: 'v', state: 's' }) });
    const clean = vi.fn();
    const result = await handleRedirect('https://x.test/app/?code=abc&state=s', deps({ fetch, storage }), clean);

    expect(result).toBe('signed-in');
    expect(clean).toHaveBeenCalledWith('https://x.test/app/');
    const body = fetch.mock.calls[0][1].body as URLSearchParams;
    expect(body.get('code_verifier')).toBe('v');
    expect(body.get('redirect_uri')).toBe('https://x.test/app/');
    expect(loadTokens(storage)).toEqual({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 1_000_000 + 3_600_000 });
  });

  it('refuses a mismatched state', async () => {
    const fetch = vi.fn();
    const storage = memoryStore({ [PENDING_KEY]: JSON.stringify({ verifier: 'v', state: 's' }) });
    expect(await handleRedirect('https://x.test/?code=abc&state=other', deps({ fetch, storage }), () => {})).toBe(
      'failed',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does nothing on a normal page load', async () => {
    expect(await handleRedirect('https://x.test/app/', deps(), () => {})).toBe('none');
  });
});

describe('getAccessToken', () => {
  const stored = (expiresAt: number) =>
    memoryStore({ [TOKEN_KEY]: JSON.stringify({ accessToken: 'old', refreshToken: 'r1', expiresAt }) });

  it('returns the stored token while it is valid', async () => {
    const fetch = vi.fn();
    expect(await getAccessToken(deps({ fetch, storage: stored(1_000_000 + 600_000) }))).toBe('old');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refreshes when expired and keeps the rotated refresh token', async () => {
    const storage = stored(1_000_000 - 1);
    const fetch = vi.fn().mockResolvedValue(jsonResponse({ access_token: 'new', refresh_token: 'r2', expires_in: 3600 }));
    expect(await getAccessToken(deps({ fetch, storage }))).toBe('new');
    expect(loadTokens(storage)?.refreshToken).toBe('r2');
  });

  it('signs out on invalid_grant (expired after 6 months)', async () => {
    const storage = stored(0);
    const fetch = vi.fn().mockResolvedValue(jsonResponse({ error: 'invalid_grant' }, 400));
    expect(await getAccessToken(deps({ fetch, storage }))).toBeNull();
    expect(loadTokens(storage)).toBeNull();
  });

  it('keeps the sign-in when offline', async () => {
    const storage = stored(0);
    const fetch = vi.fn().mockRejectedValue(new TypeError('offline'));
    expect(await getAccessToken(deps({ fetch, storage }))).toBeNull();
    expect(loadTokens(storage)).not.toBeNull();
  });

  it('runs one refresh for parallel callers', async () => {
    const storage = stored(0);
    const fetch = vi.fn().mockResolvedValue(jsonResponse({ access_token: 'new', refresh_token: 'r2', expires_in: 3600 }));
    const d = deps({ fetch, storage });
    const [a, b] = await Promise.all([getAccessToken(d), getAccessToken(d)]);
    expect([a, b]).toEqual(['new', 'new']);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('canPlayInBrowser', () => {
  it('needs the streaming scope, so older sign-ins are asked to reconnect', async () => {
    const { canPlayInBrowser } = await import('./spotifyAuth');
    const store = (scope?: string) =>
      memoryStore({ [TOKEN_KEY]: JSON.stringify({ accessToken: 'a', refreshToken: 'r', expiresAt: 1, scope }) });
    expect(canPlayInBrowser(store())).toBe(false);
    expect(canPlayInBrowser(store('user-read-playback-state user-modify-playback-state'))).toBe(false);
    expect(canPlayInBrowser(store('streaming user-read-email user-read-private'))).toBe(true);
  });

  it('keeps the granted scope across refreshes', async () => {
    const storage = memoryStore({
      [TOKEN_KEY]: JSON.stringify({ accessToken: 'old', refreshToken: 'r1', expiresAt: 0, scope: 'streaming' }),
    });
    const fetch = vi.fn().mockResolvedValue(jsonResponse({ access_token: 'new', expires_in: 3600 }));
    await getAccessToken(deps({ fetch, storage }));
    expect(loadTokens(storage)?.scope).toBe('streaming');
  });
});
