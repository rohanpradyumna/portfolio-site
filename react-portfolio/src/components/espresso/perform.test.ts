import { describe, expect, it } from 'vitest';
import { createPerformer, IDLE, type Performer } from './perform';
import { BOOK, judge, TARGET_G, withRun } from './run';
import { SHOT } from './timeline';

/** Plays the film at 30 frames a second until `until`, or gives up after a minute and a half. */
function play(p: Performer, from: number, until: (t: number) => boolean) {
  let t = from;
  for (let i = 0; i < 30 * 90 && !until(t); i++) t = p.advance(t, 1 / 30);
  return t;
}

describe('left alone', () => {
  it('waits at the tamp, then carries on and pulls the book shot', () => {
    const p = createPerformer();
    const t = play(p, 40, () => p.moment === 'tamp');
    expect(p.moment).toBe('tamp');
    let waited = 0;
    while (p.moment === 'tamp' && waited < 20) {
      p.advance(t, 1 / 30);
      waited += 1 / 30;
    }
    expect(waited).toBeCloseTo(IDLE, 0);
    play(p, 62, (s) => s > SHOT.stop);
    expect(p.took).toBe(false);
    expect(judge(p.run)).toMatchObject({ id: 'good', sec: 28 });
  });
});

describe('pulled by hand', () => {
  /** From the gauge to a pour: 3 bar, a wait, then 9. */
  function pour(p: Performer, soak: number) {
    let t = play(p, 62, () => p.moment === 'soak');
    p.paddle(3);
    t = play(p, t, () => (p.run.live ?? 0) >= soak);
    p.paddle(9);
    expect(p.moment).toBe('stop');
    return t;
  }

  it('is good when it soaks, pours and stops at about 36 grams', () => {
    const p = createPerformer();
    const t = pour(p, 7);
    play(p, t, () => p.run.live! >= 28);
    p.stop();
    const v = judge(p.run);
    expect(v.id).toBe('good');
    expect(Math.abs(v.grams - TARGET_G)).toBeLessThan(3);
  });

  it('is short when it is stopped early, and says so even if they skip ahead at once', () => {
    const p = createPerformer();
    pour(p, 7);
    p.stop();
    p.seek(96);
    expect(p.took).toBe(true);
    expect(judge(p.run).id).toBe('short');
    expect(p.performing).toBe(false);
  });

  it('goes back to the book when they leave before stopping it', () => {
    const p = createPerformer();
    pour(p, 7);
    p.seek(96);
    expect(judge(p.run)).toMatchObject({ id: 'good', sec: 28 });
  });

  it('stops itself when nobody does', () => {
    const p = createPerformer();
    const t = pour(p, 7);
    play(p, t, () => p.moment === null);
    expect(p.moment).toBeNull();
    expect(judge(p.run).id).toBe('long');
  });
});

describe('the tamp', () => {
  it('asks for more when let go too soon, and remembers how hard it was', () => {
    const p = createPerformer();
    play(p, 40, () => p.moment === 'tamp');
    p.press(0.5);
    expect(p.release()).toBe(true);
    expect(p.moment).toBe('tamp');
    p.press(1.4);
    expect(p.release()).toBe(false);
    expect(p.moment).toBeNull();
    expect(p.run.tampKg).toBeCloseTo(21, 0);
  });
});

describe('judge', () => {
  it('names the one thing that went wrong', () => {
    expect(judge(BOOK).id).toBe('good');
    expect(judge(withRun(BOOK, { stirred: false })).id).toBe('skipped');
    expect(judge(withRun(BOOK, { grind: 'coarse' })).id).toBe('gusher');
    expect(judge(withRun(BOOK, { grind: 'fine' })).id).toBe('choked');
    expect(judge(withRun(BOOK, { paddle: [[0, 9]] })).id).toBe('channeled');
  });
});
