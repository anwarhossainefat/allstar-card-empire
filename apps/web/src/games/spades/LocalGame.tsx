import { useMemo, useState } from 'react';
import { randomSeed, type CardId } from '@ace/engine-core';
import {
  applyAction,
  chooseAction,
  getPlayerView,
  setupSpades,
  type BotLevel,
  type SpadesAction,
  type SpadesConfig,
  type SpadesState,
} from '@ace/spades';
import { BOT_AVATARS } from '@ace/protocol';
import { getSavedAvatar } from '../../net/session';
import { navigate } from '../../router';
import { exitGameMode } from '../../ui/gameMode';
import {
  HUMAN_SEAT,
  LOCAL_BOT_NAMES,
  useLocalTrickGame,
  type LocalGameRules,
} from '../shared/useLocalTrickGame';
import { SpadesTable, type SpadesController } from './Table';

export interface SpadesSession {
  config: SpadesConfig;
  playerName: string;
  botLevel: BotLevel;
  id: number;
}

/** You and a computer partner against two computer opponents, all in this browser. */
export function SpadesLocalGame({
  session,
  onPlayAgain,
}: {
  session: SpadesSession;
  onPlayAgain: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const rules = useMemo<LocalGameRules<SpadesState, SpadesAction>>(
    () => ({
      setup: () => setupSpades({ config: session.config, seed: randomSeed() }),
      apply: applyAction,
      choose: (state, seat) => chooseAction(getPlayerView(state, seat), session.botLevel),
      waiting: (state) => (state.turn === null ? [] : [state.turn]),
      stage: (state) =>
        state.phase === 'bidding' ? 'bid' : state.phase === 'playing' ? 'play' : null,
      dealKey: (state) => String(state.round),
      completedTricks: (state) => state.tricks.length,
      hasLastTrick: (state) => state.lastTrick !== null,
    }),
    [session.config, session.botLevel],
  );
  const { state, holding, act } = useLocalTrickGame(rules, paused);
  const names = [session.playerName, ...LOCAL_BOT_NAMES.slice(0, 3)];

  const controller: SpadesController = {
    view: getPlayerView(state, HUMAN_SEAT),
    names,
    avatars: names.map((_, seat) =>
      seat === HUMAN_SEAT ? getSavedAvatar() : BOT_AVATARS[session.botLevel],
    ),
    seatNotes: names.map((_, seat) => (seat === HUMAN_SEAT ? null : 'bot')),
    me: HUMAN_SEAT,
    holding,
    bid: (value) => act({ type: 'bid', value }),
    play: (card: CardId) => {
      if (!holding) act({ type: 'play', card });
    },
    nextRound: () => act({ type: 'continue' }),
    setPaused,
  };

  const toSetup = () => {
    exitGameMode();
    navigate('/spades');
  };

  return (
    <SpadesTable
      controller={controller}
      onLeave={toSetup}
      leaveWarning="This game will end and its scores won't be saved."
      gameOverActions={
        <>
          <button type="button" className="btn btn-quiet-dark" onClick={toSetup}>
            Back to Spades
          </button>
          <button type="button" className="btn btn-primary" onClick={onPlayAgain}>
            Play again
          </button>
        </>
      }
    />
  );
}
