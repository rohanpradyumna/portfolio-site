'use client';

import React, { useEffect, useRef } from 'react';
import { useAudio } from '@/hooks/useAudio';
import { STICKERS, type StickerId } from '@/data/stickers';
import { HOLD_MS, keepOnBoard, readIntent } from './gesture';
import styles from './Pocket.module.css';

/** The last sticker stuck down. Stays under the work doors (z 40), which nothing may cover. */
let topmost = 20;

interface PocketStickerProps {
  id: StickerId | 'founder' | 'pm';
  /** Spoken name; defaults to the shared one. */
  label?: string;
  href?: string;
  onTap?: () => void;
  children: React.ReactNode;
}

interface Press {
  id: number;
  mouse: boolean;
  x: number;
  y: number;
  /** Where the sticker already was when the press began. */
  from: { dx: number; dy: number };
  peeled: boolean;
  moved: boolean;
  timer: number;
}

/**
 * A sticker on the phone homepage. Where it sits is all CSS (Pocket.module.css),
 * so the server can draw the page and nothing jumps when React arrives. Tap it to
 * open it; hold it, or pull it sideways, to peel it off and stick it elsewhere.
 * It writes its offset straight to the element: a drag never re-renders the page.
 */
export function PocketSticker({ id, label, href, onTap, children }: PocketStickerProps) {
  const ref = useRef<HTMLElement>(null);
  const press = useRef<Press | null>(null);
  const at = useRef({ dx: 0, dy: 0 });
  /** Swallow the click that follows a drag. */
  const mute = useRef(false);
  const { playTapSound, triggerHaptic } = useAudio();

  // Once peeled, the page must hold still. React's own touch listeners are passive
  // and can't stop a scroll, so this one is added by hand.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const hold = (e: TouchEvent) => {
      if (press.current?.peeled && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', hold, { passive: false });
    return () => {
      el.removeEventListener('touchmove', hold);
      window.clearTimeout(press.current?.timer);
    };
  }, []);

  const place = (dx: number, dy: number) => {
    at.current = { dx, dy };
    ref.current?.style.setProperty('--dx', `${dx}px`);
    ref.current?.style.setProperty('--dy', `${dy}px`);
  };

  const peel = () => {
    const p = press.current;
    const el = ref.current;
    if (!p || !el || p.peeled) return;
    p.peeled = true;
    window.clearTimeout(p.timer);
    try {
      el.setPointerCapture(p.id);
    } catch {}
    el.dataset.peeled = '';
    playTapSound();
    triggerHaptic(12);
  };

  const release = () => {
    const p = press.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    press.current = null;
    const el = ref.current;
    if (el && p.peeled) {
      delete el.dataset.peeled;
      // The last one stuck down lies on top, like the real thing.
      if (p.moved) el.style.zIndex = String((topmost = Math.min(topmost + 1, 38)));
    }
    return p;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    mute.current = false;
    const mouse = e.pointerType === 'mouse';
    press.current = {
      id: e.pointerId,
      mouse,
      x: e.clientX,
      y: e.clientY,
      from: { ...at.current },
      peeled: false,
      moved: false,
      timer: mouse ? 0 : window.setTimeout(peel, HOLD_MS),
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    const el = ref.current;
    if (!p || !el || e.pointerId !== p.id) return;
    const mx = e.clientX - p.x;
    const my = e.clientY - p.y;
    if (!p.peeled) {
      const intent = readIntent(mx, my, p.mouse);
      if (intent === 'scroll') release();
      if (intent !== 'peel') return;
      peel();
    }
    if (!p.moved && Math.hypot(mx, my) < 5) return;
    p.moved = true;
    const board = (el.offsetParent ?? el).getBoundingClientRect();
    const now = el.getBoundingClientRect();
    const home = {
      x: now.left + now.width / 2 - at.current.dx,
      y: now.top + now.height / 2 - at.current.dy,
    };
    const next = keepOnBoard(p.from.dx + mx, p.from.dy + my, home, board);
    place(next.dx, next.dy);
  };

  const onPointerUp = () => {
    const p = release();
    if (!p?.peeled) return;
    // A slow, still press is a tap to the person making it, but not every phone sends a click for one.
    if (!p.moved) ref.current?.click();
    mute.current = true;
    window.setTimeout(() => (mute.current = false), 400);
  };

  const shared = {
    ref: ref as React.Ref<never>,
    className: `${styles.sticker} ${styles[id]}`,
    'data-sticker': id,
    'aria-label': label ?? (id in STICKERS ? STICKERS[id as StickerId].label : undefined),
    draggable: false,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: release,
    // Holding a link on Android opens a menu, which would cancel the peel.
    onContextMenu: (e: React.MouseEvent) => {
      if (press.current && !press.current.mouse) e.preventDefault();
    },
    onClick: (e: React.MouseEvent) => {
      if (mute.current) {
        e.preventDefault();
        mute.current = false;
        return;
      }
      playTapSound();
      triggerHaptic(10);
      onTap?.();
    },
  };
  const art = <span className={styles.art}>{children}</span>;

  if (href) {
    const out = href.startsWith('http');
    return (
      <a {...shared} href={href} target={out ? '_blank' : undefined} rel={out ? 'noreferrer' : undefined}>
        {art}
      </a>
    );
  }
  return (
    <button type="button" {...shared}>
      {art}
    </button>
  );
}
