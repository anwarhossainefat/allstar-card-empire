import { createRng } from '@ace/engine-core';
import { describe, expect, it } from 'vitest';
import type { BotLevel } from './ai';
import { INTERNATIONAL_CONFIG, maxBid, type TwentyNineConfig } from './config';
import { playGame } from './testing';

const LEVELS: BotLevel[] = ['easy', 'normal', 'hard', 'normal'];

/** Checks a finished game: it ended, and every round's points and scores add up. */
function checkGame(seed: string, config: TwentyNineConfig) {
  const end = playGame(seed, LEVELS, config);
  expect(end.phase).toBe('gameOver');
  const total = 28 + (config.lastTrickPoint ? 1 : 0);
  let scores = [0, 0];
  for (const r of end.results) {
    if (!r.cancelled && !r.singleHand) {
      expect((r.points[0] ?? 0) + (r.points[1] ?? 0)).toBe(total);
      expect(r.bid).toBeGreaterThanOrEqual(config.minBid);
      expect(r.bid).toBeLessThanOrEqual(maxBid(config));
    }
    if (config.doubling === 'off' && !config.endgameDoubles) expect(r.level).toBe(0);
    if (!config.singleHand) expect(r.singleHand).toBeNull();
    if (config.marriage === 'off') expect(r.marriage).toBeNull();
    scores = scores.map((s, t) => s + (r.delta[t] ?? 0));
  }
  expect(end.scores).toEqual(scores);
  return end;
}

function randomConfig(seed: string): TwentyNineConfig {
  const rng = createRng(seed);
  const pick = <T>(options: readonly T[]): T =>
    options[Math.floor(rng.next() * options.length)] as T;
  return {
    direction: pick(['counterclockwise', 'clockwise'] as const),
    minBid: pick([15, 16] as const),
    lastTrickPoint: pick([false, true]),
    bidding: pick(['duel', 'auction'] as const),
    askTrump: pick(['optional', 'must'] as const),
    marriage: pick(['bangladeshi', 'international', 'off'] as const),
    seventhCard: pick([false, true]),
    doubling: pick(['off', 'redouble', 'fullSet'] as const),
    allTricksBonus: pick([false, true]),
    singleHand: pick([false, true]),
    cancelChoices: pick([false, true]),
    hiddenPoints: pick([false, true]),
    endgameDoubles: pick([false, true]),
    joker: pick([false, true]),
    reverse: pick([false, true]),
  };
}

describe('other rule settings', () => {
  it('International games finish, and every round adds up', () => {
    for (let g = 0; g < 12; g++) checkGame(`intl-${g}`, INTERNATIONAL_CONFIG);
  });

  it('random custom settings: games finish, and every round adds up', () => {
    for (let g = 0; g < 40; g++) checkGame(`custom-${g}`, randomConfig(`config-${g}`));
  });
});
