import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { randomSeed, type CardId } from '@ace/engine-core';
import {
  applyAction,
  chooseAction,
  type BotLevel,
  getPlayerView,
  setupCallBridge,
  type CallBridgeConfig,
  type CallBridgeState,
} from '@ace/call-bridge';

/** You always sit in seat 0; computer players fill the rest. */
export const HUMAN_SEAT = 0;

const BOT_NAMES = ['Rafi', 'Nadia', 'Tanvir', 'Mitu', 'Sabbir', 'Lina', 'Arif'];

/** How long things take, in milliseconds. Slow enough to follow, fast enough not to bore. */
const TIMING = {
  botCall: 750,
  botPlay: 650,
  /** A finished trick stays on the table this long before it's cleared. */
  trickHold: 1100,
};

const completedTricks = (state: CallBridgeState) => state.tricksWon.reduce((a, b) => a + b, 0);

/**
 * Runs a game of Call Bridge in the browser: you against computer players.
 * The same rules engine will run on the server in Phase 2.
 */
export function useLocalGame(
  config: CallBridgeConfig,
  playerName: string,
  paused = false,
  level: BotLevel = 'normal',
) {
  const [state, setState] = useState(() =>
    setupCallBridge({ players: config.players, config, seed: randomSeed() }),
  );
  /** True while a finished trick is being shown. */
  const [holding, setHolding] = useState(false);
  const lastCount = useRef(0);
  const lastRound = useRef(state.round);

  const names = useMemo(
    () => [playerName, ...BOT_NAMES.slice(0, config.players - 1)],
    [playerName, config.players],
  );

  // When a trick completes, keep it on the table for a moment.
  useEffect(() => {
    const count = completedTricks(state);
    const newRound = state.round !== lastRound.current;
    lastRound.current = state.round;
    if (newRound) {
      lastCount.current = 0;
      return;
    }
    if (count > lastCount.current && state.lastTrick) setHolding(true);
    lastCount.current = count;
  }, [state]);

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setHolding(false), TIMING.trickHold);
    return () => clearTimeout(timer);
  }, [holding]);

  // Computer players take their turns.
  useEffect(() => {
    if (paused || holding || state.turn === null || state.turn === HUMAN_SEAT) return;
    if (state.phase !== 'calling' && state.phase !== 'playing') return;
    const seat = state.turn;
    const delay = state.phase === 'calling' ? TIMING.botCall : TIMING.botPlay;
    const timer = setTimeout(() => {
      setState((current) => {
        if (current.turn !== seat) return current;
        const action = chooseAction(getPlayerView(current, seat), level);
        return action ? applyAction(current, seat, action) : current;
      });
    }, delay);
    return () => clearTimeout(timer);
  }, [state, holding, paused, level]);

  const act = useCallback((action: Parameters<typeof applyAction>[2]) => {
    setState((current) => {
      try {
        return applyAction(current, HUMAN_SEAT, action);
      } catch {
        // An illegal click (e.g. double-click after the turn passed): ignore it.
        return current;
      }
    });
  }, []);

  const view = getPlayerView(state, HUMAN_SEAT);

  return {
    view,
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
