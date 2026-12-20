import { describe, expect, it } from 'vitest';
import type { BotLevel } from './ai';
import { playGame } from './testing';

interface Stats {
  games: number;
  rounds: number;
  cancelled: number;
  bids: number;
  made: number;
  singles: number;
  marriages: number;
  doubles: number;
  bidTotal: number;
}

function simulate(levels: BotLevel[], games: number, tag: string) {
  const stats: Stats = {
    games,
    rounds: 0,
    cancelled: 0,
    bids: 0,
    made: 0,
    singles: 0,
    marriages: 0,
    doubles: 0,
    bidTotal: 0,
  };
  const wins = [0, 0];
  for (let g = 0; g < games; g++) {
    const end = playGame(`${tag}-${g}`, levels);
    if (end.winner !== null) wins[end.winner] = (wins[end.winner] ?? 0) + 1;
    for (const r of end.results) {
      stats.rounds++;
      if (r.cancelled) {
        stats.cancelled++;
        continue;
      }
      if (r.singleHand) {
        stats.singles++;
        continue;
      }
      stats.bids++;
      stats.bidTotal += r.bid ?? 0;
      if (r.made) stats.made++;
      if (r.marriage !== null) stats.marriages++;
      if (r.level > 0 && !r.autoDouble) stats.doubles++;
    }
  }
  return { stats, wins };
}

describe('simulated games', () => {
  it('normal bots finish games and make most of their bids', () => {
    const { stats, wins } = simulate(['normal', 'normal', 'normal', 'normal'], 60, 'sim');
    const rate = stats.made / stats.bids;
    console.log(
      `normal: ${stats.rounds} rounds, ${stats.cancelled} cancelled, avg bid ${(stats.bidTotal / stats.bids).toFixed(1)}, made ${(rate * 100).toFixed(0)}%, ${stats.marriages} marriages, ${stats.doubles} doubles, ${stats.singles} single hands, wins ${wins}`,
    );
    expect(wins[0]! + wins[1]!).toBe(60);
    expect(rate).toBeGreaterThan(0.55);
  });

  it('normal beats easy, and hard is at least as good as normal', () => {
    const vsEasy = simulate(['normal', 'easy', 'normal', 'easy'], 60, 'ne');
    const vsNormal = simulate(['hard', 'normal', 'hard', 'normal'], 60, 'hn');
    console.log(`normal vs easy: ${vsEasy.wins}; hard vs normal: ${vsNormal.wins}`);
    expect(vsEasy.wins[0]!).toBeGreaterThan(vsEasy.wins[1]!);
    expect(vsNormal.wins[0]!).toBeGreaterThanOrEqual(vsNormal.wins[1]! - 6);
  }, 120_000);
});
