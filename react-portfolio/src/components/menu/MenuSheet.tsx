'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Takeover } from '@/components/experience/Takeover';
import { Action } from '@/components/pocket/Action';
import { SheetHead } from '@/components/pocket/SheetHead';
import styles from '@/components/pocket/PocketSheets.module.css';
import { MENU, type Opens } from '@/data/menu';

interface MenuSheetProps {
  open: boolean;
  keepMounted?: boolean;
  onClose: () => void;
  /** On the homepage, where some of these open in place. */
  onOpen?: (what: Opens) => void;
  brewing?: boolean;
}

/** Everything on the site, as plain words. */
export function MenuSheet({ onOpen, brewing, ...sheet }: MenuSheetProps) {
  const path = usePathname();
  return (
    <Takeover {...sheet} labelledBy="site-menu" className={styles.sheet}>
      <SheetHead id="site-menu" title="Menu" onClose={sheet.onClose} />
      <ul className={styles.menu}>
        {MENU.map((item) => (
          <li key={item.href}>
            {item.href === path ? (
              <a
                href={item.href}
                aria-current="page"
                onClick={(e) => {
                  e.preventDefault();
                  sheet.onClose();
                }}
              >
                {item.menu}
              </a>
            ) : (
              <Action action={item} onOpen={onOpen}>
                {brewing && item.opens === 'espresso' ? 'Warming up…' : item.menu}
              </Action>
            )}
          </li>
        ))}
      </ul>
    </Takeover>
  );
}
