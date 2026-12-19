import { describe, expect, it } from 'vitest';
import type { CardId } from '@ace/engine-core';
import { makeConfig } from './config';
import {
  currentWinner,
  formatPoints,
  hasSideOff,
  legalPlays,
  roundPoints,
  type PlayedCard,
} from './rules';

const trick = (...cards: CardId[]): PlayedCard[] => cards.map((card, seat) => ({ seat, card }));
const sorted = (cards: CardId[]) => [...cards].sort();

const STRICT = { mustBeat: true, mustTrump: true };
const FREE = { mustBeat: false, mustTrump: false };

describe('trick winner', () => {
  it('highest card of the led suit wins without spades', () => {
    expect(currentWinner(trick('7H', 'KH', 'AD', '9H'))?.card).toBe('KH');
  });

  it('any spade beats the led suit; highest spade wins', () => {
    expect(currentWinner(trick('AH', '2S', 'KH'))?.card).toBe('2S');
    expect(currentWinner(trick('AH', '2S', '5S', 'KH'))?.card).toBe('5S');
  });
});

describe('legal plays', () => {
  const hand: CardId[] = ['KH', '3H', '4S', 'QS', '9D'];

  it('anything can be led, including spades', () => {
    expect(sorted(legalPlays(hand, [], STRICT))).toEqual(sorted(hand));
  });

  it('must follow suit (both rule sets)', () => {
    expect(sorted(legalPlays(hand, trick('7H'), FREE))).toEqual(['3H', 'KH']);
  });

  it('strict: must beat when following suit', () => {
    expect(legalPlays(hand, trick('7H'), STRICT)).toEqual(['KH']);
  });

  it('strict: if you cannot beat, any card of the suit', () => {
    expect(sorted(legalPlays(hand, trick('AH'), STRICT))).toEqual(['3H', 'KH']);
  });

  it('strict: after a non-spade lead is trumped, following suit is enough', () => {
    expect(sorted(legalPlays(hand, trick('7H', '2S'), STRICT))).toEqual(['3H', 'KH']);
  });

  it('Bangladesh: may play low and keep the big card', () => {
    expect(legalPlays(hand, trick('7H'), FREE)).toContain('3H');
  });

  it('strict: out of the suit, must trump if possible', () => {
    expect(sorted(legalPlays(hand, trick('7C'), STRICT))).toEqual(['4S', 'QS']);
  });

  it('strict: must over-trump an existing spade if possible', () => {
    expect(legalPlays(hand, trick('7C', '9S'), STRICT)).toEqual(['QS']);
  });

  it('strict: if no spade can win, any card', () => {
    expect(sorted(legalPlays(hand, trick('7C', 'AS'), STRICT))).toEqual(sorted(hand));
  });

  it('Bangladesh: out of the suit, any card (no forced trump)', () => {
    expect(sorted(legalPlays(hand, trick('7C'), FREE))).toEqual(sorted(hand));
  });
});

describe('side off', () => {
  it('detects a missing suit', () => {
    expect(hasSideOff(['AS', 'KH', '2D', '3C'])).toBe(false);
    expect(hasSideOff(['AS', 'KH', '2D', '3D'])).toBe(true);
  });
});

describe('scoring (points are in tenths)', () => {
  const intl = makeConfig('international');
  const bd = makeConfig('bangladesh');

  it('Call Break: +call +0.1 per extra, −call if short', () => {
    expect(roundPoints(4, 6, intl)).toBe(42);
    expect(roundPoints(4, 4, intl)).toBe(40);
    expect(roundPoints(5, 3, intl)).toBe(-50);
  });

  it('Bangladesh: exactly the call or one more, otherwise −call', () => {
    expect(roundPoints(4, 4, bd)).toBe(40);
    expect(roundPoints(4, 5, bd)).toBe(40);
    expect(roundPoints(4, 6, bd)).toBe(-40);
    expect(roundPoints(4, 3, bd)).toBe(-40);
  });

  it('big call (8+ with 4 players) scores 13 when made', () => {
    expect(roundPoints(8, 8, intl)).toBe(130);
    expect(roundPoints(8, 9, bd)).toBe(130);
    expect(roundPoints(8, 7, intl)).toBe(-80);
    expect(roundPoints(7, 7, intl)).toBe(70);
  });

  it('big call threshold scales with players (5+ with 6 players)', () => {
    const six = makeConfig('bangladesh', 6);
    expect(roundPoints(5, 5, six)).toBe(130);
    expect(roundPoints(4, 4, six)).toBe(40);
  });

  it('formats tenths for display', () => {
    expect(formatPoints(42)).toBe('4.2');
    expect(formatPoints(-50)).toBe('-5');
    expect(formatPoints(130)).toBe('13');
  });
});
