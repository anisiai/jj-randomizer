// Reads your Spotify playlist and writes src/data/songs.json.
// If the sign-in has expired, stops with a message and leaves the last songs.json untouched.
//
// Run: npm run spotify:sync
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readEnv, requireValue, writeEnvValue } from './env.mjs';

const SONGS_PATH = fileURLToPath(new URL('../src/data/songs.json', import.meta.url));

const env = readEnv();
const clientId = requireValue(env, 'SPOTIFY_CLIENT_ID', 'Copy it from your app in the Spotify Developer Dashboard.');
const playlistId = requireValue(env, 'SPOTIFY_PLAYLIST_ID', 'Copy it from the playlist share link.');
const refreshToken = requireValue(env, 'SPOTIFY_REFRESH_TOKEN', 'Run npm run spotify:login first.');

async function getAccessToken() {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId }),
  });
  const data = await response.json();

  if (data.error === 'invalid_grant') {
    // Expired (6 months after sign-in) or revoked. Don't retry: sign in again.
    console.error('Your Spotify sign-in has expired or was revoked. Run: npm run spotify:login');
    console.error('songs.json was not changed, so the app keeps the last synced playlist.');
    process.exit(2);
  }
  if (!response.ok || !data.access_token) {
    console.error('Could not get an access token:', data.error ?? response.status, data.error_description ?? '');
    process.exit(1);
  }
  // With PKCE, Spotify may send a new refresh token. Keep it, or the next sync fails.
  if (data.refresh_token && data.refresh_token !== refreshToken && !process.env.SPOTIFY_REFRESH_TOKEN) {
    writeEnvValue('SPOTIFY_REFRESH_TOKEN', data.refresh_token);
  }
  return data.access_token;
}

async function fetchAllItems(accessToken) {
  const items = [];
  let url = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/items?limit=50`;
  while (url) {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (response.status === 429) {
      const wait = Number(response.headers.get('Retry-After') ?? '5');
      console.log(`Rate limited by Spotify, waiting ${wait} s…`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (!response.ok) {
      const body = await response.text();
      console.error(`Playlist request failed (${response.status}). songs.json was not changed.`);
      console.error(body.slice(0, 500));
      process.exit(1);
    }
    const page = await response.json();
    items.push(...(page.items ?? []));
    url = page.next;
  }
  return items;
}

const accessToken = await getAccessToken();
const entries = await fetchAllItems(accessToken);

const songs = entries
  // The /items endpoint may name the track `item` or `track`; accept both.
  .map((entry) => entry.item ?? entry.track)
  .filter((t) => t && t.type !== 'episode' && t.id && !t.is_local)
  .map((t) => ({
    id: t.id,
    title: t.name,
    artist: (t.artists ?? []).map((a) => a.name).join(', '),
    durationSec: Math.round((t.duration_ms ?? 0) / 1000),
    spotifyUrl: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
  }));

if (songs.length === 0) {
  console.error('The playlist returned no tracks, so songs.json was not changed. Check SPOTIFY_PLAYLIST_ID.');
  process.exit(1);
}

writeFileSync(SONGS_PATH, JSON.stringify(songs, null, 2) + '\n');
console.log(`Synced ${songs.length} songs to src/data/songs.json`);
