import { useState } from 'react';
import type { BotLevel, CallBridgeConfig } from '@ace/call-bridge';
import { Home } from './Home';
import { CallBridgeSetup } from './games/call-bridge/Setup';
import { LocalGame } from './games/call-bridge/LocalGame';
import { OnlineRoom } from './room/OnlineRoom';
import { SpadesLocalGame, SpadesSetup, type SpadesSession } from './games/spades';
import { TwentyNineLocalGame, TwentyNineSetup, type TwentyNineSession } from './games/twenty-nine';
import { HeartsLocalGame, HeartsSetup, type HeartsSession } from './games/hearts';
import { JudgementLocalGame, JudgementSetup, type JudgementSession } from './games/judgement';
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
  const [twentyNine, setTwentyNine] = useState<TwentyNineSession | null>(null);
  const [hearts, setHearts] = useState<HeartsSession | null>(null);
  const [judgement, setJudgement] = useState<JudgementSession | null>(null);

  if (route === '/judgement/play') {
    if (!judgement) return <Redirect to="/judgement" />;
    return (
      <JudgementLocalGame
        key={judgement.id}
        session={judgement}
        onPlayAgain={() => setJudgement({ ...judgement, id: judgement.id + 1 })}
      />
    );
  }

  if (route === '/judgement') {
    return (
      <JudgementSetup
        onStart={(config, playerName, botLevel) => {
          setJudgement({ config, playerName, botLevel, id: Date.now() });
          navigate('/judgement/play');
        }}
      />
    );
  }

  if (route === '/29/play') {
    if (!twentyNine) return <Redirect to="/29" />;
    return (
      <TwentyNineLocalGame
        key={twentyNine.id}
        session={twentyNine}
        onPlayAgain={() => setTwentyNine({ ...twentyNine, id: twentyNine.id + 1 })}
      />
    );
  }

  if (route === '/29') {
    return (
      <TwentyNineSetup
        onStart={(config, playerName, botLevel) => {
          setTwentyNine({ config, playerName, botLevel, id: Date.now() });
          navigate('/29/play');
        }}
      />
    );
  }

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
