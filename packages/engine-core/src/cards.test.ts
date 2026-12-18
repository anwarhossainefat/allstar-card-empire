import { describe, expect, it } from 'vitest';
import { cardId, cardLabel, cardName, isRed, parseCard, RANKS, SUITS } from './cards';

describe('cards', () => {
  it('round-trips every card through its id', () => {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const card = { rank, suit };
        expect(parseCard(cardId(card))).toEqual(card);
      }
    }
  });

  it('rejects invalid ids', () => {
    for (const bad of ['', 'A', 'ASX', '1S', 'AX', '10H', 'as']) {
      expect(() => parseCard(bad)).toThrow();
    }
  });

  it('knows red from black', () => {
    expect(isRed(parseCard('AH'))).toBe(true);
    expect(isRed(parseCard('KD'))).toBe(true);
    expect(isRed(parseCard('QS'))).toBe(false);
    expect(isRed(parseCard('2C'))).toBe(false);
  });

  it('formats names and labels', () => {
    expect(cardName(parseCard('TH'))).toBe('Ten of Hearts');
    expect(cardLabel(parseCard('TH'))).toBe('10♥');
    expect(cardLabel(parseCard('AS'))).toBe('A♠');
  });
});
