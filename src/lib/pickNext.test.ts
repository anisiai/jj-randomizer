import { describe, expect, it } from 'vitest';
import { createBag, pickNext, pickWeighted } from './pickNext';
import { createRng } from './random';
import { createRandomizer, spin } from './randomizer';
import { CATEGORY_WEIGHTS, CHALLENGES } from '../data/challenges';
import type { Category, Song } from '../types';

const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

function drawMany<T>(items: T[], count: number, seed: number): T[] {
  const rng = createRng(seed);
  let bag = createBag(items);
  let last: T | undefined;
  const out: T[] = [];
  for (let i = 0; i < count; i++) {
    const pick = pickNext(bag, rng, last);
    bag = pick.bag;
    last = pick.item;
    out.push(pick.item);
  }
  return out;
}

describe('pickNext (shuffle-bag)', () => {
  it('gives every item exactly once before any repeat, cycle after cycle', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const draws = drawMany(letters, letters.length * 4, seed);
      for (let cycle = 0; cycle < 4; cycle++) {
        const chunk = draws.slice(cycle * letters.length, (cycle + 1) * letters.length);
        expect(new Set(chunk).size).toBe(letters.length);
      }
    }
  });

  it('never repeats the same item twice in a row across a reshuffle', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const draws = drawMany(letters, letters.length * 3, seed);
      for (let i = 1; i < draws.length; i++) expect(draws[i]).not.toBe(draws[i - 1]);
    }
  });

  it('gives the same order for the same seed', () => {
    expect(drawMany(letters, 20, 42)).toEqual(drawMany(letters, 20, 42));
    expect(drawMany(letters, 20, 42)).not.toEqual(drawMany(letters, 20, 43));
  });

  it('works with a single item and refuses an empty bag', () => {
    expect(drawMany(['only'], 3, 1)).toEqual(['only', 'only', 'only']);
    expect(() => pickNext(createBag([]), createRng(1))).toThrow();
  });
});

describe('pickWeighted', () => {
  it('splits picks in line with the judging weights', () => {
    const rng = createRng(7);
    const runs = 20000;
    const counts: Record<string, number> = {};
    for (let i = 0; i < runs; i++) {
      const key = pickWeighted(CATEGORY_WEIGHTS, rng);
      counts[key] = (counts[key] ?? 0) + 1;
    }
    for (const [key, weight] of Object.entries(CATEGORY_WEIGHTS)) {
      expect(counts[key] / runs).toBeCloseTo(weight / 100, 1); // within ±0.05
    }
  });

  it('skips categories that are not allowed or have weight 0', () => {
    const rng = createRng(3);
    const weights: Record<Category, number> = { ...CATEGORY_WEIGHTS, Difficulty: 0 };
    for (let i = 0; i < 2000; i++) {
      const key = pickWeighted(weights, rng, (k) => k !== 'Teamwork');
      expect(key).not.toBe('Difficulty');
      expect(key).not.toBe('Teamwork');
    }
  });
});

describe('spin', () => {
  const songs: Song[] = letters.map((l) => ({
    id: l,
    title: `Song ${l}`,
    artist: 'Test',
    durationSec: 200,
    spotifyUrl: `https://open.spotify.com/track/${l}`,
  }));

  it('cycles songs without repeats and keeps a shuffle-bag per category', () => {
    const rng = createRng(11);
    let state = createRandomizer(songs, CHALLENGES);
    const seenSongs: string[] = [];
    const seenByCategory: Record<string, string[]> = {};

    for (let i = 0; i < songs.length; i++) {
      const next = spin(state, CATEGORY_WEIGHTS, rng);
      state = next.state;
      seenSongs.push(next.result.song.id);
      const list = (seenByCategory[next.result.challenge.category] ??= []);
      list.push(next.result.challenge.id);
    }

    expect(new Set(seenSongs).size).toBe(songs.length);
    for (const [category, ids] of Object.entries(seenByCategory)) {
      const size = CHALLENGES.filter((c) => c.category === category).length;
      // Within one category, no repeat until that category's bag is used up.
      for (let start = 0; start < ids.length; start += size) {
        const chunk = ids.slice(start, start + size);
        expect(new Set(chunk).size).toBe(chunk.length);
      }
    }
  });
});
