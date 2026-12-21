import { SUIT_SYMBOL, type Suit } from '@ace/engine-core';
import { handSizes, type JudgementConfig } from '@ace/judgement';

export const SUIT_NAMES: Readonly<Record<Suit, string>> = {
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs',
};

export const suitText = (suit: Suit) => `${SUIT_SYMBOL[suit]} ${SUIT_NAMES[suit]}`;

const cardsText = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;

/** The rules in plain words, for the setup page and the lobby. */
export function JUDGEMENT_RULES_LINES(c: JudgementConfig): string[] {
  const rounds = handSizes(c).length;
  return [
    `${c.players} players, each for themselves. 52 cards, ace high.`,
    c.sequence === 'down'
      ? `Round 1 has ${cardsText(c.startCards)} each, then one fewer each round down to 1 (${rounds} rounds).`
      : `Round 1 has ${cardsText(c.startCards)} each, one fewer each round down to 1, then back up to ${c.startCards} (${rounds} rounds).`,
    c.trump === 'rotate'
      ? 'Trump changes every round: ♠ ♦ ♣ ♥, then again.'
      : 'After the deal the next card is turned up: its suit is trump. If every card is dealt, there is no trump.',
    'Everyone bids how many tricks they will take, starting after the dealer. 0 is allowed.',
    ...(c.hook
      ? [
          'The dealer bids last and may not make the bids add up to the number of cards, so someone must miss.',
        ]
      : []),
    'Follow suit if you can; otherwise play anything, trumps included.',
    c.scoring === 'tenPlusBid'
      ? 'Take exactly your bid: 10 + your bid. Any other number of tricks: 0.'
      : 'Take exactly your bid: 10 × your bid (a bid of 0 scores 10). Any other number: 0.',
    'The highest total after the last round wins.',
  ];
}
