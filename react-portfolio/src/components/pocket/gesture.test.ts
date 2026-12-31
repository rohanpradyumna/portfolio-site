import { describe, expect, it } from 'vitest';
import { keepOnBoard, readIntent } from './gesture';

describe('readIntent', () => {
  it('waits while the finger has barely moved', () => {
    expect(readIntent(3, 4, false)).toBe('wait');
  });
  it('leaves every vertical or diagonal swipe to the page', () => {
    expect(readIntent(0, -14, false)).toBe('scroll');
    expect(readIntent(10, 40, false)).toBe('scroll');
    expect(readIntent(12, 12, false)).toBe('scroll');
  });
  it('peels on a clearly sideways pull, either way', () => {
    expect(readIntent(16, 4, false)).toBe('peel');
    expect(readIntent(-16, 4, false)).toBe('peel');
  });
  it('lets a mouse drag in any direction', () => {
    expect(readIntent(0, 12, true)).toBe('peel');
    expect(readIntent(2, 2, true)).toBe('wait');
  });
});

describe('keepOnBoard', () => {
  const board = { left: 0, top: 0, right: 390, bottom: 600 };
  it('follows the finger inside the board', () => {
    expect(keepOnBoard(40, -30, { x: 100, y: 100 }, board)).toEqual({ dx: 40, dy: -30 });
  });
  it('stops the middle of the sticker at the edges', () => {
    expect(keepOnBoard(-500, 900, { x: 100, y: 100 }, board)).toEqual({ dx: -100, dy: 500 });
  });
});
