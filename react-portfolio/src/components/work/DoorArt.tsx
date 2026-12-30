import React from 'react';

const INK = '#2a251f';
const CREAM = '#fffefb';

/** A staff badge on an orange lanyard. The name goes on its white half. */
export function BadgeArt({ className }: { className?: string }) {
  const strap = 'M92 54L56 27C44 17 50 7 64 7H120C134 7 140 17 128 27Z';
  return (
    <svg className={className} viewBox="0 0 184 132" aria-hidden="true">
      <g fill="none" strokeLinejoin="round">
        <path d={strap} stroke={CREAM} strokeWidth="20" />
        <path d={strap} stroke={INK} strokeWidth="12" />
        <path d={strap} stroke="#c4472a" strokeWidth="7" />
      </g>
      <rect x="6" y="55" width="172" height="72" rx="15" fill={CREAM} stroke={CREAM} strokeWidth="10" />
      <rect x="6" y="55" width="172" height="72" rx="13" fill={CREAM} />
      <path d="M19 55H165a13 13 0 0 1 13 13V76H6V68a13 13 0 0 1 13-13Z" fill="#c4472a" />
      <rect x="6" y="55" width="172" height="72" rx="13" fill="none" stroke={INK} strokeWidth="3" />
      <path d="M6 76H178" stroke={INK} strokeWidth="3" />
      <rect x="74" y="61" width="36" height="9" rx="4.5" fill={INK} />
      <path d="M92 50v13" stroke={INK} strokeWidth="9" strokeLinecap="round" />
      <path d="M92 50v13" stroke="#d9d3c8" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/** An offcut of the cutting mat with the craft knife still lying on it. */
export function MatArt({ className }: { className?: string }) {
  const mat = 'M19 55H165a13 13 0 0 1 13 13V114a13 13 0 0 1-13 13H34L6 101V68a13 13 0 0 1 13-13Z';
  return (
    <svg className={className} viewBox="0 0 184 132" aria-hidden="true">
      <path d={mat} fill={CREAM} stroke={CREAM} strokeWidth="13" strokeLinejoin="round" />
      <path d={mat} fill="#1f5546" />
      <path
        d="M26 56V119M46 56V126M66 56V126M86 56V126M106 56V126M126 56V126M146 56V126M166 56V126M7 72H177M7 92H177M10 112H177"
        stroke="#fdfbf7"
        strokeOpacity="0.17"
        strokeWidth="1.2"
      />
      <path d={mat} fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <g transform="translate(118 58) rotate(-24)">
        <path d="M-32 0L-14-7H48a7 7 0 0 1 0 14H-14Z" fill={CREAM} stroke={CREAM} strokeWidth="11" strokeLinejoin="round" />
        <path d="M-32 1L-12-6V6Z" fill="#d9e0e2" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M-12-6H0V6H-12Z" fill="#8f989b" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M0-7H48a7 7 0 0 1 0 14H0Z" fill="#e6b32a" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M12-6V6M19-6V6M26-6V6" stroke={INK} strokeWidth="2.5" />
      </g>
    </svg>
  );
}
