import { useEffect, useRef, useState } from 'preact/hooks';
import songsData from './data/songs.json';
import { CATEGORY_HINTS, CATEGORY_WEIGHTS, CHALLENGES } from './data/challenges';
import { createRandomizer, spin, type Spin } from './lib/randomizer';
import { formatClock, secondsLeft } from './lib/timer';
import { createWakeLock } from './lib/wakeLock';
import {
  getPlaybackState,
  NoDeviceError,
  NotSignedInError,
  pause,
  playTrack,
  restart,
  resume,
  type PlaybackState,
} from './lib/spotifyPlayer';
import { useSpotify } from './lib/useSpotify';
import { activateWebPlayer, waitForWebDevice } from './lib/webPlayer';
import type { Song } from './types';

type Phase = 'ready' | 'spun' | 'running' | 'done';

const ROUND_OPTIONS = [60, 90, 120, 150, 180];
const DEFAULT_ROUND_SEC = 120;
const STORAGE_KEY = 'jj-randomizer.roundSec';
const POLL_MS = 3000;

function loadRoundSec(): number {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    return ROUND_OPTIONS.includes(saved) ? saved : DEFAULT_ROUND_SEC;
  } catch {
    return DEFAULT_ROUND_SEC;
  }
}

function saveRoundSec(value: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // storage unavailable: the setting just isn't remembered
  }
}

const ExternalIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
    <path d="M14 4h6v6" />
    <path d="M20 4l-9 9" />
    <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
  </svg>
);
const PlayIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5v14l11-7z" />
  </svg>
);
const PauseIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
  </svg>
);
const RestartIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
    <path d="M4 12a8 8 0 1 0 2.3-5.6" />
    <path d="M4 4v5h5" />
  </svg>
);

