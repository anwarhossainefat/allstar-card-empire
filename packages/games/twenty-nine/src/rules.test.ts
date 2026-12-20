import { describe, expect, it } from 'vitest';
import type { CardId } from '@ace/engine-core';
import {
  BANGLADESHI_CONFIG,
  DECK_29,
  INTERNATIONAL_CONFIG,
  cardPoints,
  detectTwentyNinePreset,
  marriageTarget,
  parseTwentyNineConfig,
} from './config';
import { isSureWin, legalPlays, trickWinner, type Play } from './rules';

const play = (seat: number, card: string, trump = false): Play => ({
  seat,
  card: card as CardId,
  trump,
});

describe('cards', () => {
  it('has 32 cards worth 28 points', () => {
    expect(DECK_29).toHaveLength(32);
    expect(DECK_29.reduce((s, c) => s + cardPoints(c), 0)).toBe(28);
  });
});

describe('tricks', () => {
  it('the highest card of the suit led wins: J 9 A 10 K Q 8 7', () => {
    expect(trickWinner([play(0, 'AS'), play(1, '9S'), play(2, 'JH'), play(3, 'TS')])?.seat).toBe(1);
    expect(trickWinner([play(0, 'KD'), play(1, '7D'), play(2, 'QD'), play(3, '8D')])?.seat).toBe(0);
  });

  it('a trump counts only if trump had been shown when it was played', () => {
    // Seat 1 threw the 7 of hearts before trump was shown; seat 2 asked and trumped with the 8.
    const trick = [play(0, 'JS'), play(1, '7H', false), play(2, '8H', true), play(3, '9S')];
    expect(trickWinner(trick)?.seat).toBe(2);
    // Without the counted trump, the jack led wins: the early heart never counts.
    expect(trickWinner([play(0, 'JS'), play(1, 'JH', false)])?.seat).toBe(0);
  });

  it('follow suit; otherwise anything, or a trump after asking', () => {
    const trick = [play(0, 'AS')];
    expect(
      legalPlays(['7S', 'JH', 'KD'] as CardId[], trick, { trumpShown: null, mustTrump: false }),
    ).toEqual(['7S']);
    expect(
      legalPlays(['JH', 'KD'] as CardId[], trick, { trumpShown: 'H', mustTrump: false }),
    ).toEqual(['JH', 'KD']);
    expect(
      legalPlays(['JH', 'KD'] as CardId[], trick, { trumpShown: 'H', mustTrump: true }),
    ).toEqual(['JH']);
    expect(
      legalPlays(['QC', 'KD'] as CardId[], trick, { trumpShown: 'H', mustTrump: true }),
    ).toEqual(['QC', 'KD']);
  });
});

describe('single hand', () => {
  const hand = (s: string) => s.split(' ') as CardId[];

  it('is not allowed with a hand that is sure to win all eight tricks', () => {
    expect(isSureWin(hand('JD 9D AD TD JS 9S AS TS'))).toBe(true);
    expect(isSureWin(hand('JS 9S AS TS 7S JH 9H AH'))).toBe(true);
  });

  it('is allowed when a card could lose', () => {
    expect(isSureWin(hand('JS 9S AS TS KS QS 8S 9H'))).toBe(false);
    expect(isSureWin(hand('JS 9S AS TS KS QS 8S AH'))).toBe(false);
  });
});

describe('marriage', () => {
  it('Bangladeshi: 16 to 20 become 16, higher bids drop by 4; opponents add 4 up to 28', () => {
    const c = BANGLADESHI_CONFIG;
    expect([16, 17, 18, 20, 21, 24, 28].map((b) => marriageTarget(b, true, c))).toEqual([
      16, 16, 16, 16, 17, 20, 24,
    ]);
    expect(marriageTarget(20, false, c)).toBe(24);
    expect(marriageTarget(26, false, c)).toBe(28);
  });

  it('International: down 4 to the minimum bid', () => {
    expect(marriageTarget(17, true, INTERNATIONAL_CONFIG)).toBe(15);
    expect(marriageTarget(22, true, INTERNATIONAL_CONFIG)).toBe(18);
  });

  it('presets are recognised; any change makes the settings custom', () => {
    expect(detectTwentyNinePreset(BANGLADESHI_CONFIG)).toBe('bangladeshi');
    expect(detectTwentyNinePreset(INTERNATIONAL_CONFIG)).toBe('international');
    expect(detectTwentyNinePreset({ ...BANGLADESHI_CONFIG, minBid: 15 })).toBe('custom');
  });

  it('only valid settings are accepted', () => {
    expect(parseTwentyNineConfig(BANGLADESHI_CONFIG)).toEqual(BANGLADESHI_CONFIG);
    expect(parseTwentyNineConfig({ ...BANGLADESHI_CONFIG, minBid: 14 })).toBeNull();
    expect(parseTwentyNineConfig({ ...BANGLADESHI_CONFIG, bidding: 'one-turn' })).toBeNull();
  });
});
