'use client';

import React, { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOverlayHistory } from '@/hooks/useOverlayHistory';
import { MenuButton, focusMenuButton } from './MenuButton';
import { MenuSheet } from './MenuSheet';

/** The homepage's menu, for every other page: the button and the sheet it opens. */
export function SiteMenu({ pinned, className }: { pinned?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    focusMenuButton();
  }, []);
  useOverlayHistory(open, close);

  return (
    <>
      <MenuButton pinned={pinned} className={className} onClick={() => setOpen(true)} />
      {/* In the body, so no page's own layers can sit over it. */}
      {open && createPortal(<MenuSheet open onClose={close} />, document.body)}
    </>
  );
}
