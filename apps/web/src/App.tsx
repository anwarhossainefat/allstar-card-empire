import { useState } from 'react';
import type { CallBridgeConfig } from '@ace/call-bridge';
import { Home } from './Home';
import { CallBridgeSetup } from './games/call-bridge/Setup';
import { CallBridgeTable } from './games/call-bridge/Table';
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
      <CallBridgeTable
        key={session.id}
        session={session}
        onPlayAgain={() => setSession({ ...session, id: session.id + 1 })}
      />
    );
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
