import { describe, expect, it } from 'vitest';
import { createRng } from '@ace/engine-core';
import { makeConfig } from './config';
import { chooseAction, inferVoids, type BotLevel } from './ai';
import { applyAction, getPlayerView, setupCallBridge, type CallBridgeState } from './game';

/** Seat 0 plays at `level`, everyone else at Normal. Returns seat 0's average points per round. */
function seatZeroAverage(level: BotLevel, preset: 'international' | 'bangladesh', games: number) {
  const random = createRng(`levels-${level}-${preset}`).next;
  let points = 0;
  let rounds = 0;
  for (let g = 0; g < games; g++) {
    let s: CallBridgeState = setupCallBridge({
      players: 4,
      config: makeConfig(preset, 4, 5),
      seed: `level-game-${g}`,
    });
    while (s.phase !== 'gameOver') {
      if (s.phase === 'roundOver') {
        s = applyAction(s, 0, { type: 'continue' });
        continue;
      }
      const seat = s.turn!;
      const action = chooseAction(getPlayerView(s, seat), seat === 0 ? level : 'normal', random);
      s = applyAction(s, seat, action!);
    }
    for (const r of s.results) {
      points += r.points[0]!;
      rounds++;
    }
  }
  return points / rounds / 10;
}

describe('AI levels', () => {
  it('every level only makes legal moves and finishes games (3–6 players)', () => {
    for (const level of ['easy', 'hard'] as const) {
      for (let n = 3; n <= 6; n++) {
        const random = createRng(`legal-${level}-${n}`).next;
        let s = setupCallBridge({
          players: n,
          config: makeConfig('international', n, 2),
          seed: `legal-${n}`,
        });
        while (s.phase !== 'gameOver') {
          if (s.phase === 'roundOver') {
            s = applyAction(s, 0, { type: 'continue' });
            continue;
          }
          const seat = s.turn!;
          s = applyAction(s, seat, chooseAction(getPlayerView(s, seat), level, random)!);
        }
        expect(s.results).toHaveLength(2);
      }
    }
  });

  it('Hard scores more than Normal, and Easy less (fixed seeds, so the result never changes)', () => {
    const preset = 'bangladesh';
    const easy = seatZeroAverage('easy', preset, 40);
    const normal = seatZeroAverage('normal', preset, 40);
    const hard = seatZeroAverage('hard', preset, 40);
    expect(easy).toBeLessThan(normal);
    expect(hard).toBeGreaterThan(normal);
  });
});

describe('void tracking', () => {
  it('notices when a player does not follow suit', () => {
    let s = setupCallBridge({ players: 4, config: makeConfig('bangladesh'), seed: 'voids' });
    for (let i = 0; i < 4; i++) s = applyAction(s, s.turn!, { type: 'call', value: 2 });
    // Play tricks until someone fails to follow suit.
    for (let i = 0; i < 52 && s.phase === 'playing'; i++) {
      const seat = s.turn!;
      s = applyAction(s, seat, chooseAction(getPlayerView(s, seat))!);
      const view = getPlayerView(s, 0);
      const offSuit = [...view.tricks, view.trick].some((t) =>
        t.slice(1).some((p) => p.card.charAt(1) !== t[0]!.card.charAt(1)),
      );
      if (offSuit) {
        expect(inferVoids(view).size).toBeGreaterThan(0);
        return;
      }
    }
  });
});
