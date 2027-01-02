import React from 'react';
import styles from './MenuButton.module.css';

interface MenuButtonProps {
  onClick: () => void;
  /** In the page's top right corner, or laid out inline (in a header that has its own row). */
  pinned?: boolean;
  className?: string;
}

/** The small "Menu" link. Phones only. */
export function MenuButton({ onClick, pinned = false, className = '' }: MenuButtonProps) {
  return (
    <button
      type="button"
      className={`${styles.button} ${pinned ? styles.pinned : ''} ${className}`}
      data-menu
      aria-haspopup="dialog"
      onClick={onClick}
    >
      Menu
    </button>
  );
}

/** Gives the keyboard back once the menu shuts. The last one is the one on top. */
export function focusMenuButton() {
  requestAnimationFrame(() => {
    [...document.querySelectorAll<HTMLElement>('[data-menu]')].at(-1)?.focus({ preventScroll: true });
  });
}
