'use client';

import React, { useImperativeHandle, useRef } from 'react';
import type { FrameState } from './types';
import { MAX_KG, type Moment, type Performer } from './perform';
import { HANDS } from './copy';
import styles from './HandsOn.module.css';

export interface HandsOnHandle {
  /** Every frame: straight to the DOM, no renders. */
  paint(f: Readonly<FrameState>): void;
  focusStop(): void;
}

interface HandsOnProps {
  moment: Moment;
  /** They let go of the tamper too soon. */
  short: boolean;
  performer: Performer;
  onStop: () => void;
  onWatch: () => void;
  /** Shared with the canvas, so the whole scene is the handle. */
  drag: {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onLostPointerCapture: (e: React.PointerEvent) => void;
  };
  ref: React.Ref<HandsOnHandle>;
}

const TAMP_MARKS: [number, string][] = [[0, '0'], [15, '15'], [30, '30']];
const BAR_MARKS: [number, string][] = [[0, '0'], [3, '3'], [9, '9']];

export function HandsOn({ moment, short, performer, onStop, onWatch, drag, ref }: HandsOnProps) {
  const fill = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const value = useRef<HTMLSpanElement>(null);
  const grams = useRef<HTMLSpanElement>(null);
  const prompt = useRef<HTMLSpanElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  const timer = useRef<HTMLDivElement>(null);
  const tamp = moment === 'tamp';

  useImperativeHandle(ref, () => ({
    focusStop: () => stop.current?.focus({ preventScroll: true }),
    paint(f) {
      const now = tamp ? f.forceKg : f.bar;
      const k = tamp ? now / MAX_KG : Math.min(1, now / 9);
      const lever = tamp ? k : performer.lever / 9;
      if (fill.current) fill.current.style.transform = `scaleY(${k.toFixed(4)})`;
      if (knob.current) knob.current.style[tamp ? 'top' : 'bottom'] = `${(lever * 100).toFixed(2)}%`;
      if (value.current) value.current.textContent = tamp ? String(Math.round(now)) : now.toFixed(1);
      meter.current?.setAttribute('aria-valuenow', now.toFixed(1));
      if (grams.current) grams.current.textContent = f.yieldG.toFixed(1);
      if (timer.current) timer.current.style.transform = `scaleX(${performer.waiting.toFixed(3)})`;
      if (moment === 'push' && prompt.current) {
        const text = f.bed.wetFront > 0.82 ? HANDS.pushNow : HANDS.push;
        if (prompt.current.textContent !== text) prompt.current.textContent = text;
      }
    },
  }), [moment, performer, tamp]);

  const marks = tamp ? TAMP_MARKS : BAR_MARKS;
  const max = tamp ? MAX_KG : 9;
  return (
    <>
      <div className={styles.meterWrap} key={tamp ? 'tamp' : 'paddle'}>
        <div className={styles.value} aria-hidden="true">
          <span ref={value}>0</span> {tamp ? 'kg' : 'bar'}
        </div>
        <div
          ref={meter}
          className={`${styles.meter} ${tamp ? styles.down : ''}`}
          role="slider"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={tamp ? HANDS.tampLabel : HANDS.paddleLabel}
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={0}
          {...drag}
        >
          <div className={styles.track}>
            <div className={styles.fill} ref={fill} />
          </div>
          {marks.map(([v, text]) => (
            <div key={v} className={styles.mark} data-goal={v === (tamp ? 15 : moment === 'soak' ? 3 : 9) || undefined} style={{ [tamp ? 'top' : 'bottom']: `${(v / max) * 100}%` }}>
              {text}
            </div>
          ))}
          <div className={styles.knob} ref={knob}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className={performer.lever || (tamp && short) ? '' : styles.nudge}>
              <path d={tamp ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </div>

      <div className={styles.prompt}>
        <div className={styles.pill}>
          <span className={styles.say} role="status" ref={prompt} key={moment}>
            {tamp && short ? HANDS.tampMore : HANDS[moment]}
          </span>
          {moment === 'stop' && (
            <>
              <span className={styles.grams} aria-hidden="true">
                <span ref={grams}>0.0</span> g
              </span>
              <button type="button" ref={stop} className={styles.stop} onClick={onStop}>
                {HANDS.stopButton}
              </button>
            </>
          )}
          {moment !== 'stop' && <div className={styles.timer} ref={timer} />}
        </div>
        {moment !== 'stop' && (
          <button type="button" className={styles.watch} onClick={onWatch}>
            {HANDS.watch}
          </button>
        )}
      </div>
    </>
  );
}
