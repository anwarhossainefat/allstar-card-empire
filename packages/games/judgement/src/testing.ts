/** Helpers for tests and simulations (not used by the app). */
import { createRng } from '@ace/engine-core';
import { chooseAction, type BotLevel } from './ai';
import { DEFAULT_JUDGEMENT_CONFIG, type JudgementConfig } from './config';
import {
  applyAction,
  getPlayerView,
  setupJudgement,
  waitingSeats,
  type JudgementState,
} from './game';

/** Plays a whole game with the given level per seat. */
export function playGame(
  seed: string,
  levels: BotLevel[],
  config: JudgementConfig = { ...DEFAULT_JUDGEMENT_CONFIG, players: levels.length },
): JudgementState {
  let state = setupJudgement({ config, seed });
  const rng = createRng(`${seed}/bots`);
  const random = () => rng.next();
  for (let guard = 0; guard < 50000 && state.phase !== 'gameOver'; guard++) {
    if (state.phase === 'roundOver') {
      state = applyAction(state, 0, { type: 'continue' });
      continue;
    }
    const seat = waitingSeats(state)[0] as number;
    const action = chooseAction(getPlayerView(state, seat), levels[seat], random);
    if (!action) throw new Error(`Bot at seat ${seat} had nothing to do in ${state.phase}`);
    state = applyAction(state, seat, action);
  }
  return state;
}
