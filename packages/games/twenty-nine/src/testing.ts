/** Helpers for tests and simulations (not used by the app). */
import { createRng, type CardId } from '@ace/engine-core';
import { chooseAction, type BotLevel } from './ai';
import { DEFAULT_TWENTY_NINE_CONFIG, type TwentyNineConfig } from './config';
import {
  applyAction,
  getPlayerView,
  setupTwentyNine,
  waitingSeats,
  type TwentyNineState,
} from './game';

const cards = (s: string) => s.split(' ') as CardId[];

/** Replaces the deal: first four and second four cards for each seat. */
export function withDeal(
  state: TwentyNineState,
  first: string[],
  second: string[],
): TwentyNineState {
  const hands = first.map(cards);
  const stock = second.map(cards);
  return {
    ...state,
    hands,
    stock,
    dealt: hands.map((h, s) => [...h, ...(stock[s] as CardId[])]),
  };
}

/** Lets computer players make every move until `stop` says so (or the game ends). */
export function runBots(
  state: TwentyNineState,
  levels: BotLevel[],
  seed: string,
  stop: (s: TwentyNineState) => boolean = (s) => s.phase === 'gameOver',
): TwentyNineState {
  const rng = createRng(`${seed}/bots`);
  const random = () => rng.next();
  for (let guard = 0; guard < 50000 && !stop(state); guard++) {
    if (state.phase === 'roundOver') {
      state = applyAction(state, 0, { type: 'continue' });
      continue;
    }
    const seat = waitingSeats(state)[0];
    if (seat === undefined) throw new Error(`Nobody to act in phase ${state.phase}`);
    const action = chooseAction(getPlayerView(state, seat), levels[seat], random);
    if (!action) throw new Error(`Bot at seat ${seat} had nothing to do in ${state.phase}`);
    state = applyAction(state, seat, action);
  }
  return state;
}

export function playGame(
  seed: string,
  levels: BotLevel[],
  config: TwentyNineConfig = DEFAULT_TWENTY_NINE_CONFIG,
): TwentyNineState {
  return runBots(setupTwentyNine({ config, seed }), levels, seed);
}
