import { useEffect, useRef, useState } from 'preact/hooks';
import songsData from './data/songs.json';
import { CATEGORY_HINTS, CATEGORY_WEIGHTS, CHALLENGES } from './data/challenges';
import { createRandomizer, spin, type Spin } from './lib/randomizer';
import { formatClock, secondsLeft } from './lib/timer';
import { createWakeLock } from './lib/wakeLock';
import type { Song } from './types';

type Phase = 'ready' | 'spun' | 'running' | 'done';

const ROUND_OPTIONS = [60, 90, 120, 150, 180];
const DEFAULT_ROUND_SEC = 120;
const STORAGE_KEY = 'jj-randomizer.roundSec';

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

const RING_RADIUS = 132;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export function App() {
  const randomizer = useRef(createRandomizer(songsData as Song[], CHALLENGES));
  const wakeLock = useRef(createWakeLock());

  const [phase, setPhase] = useState<Phase>('ready');
  const [current, setCurrent] = useState<Spin | null>(null);
  const [roundSec, setRoundSec] = useState(loadRoundSec);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const left = phase === 'running' ? secondsLeft(startedAt, now, roundSec) : roundSec;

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

  useEffect(() => {
    if (phase === 'running' && left === 0) {
      setPhase('done');
      void wakeLock.current.release();
    }
  }, [phase, left]);

  const doSpin = () => {
    const next = spin(randomizer.current, CATEGORY_WEIGHTS, Math.random);
    randomizer.current = next.state;
    setCurrent(next.result);
    setPhase('spun');
  };

  const startRound = () => {
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
    setPhase('running');
    void wakeLock.current.acquire();
  };

  const endRound = () => {
    setPhase('done');
    void wakeLock.current.release();
  };

  const changeRound = (value: number) => {
    setRoundSec(value);
    saveRoundSec(value);
  };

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
        <div class="button-row">
          <button class="btn btn--outline" onClick={doSpin}>
            Spin again
          </button>
          <button class="btn btn--primary btn--wide" onClick={startRound}>
            Start round
          </button>
        </div>
      </main>
    );
  }

  const done = phase === 'done';
  const progress = done ? 1 : 1 - left / roundSec;

  return (
    <main class="screen">
      <div class="ring" role="timer" aria-label={done ? 'Round finished' : `${formatClock(left)} left`}>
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
      <section class="challenge-card challenge-card--grow" aria-label="Challenge">
        <span class="chip chip--small">{challenge.category}</span>
        <p class="challenge-text challenge-text--small">{challenge.text}</p>
      </section>
      {done ? (
        <div class="button-row">
          <button class="btn btn--outline" onClick={startRound}>
            Same again
          </button>
          <button class="btn btn--primary btn--wide" onClick={doSpin}>
            Spin again
          </button>
        </div>
      ) : (
        <button class="btn btn--outline btn--block" onClick={endRound}>
          End round
        </button>
      )}
    </main>
  );
}
