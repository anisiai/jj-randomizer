import { expect, test, type Page } from '@playwright/test';

/** Pretend to be signed in, and answer Spotify's API from the test instead of the network. */
async function fakeSpotify(page: Page, options: { noDevice?: boolean } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  let playing = false;

  await page.addInitScript(() => {
    localStorage.setItem(
      'jj-randomizer.spotify',
      JSON.stringify({ accessToken: 'test-token', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 }),
    );
  });

  await page.route('https://api.spotify.com/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/v1', '') + url.search;
    calls.push({ method: request.method(), path, body: request.postDataJSON?.() ?? null });

    if (path.startsWith('/me/player/play')) {
      if (options.noDevice) {
        return route.fulfill({ status: 404, json: { error: { status: 404, reason: 'NO_ACTIVE_DEVICE' } } });
      }
      playing = true;
      return route.fulfill({ status: 204 });
    }
    if (path === '/me/player/devices') return route.fulfill({ json: { devices: [] } });
    if (path === '/me/player/pause') {
      playing = false;
      return route.fulfill({ status: 204 });
    }
    if (path === '/me/player') {
      return route.fulfill({
        json: {
          is_playing: playing,
          progress_ms: 1000,
          device: { name: 'Test phone' },
          item: { id: 'sample01', name: 'Playing song', duration_ms: 200_000, artists: [{ name: 'Test artist' }] },
        },
      });
    }
    return route.fulfill({ status: 204 });
  });

  return calls;
}

test('connected: Start round plays the drawn song, and the round end pauses it', async ({ page }) => {
  const calls = await fakeSpotify(page);
  await page.clock.install();
  await page.goto('/');

  await expect(page.getByText('Spotify connected')).toBeVisible();
  await page.getByRole('button', { name: 'Spin' }).click();
  await page.getByRole('button', { name: 'Start round' }).click();

  await expect(page.getByTestId('clock')).toHaveText('2:00');
  const play = calls.find((c) => c.method === 'PUT' && c.path === '/me/player/play');
  expect(play?.body).toMatchObject({ uris: [expect.stringMatching(/^spotify:track:/)], position_ms: 0 });

  const nowPlaying = page.getByRole('region', { name: 'Now playing' });
  await expect(nowPlaying).toContainText('Test phone');
  await expect(nowPlaying).toContainText('Playing song');

  await page.clock.runFor(121_000);
  await expect(page.getByTestId('clock')).toHaveText('Done');
  await expect.poll(() => calls.some((c) => c.path === '/me/player/pause')).toBe(true);
});

test('connected but Spotify is not open: explains, and can start without music', async ({ page }) => {
  await fakeSpotify(page, { noDevice: true });
  await page.goto('/');

  await page.getByRole('button', { name: 'Spin' }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByRole('alert')).toContainText("Spotify isn't awake");
  await expect(page.getByRole('link', { name: 'Open Spotify' })).toHaveAttribute('href', /open\.spotify\.com/);

  await page.getByRole('button', { name: 'Start without music' }).click();
  await expect(page.getByTestId('clock')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Now playing' })).toHaveCount(0);
});

test('not connected: shows Connect Spotify and never calls the API', async ({ page }) => {
  let apiCalls = 0;
  await page.route('https://api.spotify.com/**', (route) => {
    apiCalls++;
    return route.abort();
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Connect Spotify' })).toBeVisible();
  await page.getByRole('button', { name: 'Spin' }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByTestId('clock')).toBeVisible();
  expect(apiCalls).toBe(0);
});

test('Connect Spotify sends you to Spotify with PKCE and playback-only scopes', async ({ page }) => {
  let authorizeUrl: URL | null = null;
  await page.route('https://accounts.spotify.com/**', (route) => {
    authorizeUrl = new URL(route.request().url());
    return route.fulfill({ status: 200, body: 'Spotify consent screen (test)' });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect Spotify' }).click();
  await expect.poll(() => authorizeUrl?.pathname).toBe('/authorize');

  const params = authorizeUrl!.searchParams;
  expect(params.get('client_id')).toBe('3bf719747814460a9f1c3bc305d6dfce');
  expect(params.get('code_challenge_method')).toBe('S256');
  expect(params.get('scope')).toBe('user-read-playback-state user-modify-playback-state');
  expect(params.get('redirect_uri')).toBe('http://127.0.0.1:4173/');
});