const RING_RADIUS = 132;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export function App() {
  const randomizer = useRef(createRandomizer(songsData as Song[], CHALLENGES));
  const wakeLock = useRef(createWakeLock());
  const spotify = useSpotify();

  const [phase, setPhase] = useState<Phase>('ready');
  const [current, setCurrent] = useState<Spin | null>(null);
  const [roundSec, setRoundSec] = useState(loadRoundSec);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [starting, setStarting] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [noDevice, setNoDevice] = useState(false);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [musicOn, setMusicOn] = useState(false); // this round started the music in Spotify
  const [playingWhere, setPlayingWhere] = useState<'in-app' | 'spotify-app' | null>(null);

  const left = phase === 'running' ? secondsLeft(startedAt, now, roundSec) : roundSec;

  const handleSpotifyError = (error: unknown) => {
    if (error instanceof NotSignedInError) {
      spotify.markSignedOut('Your Spotify sign-in has expired. Connect Spotify again.');
      return;
    }
    if (error instanceof NoDeviceError) {
      setNoDevice(true);
      setPlayError(
        "Spotify isn't awake on this device. Tap Open Spotify, play any song for a second, then come back and tap Start round.",
      );
      return;
    }
    setPlayError(error instanceof Error ? error.message : 'Spotify could not start the song.');
  };

  // Tick while a round runs; the time left is always recomputed from the start time.
  useEffect(() => {
    if (phase !== 'running') return;
    const update = () => setNow(Date.now());
    const interval = window.setInterval(update, 250);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        update();
        void wakeLock.current.acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [phase]);

  // Now playing: ask Spotify every few seconds during a round, only while the page is visible.
  useEffect(() => {
    if (phase !== 'running' || !musicOn) return;
    let stopped = false;
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const state = await getPlaybackState();
        if (!stopped) setPlayback(state);
      } catch (error) {
        if (!stopped && error instanceof NotSignedInError) handleSpotifyError(error);
      }
    };
    void poll();
    const interval = window.setInterval(poll, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(interval);
    };
  }, [phase, musicOn]);

  const finishRound = () => {
    setPhase('done');
    void wakeLock.current.release();
    if (musicOn) {
      pause().catch(() => {}); // the round is over either way
      setPlayback((p) => (p ? { ...p, isPlaying: false } : p));
    }
  };

  useEffect(() => {
    if (phase === 'running' && left === 0) finishRound();
  }, [phase, left]);

  const doSpin = () => {
    activateWebPlayer(); // a tap: lets the in-app player make sound on phones
    const next = spin(randomizer.current, CATEGORY_WEIGHTS, Math.random);
    randomizer.current = next.state;
    setCurrent(next.result);
    setPlayError(null);
    setNoDevice(false);
    setPlayback(null);
    setMusicOn(false);
    setPhase('spun');
  };

  const beginCountdown = (withMusic: boolean) => {
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
    setMusicOn(withMusic);
    setPlayError(null);
    setPhase('running');
    void wakeLock.current.acquire();
  };

  /** Start round: with Spotify connected, the song starts and the countdown starts in the same tap. */
  const startRound = async () => {
    if (!current) return;
    if (!spotify.connected) {
      beginCountdown(false);
      return;
    }
    if (current.song.sample) {
      setPlayError("This is a sample song, so Spotify can't play it. Sync your playlist (npm run spotify:sync) to play real songs.");
      return;
    }
    activateWebPlayer(); // must happen inside the tap, before any await
    setStarting(true);
    setPlayError(null);
    setNoDevice(false);
    try {
      const webDevice = spotify.needsReconnect ? null : await waitForWebDevice();
      setPlayingWhere(await playTrack(current.song.id, undefined, webDevice));
      beginCountdown(true);
    } catch (error) {
      handleSpotifyError(error);
      if (error instanceof NotSignedInError) setPhase('spun');
    } finally {
      setStarting(false);
    }
  };

  const togglePlay = async () => {
    try {
      if (playback?.isPlaying) await pause();
      else await resume();
      setPlayback((p) => (p ? { ...p, isPlaying: !p.isPlaying } : p));
    } catch (error) {
      handleSpotifyError(error);
    }
  };

  const restartSong = async () => {
    try {
      await restart();
    } catch (error) {
      handleSpotifyError(error);
    }
  };

  const changeRound = (value: number) => {
    setRoundSec(value);
    saveRoundSec(value);
  };

  const notice = spotify.notice ? (
    <div class="notice" role="status">
      <span>{spotify.notice}</span>
      <button class="link-btn" onClick={spotify.clearNotice}>
        Dismiss
      </button>
    </div>
  ) : null;

  if (phase === 'ready' || !current) {
    return (
      <main class="screen">
        <header class="topbar">
          <span class="brand">J&amp;J Randomizer</span>
          <label class="round-setting">
            Round
            <select value={roundSec} onChange={(e) => changeRound(Number((e.target as HTMLSelectElement).value))}>
              {ROUND_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {formatClock(s)}
                </option>
              ))}
            </select>
          </label>
        </header>
        {notice}
        <div class="spotify-bar">
          {spotify.connected && spotify.needsReconnect ? (
            <>
              <span class="spotify-status spotify-status--muted">Reconnect once to play music right here</span>
              <button class="btn btn--small" onClick={spotify.connect}>
                Reconnect
              </button>
            </>
          ) : spotify.connected ? (
            <>
              <span class="spotify-status">
                <span class="dot" aria-hidden="true" />
                Spotify connected
              </span>
              <button class="link-btn" onClick={spotify.disconnect}>
                Disconnect
              </button>
            </>
          ) : (
            <>
              <span class="spotify-status spotify-status--muted">Play songs from here with Spotify Premium</span>
              <button class="btn btn--small" onClick={spotify.connect}>
                Connect Spotify
              </button>
            </>
          )}
        </div>
        <div class="deck">
          <div class="deck-card deck-card--back1" />
          <div class="deck-card deck-card--back2" />
          <div class="deck-card deck-card--front">
            <h1>Draw a song and a challenge</h1>
            <p>Like a real J&amp;J: you don't know what's coming.</p>
          </div>
        </div>
        <button class="btn btn--primary btn--huge" onClick={doSpin}>
          Spin
        </button>
      </main>
    );
  }

  const { song, challenge } = current;
  const weight = CATEGORY_WEIGHTS[challenge.category];

  if (phase === 'spun') {
    return (
      <main class="screen">
        {notice}
        <section class="song-row" aria-label="Song">
          <div class="song-text">
            <div class="song-title">{song.title}</div>
            <div class="song-artist">{song.artist}</div>
          </div>
          <a class="icon-btn" href={song.spotifyUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${song.title} in Spotify`}>
            <ExternalIcon />
          </a>
        </section>
        <section class="challenge-card challenge-card--grow" aria-label="Challenge">
          <span class="chip">
            {challenge.category} · {weight}%
          </span>
          <p class="challenge-text">{challenge.text}</p>
          <p class="challenge-hint">{CATEGORY_HINTS[challenge.category]}</p>
        </section>
        {playError && (
          <div class="notice notice--error notice--stack" role="alert">
            <span>{playError}</span>
            <div class="notice-actions">
              {noDevice && (
                <a class="btn btn--small" href={song.spotifyUrl} target="_blank" rel="noopener noreferrer">
                  Open Spotify
                </a>
              )}
              <button class="link-btn" onClick={() => beginCountdown(false)}>
                Start without music
              </button>
            </div>
          </div>
        )}
        <div class="button-row">
          <button class="btn btn--outline" onClick={doSpin} disabled={starting}>
            Spin again
          </button>
          <button class="btn btn--primary btn--wide" onClick={startRound} disabled={starting}>
            {starting ? 'Starting…' : 'Start round'}
          </button>
        </div>
      </main>
    );
  }

  const done = phase === 'done';
  const progress = done ? 1 : 1 - left / roundSec;
  const otherSong = playback?.trackId && playback.trackId !== song.id;

  return (
    <main class={musicOn ? 'screen screen--round' : 'screen'}>
      {notice}
      <div class={musicOn ? 'ring ring--compact' : 'ring'} role="timer" aria-label={done ? 'Round finished' : `${formatClock(left)} left`}>
        <svg width="300" height="300" viewBox="0 0 300 300" aria-hidden="true">
          <circle cx="150" cy="150" r={RING_RADIUS} class="ring-track" />
          <circle
            cx="150"
            cy="150"
            r={RING_RADIUS}
            class="ring-fill"
            stroke-dasharray={RING_LENGTH}
            stroke-dashoffset={RING_LENGTH * progress}
            transform="rotate(-90 150 150)"
          />
        </svg>
        <div class="ring-center">
          <div class={done ? 'clock clock--done' : 'clock'} data-testid="clock">
            {done ? 'Done' : formatClock(left)}
          </div>
          <div class="clock-label">{done ? 'Nice work' : 'left'}</div>
        </div>
      </div>

      {musicOn && (
        <section class="now-playing" aria-label="Now playing">
          <div class="song-text">
            <div class="now-label">
              {playingWhere === 'in-app'
                ? 'Playing in this app'
                : playback?.deviceName
                  ? `Playing on ${playback.deviceName}`
                  : 'Spotify'}
              {otherSong ? ' · a different song' : ''}
            </div>
            <div class="song-title song-title--small">{playback?.title ?? song.title}</div>
            <div class="song-artist">{playback?.artist ?? song.artist}</div>
          </div>
          {!done && (
            <div class="player-buttons">
              <button class="icon-btn icon-btn--ghost" onClick={restartSong} aria-label="Restart the song">
                <RestartIcon />
              </button>
              <button
                class="icon-btn"
                onClick={togglePlay}
                aria-label={playback && !playback.isPlaying ? 'Resume music' : 'Pause music'}
              >
                {playback && !playback.isPlaying ? <PlayIcon /> : <PauseIcon />}
              </button>
            </div>
          )}
        </section>
      )}

      <section class="challenge-card challenge-card--grow" aria-label="Challenge">
        <span class="chip chip--small">{challenge.category}</span>
        <p class="challenge-text challenge-text--small">{challenge.text}</p>
      </section>
      {playError && (
        <div class="notice notice--error" role="alert">
          <span>{playError}</span>
        </div>
      )}
      {done ? (
        <div class="button-row">
          <button class="btn btn--outline" onClick={startRound} disabled={starting}>
            Same again
          </button>
          <button class="btn btn--primary btn--wide" onClick={doSpin}>
            Spin again
          </button>
        </div>
      ) : (
        <button class="btn btn--outline btn--block" onClick={finishRound}>
          End round
        </button>
      )}
    </main>
  );
}
