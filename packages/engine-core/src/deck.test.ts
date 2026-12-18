import { describe, expect, it } from 'vitest';
import { cardId, parseCard } from './cards';
import { allUnique, deal, deck32, shuffle, sortHand, standardDeck } from './deck';
import { createRng, randomSeed } from './rng';

describe('decks', () => {
  it('builds a 52-card deck with no duplicates', () => {
    const deck = standardDeck();
    expect(deck).toHaveLength(52);
    expect(allUnique(deck)).toBe(true);
  });

  it('builds the 32-card deck for 29 (7 to Ace)', () => {
    const deck = deck32();
    expect(deck).toHaveLength(32);
    expect(allUnique(deck)).toBe(true);
    expect(deck.some((c) => ['2', '3', '4', '5', '6'].includes(c.rank))).toBe(false);
  });
});

describe('seeded randomness', () => {
  it('gives the same numbers for the same seed', () => {
    const a = createRng('ace-test');
    const b = createRng('ace-test');
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('gives different numbers for different seeds', () => {
    const a = createRng('seed-one');
    const b = createRng('seed-two');
    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());
    expect(seqA).not.toEqual(seqB);
  });

  it('produces 128-bit random seeds', () => {
    const seed = randomSeed();
    expect(seed).toMatch(/^[0-9a-f]{32}$/);
    expect(randomSeed()).not.toBe(seed);
  });
});

describe('shuffle', () => {
  it('is a permutation and does not change the input', () => {
    const deck = standardDeck();
    const before = deck.map(cardId);
    const shuffled = shuffle(deck, createRng('perm'));
    expect(deck.map(cardId)).toEqual(before);
    expect(shuffled.map(cardId).sort()).toEqual([...before].sort());
  });

  it('is reproducible from the seed', () => {
    const one = shuffle(standardDeck(), createRng('replay-me')).map(cardId);
    const two = shuffle(standardDeck(), createRng('replay-me')).map(cardId);
    expect(one).toEqual(two);
  });

  it('is fair: every card lands in every position about equally often', () => {
    // Track where the Ace of Spades (index 0 before shuffling) ends up.
    const size = 13;
    const runs = 26_000;
    const counts = new Array<number>(size).fill(0);
    const rng = createRng('fairness');
    const items = Array.from({ length: size }, (_, i) => i);
    for (let r = 0; r < runs; r++) {
      const pos = shuffle(items, rng).indexOf(0);
      counts[pos] = (counts[pos] ?? 0) + 1;
    }
    const expected = runs / size; // 2000
    for (const count of counts) {
      expect(Math.abs(count - expected)).toBeLessThan(expected * 0.1);
    }
  });
});

describe('deal', () => {
  it('splits 52 cards into four hands of 13', () => {
    const { hands, rest } = deal(shuffle(standardDeck(), createRng('deal')), 4);
    expect(hands).toHaveLength(4);
    for (const hand of hands) expect(hand).toHaveLength(13);
    expect(rest).toHaveLength(0);
    expect(allUnique(hands.flat())).toBe(true);
  });

  it('deals round-robin like a real dealer', () => {
    const deck = standardDeck();
    const { hands } = deal(deck, 4, 2);
    expect(hands[0]?.map(cardId)).toEqual([cardId(deck[0]!), cardId(deck[4]!)]);
    expect(hands[3]?.map(cardId)).toEqual([cardId(deck[3]!), cardId(deck[7]!)]);
  });

  it('supports partial deals and leaves the rest', () => {
    const { hands, rest } = deal(deck32(), 4, 4); // 29 deals 4 cards first
    expect(hands.every((h) => h.length === 4)).toBe(true);
    expect(rest).toHaveLength(16);
  });

  it('refuses to deal more cards than exist', () => {
    expect(() => deal(standardDeck(), 5, 11)).toThrow();
  });
});

describe('sortHand', () => {
  it('groups by suit (alternating colors) and puts high cards first', () => {
    const hand = ['2H', 'AS', 'KD', 'TS', '3C', 'AH'].map(parseCard);
    expect(sortHand(hand).map(cardId)).toEqual(['AS', 'TS', 'AH', '2H', '3C', 'KD']);
  });

  it('accepts a custom rank order (29: J > 9 > A > 10 > K > Q > 8 > 7)', () => {
    const order29 = ['7', '8', 'Q', 'K', 'T', 'A', '9', 'J'] as const;
    const hand = ['AS', 'JS', '9S', '7S'].map(parseCard);
    expect(sortHand(hand, { rankOrder: order29 }).map(cardId)).toEqual(['JS', '9S', 'AS', '7S']);
  });
});
