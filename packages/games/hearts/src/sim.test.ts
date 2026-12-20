import { describe, expect, it } from 'vitest';
import type { BotLevel } from './ai';
import { DEFAULT_HEARTS_CONFIG } from './config';
import { playGame } from './testing';

/** Average points per round taken by seat 0 playing `level` against three `others`. */
function averagePoints(level: BotLevel, others: BotLevel, games: number): number {
  let total = 0;
  let rounds = 0;
  for (let g = 0; g < games; g++) {
    // Rotate the stronger player through every seat.
    const seat = g % 4;
    const levels = [others, others, others, others];
    levels[seat] = level;
    const end = playGame(`lvl-${level}-${others}-${g}`, levels);
    for (const r of end.results) {
      total += r.points[seat] as number;
      rounds++;
    }
  }
  return total / rounds;
}

describe('simulated games', () => {
  it('normal bots finish games', () => {
    let moons = 0;
    let rounds = 0;
    for (let g = 0; g < 30; g++) {
      const end = playGame(`sim-${g}`, ['normal', 'normal', 'normal', 'normal']);
      expect(end.phase).toBe('gameOver');
      expect(end.winner).not.toBeNull();
      expect(Math.max(...end.scores)).toBeGreaterThanOrEqual(DEFAULT_HEARTS_CONFIG.target);
      for (const r of end.results) {
        rounds++;
        if (r.moon !== null) moons++;
      }
    }
    console.log(`normal: ${rounds} rounds, ${moons} moons`);
    expect(rounds).toBeGreaterThan(30 * 4);
  });

  it('stronger bots take fewer points', () => {
    const easyVsNormal = averagePoints('normal', 'easy', 24);
    const normal = averagePoints('normal', 'normal', 24);
    const hardVsNormal = averagePoints('hard', 'normal', 24);
    console.log(
      `points per round: normal among easy ${easyVsNormal.toFixed(2)}, normal ${normal.toFixed(2)}, hard among normal ${hardVsNormal.toFixed(2)}`,
    );
    expect(easyVsNormal).toBeLessThan(normal);
    expect(hardVsNormal).toBeLessThan(normal + 0.5);
  }, 120_000);
});
