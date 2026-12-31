'use client';

import { useSyncExternalStore } from 'react';
import { WIDE_QUERY } from '@/utils/breakpoints';

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

/**
 * Which homepage to mount: the wide board or the phone one. The server can't
 * know, so it sends the phone's stickers (CSS hides them on a wide screen, and
 * the board's own stickers are invisible until React runs anyway).
 */
export function useLayout(): 'wide' | 'phone' | 'server' {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(WIDE_QUERY).matches ? 'wide' : 'phone'),
    () => 'server'
  );
}
