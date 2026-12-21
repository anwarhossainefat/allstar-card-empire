import { describe, expect, it } from 'vitest';
import type { CardId } from '@ace/engine-core';
import {
  DEFAULT_JUDGEMENT_CONFIG,
  handSizes,
  maxCards,
  parseJudgementConfig,
  startOptionsFor,
} from './config';
import { hookedBid, leaders, legalPlays, roundScore, trickWinner, type PlayedCard } from './rules';

const trick = (...cards: string[]): PlayedCard[] =>
  cards.map((card, seat) => ({ seat, card: card as CardId }));

describe('rounds', () => {
  it('go down one card at a time, and back up if chosen', () => {
    expect(handSizes(DEFAULT_JUDGEMENT_CONFIG)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    expect(handSizes({ ...DEFAULT_JUDGEMENT_CONFIG, startCards: 3, sequence: 'downUp' })).toEqual([
      3, 2, 1, 2, 3,
    ]);
  });

  it('only offer first rounds that fit the table', () => {
    expect(maxCards(4)).toBe(13);
    expect(maxCards(7)).toBe(7);
    expect(startOptionsFor(4)).toEqual([5, 7, 10, 13]);
    expect(startOptionsFor(6)).toEqual([5, 7]);
  });
});

describe('tricks', () => {
  it('the highest card of the suit led wins, unless someone trumps', () => {
    expect(trickWinner(trick('5H', 'KH', '2H', 'AD'), 'S')?.seat).toBe(1);
    expect(trickWinner(trick('5H', 'KH', '2S', 'AD'), 'S')?.seat).toBe(2);
    expect(trickWinner(trick('5H', '3S', '9S', 'AH'), 'S')?.seat).toBe(2);
    // No trump: off-suit cards never win.
    expect(trickWinner(trick('5H', 'AS', '6H'), null)?.seat).toBe(2);
  });

  it('follow suit if you can; otherwise anything goes', () => {
    const hand = ['AH', '2H', 'KS', '3D'] as CardId[];
    expect(legalPlays(hand, trick('9H'))).toEqual(['AH', '2H']);
    expect(legalPlays(hand, trick('9C'))).toEqual(hand);
    expect(legalPlays(hand, [])).toEqual(hand);
  });
});

describe('bidding and scoring', () => {
  it('the dealer may not make the bids add up to the number of cards', () => {
    expect(hookedBid([1, 2, 0], 5)).toBe(2);
    expect(hookedBid([3, 3], 5)).toBeNull(); // Already over: nothing is forbidden.
  });

  it('only exact bids score', () => {
    expect(roundScore(3, 3, 'tenPlusBid')).toBe(13);
    expect(roundScore(0, 0, 'tenPlusBid')).toBe(10);
    expect(roundScore(3, 2, 'tenPlusBid')).toBe(0);
    expect(roundScore(3, 3, 'tenTimesBid')).toBe(30);
    expect(roundScore(0, 0, 'tenTimesBid')).toBe(10);
    expect(roundScore(2, 4, 'tenTimesBid')).toBe(0);
  });

  it('the top score wins; ties share the win', () => {
    expect(leaders([40, 52, 30])).toEqual([1]);
    expect(leaders([52, 52, 30])).toEqual([0, 1]);
  });

  it('only valid settings are accepted', () => {
    expect(parseJudgementConfig(DEFAULT_JUDGEMENT_CONFIG)).toEqual(DEFAULT_JUDGEMENT_CONFIG);
    expect(parseJudgementConfig({ ...DEFAULT_JUDGEMENT_CONFIG, players: 8 })).toBeNull();
    expect(
      parseJudgementConfig({ ...DEFAULT_JUDGEMENT_CONFIG, players: 7, startCards: 10 }),
    ).toBeNull();
    expect(parseJudgementConfig({ ...DEFAULT_JUDGEMENT_CONFIG, hook: 'yes' })).toBeNull();
  });
});
