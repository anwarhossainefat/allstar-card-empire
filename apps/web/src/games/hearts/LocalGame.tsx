import { useMemo, useState } from 'react';
import { randomSeed, type CardId } from '@ace/engine-core';
import {
  applyAction,
  chooseAction,
  getPlayerView,
  setupHearts,
  waitingSeats,
  type BotLevel,
  type HeartsAction,
  type HeartsConfig,
  type HeartsState,
} from '@ace/hearts';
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
import { HeartsTable, type HeartsController } from './Table';

export interface HeartsSession {
  config: HeartsConfig;
  playerName: string;
  botLevel: BotLevel;
  id: number;
}

/** You against computer players, all in this browser. */
export function HeartsLocalGame({
  session,
  onPlayAgain,
}: {
  session: HeartsSession;
  onPlayAgain: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const rules = useMemo<LocalGameRules<HeartsState, HeartsAction>>(
    () => ({
      setup: () => setupHearts({ config: session.config, seed: randomSeed() }),
      apply: applyAction,
      choose: (state, seat) => chooseAction(getPlayerView(state, seat), session.botLevel),
      waiting: waitingSeats,
      stage: (state) =>
        state.phase === 'passing' ? 'pass' : state.phase === 'playing' ? 'play' : null,
      dealKey: (state) => String(state.round),
      completedTricks: (state) => state.tricks.length,
      hasLastTrick: (state) => state.lastTrick !== null,
    }),
    [session.config, session.botLevel],
  );
  const { state, holding, act } = useLocalTrickGame(rules, paused);
  const names = [session.playerName, ...LOCAL_BOT_NAMES.slice(0, session.config.players - 1)];

  const controller: HeartsController = {
    view: getPlayerView(state, HUMAN_SEAT),
    names,
    avatars: names.map((_, seat) =>
      seat === HUMAN_SEAT ? getSavedAvatar() : BOT_AVATARS[session.botLevel],
    ),
    seatNotes: names.map((_, seat) => (seat === HUMAN_SEAT ? null : 'bot')),
    me: HUMAN_SEAT,
    holding,
    pass: (cards) => act({ type: 'pass', cards }),
    play: (card: CardId) => {
      if (!holding) act({ type: 'play', card });
    },
    nextRound: () => act({ type: 'continue' }),
    setPaused,
  };

  const toSetup = () => {
    exitGameMode();
    navigate('/hearts');
  };

  return (
    <HeartsTable
      controller={controller}
      onLeave={toSetup}
      leaveWarning="This game will end and its scores won't be saved."
      gameOverActions={
        <>
          <button type="button" className="btn btn-quiet-dark" onClick={toSetup}>
            Back to Hearts
          </button>
          <button type="button" className="btn btn-primary" onClick={onPlayAgain}>
            Play again
          </button>
        </>
      }
    />
  );
}
