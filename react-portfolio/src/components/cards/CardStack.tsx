'use client';

import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform, type MotionValue, type PanInfo } from 'framer-motion';
import { CARDS } from '@/data/cards';
import { useResponsive } from '@/hooks/useDimensions';
import { useAudio } from '@/hooks/useAudio';
import { useMotion } from '@/hooks/useMotion';
import { DECK } from '@/components/layouts/board';
import { CardBody } from './CardBody';
import { cardPose, dragToTurn, shortestStep, turnVelocity, wrap, type DeckGeometry } from './deck';
import styles from './CardStack.module.css';

// No bounce: an overshoot would nudge the next card off the pile and back.
const deal = { type: 'spring' as const, visualDuration: 0.5, bounce: 0 };
const settle = { type: 'spring' as const, visualDuration: 0.3, bounce: 0.12 };

const DRAG_THRESHOLD = 80;
const FLING_VELOCITY = 500;

interface DeckCardProps {
  index: number;
  turn: MotionValue<number>;
  pull: MotionValue<number>;
  veil: MotionValue<number>;
  isTop: boolean;
  geo: DeckGeometry;
}

function DeckCard({ index, turn, pull, veil, isTop, geo }: DeckCardProps) {
  const pose = (t: number) => cardPose(index, t, geo);
  const transform = useTransform([turn, pull], ([t, p]: number[]) => {
    const c = pose(t);
    const x = c.x + (isTop ? p : 0);
    const tilt = c.tilt + (isTop ? p * 0.012 : 0);
    return `perspective(1600px) translate3d(${x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) rotateY(${c.swing.toFixed(2)}deg) rotate(${tilt.toFixed(2)}deg) scale(${c.scale.toFixed(4)})`;
  });
  const zIndex = useTransform(turn, (t) => pose(t).z);
  const haze = useTransform(turn, (t) => pose(t).haze);
  const lift = useTransform(turn, (t) => pose(t).lift);

  return (
    <motion.div
      className={styles.card}
      style={{ transform, zIndex, pointerEvents: isTop ? 'auto' : 'none' }}
      role="group"
      aria-roledescription="slide"
      aria-label={`Card ${index + 1} of ${CARDS.length}`}
      aria-hidden={!isTop}
      inert={!isTop}
    >
      <motion.span className={styles.lift} style={{ opacity: lift }} aria-hidden="true" />
      <motion.div className={styles.face} style={{ opacity: veil }}>
        {/* The look of the controls travels with the card. The real buttons stay put, in Controls. */}
        <div className={styles.chrome} aria-hidden="true">
          <span className={styles.chevron}>‹</span>
          <span className={styles.count}>
            <b>{String(index + 1).padStart(2, '0')}</b>&nbsp;/&nbsp;{String(CARDS.length).padStart(2, '0')}
          </span>
          <span className={styles.chevron}>›</span>
        </div>
        <CardBody card={CARDS[index]} />
      </motion.div>
      <motion.span className={styles.haze} style={{ opacity: haze }} aria-hidden="true" />
    </motion.div>
  );
}

export interface DeckHandle {
  /** Deal through to a card, the shorter way round. */
  show: (id: string) => void;
}

