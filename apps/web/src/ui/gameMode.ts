import { useEffect, useState } from 'react';

/**
 * Phones play the game in landscape.
 *
 * - Android (Chrome): we can go fullscreen and lock the screen to landscape, but only
 *   right after a tap, so `enterGameMode()` is called from the "Start game" button.
 * - iPhone (Safari): websites can't lock rotation, so the table shows a
 *   "Rotate your phone" message while the phone is upright (see RotateNotice).
 */

type LockableOrientation = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };

const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

export async function enterGameMode(): Promise<void> {
  if (!isTouchDevice()) return;
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
    await (screen.orientation as LockableOrientation).lock?.('landscape');
  } catch {
    // Not supported (e.g. iPhone) or refused: the rotate notice covers this case.
  }
}

export function exitGameMode(): void {
  try {
    screen.orientation.unlock?.();
  } catch {
    // Nothing was locked.
  }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

/** Matches the CSS rule that shows the rotate notice: a phone held upright. */
export const PORTRAIT_PHONE_QUERY = '(orientation: portrait) and (max-width: 600px)';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
