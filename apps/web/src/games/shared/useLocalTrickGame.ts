import { useCallback, useEffect, useRef, useState } from 'react';

/** You always sit in seat 0; computer players fill the rest. */
export const HUMAN_SEAT = 0;

export const LOCAL_BOT_NAMES = ['Rafi', 'Nadia', 'Tanvir', 'Mitu', 'Sabbir', 'Lina', 'Arif'];

/** How long things take, in milliseconds. Slow enough to follow, fast enough not to bore. */
const TIMING = {
  botBid: 750,
  botPlay: 650,
  /** A finished trick stays on the table this long before it's cleared. */
  trickHold: 1100,
};

/** What the hook needs to know about a game's rules engine. */
export interface LocalGameRules<State, Action> {
  setup: () => State;
  apply: (state: State, seat: number, action: Action) => State;
  /** The computer's move for `seat`, or null. */
  choose: (state: State, seat: number) => Action | null;
  turn: (state: State) => number | null;
  /** 'bid' or 'play' while someone must act; null between rounds. */
  stage: (state: State) => 'bid' | 'play' | null;
  /** Changes with every new deal. */
  dealKey: (state: State) => string;
  completedTricks: (state: State) => number;
  hasLastTrick: (state: State) => boolean;
}

/**
 * Runs a trick-taking game in the browser: you in seat 0 against computer players.
 * Handles the computer players' timing and keeps each finished trick on show for a moment.
 */
export function useLocalTrickGame<State, Action>(
  rules: LocalGameRules<State, Action>,
  paused: boolean,
) {
  const [state, setState] = useState(rules.setup);
  const [holding, setHolding] = useState(false);
  const lastCount = useRef(0);
  const lastDeal = useRef(rules.dealKey(state));
  const rulesRef = useRef(rules);

  // When a trick completes, keep it on the table for a moment.
  useEffect(() => {
    const r = rulesRef.current;
    const count = r.completedTricks(state);
    const key = r.dealKey(state);
    if (key !== lastDeal.current) {
      lastDeal.current = key;
      lastCount.current = 0;
      return;
    }
    if (count > lastCount.current && r.hasLastTrick(state)) setHolding(true);
    lastCount.current = count;
  }, [state]);

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setHolding(false), TIMING.trickHold);
    return () => clearTimeout(timer);
  }, [holding]);

  // Computer players take their turns.
  useEffect(() => {
    const r = rulesRef.current;
    const seat = r.turn(state);
    const stage = r.stage(state);
    if (paused || holding || seat === null || seat === HUMAN_SEAT || stage === null) return;
    const timer = setTimeout(
      () => {
        setState((current) => {
          if (r.turn(current) !== seat) return current;
          const action = r.choose(current, seat);
          return action ? r.apply(current, seat, action) : current;
        });
      },
      stage === 'bid' ? TIMING.botBid : TIMING.botPlay,
    );
    return () => clearTimeout(timer);
  }, [state, holding, paused]);

  /** Your move. Illegal clicks (e.g. a double-click after the turn passed) are ignored. */
  const act = useCallback((action: Action) => {
    setState((current) => {
      try {
        return rulesRef.current.apply(current, HUMAN_SEAT, action);
      } catch {
        return current;
      }
    });
  }, []);

  return { state, holding, act };
}
