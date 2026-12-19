import { useState } from 'react';
import type { CallBridgeConfig } from '@ace/call-bridge';
import { Home } from './Home';
import { CallBridgeSetup } from './games/call-bridge/Setup';
import { LocalGame } from './games/call-bridge/LocalGame';
import { OnlineRoom } from './games/call-bridge/OnlineRoom';
import { Redirect, navigate, useRoute } from './router';

export interface GameSession {
  config: CallBridgeConfig;
  playerName: string;
  /** Changes for every new game so the table starts fresh. */
  id: number;
}

export function App() {
  const route = useRoute();
  const [session, setSession] = useState<GameSession | null>(null);

  if (route === '/call-bridge/play') {
    // Refreshing the page loses the in-memory game; go back to setup.
    if (!session) return <Redirect to="/call-bridge" />;
    return (
      <LocalGame
        key={session.id}
        session={session}
        onPlayAgain={() => setSession({ ...session, id: session.id + 1 })}
      />
    );
  }

  const roomMatch = route.match(/^\/room\/([^/]+)$/);
  if (roomMatch) {
    const code = decodeURIComponent(roomMatch[1] ?? '').toUpperCase();
    return <OnlineRoom key={code} code={code} />;
  }

  if (route === '/call-bridge') {
    return (
      <CallBridgeSetup
        onStart={(config, playerName) => {
          setSession({ config, playerName, id: Date.now() });
          navigate('/call-bridge/play');
        }}
      />
    );
  }

  return <Home />;
}
