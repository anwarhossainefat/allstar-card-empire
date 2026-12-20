/** Helpers for tests and simulations (not used by the app). */
import { createRng } from '@ace/engine-core';
import { chooseAction, type BotLevel } from './ai';
import { DEFAULT_HEARTS_CONFIG, type HeartsConfig } from './config';
import { applyAction, getPlayerView, setupHearts, waitingSeats, type HeartsState } from './game';

/** Plays a whole game with the given level per seat. */
export function playGame(
  seed: string,
  levels: BotLevel[],
  config: HeartsConfig = { ...DEFAULT_HEARTS_CONFIG, players: levels.length },
): HeartsState {
  let state = setupHearts({ config, seed });
  const rng = createRng(`${seed}/bots`);
  const random = () => rng.next();
  for (let guard = 0; guard < 20000 && state.phase !== 'gameOver'; guard++) {
    if (state.phase === 'roundOver') {
      state = applyAction(state, 0, { type: 'continue' });
      continue;
    }
    const seat = waitingSeats(state)[0] as number;
    const action = chooseAction(getPlayerView(state, seat), levels[seat], random);
    if (!action) throw new Error('bot had nothing to do');
    state = applyAction(state, seat, action);
  }
  return state;
}
