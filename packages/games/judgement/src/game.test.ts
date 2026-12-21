import { describe, expect, it } from 'vitest';
import type { CardId } from '@ace/engine-core';
import { DEFAULT_JUDGEMENT_CONFIG, type JudgementConfig } from './config';
import {
  applyAction,
  getPlayerView,
  setupJudgement,
  type JudgementAction,
  type JudgementState,
} from './game';
import { playGame } from './testing';

const config = (patch: Partial<JudgementConfig> = {}): JudgementConfig => ({
  ...DEFAULT_JUDGEMENT_CONFIG,
  ...patch,
});
const bid = (value: number): JudgementAction => ({ type: 'bid', value });
const play = (card: string): JudgementAction => ({ type: 'play', card: card as CardId });

function act(state: JudgementState, ...moves: [number, JudgementAction][]): JudgementState {
  for (const [seat, action] of moves) state = applyAction(state, seat, action);
  return state;
}

/** A 2-card round with known hands (dealer is seat 3, so seat 0 bids and leads). */
function twoCards(patch: Partial<JudgementConfig> = {}): JudgementState {
  const s = setupJudgement({ config: config({ startCards: 2, ...patch }), seed: 'fixed' });
  return {
    ...s,
    trump: 'S',
    hands: [
      ['AH', '2C'],
      ['KH', '3S'],
      ['QH', 'AC'],
      ['JH', 'KC'],
    ] as CardId[][],
  };
}

describe('a round of Judgement', () => {
  it('deals the right number of cards and sets trump', () => {
    const s = setupJudgement({ config: config(), seed: 'deal' });
    expect(s.hands.every((h) => h.length === 7)).toBe(true);
    expect(s.trump).toBe('S'); // Round 1 of ♠ ♦ ♣ ♥.
    expect(s.turn).toBe(0);
    const turned = setupJudgement({ config: config({ trump: 'turnUp' }), seed: 'deal' });
    expect(turned.turnedCard).not.toBeNull();
    expect(turned.trump).toBe(turned.turnedCard?.charAt(1));
    // Every card dealt (4 × 13): nothing to turn up, so no trump.
    const full = setupJudgement({ config: config({ trump: 'turnUp', startCards: 13 }), seed: 'x' });
    expect(full.turnedCard).toBeNull();
    expect(full.trump).toBeNull();
  });

  it('bids go round from the player after the dealer; the dealer may not make it add up', () => {
    let s = twoCards();
    s = act(s, [0, bid(1)], [1, bid(0)], [2, bid(0)]);
    const dealerView = getPlayerView(s, 3);
    expect(dealerView.hooked).toBe(1);
    expect(dealerView.bidOptions).toEqual([0, 2]);
    expect(() => act(s, [3, bid(1)])).toThrow();
    s = act(s, [3, bid(0)]);
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
    // Without the restriction, any bid goes.
    const free = act(twoCards({ hook: false }), [0, bid(1)], [1, bid(0)], [2, bid(0)]);
    expect(getPlayerView(free, 3).bidOptions).toEqual([0, 1, 2]);
  });

  it('plays tricks, and only exact bids score', () => {
    let s = act(twoCards(), [0, bid(1)], [1, bid(1)], [2, bid(1)], [3, bid(0)]);
    // Trick 1: hearts, seat 0's ace wins.
    s = act(s, [0, play('AH')], [1, play('KH')], [2, play('QH')], [3, play('JH')]);
    expect(s.lastTrick?.winner).toBe(0);
    // Trick 2: seat 0 leads a club; seat 1 has no club and trumps.
    s = act(s, [0, play('2C')], [1, play('3S')], [2, play('AC')], [3, play('KC')]);
    expect(s.lastTrick?.winner).toBe(1);
    expect(s.phase).toBe('roundOver');
    expect(s.results[0]?.won).toEqual([1, 1, 0, 0]);
    // Seat 0 and 1 bid 1 and made it (11 each); seat 2 missed; seat 3 bid 0 and made it.
    expect(s.results[0]?.points).toEqual([11, 11, 0, 10]);
    expect(s.scores).toEqual([11, 11, 0, 10]);
  });

  it('the next round has one card fewer, a new dealer and the next trump', () => {
    let s = act(twoCards(), [0, bid(1)], [1, bid(1)], [2, bid(1)], [3, bid(0)]);
    s = act(
      s,
      [0, play('AH')],
      [1, play('KH')],
      [2, play('QH')],
      [3, play('JH')],
      [0, play('2C')],
      [1, play('3S')],
      [2, play('AC')],
      [3, play('KC')],
      [0, { type: 'continue' }],
    );
    expect(s.round).toBe(2);
    expect(s.dealer).toBe(0);
    expect(s.hands.every((h) => h.length === 1)).toBe(true);
    expect(s.trump).toBe('D');
    expect(s.turn).toBe(1);
  });
});

describe('whole games', () => {
  it('end after the last round; the top score wins', () => {
    for (const players of [3, 5, 7]) {
      const end = playGame(
        `g${players}`,
        Array.from({ length: players }, () => 'normal'),
        {
          ...DEFAULT_JUDGEMENT_CONFIG,
          players,
          startCards: 5,
          sequence: 'downUp',
          trump: 'turnUp',
        },
      );
      expect(end.phase).toBe('gameOver');
      expect(end.results).toHaveLength(9);
      expect(end.winners.length).toBeGreaterThan(0);
      const best = Math.max(...end.scores);
      expect(end.winners.every((s) => end.scores[s] === best)).toBe(true);
      // With the dealer's restriction, the bids never add up to the cards.
      for (const r of end.results) expect(r.bids.reduce((a, b) => a + b, 0)).not.toBe(r.cards);
    }
  });
});

describe('computer player speed', () => {
  it('hard decisions are quick on average', async () => {
    const { chooseAction } = await import('./ai');
    const { createRng } = await import('@ace/engine-core');
    let total = 0;
    let count = 0;
    for (const seed of ['warm-up', 'speed']) {
      let s = setupJudgement({ config: config({ players: 7, startCards: 7 }), seed });
      const rng = createRng(seed);
      while (s.phase === 'bidding' || s.phase === 'playing') {
        const seat = s.turn as number;
        const t = performance.now();
        const action = chooseAction(getPlayerView(s, seat), 'hard', () => rng.next());
        if (seed === 'speed') {
          total += performance.now() - t;
          count++;
        }
        s = applyAction(s, seat, action as JudgementAction);
      }
    }
    // Only the average is checked, with lots of room: shared machines have slow moments.
    expect(total / count).toBeLessThan(20);
  });
});
