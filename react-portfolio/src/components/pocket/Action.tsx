import React from 'react';
import Link from 'next/link';
import type { Opens, StepAction } from './steps';

interface ActionProps extends React.HTMLAttributes<HTMLElement> {
  action: StepAction;
  onOpen: (what: Opens) => void;
}

/** A button for what opens here, a real link for what lives elsewhere. */
export function Action({ action: { href, opens }, onOpen, children, ...rest }: ActionProps) {
  if (!href) {
    return (
      <button type="button" {...rest} onClick={() => opens && onOpen(opens)}>
        {children}
      </button>
    );
  }
  // blog.html is a static file, outside the router.
  if (href.startsWith('/') && !href.endsWith('.html')) {
    return (
      <Link href={href} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...(href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})} {...rest}>
      {children}
    </a>
  );
}
