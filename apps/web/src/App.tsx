import { useState } from 'react';
import type { BotLevel, CallBridgeConfig } from '@ace/call-bridge';
import { Home } from './Home';
import { CallBridgeSetup } from './games/call-bridge/Setup';
import { LocalGame } from './games/call-bridge/LocalGame';
import { OnlineRoom } from './room/OnlineRoom';
import { SpadesLocalGame, SpadesSetup, type SpadesSession } from './games/spades';
import { HeartsLocalGame, HeartsSetup, type HeartsSession } from './games/hearts';
import { Redirect, navigate, useRoute } from './router';

export interface GameSession {
  config: CallBridgeConfig;
  playerName: string;
  botLevel: BotLevel;
  /** Changes for every new game so the table starts fresh. */
  id: number;
}

export function App() {
  const route = useRoute();
  const [session, setSession] = useState<GameSession | null>(null);
  const [spades, setSpades] = useState<SpadesSession | null>(null);
  const [hearts, setHearts] = useState<HeartsSession | null>(null);

  if (route === '/hearts/play') {
    if (!hearts) return <Redirect to="/hearts" />;
    return (
      <HeartsLocalGame
        key={hearts.id}
        session={hearts}
        onPlayAgain={() => setHearts({ ...hearts, id: hearts.id + 1 })}
      />
    );
  }

  if (route === '/hearts') {
    return (
      <HeartsSetup
        onStart={(config, playerName, botLevel) => {
          setHearts({ config, playerName, botLevel, id: Date.now() });
          navigate('/hearts/play');
        }}
      />
    );
  }

  if (route === '/spades/play') {
    if (!spades) return <Redirect to="/spades" />;
    return (
      <SpadesLocalGame
        key={spades.id}
        session={spades}
        onPlayAgain={() => setSpades({ ...spades, id: spades.id + 1 })}
      />
    );
  }

  if (route === '/spades') {
    return (
      <SpadesSetup
        onStart={(config, playerName, botLevel) => {
          setSpades({ config, playerName, botLevel, id: Date.now() });
          navigate('/spades/play');
        }}
      />
    );
  }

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
        onStart={(config, playerName, botLevel) => {
          setSession({ config, playerName, botLevel, id: Date.now() });
          navigate('/call-bridge/play');
        }}
      />
    );
  }

  return <Home />;
}
