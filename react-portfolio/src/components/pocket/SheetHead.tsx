import React from 'react';
import styles from './PocketSheets.module.css';

export function SheetHead({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  return (
    <header className={styles.head}>
      <h2 id={id}>{title}</h2>
      <button type="button" onClick={onClose} data-autofocus>
        Close
      </button>
    </header>
  );
}
