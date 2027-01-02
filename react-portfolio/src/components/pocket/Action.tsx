import React from 'react';
import Link from 'next/link';
import type { MenuItem, Opens } from '@/data/menu';

interface ActionProps extends React.HTMLAttributes<HTMLElement> {
  action: MenuItem;
  /** Left out away from the homepage, where everything is a link. */
  onOpen?: (what: Opens) => void;
}

/** A button for what opens here, a real link for what lives elsewhere. */
export function Action({ action: { href, opens }, onOpen, children, ...rest }: ActionProps) {
  if (opens && onOpen) {
    return (
      <button type="button" {...rest} onClick={() => onOpen(opens)}>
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
