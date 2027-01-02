'use client';

import React, { useCallback, useEffect, useRef } from 'react';

interface TakeoverProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  /** Stay in the DOM, hidden, while closed: for words and links that search engines should find. */
  keepMounted?: boolean;
  children: React.ReactNode;
}

/**
 * Full-screen dialog shell shared by the work surfaces. Carries the Modal a11y
 * contract (role=dialog, focus trap, Escape, body scroll lock) without the
 * Modal chrome. Render it as a sibling of <main>, outside the scaled Stage, so
 * it sits at true viewport scale. The first element marked data-autofocus (or
 * the first focusable) gets focus on open.
 */
export function Takeover({ open, onClose, labelledBy, className, keepMounted = false, children }: TakeoverProps) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !overlayRef.current) return;
    const target =
      overlayRef.current.querySelector<HTMLElement>('[data-autofocus]') ??
      overlayRef.current.querySelector<HTMLElement>('button, a[href]');
    target?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        // One press, one layer: whatever is underneath listens on the window.
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !overlayRef.current) return;

      // Only what can take the focus now: a hidden control at either end would let Tab out.
      const focusable = [
        ...overlayRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ),
      ].filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [onClose]
  );

  if (!open && !keepMounted) return null;

  return (
    <div
      ref={overlayRef}
      className={className}
      role="dialog"
      hidden={!open}
      aria-modal={open ? true : undefined}
      aria-labelledby={labelledBy}
      onKeyDown={handleKeyDown}
    >
      {children}
    </div>
  );
}
