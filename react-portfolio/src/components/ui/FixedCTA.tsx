'use client';

import React, { useEffect, useState } from 'react';
import styles from './FixedCTA.module.css';

/**
 * Quiet, persistent contact affordance. The desktop board doesn't scroll, so
 * the email sticker is easy to miss among the cluster; this pill appears after
 * the visitor has had a moment to look around and gives them a one-tap path.
 * Rendered outside the Stage so it sits at true viewport scale.
 *
 * On phones a floating pill would only cover stickers, so the page ends on it
 * instead (`inFlow`).
 */
const APPEAR_DELAY_MS = 6000;

export function FixedCTA({ inFlow = false }: { inFlow?: boolean }) {
  const [visible, setVisible] = useState(inFlow);

  useEffect(() => {
    if (inFlow) return;
    const timer = setTimeout(() => setVisible(true), APPEAR_DELAY_MS);
    return () => clearTimeout(timer);
  }, [inFlow]);

  if (!visible) return null;

  return (
    <a href="mailto:pradyumnarohan@gmail.com" className={`${styles.pill} ${inFlow ? styles.inFlow : styles.floating}`} aria-label="Email Rohan about AI product or consulting work">
      <span className={styles.dot} aria-hidden="true" />
      <span>open to AI consulting</span>
      <span className={styles.arrow} aria-hidden="true">
        →
      </span>
    </a>
  );
}