export function CardStack({ ref }: { ref?: React.Ref<DeckHandle> }) {
  // Which card is on top. It never wraps, so every step has a direction.
  const [pos, setPos] = useState(0);
  const target = useRef(0);
  /** Where the deck is right now, in cards. Every card's pose is a function of this alone. */
  const turn = useMotionValue(0);
  /** Rubber-band offset of the top card when it is dragged to the right. */
  const pull = useMotionValue(0);
  const veil = useMotionValue(1);

  const { isMobile, dims } = useResponsive();
  // Only the swing needs the width as a number; the CSS sizes the card itself.
  const cardW = isMobile ? Math.min(dims.w - 32, 440) : 440;
  const { playShuffleSound, triggerHaptic } = useAudio();
  const { reducedMotion } = useMotion();
  const geo: DeckGeometry = { count: CARDS.length, width: cardW, drop: 6 };

  // No lock: another press mid-turn just moves the target, and the spring carries on.
  const go = useCallback(
    (step: number, velocity?: number) => {
      playShuffleSound();
      if (isMobile) triggerHaptic(15);
      target.current += step;
      setPos(target.current);
      if (reducedMotion) {
        turn.jump(target.current);
        pull.jump(0);
        veil.jump(0.2);
        animate(veil, 1, { duration: 0.2, ease: 'linear' });
        return;
      }
      animate(turn, target.current, velocity === undefined ? deal : { ...deal, velocity });
      animate(pull, 0, deal);
    },
    [playShuffleSound, isMobile, triggerHaptic, reducedMotion, turn, pull, veil]
  );
  const next = useCallback(() => go(1), [go]);
  const prev = useCallback(() => go(-1), [go]);
  useImperativeHandle(
    ref,
    () => ({
      show: (id) => {
        const to = CARDS.findIndex((c) => c.id === id);
        const step = to < 0 ? 0 : shortestStep(target.current, to, CARDS.length);
        if (step) go(step);
      },
    }),
    [go]
  );

  // Dragging left turns the deck by hand, 1:1 with the pointer. Dragging right
  // gives a little and lets the previous card peek out from under the pile.
  const holding = useRef(false);
  const dragged = useRef(false);
  const onPanStart = () => {
    dragged.current = true;
    holding.current = !reducedMotion && Math.abs(turn.get() - target.current) < 0.02;
    if (holding.current) turn.stop();
  };
  const onPan = (_e: PointerEvent, info: PanInfo) => {
    if (!holding.current) return;
    const dx = info.offset.x;
    turn.set(target.current + dragToTurn(dx, cardW));
    pull.set(dx > 0 ? (dx * 90) / (dx + 160) : 0);
  };
  const onPanEnd = (_e: PointerEvent, info: PanInfo) => {
    const { offset, velocity } = info;
    const held = holding.current;
    holding.current = false;
    // The click that ends a drag arrives after this, and must not press anything.
    setTimeout(() => (dragged.current = false), 0);
    // Mostly vertical: that was a scroll.
    const sideways = Math.abs(offset.x) > Math.abs(offset.y);
    if (sideways && (offset.x < -DRAG_THRESHOLD || velocity.x < -FLING_VELOCITY)) {
      go(1, held ? turnVelocity(offset.x, velocity.x, cardW) : undefined);
    } else if (sideways && (offset.x > DRAG_THRESHOLD || velocity.x > FLING_VELOCITY)) {
      go(-1);
    } else if (held) {
      animate(turn, target.current, settle);
      animate(pull, 0, settle);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Don't shuffle the board behind an open takeover or while typing.
      if (document.querySelector('[aria-modal="true"]')) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowRight' || e.key === 'j') next();
      if (e.key === 'ArrowLeft' || e.key === 'k') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev]);

  const top = wrap(pos, CARDS.length);

  return (
    <motion.div
      className={styles.container}
      data-deck
      onPanStart={onPanStart}
      onPan={onPan}
      onPanEnd={onPanEnd}
      onClickCapture={(e) => {
        if (!dragged.current) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{ '--deck-y': `${DECK.cy}px` } as React.CSSProperties}
      role="region"
      aria-label="Card stack"
      aria-roledescription="carousel"
    >
      {/* One grid cell for every card, so they all share the tallest card's height. */}
      <div className={styles.deck}>
        {CARDS.map((_, i) => (
          <DeckCard
            key={i}
            index={i}
            turn={turn}
            pull={pull}
            veil={veil}
            isTop={i === top}
            geo={geo}
          />
        ))}
        {/* The buttons never move, so quick presses always land and focus is never lost. */}
        <div className={styles.controls}>
          <div className={styles.chrome}>
            <button type="button" className={styles.press} onClick={prev} aria-label="Previous card" />
            <span className={styles.count} style={{ visibility: 'hidden' }} aria-hidden="true">
              <b>01</b>&nbsp;/&nbsp;{String(CARDS.length).padStart(2, '0')}
            </span>
            <button type="button" className={styles.press} onClick={next} aria-label="Next card" />
          </div>
        </div>
      </div>
      <span className="sr-only" aria-live="polite">
        {pos === 0 ? '' : `Card ${top + 1} of ${CARDS.length}`}
      </span>

    </motion.div>
  );
}
