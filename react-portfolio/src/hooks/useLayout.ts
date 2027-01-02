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
 * know, so its HTML has the phone page and the card deck, and CSS hides the
 * wrong one until React runs.
 */
export function useLayout(): 'wide' | 'phone' | 'server' {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(WIDE_QUERY).matches ? 'wide' : 'phone'),
    () => 'server'
  );
}
