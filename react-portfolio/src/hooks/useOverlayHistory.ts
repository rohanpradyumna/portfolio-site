'use client';

import { useEffect, useRef } from 'react';

/**
 * Back closes whatever is open (a phone's swipe-back is how people dismiss a
 * sheet) instead of leaving the page. Opening an overlay adds one history entry;
 * switching between overlays reuses it.
 */
export function useOverlayHistory(open: boolean, closeAll: () => void) {
  const ownsEntry = useRef(false);
  const closeRef = useRef(closeAll);
  useEffect(() => {
    closeRef.current = closeAll;
  }, [closeAll]);

  useEffect(() => {
    if (open && !ownsEntry.current) {
      window.history.pushState({ ...window.history.state, pfOverlay: true }, '');
      ownsEntry.current = true;
    } else if (!open && ownsEntry.current) {
      // Closed from the UI: drop the entry we added so Back isn't a dead press.
      ownsEntry.current = false;
      if (window.history.state?.pfOverlay) window.history.back();
    }
  }, [open]);

  // Arriving on an entry an overlay left behind (Back from a page it linked to,
  // or a reload): nothing is open, so step past it, or Back would seem stuck here.
  useEffect(() => {
    if (!ownsEntry.current && window.history.state?.pfOverlay) window.history.back();
  }, []);

  useEffect(() => {
    const onPop = () => {
      if (!ownsEntry.current) return;
      ownsEntry.current = false;
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
}
