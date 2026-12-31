import { describe, expect, it } from 'vitest';
import { CARDS } from '@/data/cards';
import { shortestStep } from './deck';

describe('shortestStep', () => {
  it('goes whichever way is shorter', () => {
    expect(shortestStep(0, 1, 6)).toBe(1);
    expect(shortestStep(0, 5, 6)).toBe(-1);
    expect(shortestStep(4, 1, 6)).toBe(3);
  });
  it('stays put on the card already on top, however far the deck has turned', () => {
    expect(shortestStep(13, 1, 6)).toBe(0);
    expect(shortestStep(-5, 1, 6)).toBe(0);
  });
});

// The poster's two word stickers deal these cards by name.
it('has the cards the phone poster asks for', () => {
  const ids = CARDS.map((c) => c.id);
  expect(ids).toContain('what-i-do');
  expect(ids).toContain('how-i-got-here');
});
