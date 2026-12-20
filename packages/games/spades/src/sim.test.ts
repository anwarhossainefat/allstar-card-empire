import { describe, expect, it } from 'vitest';
import { createRng } from '@ace/engine-core';
import { chooseAction, type BotLevel } from './ai';
import { applyAction, getPlayerView, setupSpades, type SpadesState } from './game';

/** Plays a whole game with the given level per seat. */
export function playGame(seed: string, levels: BotLevel[]): SpadesState {
  let state = setupSpades({ seed });
  const rng = createRng(`${seed}/bots`);
  const random = () => rng.next();
  for (let guard = 0; guard < 5000 && state.phase !== 'gameOver'; guard++) {
    if (state.phase === 'roundOver') {
      state = applyAction(state, 0, { type: 'continue' });
      continue;
    }
    const seat = state.turn as number;
    const action = chooseAction(getPlayerView(state, seat), levels[seat], random);
    if (!action) throw new Error('bot had nothing to do');
    state = applyAction(state, seat, action);
  }
  return state;
}

describe('simulated games', () => {
  it('normal bots finish games, and every round adds up', () => {
    let made = 0;
    let bids = 0;
    let nils = 0;
    let nilsMade = 0;
    let rounds = 0;
    let bags = 0;
    for (let g = 0; g < 40; g++) {
      const end = playGame(`sim-${g}`, ['normal', 'normal', 'normal', 'normal']);
      expect(end.phase).toBe('gameOver');
      expect(end.winner === 0 || end.winner === 1).toBe(true);
      for (const r of end.results) {
        rounds++;
        expect(r.tricks.reduce((a, b) => a + b, 0)).toBe(13);
        for (const t of r.teams) {
          if (t.made !== null) {
            bids++;
            if (t.made) made++;
          }
          bags += t.bagsGained;
          for (const n of t.nils) {
            nils++;
            if (n.made) nilsMade++;
          }
        }
      }
    }
    console.log(
      `rounds ${rounds}, team bids made ${((100 * made) / bids).toFixed(0)}%, ` +
        `nils ${nils} (${((100 * nilsMade) / Math.max(1, nils)).toFixed(0)}% made), ` +
        `bags per team-round ${(bags / (2 * rounds)).toFixed(2)}`,
    );
    expect(made / bids).toBeGreaterThan(0.6);
  });

  it('normal beats easy, and hard is at least as good as normal', () => {
    const wins = (levels: BotLevel[], strong: 0 | 1, games: number) => {
      let w = 0;
      for (let g = 0; g < games; g++) {
        // Swap sides halfway so seat order doesn't matter.
        const flip = g % 2 === 1;
        const ls = flip ? [levels[1], levels[0], levels[3], levels[2]] : levels;
        const end = playGame(`vs-${levels.join('')}-${g}`, ls as BotLevel[]);
        const strongTeam = flip ? (strong === 0 ? 1 : 0) : strong;
        if (end.winner === strongTeam) w++;
      }
      return w / games;
    };
    const normalVsEasy = wins(['normal', 'easy', 'normal', 'easy'], 0, 40);
    const hardVsNormal = wins(['hard', 'normal', 'hard', 'normal'], 0, 40);
    console.log(
      `normal beats easy ${(normalVsEasy * 100).toFixed(0)}%, hard beats normal ${(hardVsNormal * 100).toFixed(0)}%`,
    );
    expect(normalVsEasy).toBeGreaterThan(0.65);
    expect(hardVsNormal).toBeGreaterThanOrEqual(0.45);
  }, 120_000);
});
