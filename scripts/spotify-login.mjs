// One-time Spotify sign-in (Authorization Code with PKCE).
// Opens Spotify's consent screen, catches the redirect on 127.0.0.1:8888,
// and saves the refresh token to .env. No Client Secret is used.
//
// Run: npm run spotify:login
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { exec } from 'node:child_process';
import { readEnv, requireValue, writeEnvValue } from './env.mjs';

const REDIRECT_URI = 'http://127.0.0.1:8888/callback';
// Read-only access to playlists, including private and collaborative ones.
const SCOPES = 'playlist-read-private playlist-read-collaborative';

const env = readEnv();
const clientId = requireValue(env, 'SPOTIFY_CLIENT_ID', 'Copy it from your app in the Spotify Developer Dashboard.');

const base64url = (buffer) => buffer.toString('base64url');
const verifier = base64url(randomBytes(64));
const challenge = base64url(createHash('sha256').update(verifier).digest());
const state = base64url(randomBytes(16));

const authorizeUrl = new URL('https://accounts.spotify.com/authorize');
authorizeUrl.search = new URLSearchParams({
  response_type: 'code',
  client_id: clientId,
  scope: SCOPES,
  redirect_uri: REDIRECT_URI,
  code_challenge_method: 'S256',
  code_challenge: challenge,
  state,
}).toString();

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', REDIRECT_URI);
  if (url.pathname !== '/callback') {
    res.writeHead(404).end();
    return;
  }

  const finish = (status, message) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message);
    server.close();
  };

  if (url.searchParams.get('state') !== state) return finish(400, 'State mismatch. Run the login again.');
  const error = url.searchParams.get('error');
  if (error) {
    console.error(`Spotify said: ${error}`);
    return finish(400, `Spotify sign-in was not completed (${error}). You can close this tab.`);
  }

  try {
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: url.searchParams.get('code') ?? '',
        redirect_uri: REDIRECT_URI,
        client_id: clientId,
        code_verifier: verifier,
      }),
    });
    const data = await response.json();
    if (!response.ok || !data.refresh_token) {
      console.error('Token request failed:', data.error ?? response.status, data.error_description ?? '');
      return finish(500, 'Sign-in failed. Check the terminal. You can close this tab.');
    }
    writeEnvValue('SPOTIFY_REFRESH_TOKEN', data.refresh_token);
    console.log('Signed in. Refresh token saved to .env. Next: npm run spotify:sync');
    console.log('Note: Spotify refresh tokens expire 6 months after this sign-in.');
    finish(200, 'Signed in to Spotify. You can close this tab and go back to the terminal.');
  } catch (err) {
    console.error('Token request failed:', err);
    finish(500, 'Sign-in failed. Check the terminal.');
  }
});

server.listen(8888, '127.0.0.1', () => {
  console.log('Opening Spotify sign-in. If no browser opens, visit this link:\n');
  console.log(authorizeUrl.toString(), '\n');
  const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
  exec(`${opener} "${authorizeUrl.toString()}"`, () => {});
});
