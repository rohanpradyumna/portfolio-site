import { describe, expect, it } from 'vitest';
import { move, parseStep } from './step';
import { STEPS } from './steps';
import { LINKS } from '@/data/links';

describe('move', () => {
  it('goes back exactly the way it came', () => {
    let place = { at: 0, dir: 1 as 1 | -1 };
    for (const dir of [1, 1, 1, -1, -1] as const) place = move(place, dir, 7);
    expect(place).toEqual({ at: 1, dir: -1 });
  });
  it('starts over after the last step, and stops at the first', () => {
    expect(move({ at: 6, dir: 1 }, 1, 7).at).toBe(0);
    expect(move({ at: 0, dir: 1 }, -1, 7).at).toBe(0);
  });
});

describe('parseStep', () => {
  it('ignores anything that is not a step', () => {
    for (const raw of [null, '', 'x', '-1', '7', '2.5']) expect(parseStep(raw, 7)).toBe(0);
    expect(parseStep('6', 7)).toBe(6);
  });
});

it('leads everywhere the desktop board does', () => {
  const actions = STEPS.flatMap((s) => s.actions);
  for (const href of [LINKS.council, LINKS.wheel, LINKS.writing, LINKS.linkedin, LINKS.email]) expect(actions.map((a) => a.href)).toContain(href);
  expect(actions.flatMap((a) => a.opens ?? []).sort()).toEqual(['espresso', 'hats', 'story']);
});
