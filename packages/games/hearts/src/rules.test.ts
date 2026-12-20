import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HEARTS_CONFIG,
  cardsEach,
  deckFor,
  firstLeadCard,
  parseHeartsConfig,
  passDirectionFor,
  passTarget,
  removedCards,
  roundPoints,
} from './config';
import { currentWinner, decideWinner, legalPlays, scoreRound, trickPoints } from './rules';

describe('table sizes', () => {
  it('removes the 2s in the agreed order', () => {
    expect(removedCards(3)).toEqual(['2D']);
    expect(removedCards(4)).toEqual([]);
    expect(removedCards(5)).toEqual(['2D', '2C']);
    expect(removedCards(6)).toEqual(['2D', '2C', '2H', '2S']);
    expect(removedCards(7)).toEqual(['2D', '2C', '2H']);
    expect(removedCards(8)).toEqual(['2D', '2C', '2H', '2S']);
  });

  it('deals every card left in play evenly', () => {
    for (let n = 3; n <= 8; n++) {
      expect(deckFor(n).length).toBe(cardsEach(n) * n);
    }
    expect(cardsEach(3)).toBe(17);
    expect(cardsEach(6)).toBe(8);
  });

  it('leads with the 3♣ when the 2♣ is out, and a round is 25 without the 2♥', () => {
    expect(firstLeadCard(4)).toBe('2C');
    expect(firstLeadCard(3)).toBe('2C');
    expect(firstLeadCard(5)).toBe('3C');
    expect(roundPoints(4)).toBe(26);
    expect(roundPoints(5)).toBe(26);
    expect(roundPoints(6)).toBe(25);
    expect(roundPoints(7)).toBe(25);
  });
});

describe('passing', () => {
  it('follows the chosen cycle', () => {
    const lrn = DEFAULT_HEARTS_CONFIG;
    expect([1, 2, 3, 4].map((r) => passDirectionFor(lrn, r))).toEqual([
      'left',
      'right',
      'none',
      'left',
    ]);
    const lr = { ...lrn, passCycle: 'left-right' as const };
    expect([1, 2, 3].map((r) => passDirectionFor(lr, r))).toEqual(['left', 'right', 'left']);
    const l = { ...lrn, passCycle: 'left' as const };
    expect([1, 2, 3].map((r) => passDirectionFor(l, r))).toEqual(['left', 'left', 'left']);
    const off = { ...lrn, passCount: 0 };
    expect(passDirectionFor(off, 1)).toBe('none');
  });

  it('left is the seat before you, right the seat after (play goes to the right)', () => {
    expect(passTarget(0, 'left', 4)).toBe(3);
    expect(passTarget(0, 'right', 4)).toBe(1);
    expect(passTarget(2, 'none', 4)).toBeNull();
  });

  it('accepts only valid settings', () => {
    expect(parseHeartsConfig({ players: 5, target: 200, passCount: 2, passCycle: 'left' })).toEqual(
      { players: 5, target: 200, passCount: 2, passCycle: 'left' },
    );
    expect(
      parseHeartsConfig({ players: 9, target: 100, passCount: 3, passCycle: 'left' }),
    ).toBeNull();
    expect(
      parseHeartsConfig({ players: 4, target: 100, passCount: 5, passCycle: 'left' }),
    ).toBeNull();
    expect(
      parseHeartsConfig({ players: 4, target: 100, passCount: 3, passCycle: 'across' }),
    ).toBeNull();
  });
});

describe('plays', () => {
  const ctx = { firstTrick: false, heartsBroken: false, firstLead: '2C' as const };

  it('the first trick is led with the lowest club', () => {
    expect(legalPlays(['2C', '9H', 'AS'], [], { ...ctx, firstTrick: true })).toEqual(['2C']);
    expect(legalPlays(['3C', '9H'], [], { ...ctx, firstTrick: true, firstLead: '3C' })).toEqual([
      '3C',
    ]);
  });

  it('no points on the first trick; a hand of only hearts plays a heart, never the queen', () => {
    const first = { ...ctx, firstTrick: true };
    const trick = [{ seat: 0, card: '2C' as const }];
    expect(legalPlays(['QS', '9H', '4D'], trick, first)).toEqual(['4D']);
    expect(legalPlays(['QS', '9H', '3H'], trick, first)).toEqual(['9H', '3H']);
    expect(legalPlays(['9H', '3H'], trick, first)).toEqual(['9H', '3H']);
    expect(legalPlays(['QS', '9H'], trick, { ...ctx, firstTrick: false })).toEqual(['QS', '9H']);
    expect(legalPlays(['QS', '9H', '5C'], trick, first)).toEqual(['5C']);
  });

  it('hearts are not led until broken, unless the hand is all hearts', () => {
    expect(legalPlays(['9H', '4D'], [], ctx)).toEqual(['4D']);
    expect(legalPlays(['9H', '2H'], [], ctx)).toEqual(['9H', '2H']);
    expect(legalPlays(['9H', '4D'], [], { ...ctx, heartsBroken: true })).toEqual(['9H', '4D']);
  });

  it('follows suit; otherwise anything (after the first trick)', () => {
    const trick = [{ seat: 0, card: '7D' as const }];
    expect(legalPlays(['9H', '4D', 'QS'], trick, ctx)).toEqual(['4D']);
    expect(legalPlays(['9H', 'QS'], trick, ctx)).toEqual(['9H', 'QS']);
  });

  it('the highest card of the suit led wins; there are no trumps', () => {
    const trick = [
      { seat: 0, card: '7D' as const },
      { seat: 1, card: 'AS' as const },
      { seat: 2, card: 'JD' as const },
      { seat: 3, card: 'AH' as const },
    ];
    expect(currentWinner(trick)?.seat).toBe(2);
    expect(trickPoints(trick.map((p) => p.card))).toBe(1);
    expect(trickPoints(['QS', '2H', '3H'])).toBe(15);
  });
});

describe('scoring', () => {
  it('adds the points taken', () => {
    expect(scoreRound([5, 13, 8, 0], 26)).toEqual({ points: [5, 13, 8, 0], moon: null });
  });

  it('shooting the moon gives everyone else the full round', () => {
    expect(scoreRound([0, 26, 0, 0], 26)).toEqual({ points: [26, 0, 26, 26], moon: 1 });
    expect(scoreRound([0, 0, 25, 0, 0, 0], 25)).toEqual({
      points: [25, 25, 0, 25, 25, 25],
      moon: 2,
    });
  });

  it('the lowest score wins once someone reaches the target; a tie plays on', () => {
    expect(decideWinner([40, 99, 60, 20], 100)).toBeNull();
    expect(decideWinner([40, 104, 60, 20], 100)).toBe(3);
    expect(decideWinner([20, 104, 60, 20], 100)).toBeNull();
  });
});
