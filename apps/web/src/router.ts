import { useEffect, useState } from 'react';

/**
 * A tiny hash router: "#/call-bridge" -> "/call-bridge".
 * Hash URLs work on any static host with no server configuration, and the
 * browser's back button works as expected.
 */
export function useRoute(): string {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(path: string): void {
  window.location.hash = path;
}

/** Small wrapper around localStorage that never throws (private mode, quotas...). */
export const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage unavailable: settings just won't be remembered.
    }
  },
};

/** Renders nothing and sends the browser to `to` (use instead of navigating during render). */
export function Redirect({ to }: { to: string }): null {
  useEffect(() => navigate(to), [to]);
  return null;
}
