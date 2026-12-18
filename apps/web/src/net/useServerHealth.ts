import { useEffect, useState } from 'react';

export type ServerHealth = 'checking' | 'online' | 'offline';

/** Asks the game server "are you there?" once when the page loads. */
export function useServerHealth(): ServerHealth {
  const [health, setHealth] = useState<ServerHealth>('checking');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/health', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { ok?: boolean }) => setHealth(data.ok ? 'online' : 'offline'))
      .catch((err: unknown) => {
        if ((err as Error).name !== 'AbortError') setHealth('offline');
      });
    return () => controller.abort();
  }, []);

  return health;
}
