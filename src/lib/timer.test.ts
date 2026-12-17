import { describe, expect, it } from 'vitest';
import { formatClock, secondsLeft } from './timer';

describe('secondsLeft', () => {
  it('counts down from the start time', () => {
    expect(secondsLeft(1000, 1000, 120)).toBe(120);
    expect(secondsLeft(1000, 1000 + 500, 120)).toBe(120);
    expect(secondsLeft(1000, 1000 + 36_000, 120)).toBe(84);
  });

  it('catches up after a long pause, as when the tab was in the background', () => {
    expect(secondsLeft(0, 90_000, 120)).toBe(30);
  });

  it('never goes below zero', () => {
    expect(secondsLeft(0, 500_000, 120)).toBe(0);
  });
});

describe('formatClock', () => {
  it('formats minutes and seconds', () => {
    expect(formatClock(120)).toBe('2:00');
    expect(formatClock(84)).toBe('1:24');
    expect(formatClock(5)).toBe('0:05');
  });
});
