'use client';

import { useRef, type RefObject, type TouchEvent } from 'react';

const CLOSE_AT = 90;
const FLICK = 0.5;

/**
 * Pull a bottom sheet down to put it away, as its handle promises. It only takes
 * over when the sheet is scrolled to its top and the finger heads down, so long
 * sheets still scroll and photo strips still slide.
 */
export function useSheetSwipe(sheet: RefObject<HTMLElement | null>, onClose: () => void) {
  const start = useRef<{ x: number; y: number; t: number; pulling: boolean } | null>(null);

  const move = (y: number, dragging: boolean) => {
    const el = sheet.current;
    if (!el) return;
    el.style.setProperty('transition', dragging ? 'none' : '');
    el.style.setProperty('transform', y > 0 ? `translateY(${y}px)` : '');
  };

  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      start.current =
        e.touches.length === 1 && (sheet.current?.scrollTop ?? 0) <= 0
          ? { x: t.clientX, y: t.clientY, t: e.timeStamp, pulling: false }
          : null;
    },
    onTouchMove: (e: TouchEvent) => {
      const s = start.current;
      if (!s) return;
      const dx = e.touches[0].clientX - s.x;
      const dy = e.touches[0].clientY - s.y;
      if (!s.pulling) {
        if (Math.hypot(dx, dy) < 8) return;
        if (dy <= Math.abs(dx)) {
          start.current = null;
          return;
        }
        s.pulling = true;
      }
      move(Math.max(0, dy), true);
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s?.pulling) return;
      const dy = e.changedTouches[0].clientY - s.y;
      // Back to the stylesheet, which slides it home or, once closing, off the bottom.
      move(0, false);
      if (dy > CLOSE_AT || (dy > 24 && dy / Math.max(1, e.timeStamp - s.t) > FLICK)) onClose();
    },
    onTouchCancel: () => {
      if (start.current?.pulling) move(0, false);
      start.current = null;
    },
  };
}
