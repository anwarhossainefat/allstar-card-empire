/**
 * Cards: the basic vocabulary every game in ACE shares.
 *
 * A card is stored as a tiny object { rank, suit } and can be turned into a short
 * string id like "AS" (ace of spades) or "TH" (ten of hearts). The id form is what
 * we send over the network and store in game state, because it is compact and
 * easy to compare.
 */

/** S = spades, H = hearts, D = diamonds, C = clubs. */
export const SUITS = ['S', 'H', 'D', 'C'] as const;
export type Suit = (typeof SUITS)[number];

/** T = ten. Single characters keep every card id exactly two characters long. */
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  readonly rank: Rank;
  readonly suit: Suit;
}

/** Two-character card id, e.g. "AS", "TH", "7D". */
export type CardId = `${Rank}${Suit}`;

export const SUIT_SYMBOL: Readonly<Record<Suit, string>> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

export const SUIT_NAME: Readonly<Record<Suit, string>> = {
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs',
};

/** What we print on the card face. */
export const RANK_LABEL: Readonly<Record<Rank, string>> = {
  '2': '2',
  '3': '3',
  '4': '4',
  '5': '5',
  '6': '6',
  '7': '7',
  '8': '8',
  '9': '9',
  T: '10',
  J: 'J',
  Q: 'Q',
  K: 'K',
  A: 'A',
};

export const RANK_NAME: Readonly<Record<Rank, string>> = {
  '2': 'Two',
  '3': 'Three',
  '4': 'Four',
  '5': 'Five',
  '6': 'Six',
  '7': 'Seven',
  '8': 'Eight',
  '9': 'Nine',
  T: 'Ten',
  J: 'Jack',
  Q: 'Queen',
  K: 'King',
  A: 'Ace',
};

export function isSuit(value: string): value is Suit {
  return (SUITS as readonly string[]).includes(value);
}

export function isRank(value: string): value is Rank {
  return (RANKS as readonly string[]).includes(value);
}

export function makeCard(rank: Rank, suit: Suit): Card {
  return { rank, suit };
}

export function cardId(card: Card): CardId {
  return `${card.rank}${card.suit}`;
}

/** Parses "AS", "TH", etc. Throws on anything that is not a valid card id. */
export function parseCard(id: string): Card {
  const rank = id.charAt(0);
  const suit = id.charAt(1);
  if (id.length !== 2 || !isRank(rank) || !isSuit(suit)) {
    throw new Error(`Invalid card id: "${id}"`);
  }
  return { rank, suit };
}

export function isRed(card: Card): boolean {
  return card.suit === 'H' || card.suit === 'D';
}

export function sameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

/** Human-readable name, e.g. "Ace of Spades". Useful for screen readers and logs. */
export function cardName(card: Card): string {
  return `${RANK_NAME[card.rank]} of ${SUIT_NAME[card.suit]}`;
}

/** Short label, e.g. "A♠", "10♥". */
export function cardLabel(card: Card): string {
  return `${RANK_LABEL[card.rank]}${SUIT_SYMBOL[card.suit]}`;
}
