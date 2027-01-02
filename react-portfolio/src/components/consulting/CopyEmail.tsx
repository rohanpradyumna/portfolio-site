'use client';

import React, { useEffect, useRef, useState } from 'react';
import { EMAIL } from '@/data/links';
import styles from './ConsultingPage.module.css';

const [NAME, HOST] = EMAIL.split('@');
const LABEL = { idle: 'Copy', copied: 'Copied', selected: 'Selected' };

/** The address in plain sight, for anyone whose browser has no mail app to open. */
export function CopyEmail() {
  const [state, setState] = useState<keyof typeof LABEL>('idle');
  const address = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    let done = true;
    try {
      await navigator.clipboard.writeText(EMAIL);
    } catch {
      // Blocked: select it on the page, so the visitor is one keystroke away even if this fails too.
      if (address.current) window.getSelection()?.selectAllChildren(address.current);
      done = document.execCommand('copy');
    }
    setState(done ? 'copied' : 'selected');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };

  return (
    <p className={styles.address}>
      <span ref={address}>
        {NAME}
        <wbr />@{HOST}
      </span>{' '}
      <button type="button" onClick={copy} aria-label="Copy email address">
        {LABEL[state]}
      </button>
      <span className="sr-only" aria-live="polite">
        {state === 'idle' ? '' : `Email address ${LABEL[state].toLowerCase()}`}
      </span>
    </p>
  );
}
