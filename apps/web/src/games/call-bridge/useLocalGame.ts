import { useMemo } from 'react';
import { randomSeed, type CardId } from '@ace/engine-core';
import {
  applyAction,
  chooseAction,
  getPlayerView,
  setupCallBridge,
  type BotLevel,
  type CallBridgeAction,
  type CallBridgeConfig,
  type CallBridgeState,
} from '@ace/call-bridge';
import {
  HUMAN_SEAT,
  LOCAL_BOT_NAMES,
  useLocalTrickGame,
  type LocalGameRules,
} from '../shared/useLocalTrickGame';

export { HUMAN_SEAT };

/** Runs a game of Call Bridge in the browser: you against computer players. */
export function useLocalGame(
  config: CallBridgeConfig,
  playerName: string,
  paused = false,
  level: BotLevel = 'normal',
) {
  const rules = useMemo<LocalGameRules<CallBridgeState, CallBridgeAction>>(
    () => ({
      setup: () => setupCallBridge({ players: config.players, config, seed: randomSeed() }),
      apply: applyAction,
      choose: (state, seat) => chooseAction(getPlayerView(state, seat), level),
      waiting: (state) => (state.turn === null ? [] : [state.turn]),
      stage: (state) =>
        state.phase === 'calling' ? 'bid' : state.phase === 'playing' ? 'play' : null,
      dealKey: (state) => `${state.round}-${state.redeals.length}`,
      completedTricks: (state) => state.tricks.length,
      hasLastTrick: (state) => state.lastTrick !== null,
    }),
    [config, level],
  );
  const { state, holding, act } = useLocalTrickGame(rules, paused);
  const names = useMemo(
    () => [playerName, ...LOCAL_BOT_NAMES.slice(0, config.players - 1)],
    [playerName, config.players],
  );

  return {
    view: getPlayerView(state, HUMAN_SEAT),
    names,
    holding,
    call: (value: number) => act({ type: 'call', value }),
    play: (card: CardId) => {
      if (!holding) act({ type: 'play', card });
    },
    nextRound: () => act({ type: 'continue' }),
    endGame: () => act({ type: 'end' }),
  };
}
