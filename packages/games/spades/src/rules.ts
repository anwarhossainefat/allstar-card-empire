/**
 * Pure Spades rule helpers: legal plays, trick winners and round scoring.
 */
import { RANKS, parseCard, type Card, type CardId, type Seat } from '@ace/engine-core';
import { NIL_POINTS, teamSeats, type SpadesConfig, type Team } from './config';

export interface PlayedCard {
  seat: Seat;
  card: CardId;
}

export function rankValue(card: Card): number {
  return RANKS.indexOf(card.rank);
}

/** Does `a` beat `b`, given the suit that was led? Spades are always trump. */
export function beats(a: Card, b: Card, ledSuit: Card['suit']): boolean {
  if (a.suit === b.suit) return rankValue(a) > rankValue(b);
  if (a.suit === 'S') return true;
  if (b.suit === 'S') return false;
  return a.suit === ledSuit && b.suit !== ledSuit;
}

export function currentWinner(trick: readonly PlayedCard[]): PlayedCard | null {
  const first = trick[0];
  if (!first) return null;
  const led = parseCard(first.card).suit;
  let best = first;
  for (const play of trick.slice(1)) {
    if (beats(parseCard(play.card), parseCard(best.card), led)) best = play;
  }
  return best;
}

/**
 * Cards `hand` may play.
 * Leading: no spades until spades are broken, unless the hand is all spades.
 * Following: follow the led suit if you can; otherwise anything.
 */
export function legalPlays(
  hand: readonly CardId[],
  trick: readonly PlayedCard[],
  spadesBroken: boolean,
): CardId[] {
  const first = trick[0];
  if (!first) {
    if (spadesBroken) return [...hand];
    const nonSpades = hand.filter((c) => parseCard(c).suit !== 'S');
    return nonSpades.length > 0 ? nonSpades : [...hand];
  }
  const led = parseCard(first.card).suit;
  const inSuit = hand.filter((c) => parseCard(c).suit === led);
  return inSuit.length > 0 ? inSuit : [...hand];
}

/** One team's round, in detail (for the score sheet). */
export interface TeamRound {
  /** Combined bid of the team's non-Nil players (0 if both bid Nil). */
  bid: number;
  /** Tricks won by those players. */
  tricks: number;
  /** Did they make the bid? (null if both bid Nil, so there was no bid to make) */
  made: boolean | null;
  /** +10 per trick bid if made, −10 per trick bid if not. */
  bidPoints: number;
  /** Nil results: +100 / −100 for each Nil bidder. */
  nils: { seat: Seat; made: boolean }[];
  nilPoints: number;
  /** Extra tricks this round: +1 point each. Includes tricks won by a failed Nil. */
  bagsGained: number;
  /** −100 (or more) when the bag count passes the limit. */
  bagPenalty: number;
  /** Total change this round. */
  points: number;
  /** Score and bags after this round. */
  score: number;
  bags: number;
}

/** Scores one team's round. `bids` uses 0 for Nil. */
export function scoreTeam(
  team: Team,
  bids: readonly number[],
  tricksWon: readonly number[],
  scoreBefore: number,
  bagsBefore: number,
  config: Pick<SpadesConfig, 'bagLimit' | 'bagPenalty'>,
): TeamRound {
  let bid = 0;
  let tricks = 0;
  let nilTricks = 0;
  const nils: TeamRound['nils'] = [];
  for (const seat of teamSeats(team)) {
    const b = bids[seat] ?? 0;
    const t = tricksWon[seat] ?? 0;
    if (b === 0) {
      nils.push({ seat, made: t === 0 });
      nilTricks += t;
    } else {
      bid += b;
      tricks += t;
    }
  }

  let made: boolean | null = null;
  let bidPoints = 0;
  let over = 0;
  if (bid > 0) {
    made = tricks >= bid;
    bidPoints = made ? 10 * bid : -10 * bid;
    over = made ? tricks - bid : 0;
  }
  const nilPoints = nils.reduce((sum, n) => sum + (n.made ? NIL_POINTS : -NIL_POINTS), 0);
  const bagsGained = over + nilTricks;

  let bags = bagsBefore + bagsGained;
  let bagPenalty = 0;
  while (bags >= config.bagLimit) {
    bags -= config.bagLimit;
    bagPenalty -= config.bagPenalty;
  }
  const points = bidPoints + nilPoints + bagsGained + bagPenalty;
  return {
    bid,
    tricks,
    made,
    bidPoints,
    nils,
    nilPoints,
    bagsGained,
    bagPenalty,
    points,
    score: scoreBefore + points,
    bags,
  };
}

/**
 * Has the game been decided? Returns the winning team, or null to keep playing.
 * A team at or below `loseAt` loses; otherwise the higher team at or above `target` wins.
 * Equal scores play on.
 */
export function decideWinner(
  scores: readonly [number, number],
  config: Pick<SpadesConfig, 'target' | 'loseAt'>,
): Team | null {
  const [a, b] = scores;
  const aLost = a <= config.loseAt;
  const bLost = b <= config.loseAt;
  if (aLost || bLost) {
    if (aLost && bLost) return a === b ? null : a > b ? 0 : 1;
    return aLost ? 1 : 0;
  }
  if (a >= config.target || b >= config.target) {
    if (a === b) return null;
    return a > b ? 0 : 1;
  }
  return null;
}
