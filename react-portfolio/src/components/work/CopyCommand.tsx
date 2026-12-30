'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from './ProjectsPage.module.css';

/** An install command printed on a label, with a button that copies it. */
export function CopyCommand({ command, name }: { command: string; name: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setState('copied');
    } catch {
      setState('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2000);
  };

  return (
    <div className={styles.label}>
      <code className={styles.command}>{command}</code>
      <button type="button" className={styles.copy} onClick={copy}>
        <span aria-live="polite">
          {state === 'copied' ? 'Copied' : state === 'failed' ? 'Select it to copy' : 'Copy command'}
        </span>
        <span className="sr-only">: {name}</span>
      </button>
    </div>
  );
}
