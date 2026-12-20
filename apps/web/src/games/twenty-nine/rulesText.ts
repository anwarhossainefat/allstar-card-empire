import { SUIT_SYMBOL, type Suit } from '@ace/engine-core';
import { maxBid, type TwentyNineConfig } from '@ace/twenty-nine';

export const SUIT_NAMES: Readonly<Record<Suit, string>> = {
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs',
};

export const suitText = (suit: Suit) => `${SUIT_SYMBOL[suit]} ${SUIT_NAMES[suit]}`;

/** The rules in plain words, for the setup page and the lobby. */
export function TWENTY_NINE_RULES_LINES(c: TwentyNineConfig): string[] {
  const lines = [
    'Two teams of two, partners opposite. 32 cards: J 9 A 10 K Q 8 7, ranked in that order.',
    `Jacks are worth 3, nines 2, aces and tens 1: 28 points in all${c.lastTrickPoint ? ', plus 1 for the last trick' : ''}.`,
    c.direction === 'counterclockwise'
      ? 'Play goes counter-clockwise. Four cards each, then bidding, then four more.'
      : 'Play goes clockwise. Four cards each, then bidding, then four more.',
    c.bidding === 'duel'
      ? `The player after the dealer bids ${c.minBid} or more, or passes. Two players bid against each other at a time; the earlier one may say “ditto”. If the first three pass, the deal is off.`
      : `Bids from ${c.minBid} to ${maxBid(c)} go round until three passes. If everyone passes, the dealer must bid ${c.minBid}.`,
    `The bidder picks trump in secret (its 5 goes face down)${c.seventhCard ? ', or calls the seventh card' : ''}.`,
    c.askTrump === 'optional'
      ? 'Can’t follow suit? Throw any card, or ask to see the trump and then play one.'
      : 'Can’t follow suit? You must ask to see the trump.',
  ];
  if (c.joker)
    lines.push(
      'Joker: the bidder may choose no trump instead (a Joker goes face down). Once asked, the suit led wins every trick.',
    );
  if (c.reverse)
    lines.push(
      'Reverse: the bidder may choose no trump with the order turned over. From the trick where it is shown, 7 is highest and J lowest; points stay the same.',
    );
  if (c.joker || c.reverse)
    lines.push(
      'If nobody ever asks, a no trump or reverse deal is cancelled, like a hidden trump.',
    );
  if (c.marriage === 'bangladeshi') {
    lines.push(
      'Marriage (K and Q of trump): the bidding team’s 16–20 becomes 16, higher bids drop by 4; held by the opponents, +4.',
    );
  } else if (c.marriage === 'international') {
    lines.push('Pair (K and Q of trump), declared after winning a trick: the target moves by 4.');
  }
  if (c.doubling !== 'off') {
    lines.push(
      c.doubling === 'fullSet'
        ? 'Before the second four cards: double (2), redouble (4), full set (6).'
        : 'Before the second four cards: double (2) and redouble (4).',
    );
  }
  if (c.endgameDoubles) {
    lines.push(
      'Bidding team at +5: doubled automatically. At −4: a double is redoubled automatically (no full set). At −5: no doubling.',
    );
  }
  if (c.singleHand)
    lines.push('Single hand: win all 8 tricks alone with no trump for +3, or lose 3.');
  if (c.allTricksBonus) lines.push('The bidding team takes all 8 tricks: 1 extra point.');
  if (c.cancelChoices)
    lines.push(
      'A player with no points (or opponents with no trumps but the 7 and 8) may cancel the deal.',
    );
  if (c.cancelChoices && c.seventhCard)
    lines.push(
      'Seventh card still hidden after seven tricks: the opponents may cancel (both must agree).',
    );
  if (c.hiddenPoints)
    lines.push('Points taken stay hidden until the round ends: count them yourself.');
  lines.push(
    'Make the bid: +1 game point. Miss it: −1. First team to +6 wins; a team at −6 loses.',
  );
  return lines;
}
