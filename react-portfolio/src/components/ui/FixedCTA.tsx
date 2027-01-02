import React from 'react';
import Link from 'next/link';
import { CONSULTING } from '@/data/links';
import styles from './FixedCTA.module.css';

/**
 * Quiet, persistent way to the consulting page. The desktop board doesn't scroll,
 * so the email sticker is easy to miss among the cluster; this pill is there from
 * the start and gives visitors a one-tap path.
 * Rendered outside the Stage so it sits at true viewport scale.
 */
export function FixedCTA() {
  return (
    <Link href={CONSULTING.href} className={styles.pill}>
      <span className={styles.dot} aria-hidden="true" />
      <span>{CONSULTING.label}</span>
      <span className={styles.arrow} aria-hidden="true">
        →
      </span>
    </Link>
  );
}
