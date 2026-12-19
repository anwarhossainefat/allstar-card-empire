import type { ReactNode } from 'react';

/** The brand bar shown at the top of every screen. */
export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar">
      <a className="brand" href="#/" aria-label="Allstar Card Empire home">
        <img className="brand-mark" src="/brand/crest-small.webp" alt="" width={112} height={112} />
        <span className="brand-name">Allstar Card Empire</span>
      </a>
      {children ? <div className="topbar-actions">{children}</div> : null}
    </header>
  );
}
