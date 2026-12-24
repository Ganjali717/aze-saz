import type { ReactNode } from 'react';
import type { IconName } from './sections';

// The line icons of the CMS mockups (docs/design/cms-mockups), 24 px grid.
const SHAPES: Record<IconName, ReactNode> = {
  board: (
    <>
      <rect x="3" y="4" width="5" height="16" rx="1.5" />
      <rect x="10" y="4" width="5" height="11" rx="1.5" />
      <rect x="17" y="4" width="4" height="7" rx="1.5" />
    </>
  ),
  items: (
    <>
      <path d="M5 4h10l4 4v12H5z" />
      <path d="M9 12h6M9 16h6" />
    </>
  ),
  media: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="M21 16l-5-5-9 8" />
    </>
  ),
  site: <path d="M3 11l9-7 9 7v9H3z" />,
  translate: <path d="M3 6h10M8 3v3c0 5-2 8-5 9M5 10c1 3 4 5 7 5M12 21l4.5-11L21 21M13.6 17h5.8" />,
  inbox: <path d="M4 4h16v12H8l-4 4z" />,
  team: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </>
  ),
  fold: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
};

export function CmsIcon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="cms-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  );
}
