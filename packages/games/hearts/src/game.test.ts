import { describe, expect, it } from 'vitest';
import { createRng, type CardId } from '@ace/engine-core';
import { chooseAction } from './ai';
import { DEFAULT_HEARTS_CONFIG } from './config';
import { applyAction, getPlayerView, setupHearts, waitingSeats } from './game';
import { playGame } from './testing';

describe('a round of Hearts', () => {
  it('deals evenly and everyone passes at the same time', () => {
    const state = setupHearts({ seed: 'deal' });
    expect(state.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(state.phase).toBe('passing');
    expect(state.passDirection).toBe('left');
    expect(waitingSeats(state)).toEqual([0, 1, 2, 3]);
    expect(state.turn).toBeNull();
  });

  it('swaps the passed cards once everyone has chosen', () => {
    let state = setupHearts({ seed: 'swap' });
    const chosen = state.hands.map((h) => h.slice(0, 3));
    // Seat 2 passes first: nothing moves yet.
    state = applyAction(state, 2, { type: 'pass', cards: chosen[2] as CardId[] });
    expect(waitingSeats(state)).toEqual([0, 1, 3]);
    expect(state.hands[2]).toHaveLength(13);
    expect(getPlayerView(state, 0).passed).toEqual([false, false, true, false]);
    expect(getPlayerView(state, 0).myPass).toBeNull();
    for (const seat of [0, 1, 3]) {
      state = applyAction(state, seat, { type: 'pass', cards: chosen[seat] as CardId[] });
    }
    expect(state.phase).toBe('playing');
    // Passing left: seat 0's cards go to seat 3, seat 1's to seat 0.
    expect(state.received[3]).toEqual(chosen[0]);
    expect(state.received[0]).toEqual(chosen[1]);
    for (const card of chosen[0] as CardId[]) expect(state.hands[3]).toContain(card);
    expect(state.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(state.hands[state.turn as number]).toContain('2C');
  });

  it('rejects bad passes', () => {
    const state = setupHearts({ seed: 'bad' });
    const hand = state.hands[0] as CardId[];
    const other = (state.hands[1] as CardId[])[0] as CardId;
    expect(() => applyAction(state, 0, { type: 'pass', cards: hand.slice(0, 2) })).toThrow();
    expect(() =>
      applyAction(state, 0, { type: 'pass', cards: [hand[0], hand[0], hand[1]] as CardId[] }),
    ).toThrow();
    expect(() =>
      applyAction(state, 0, { type: 'pass', cards: [hand[0], hand[1], other] as CardId[] }),
    ).toThrow();
    const once = applyAction(state, 0, { type: 'pass', cards: hand.slice(0, 3) });
    expect(() => applyAction(once, 0, { type: 'pass', cards: hand.slice(3, 6) })).toThrow();
  });

  it('a no-pass round goes straight to play', () => {
    const state = setupHearts({ seed: 'np', config: { ...DEFAULT_HEARTS_CONFIG, passCount: 0 } });
    expect(state.phase).toBe('playing');
    expect(state.passDirection).toBe('none');
    expect(getPlayerView(state, 0).passTo).toBeNull();
  });

  it('views hide other hands and passes', () => {
    let state = setupHearts({ seed: 'hide' });
    state = applyAction(state, 1, {
      type: 'pass',
      cards: (state.hands[1] as CardId[]).slice(0, 3),
    });
    const view = getPlayerView(state, 0);
    expect(view.hand).toEqual(state.hands[0]);
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(state.passes[1]));
    expect(view.passTo).toBe(3);
    expect(view.passFrom).toBe(1);
    const watcher = getPlayerView(state, -1);
    expect(watcher.hand).toEqual([]);
    expect(watcher.myPass).toBeNull();
  });

  it('plays a whole round, and every point is counted', () => {
    const end = playGame('round', ['normal', 'normal', 'normal', 'normal'], {
      ...DEFAULT_HEARTS_CONFIG,
      target: 25,
    });
    // A short game: check the first round.
    const first = end.results[0];
    expect(first).toBeDefined();
    expect(first?.taken.reduce((a, b) => a + b, 0)).toBe(26);
  });

  it('works at every table size, with the 3♣ leading when the 2♣ is out', () => {
    for (let n = 3; n <= 8; n++) {
      const config = { ...DEFAULT_HEARTS_CONFIG, players: n, passCount: 0 };
      const state = setupHearts({ seed: `size-${n}`, config });
      const lead = n === 5 || n >= 6 ? '3C' : '2C';
      expect(state.hands[state.turn as number]).toContain(lead);
      expect(getPlayerView(state, state.turn as number).legal).toEqual([lead]);
      const end = playGame(
        `size-${n}`,
        Array.from({ length: n }, () => 'normal'),
        config,
      );
      expect(end.phase).toBe('gameOver');
      const max = n >= 6 ? 25 : 26;
      for (const r of end.results) expect(r.taken.reduce((a, b) => a + b, 0)).toBe(max);
    }
  });

  it('refuses plays out of turn or against the rules', () => {
    const state = setupHearts({
      seed: 'rules',
      config: { ...DEFAULT_HEARTS_CONFIG, passCount: 0 },
    });
    const leader = state.turn as number;
    const notLeader = (leader + 1) % 4;
    const hand = state.hands[leader] as CardId[];
    const notClub = hand.find((c) => c !== '2C') as CardId;
    expect(() => applyAction(state, leader, { type: 'play', card: notClub })).toThrow();
    expect(() =>
      applyAction(state, notLeader, {
        type: 'play',
        card: (state.hands[notLeader] as CardId[])[0] as CardId,
      }),
    ).toThrow();
  });

  it('hard decisions are quick on average', () => {
    // A round to warm up, then a measured one. Only the average is checked, and with a lot
    // of room (it is about 2 ms): shared machines such as GitHub's have slow moments.
    const config = { ...DEFAULT_HEARTS_CONFIG, passCount: 0 };
    const rng = createRng('speed');
    let total = 0;
    let count = 0;
    for (const seed of ['warm-up', 'speed']) {
      let state = setupHearts({ seed, config });
      while (state.phase === 'playing') {
        const seat = state.turn as number;
        const t = performance.now();
        const action = chooseAction(getPlayerView(state, seat), 'hard', () => rng.next());
        if (seed === 'speed') {
          total += performance.now() - t;
          count++;
        }
        state = applyAction(state, seat, action as never);
      }
    }
    expect(total / count).toBeLessThan(20);
  });
});
