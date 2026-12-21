import { describe, expect, it } from 'vitest';
import type { BotLevel } from './ai';
import { DEFAULT_JUDGEMENT_CONFIG } from './config';
import { playGame } from './testing';

/** Average score per seat and how often each seat hit its bid exactly. */
function simulate(levels: BotLevel[], games: number, tag: string) {
  const score = levels.map(() => 0);
  const hits = levels.map(() => 0);
  let rounds = 0;
  for (let g = 0; g < games; g++) {
    const end = playGame(`${tag}-${g}`, levels, {
      ...DEFAULT_JUDGEMENT_CONFIG,
      players: levels.length,
    });
    end.scores.forEach((s, i) => (score[i] = (score[i] ?? 0) + s));
    for (const r of end.results) {
      rounds++;
      r.bids.forEach((b, i) => {
        if (b === r.won[i]) hits[i] = (hits[i] ?? 0) + 1;
      });
    }
  }
  return {
    avg: score.map((s) => s / games),
    hit: hits.map((h) => h / rounds),
  };
}

const pairAverage = (values: number[], seats: number[]) =>
  seats.reduce((s, i) => s + (values[i] ?? 0), 0) / seats.length;

describe('simulated games', () => {
  it('normal bots hit their bid about half the time', () => {
    const { hit } = simulate(['normal', 'normal', 'normal', 'normal'], 30, 'normal');
    console.log(`normal hit rate: ${hit.map((h) => h.toFixed(2)).join(' ')}`);
    expect(pairAverage(hit, [0, 1, 2, 3])).toBeGreaterThan(0.45);
  });

  it('normal beats easy, and hard beats normal (fixed seeds, so the result never changes)', () => {
    const vsEasy = simulate(['normal', 'easy', 'normal', 'easy'], 40, 'ne');
    expect(pairAverage(vsEasy.avg, [0, 2])).toBeGreaterThan(pairAverage(vsEasy.avg, [1, 3]));
    const vsNormal = simulate(['hard', 'normal', 'hard', 'normal'], 30, 'hn');
    expect(pairAverage(vsNormal.avg, [0, 2])).toBeGreaterThan(pairAverage(vsNormal.avg, [1, 3]));
  }, 120_000);
});
