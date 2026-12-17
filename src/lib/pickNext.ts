import type { Rng } from './random';

/**
 * A shuffle-bag: every item comes out once, in random order; when the bag is empty
 * it is refilled with all items and reshuffled. Immutable: each pick returns a new bag.
 */
export type Bag<T> = {
  items: readonly T[];
  remaining: readonly T[];
};

export function createBag<T>(items: readonly T[]): Bag<T> {
  return { items, remaining: items };
}

/**
 * Picks the next item from the bag.
 * Rule: no item repeats until every item has come up once. When a new cycle starts,
 * the last item of the old cycle is not picked first (when there is more than one item),
 * so the same song never plays twice in a row across a reshuffle.
 */
export function pickNext<T>(bag: Bag<T>, rng: Rng, last?: T): { item: T; bag: Bag<T> } {
  if (bag.items.length === 0) throw new Error('pickNext: the bag has no items');

  let pool = bag.remaining.length > 0 ? bag.remaining : bag.items;
  const isNewCycle = bag.remaining.length === 0;
  if (isNewCycle && last !== undefined && pool.length > 1) {
    const withoutLast = pool.filter((x) => x !== last);
    if (withoutLast.length > 0) {
      const index = Math.floor(rng() * withoutLast.length);
      const item = withoutLast[index];
      return { item, bag: { items: bag.items, remaining: pool.filter((x) => x !== item) } };
    }
  }

  const index = Math.floor(rng() * pool.length);
  const item = pool[index];
  pool = [...pool.slice(0, index), ...pool.slice(index + 1)];
  return { item, bag: { items: bag.items, remaining: pool } };
}

/**
 * Picks a key with probability proportional to its weight.
 * Keys with weight 0 (or not in `allowed`) are never picked.
 */
export function pickWeighted<K extends string>(
  weights: Record<K, number>,
  rng: Rng,
  allowed?: (key: K) => boolean,
): K {
  const entries = (Object.entries(weights) as [K, number][]).filter(
    ([key, weight]) => weight > 0 && (allowed ? allowed(key) : true),
  );
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (total === 0) throw new Error('pickWeighted: nothing to pick from');

  let roll = rng() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0]; // floating-point edge case
}
