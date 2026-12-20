import { describe, expect, it } from 'vitest';
import { DEFAULT_SPADES_CONFIG as C, parseSpadesConfig } from './config';
import { decideWinner, legalPlays, scoreTeam } from './rules';

// Team 0 = seats 0 & 2, team 1 = seats 1 & 3.
const score = (bids: number[], tricks: number[], before = 0, bags = 0) =>
  scoreTeam(0, bids, tricks, before, bags, C);

describe('team scoring', () => {
  it('made bid: 10 per trick bid plus 1 per extra trick (bid 5, win 7 = 52)', () => {
    const r = score([3, 0 + 1, 2, 1], [4, 0, 3, 6]);
    expect(r).toMatchObject({
      bid: 5,
      tricks: 7,
      made: true,
      bidPoints: 50,
      bagsGained: 2,
      points: 52,
    });
  });

  it('missed bid: minus 10 per trick bid, no bags', () => {
    const r = score([4, 1, 3, 1], [3, 5, 3, 2]);
    expect(r).toMatchObject({ made: false, bidPoints: -70, bagsGained: 0, points: -70 });
  });

  it('nil made is +100 and the partner is scored alone', () => {
    const r = score([0, 1, 4, 1], [0, 6, 4, 3]);
    expect(r).toMatchObject({ bid: 4, made: true, nilPoints: 100, points: 140 });
  });

  it('failed nil is −100, and its tricks don\u2019t help the partner but count as bags', () => {
    const r = score([0, 1, 4, 1], [2, 5, 3, 3]);
    expect(r).toMatchObject({
      made: false,
      bidPoints: -40,
      nilPoints: -100,
      bagsGained: 2,
      points: -138,
    });
  });

  it('every 10 bags costs 100, and the count carries over', () => {
    const r = score([2, 1, 2, 1], [5, 1, 2, 5], 200, 8); // 4 bid, 7 won: 3 bags -> 11
    expect(r).toMatchObject({
      bagsGained: 3,
      bagPenalty: -100,
      bags: 1,
      points: 40 + 3 - 100,
      score: 143,
    });
  });

  it('both partners on nil: no bid to make', () => {
    const r = score([0, 5, 0, 5], [0, 7, 1, 5]);
    expect(r).toMatchObject({ made: null, nilPoints: 0, bagsGained: 1, points: 1 });
  });
});

describe('game end', () => {
  it('first team to 500 wins; the higher one if both pass it', () => {
    expect(decideWinner([480, 300], C)).toBe(null);
    expect(decideWinner([510, 300], C)).toBe(0);
    expect(decideWinner([520, 560], C)).toBe(1);
  });
  it('a team at −200 loses; equal scores play on', () => {
    expect(decideWinner([-200, 100], C)).toBe(1);
    expect(decideWinner([300, -250], C)).toBe(0);
    expect(decideWinner([510, 510], C)).toBe(null);
  });
});

describe('legal plays', () => {
  it('no spade leads until spades are broken, unless you only have spades', () => {
    expect(legalPlays(['AS', '2H', 'KD'], [], false)).toEqual(['2H', 'KD']);
    expect(legalPlays(['AS', '2H', 'KD'], [], true)).toEqual(['AS', '2H', 'KD']);
    expect(legalPlays(['AS', '3S'], [], false)).toEqual(['AS', '3S']);
  });
  it('follow suit if you can, otherwise anything (trumping allowed but not forced)', () => {
    expect(legalPlays(['AS', '2H', 'KH'], [{ seat: 0, card: '9H' }], false)).toEqual(['2H', 'KH']);
    expect(legalPlays(['AS', '2D'], [{ seat: 0, card: '9H' }], false)).toEqual(['AS', '2D']);
  });
});

describe('settings', () => {
  it('reads valid settings and rejects nonsense', () => {
    expect(parseSpadesConfig({ ...C, extra: 1 })).toEqual(C);
    expect(parseSpadesConfig({ ...C, target: 5 })).toBe(null);
    expect(parseSpadesConfig('x')).toBe(null);
  });
});
