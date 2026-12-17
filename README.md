# J&J Randomizer

A phone app for practising Brazilian zouk **Jack & Jill** on your own. Tap **Spin** to get a random song from your Spotify playlist and a random challenge, open the song in Spotify, then tap **Start round** for a timed round.

<!-- WHY I BUILT IT: write this part in your own words. -->

## How it picks

- **Songs** come from a shuffle-bag: every song plays once before any repeats, and the same song never plays twice in a row.
- **Challenges** are grouped by the five [BZDC Jack & Jill judging criteria](https://www.brazilianzoukcouncil.com/rules/judge-criteria). Each spin picks a category by its judging weight (Technique 40%, Timing 20%, Teamwork 20%, Difficulty 10%, Presentation 10%), then a challenge from that category's own shuffle-bag.
- The randomness takes a seed, so the tests in `src/lib/pickNext.test.ts` are repeatable.

The round timer works from the start time, not by counting ticks, so it stays right when the phone slows down the tab while Spotify is in front. The screen stays on during a round where the browser supports it.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run test:e2e   # Spin → Start round → countdown (Playwright)
```

## Your Spotify playlist

The app reads `src/data/songs.json`. It ships with 10 sample tracks; replace them with your playlist:

1. In the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), open your app and add the redirect URI `http://127.0.0.1:8888/callback`. Development (Personal tier) apps need a Spotify Premium account.
2. Copy `.env.example` to `.env` and fill in `SPOTIFY_CLIENT_ID` and `SPOTIFY_PLAYLIST_ID` (the part of the playlist link between `/playlist/` and `?si=`).
3. `npm run spotify:login` opens Spotify's consent screen once and saves a refresh token to `.env`. It uses PKCE, so no Client Secret is needed, and it only asks for read access to playlists.
4. `npm run spotify:sync` writes `src/data/songs.json`. Commit it and push.

Spotify refresh tokens expire 6 months after you sign in. When that happens, the sync stops with a message and leaves the last `songs.json` in place; run `npm run spotify:login` again.

`.env` is git-ignored. Never commit it or paste its values anywhere.

## Play songs from the app (Spotify Premium)

Tap **Connect Spotify** once per browser. After that, **Start round** plays the drawn song from the start on your Spotify app and starts the countdown in the same tap. During a round you see what's playing, with pause/resume and restart; the song pauses when the round ends.

- Sign-in is PKCE in the browser (`src/lib/spotifyAuth.ts`): no Client Secret, and it asks only for `user-read-playback-state` and `user-modify-playback-state`. Tokens stay in the browser and refresh themselves; after Spotify's 6-month limit the app shows **Connect Spotify** again.
- Playback goes through the Web API (`src/lib/spotifyPlayer.ts`), so Spotify must be open on some device. If none is active, the app picks an open one (your phone first) or tells you to open Spotify, with **Start without music** as a way out.
- Personal-tier apps allow up to five authorized users, so visitors who aren't signed in get the plain **Open in Spotify** link.
- Redirect URIs to register on the Spotify app: `https://anisiai.github.io/jj-randomizer/` and `http://127.0.0.1:5173/` (`npm run dev` serves on 127.0.0.1, because Spotify doesn't accept `localhost`).
- The Spotify API is mocked in the Playwright tests (`e2e/spotify.spec.ts`), so CI never touches a real account.

## Deploy

Pushing to `main` runs the tests and publishes to GitHub Pages (`.github/workflows/deploy.yml`). One-time setup: repo **Settings → Pages → Source: GitHub Actions**. Everything is free: GitHub Pages, GitHub Actions on a public repo, and open-source tools.

## Built with

Preact, TypeScript, Vite, Vitest, Playwright.

<!-- HOW I USED AI: write this part in your own words. -->

## Next

Heat mode, rotating challenges, streaks, marking challenges as tough, feel tags, scheduled playlist sync.
