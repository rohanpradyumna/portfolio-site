'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'framer-motion';
import { MenuButton } from '@/components/menu/MenuButton';
import type { Opens } from '@/data/menu';
import { Action } from './Action';
import { STEP_KEY, useStep } from './step';
import { STEPS } from './steps';
import styles from './PocketHome.module.css';

interface PocketHomeProps {
  /** False in the server's HTML and while React takes it over. */
  ready: boolean;
  brewing: boolean;
  /** Something full-screen is over the page. */
  covered: boolean;
  onOpen: (what: Opens | 'menu') => void;
}

// Forward, a step is peeled off to the left and the next is waiting under it.
// Back is the same film in reverse.
const away = { x: '-115%', rotate: -12, opacity: 1, scale: 1 };
const under = { x: 0, rotate: 0, opacity: 0, scale: 0.88 };
const slide = {
  enter: (dir: number) => (dir > 0 ? under : away),
  // Said out loud: a step called back while it was still leaving would stay deaf to taps.
  rest: { x: 0, rotate: 0, opacity: 1, scale: 1, pointerEvents: 'auto' as const },
  exit: (dir: number) => ({ ...(dir > 0 ? away : under), pointerEvents: 'none' as const }),
};
const fade = { enter: { opacity: 0 }, rest: { opacity: 1, pointerEvents: 'auto' as const }, exit: { opacity: 0, pointerEvents: 'none' as const } };

const SWIPE = 56;
const FLICK = 400;

// Runs before the first paint: someone coming back to a later step shouldn't
// see the server's first one flash by.
const HOLD_PAINT = `try{if(+sessionStorage.getItem('${STEP_KEY}'))document.currentScript.parentNode.dataset.returning=''}catch(e){}`;

/** The phone homepage: one thing on empty paper, and the way to the next. */
export function PocketHome({ ready, brewing, covered, onOpen }: PocketHomeProps) {
  const { at, dir, opened, go: change } = useStep(STEPS.length);
  const [moved, setMoved] = useState(false);
  const go = (to: 1 | -1) => {
    setMoved(true);
    change(to);
  };
  const still = useReducedMotion();
  const step = STEPS[at];
  const root = useRef<HTMLElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (ready) root.current?.removeAttribute('data-returning');
  }, [ready]);

  // Closing whatever opened gives the keyboard back to the button that opened it.
  // Safari doesn't focus a button when it is tapped, so activeElement can't say which.
  const opener = useRef<HTMLElement | null>(null);
  const open = (what: Opens | 'menu') => {
    const pressed = what === 'menu' ? '[data-menu]' : `[data-step="${step.id}"] [data-open]`;
    opener.current = root.current?.querySelector<HTMLElement>(pressed) ?? null;
    onOpen(what);
  };
  useEffect(() => {
    if (covered || !opener.current) return;
    opener.current.focus({ preventScroll: true });
    opener.current = null;
  }, [covered]);

  const back = () => {
    // The button goes away on the first step; don't take the focus with it.
    if (at === 1) nextButton.current?.focus({ preventScroll: true });
    go(-1);
  };

  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]')) return;
      if (e.key === 'ArrowRight') goRef.current(1);
      if (e.key === 'ArrowLeft') goRef.current(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const dragged = useRef(false);
  const onDragEnd = (_e: unknown, { offset, velocity }: PanInfo) => {
    // The click that ends a drag arrives after this, and must not press anything.
    setTimeout(() => (dragged.current = false), 0);
    if (offset.x < -SWIPE || velocity.x < -FLICK) go(1);
    else if (offset.x > SWIPE || velocity.x > FLICK) go(-1);
  };

  return (
    <section ref={root} className={styles.home} aria-label="Meet Rohan" suppressHydrationWarning>
      {!ready && <script dangerouslySetInnerHTML={{ __html: HOLD_PAINT }} />}
      <MenuButton pinned onClick={() => open('menu')} />

      <div className={styles.stage}>
        {/* Keyed so landing on a later step swaps it in, rather than playing the move.
            The step itself says whether to play its entrance: with initial={false} up here,
            framer never animates the first step again, and it came back invisible if you
            returned to it while the others were still leaving. */}
        <AnimatePresence key={opened} custom={dir}>
          <motion.div
            key={step.id}
            className={styles.step}
            data-step={step.id}
            custom={dir}
            variants={still ? fade : slide}
            initial={moved || at !== opened ? 'enter' : false}
            animate="rest"
            exit="exit"
            transition={still ? { duration: 0.15 } : { type: 'spring', visualDuration: 0.38, bounce: 0.1 }}
            drag="x"
            dragSnapToOrigin
            dragElastic={0.7}
            dragConstraints={{ left: 0, right: 0 }}
            onDragStart={() => (dragged.current = true)}
            onDragEnd={onDragEnd}
            onClickCapture={(e) => {
              if (!dragged.current) return;
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {/* Tapping the thing itself opens it too. The button below is the one that is announced. */}
            <div
              className={styles.art}
              aria-hidden="true"
              onClick={(e) => e.currentTarget.parentElement?.querySelector<HTMLElement>('[data-open]')?.click()}
            >
              {step.art}
            </div>
            <div className={styles.words}>
              <h2>{step.name}</h2>
              <p>{step.line}</p>
              <div className={styles.actions}>
                {step.actions.map((action) => (
                  <Action key={action.menu} action={action} onOpen={open} className={styles.open} data-open>
                    {brewing && action.opens === 'espresso' ? 'Warming up…' : action.label}
                  </Action>
                ))}
              </div>
              {step.aside && (
                <Link href={step.aside.href} className={styles.aside}>
                  {step.aside.label}
                </Link>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className={styles.pager} role="group" aria-label="Steps">
        <div>
          <button type="button" className={styles.back} onClick={back} style={{ visibility: at ? 'visible' : 'hidden' }}>
            <span aria-hidden="true">←</span> back
          </button>
        </div>
        <span className={styles.count}>
          {at + 1} of {STEPS.length}
        </span>
        <div>
          <button type="button" ref={nextButton} className={styles.next} onClick={() => go(1)}>
            {at === STEPS.length - 1 ? 'start over' : 'next'} <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
      <span className="sr-only" aria-live="polite">
        {at === opened ? '' : `${step.name}. ${step.line}`}
      </span>
    </section>
  );
}
