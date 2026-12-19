import type { ReactNode } from 'react';
import { SuitIcon } from '../cards/SuitShape';

/** The brand bar shown at the top of every screen. */
export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar">
      <a className="brand" href="#/" aria-label="Allstar Card Empire home">
        <span className="brand-mark" aria-hidden="true">
          <SuitIcon suit="S" />
        </span>
        <span className="brand-name">Allstar Card Empire</span>
      </a>
      {children ? <div className="topbar-actions">{children}</div> : null}
    </header>
  );
}
