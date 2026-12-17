// Tiny .env reader/writer, so the scripts need no extra packages.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ENV_PATH = fileURLToPath(new URL('../.env', import.meta.url));

export function readEnv() {
  const values = {};
  if (existsSync(ENV_PATH)) {
    for (const line of readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
  // Real environment variables (e.g. GitHub Actions secrets) win over the file.
  for (const key of ['SPOTIFY_CLIENT_ID', 'SPOTIFY_PLAYLIST_ID', 'SPOTIFY_REFRESH_TOKEN']) {
    if (process.env[key]) values[key] = process.env[key];
  }
  return values;
}

/** Sets one key in .env, keeping every other line as it is. */
export function writeEnvValue(key, value) {
  const lines = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8').split(/\r?\n/) : [];
  const index = lines.findIndex((line) => line.trim().startsWith(`${key}=`));
  if (index >= 0) lines[index] = `${key}=${value}`;
  else lines.push(`${key}=${value}`);
  writeFileSync(ENV_PATH, lines.join('\n').replace(/\n*$/, '\n'), { mode: 0o600 });
}

export function requireValue(env, key, hint) {
  if (!env[key]) {
    console.error(`Missing ${key} in .env. ${hint}`);
    process.exit(1);
  }
  return env[key];
}
