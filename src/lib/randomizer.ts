import type { Category, Challenge, Song } from '../types';
import { createBag, pickNext, pickWeighted, type Bag } from './pickNext';
import type { Rng } from './random';

export type RandomizerState = {
  songs: Bag<Song>;
  challenges: Record<string, Bag<Challenge>>; // one shuffle-bag per category
  lastSong?: Song;
  lastChallenge?: Challenge;
};

export type Spin = { song: Song; challenge: Challenge };

export function createRandomizer(songs: Song[], challenges: Challenge[]): RandomizerState {
  const byCategory: Record<string, Bag<Challenge>> = {};
  for (const challenge of challenges) {
    const existing = byCategory[challenge.category]?.items ?? [];
    byCategory[challenge.category] = createBag([...existing, challenge]);
  }
  return { songs: createBag(songs), challenges: byCategory };
}

/**
 * One spin: a song from the song bag, then a category by judging weight,
 * then a challenge from that category's own bag.
 */
export function spin(
  state: RandomizerState,
  weights: Record<Category, number>,
  rng: Rng,
): { result: Spin; state: RandomizerState } {
  const songPick = pickNext(state.songs, rng, state.lastSong);

  const category = pickWeighted(weights, rng, (key) => (state.challenges[key]?.items.length ?? 0) > 0);
  const challengePick = pickNext(state.challenges[category], rng, state.lastChallenge);

  return {
    result: { song: songPick.item, challenge: challengePick.item },
    state: {
      songs: songPick.bag,
      challenges: { ...state.challenges, [category]: challengePick.bag },
      lastSong: songPick.item,
      lastChallenge: challengePick.item,
    },
  };
}
