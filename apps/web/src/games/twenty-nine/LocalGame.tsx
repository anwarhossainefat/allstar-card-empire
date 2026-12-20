import { useMemo, useState } from 'react';
import { randomSeed } from '@ace/engine-core';
import {
  applyAction,
  chooseAction,
  getPlayerView,
  setupTwentyNine,
  waitingSeats,
  type BotLevel,
  type TwentyNineAction,
  type TwentyNineConfig,
  type TwentyNineState,
} from '@ace/twenty-nine';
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
import { TwentyNineTable, type TwentyNineController } from './Table';

export interface TwentyNineSession {
  config: TwentyNineConfig;
  playerName: string;
  botLevel: BotLevel;
  id: number;
}

/** You and a computer partner against two computer opponents, all in this browser. */
export function TwentyNineLocalGame({
  session,
  onPlayAgain,
}: {
  session: TwentyNineSession;
  onPlayAgain: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const rules = useMemo<LocalGameRules<TwentyNineState, TwentyNineAction>>(
    () => ({
      setup: () => setupTwentyNine({ config: session.config, seed: randomSeed() }),
      apply: applyAction,
      choose: (state, seat) => chooseAction(getPlayerView(state, seat), session.botLevel),
      waiting: waitingSeats,
      stage: (state) =>
        state.phase === 'deciding'
          ? 'pass'
          : state.phase === 'bidding' || state.phase === 'trump'
            ? 'bid'
            : state.phase === 'playing'
              ? 'play'
              : null,
      dealKey: (state) => `${state.round}:${state.part}`,
      completedTricks: (state) => state.tricks.length,
      hasLastTrick: (state) => state.lastTrick !== null,
    }),
    [session.config, session.botLevel],
  );
  const { state, holding, act } = useLocalTrickGame(rules, paused);
  const names = [session.playerName, ...LOCAL_BOT_NAMES.slice(0, 3)];

  const controller: TwentyNineController = {
    view: getPlayerView(state, HUMAN_SEAT),
    names,
    avatars: names.map((_, seat) =>
      seat === HUMAN_SEAT ? getSavedAvatar() : BOT_AVATARS[session.botLevel],
    ),
    seatNotes: names.map((_, seat) => (seat === HUMAN_SEAT ? null : 'bot')),
    me: HUMAN_SEAT,
    holding,
    send: (action) => {
      if (action.type === 'play' && holding) return;
      act(action);
    },
    setPaused,
  };

  const toSetup = () => {
    exitGameMode();
    navigate('/29');
  };

  return (
    <TwentyNineTable
      controller={controller}
      onLeave={toSetup}
      leaveWarning="This game will end and its scores won't be saved."
      gameOverActions={
        <>
          <button type="button" className="btn btn-quiet-dark" onClick={toSetup}>
            Back to 29
          </button>
          <button type="button" className="btn btn-primary" onClick={onPlayAgain}>
            Play again
          </button>
        </>
      }
    />
  );
}
