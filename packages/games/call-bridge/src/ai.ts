/**
 * Call Bridge computer player.
 *
 * It only looks at its own CallBridgeView (its hand plus public information),
 * so it can never cheat. The strategy is rule-based:
 *  - Calling: estimate likely tricks from high cards, spade length and short suits.
 *  - Playing: if it still needs tricks, win as cheaply as possible; once it has
 *    enough, dump cards and avoid extra tricks (which matters most in
 *    "exact or one more" scoring).
 */
import {
  RANKS,
  SUITS,
  cardId,
  parseCard,
  type Card,
  type CardId,
  type Seat,
  type Suit,
} from '@ace/engine-core';
import { bigCallThreshold, deckFor, maxCall } from './config';
import type { CallBridgeAction, CallBridgeView } from './game';
import { beats, currentWinner, legalPlays, rankValue, roundPoints, type PlayedCard } from './rules';

/** How strong a computer player is. */
export type BotLevel = 'easy' | 'normal' | 'hard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];
export const BOT_LEVEL_NAMES: Readonly<Record<BotLevel, string>> = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
};

const byRank = (a: Card, b: Card) => rankValue(a) - rankValue(b);

function suitCards(hand: readonly Card[], suit: Suit): Card[] {
  return hand.filter((c) => c.suit === suit).sort(byRank);
}

/** Rough number of tricks a hand should win. */
export function estimateTricks(handIds: readonly CardId[], players: number): number {
  const hand = handIds.map(parseCard);
  // More players means side-suit honors get trumped more often.
  const sideFactor = players <= 3 ? 1.05 : players === 4 ? 1 : players === 5 ? 0.88 : 0.78;
  const spades = suitCards(hand, 'S');
  let estimate = 0;

  // Spades: high spades are near-certain; length gives extra trumping power.
  for (const card of spades) {
    if (card.rank === 'A') estimate += 1;
    else if (card.rank === 'K') estimate += spades.length >= 2 ? 0.9 : 0.4;
    else if (card.rank === 'Q') estimate += spades.length >= 3 ? 0.6 : 0.2;
    else if (card.rank === 'J') estimate += spades.length >= 4 ? 0.4 : 0.1;
  }
  estimate += Math.max(0, spades.length - 3) * 0.7;

  let spareSpades = Math.max(0, spades.length - 2);
  for (const suit of SUITS) {
    if (suit === 'S') continue;
    const cards = suitCards(hand, suit);
    const len = cards.length;
    for (const card of cards) {
      if (card.rank === 'A') estimate += (len <= 5 ? 0.95 : 0.7) * sideFactor;
      else if (card.rank === 'K' && len >= 2) estimate += (len <= 4 ? 0.75 : 0.45) * sideFactor;
      else if (card.rank === 'Q' && len >= 3) estimate += (len <= 3 ? 0.4 : 0.2) * sideFactor;
    }
    // Short suits let spare spades win tricks by trumping.
    if (spareSpades > 0 && len === 0) {
      const use = Math.min(2, spareSpades);
      estimate += use * 0.75;
      spareSpades -= use;
    } else if (spareSpades > 0 && len === 1) {
      estimate += 0.5;
      spareSpades -= 1;
    }
  }
  return estimate;
}

/**
 * Correction measured from thousands of simulated rounds: with more players each
 * high card is worth less (more chances someone trumps it), with fewer it's worth more.
 * expected tricks ≈ slope × raw estimate + offset
 */
const CALIBRATION: Readonly<Record<number, readonly [slope: number, offset: number]>> = {
  3: [1.26, 0.97],
  4: [1.03, 0.52],
  5: [0.84, 0.32],
  6: [0.75, 0.29],
  7: [0.7, 0.25],
  8: [0.66, 0.22],
};

/** Expected tricks for this hand, calibrated for the number of players. */
export function expectedTricks(handIds: readonly CardId[], players: number): number {
  const [slope, offset] = CALIBRATION[players] ?? [1, 0];
  return slope * estimateTricks(handIds, players) + offset;
}

/** How far below the expectation to call in Call Break scoring (missing costs a lot, extras little). */
export const CALLBREAK_MARGIN = 0.6;

export function callFromExpectation(
  expected: number,
  view: Pick<CallBridgeView, 'config' | 'callOptions'>,
  margin = CALLBREAK_MARGIN,
): number {
  const { config } = view;
  // "Exact or one more" succeeds on call or call+1, so aim slightly below the expectation.
  let call =
    config.scoring === 'exact-or-one-more'
      ? Math.round(expected - 0.4)
      : Math.round(expected - margin);
  const threshold = bigCallThreshold(config.players);
  // Only go for a big call with a clearly strong hand.
  if (config.bigCallBonus && call >= threshold && expected < threshold + 0.8) call = threshold - 1;
  const options = view.callOptions;
  const min = options[0] ?? config.minCall;
  const max = options[options.length - 1] ?? maxCall(config.players);
  return Math.min(max, Math.max(min, call));
}

export function chooseCall(view: CallBridgeView): number {
  return callFromExpectation(expectedTricks(view.hand, view.config.players), view);
}

/** Cards of `suit` that have not been played and are not in our hand. */
function outstanding(view: CallBridgeView, suit: Suit): Card[] {
  const seen = new Set<CardId>([...view.played, ...view.hand, ...view.trick.map((p) => p.card)]);
  return RANKS.filter((rank) => !seen.has(`${rank}${suit}`)).map((rank) => ({ rank, suit }));
}

/** No unseen card of the same suit can beat this one. */
function isBoss(card: Card, view: CallBridgeView): boolean {
  return outstanding(view, card.suit).every((c) => rankValue(c) < rankValue(card));
}

function lowest(cards: Card[]): Card {
  return cards.slice().sort(byRank)[0] as Card;
}

function highest(cards: Card[]): Card {
  return cards.slice().sort(byRank)[cards.length - 1] as Card;
}

/** Prefer non-spades; among those, the lowest card from the shortest suit (to create a void). */
function cheapestDiscard(cards: Card[], hand: Card[]): Card {
  const nonSpades = cards.filter((c) => c.suit !== 'S');
  const pool = nonSpades.length > 0 ? nonSpades : cards;
  return pool.slice().sort((a, b) => {
    const lenDiff = suitCards(hand, a.suit).length - suitCards(hand, b.suit).length;
    return lenDiff !== 0 ? lenDiff : rankValue(a) - rankValue(b);
  })[0] as Card;
}

function chooseLead(view: CallBridgeView, hand: Card[], wantTricks: boolean): Card {
  if (wantTricks) {
    // 1. A boss card in a side suit is a likely winner.
    const sideBosses = hand.filter((c) => c.suit !== 'S' && isBoss(c, view));
    if (sideBosses.length > 0) return highest(sideBosses);
    // 2. The top spade, if we hold it.
    const spades = suitCards(hand, 'S');
    const topSpade = spades[spades.length - 1];
    if (topSpade && isBoss(topSpade, view)) return topSpade;
    // 3. Otherwise lead low from the shortest side suit, hoping to trump it later.
    return cheapestDiscard(hand, hand);
  }
  // Avoiding tricks: lead our lowest side card (spades are harder to lose with).
  const nonSpades = hand.filter((c) => c.suit !== 'S');
  return lowest(nonSpades.length > 0 ? nonSpades : hand);
}

function chooseFollow(
  view: CallBridgeView,
  hand: Card[],
  legal: Card[],
  wantTricks: boolean,
): Card {
  const trick = view.trick;
  const ledSuit = parseCard((trick[0] as PlayedCard).card).suit;
  const winning = parseCard((currentWinner(trick) as PlayedCard).card);
  const playersLeft = view.config.players - trick.length - 1;
  const winners = legal.filter((c) => beats(c, winning, ledSuit));
  const losers = legal.filter((c) => !beats(c, winning, ledSuit));

  if (wantTricks) {
    if (winners.length === 0) return cheapestDiscard(legal, hand);
    if (playersLeft === 0) return lowest(winners);
    // Players still to come: use a card that should hold up.
    const safe = winners.filter(
      (c) => (c.suit === ledSuit && ledSuit !== 'S' && isBoss(c, view)) || c.suit === 'S',
    );
    if (safe.length > 0) {
      // Trumping: the lowest spade that's enough. Following: the lowest boss.
      return lowest(safe);
    }
    return losers.length > 0 ? cheapestDiscard(losers, hand) : lowest(winners);
  }

  // We have enough tricks: lose this one, getting rid of our highest safe card.
  if (losers.length > 0) {
    const nonSpadeLosers = losers.filter((c) => c.suit !== 'S');
    return highest(nonSpadeLosers.length > 0 ? nonSpadeLosers : losers);
  }
  // Forced to win: at least spend our highest card while it's free.
  return highest(legal);
}

export function choosePlay(view: CallBridgeView): CardId {
  const hand = view.hand.map(parseCard);
  const legal = view.legal.map(parseCard);
  if (legal.length === 0) throw new Error('AI asked to play with no legal cards');
  if (legal.length === 1) return view.legal[0] as CardId;

  const call = view.calls[view.seat] ?? 0;
  const won = view.tricksWon[view.seat] ?? 0;
  const wantTricks = won < call;
  const card =
    view.trick.length === 0
      ? chooseLead(view, hand, wantTricks)
      : chooseFollow(view, hand, legal, wantTricks);
  return `${card.rank}${card.suit}`;
}

/* ---------- Easy: makes mistakes ---------- */

function chooseEasyCall(view: CallBridgeView, random: () => number): number {
  const expected = expectedTricks(view.hand, view.config.players);
  const wobble = Math.floor(random() * 3) - 1; // -1, 0 or +1
  const options = view.callOptions;
  const min = options[0] ?? view.config.minCall;
  const max = Math.min(options[options.length - 1] ?? maxCall(view.config.players), min + 6);
  return Math.min(max, Math.max(min, Math.round(expected) + wobble));
}

function chooseEasyPlay(view: CallBridgeView, random: () => number): CardId {
  if (random() < 0.35) return view.legal[Math.floor(random() * view.legal.length)] as CardId;
  return choosePlay(view);
}

/* ---------- Hard: remembers who is out of which suit, and thinks ahead ---------- */

/** Seats known to have no cards of a suit (they didn't follow it). */
export function inferVoids(view: CallBridgeView): Set<string> {
  const voids = new Set<string>();
  const tricks = [...view.tricks, view.trick];
  for (const trick of tricks) {
    const first = trick[0];
    if (!first) continue;
    const led = first.card.charAt(1);
    for (const play of trick.slice(1)) {
      if (play.card.charAt(1) !== led) voids.add(`${play.seat}:${led}`);
    }
  }
  return voids;
}

/** Deals the unseen cards to the other players, respecting hand sizes and known voids. */
function sampleHands(
  view: CallBridgeView,
  unseen: readonly CardId[],
  voids: Set<string>,
  random: () => number,
): CardId[][] | null {
  const n = view.config.players;
  for (let attempt = 0; attempt < 30; attempt++) {
    const respectVoids = attempt < 25;
    const capacity = view.handCounts.slice();
    capacity[view.seat] = 0;
    const hands: CardId[][] = Array.from({ length: n }, () => []);
    const cards = unseen.slice();
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j] as CardId, cards[i] as CardId];
    }
    let ok = true;
    for (const card of cards) {
      const suit = card.charAt(1);
      const seats: Seat[] = [];
      let weight = 0;
      for (let s = 0; s < n; s++) {
        if ((capacity[s] ?? 0) > 0 && !(respectVoids && voids.has(`${s}:${suit}`))) {
          seats.push(s);
          weight += capacity[s] ?? 0;
        }
      }
      if (seats.length === 0) {
        ok = false;
        break;
      }
      let pick = random() * weight;
      let chosen = seats[0] as Seat;
      for (const s of seats) {
        pick -= capacity[s] ?? 0;
        if (pick <= 0) {
          chosen = s;
          break;
        }
      }
      (hands[chosen] as CardId[]).push(card);
      capacity[chosen] = (capacity[chosen] ?? 0) - 1;
    }
    if (ok) {
      hands[view.seat] = view.hand.slice();
      return hands;
    }
  }
  return null;
}

/** Plays out the rest of the round from a guessed deal; returns our points (tenths). */
function rollout(view: CallBridgeView, hands: CardId[][], firstCard: CardId): number {
  const { config } = view;
  const n = config.players;
  const me = view.seat;
  const handsLeft = hands.map((h) => h.slice());
  handsLeft[me] = (handsLeft[me] as CardId[]).filter((c) => c !== firstCard);
  const tricksWon = view.tricksWon.slice();
  const calls = view.calls.map((c) => c ?? 0);
  const played = [...view.played, firstCard];
  let trick: PlayedCard[] = [...view.trick, { seat: me, card: firstCard }];
  let seat = (me + 1) % n;

  for (let guard = 0; guard < 200; guard++) {
    if (trick.length === n) {
      const winner = (currentWinner(trick) as PlayedCard).seat;
      tricksWon[winner] = (tricksWon[winner] ?? 0) + 1;
      trick = [];
      seat = winner;
      if ((handsLeft[winner] as CardId[]).length === 0) break;
    }
    const hand = handsLeft[seat] as CardId[];
    if (hand.length === 0) break;
    const legal = legalPlays(hand, trick, config);
    const miniView = {
      config,
      seat,
      hand,
      legal,
      calls,
      tricksWon,
      trick,
      played,
      tricks: [],
      phase: 'playing',
    } as unknown as CallBridgeView;
    const card = legal.length === 1 ? (legal[0] as CardId) : choosePlay(miniView);
    handsLeft[seat] = hand.filter((c) => c !== card);
    played.push(card);
    trick = [...trick, { seat, card }];
    seat = (seat + 1) % n;
  }
  return roundPoints(view.calls[me] ?? 0, tricksWon[me] ?? 0, config);
}

/** Hard players think ahead once hands are small enough to imagine the rest of the round. */
export const HARD_LOOKAHEAD_CARDS = 7;
const HARD_MAX_SAMPLES = 16;
const HARD_MIN_SAMPLES = 4;
/**
 * A cap on thinking work (samples × candidate cards × cards left × players), so a
 * decision stays around a millisecond, well inside the server's CPU limits.
 */
const HARD_WORK_BUDGET = 3200;

function chooseHardPlay(view: CallBridgeView, random: () => number): CardId {
  if (view.legal.length === 1) return view.legal[0] as CardId;
  if (view.hand.length > HARD_LOOKAHEAD_CARDS) return choosePlay(view);

  const seen = new Set<CardId>([...view.hand, ...view.played, ...view.trick.map((p) => p.card)]);
  const unseen = deckFor(view.config.players)
    .map(cardId)
    .filter((id) => !seen.has(id));
  const voids = inferVoids(view);
  const totals = new Map<CardId, number>(view.legal.map((c) => [c, 0]));
  const workPerSample = view.legal.length * view.hand.length * view.config.players;
  const budget = Math.floor(HARD_WORK_BUDGET / workPerSample);
  const target = Math.max(HARD_MIN_SAMPLES, Math.min(HARD_MAX_SAMPLES, budget));
  let samples = 0;
  for (let i = 0; i < target; i++) {
    const hands = sampleHands(view, unseen, voids, random);
    if (!hands) continue;
    samples++;
    for (const card of view.legal) {
      totals.set(card, (totals.get(card) ?? 0) + rollout(view, hands, card));
    }
  }
  if (samples === 0) return choosePlay(view);
  // Prefer the normal choice on ties, so Hard never plays worse than Normal by accident.
  const normal = choosePlay(view);
  let best = normal;
  let bestScore = totals.get(normal) ?? -Infinity;
  for (const [card, score] of totals) {
    if (score > bestScore) {
      best = card;
      bestScore = score;
    }
  }
  return best;
}

/** The AI's move for whatever phase the game is in (or null if it has nothing to do). */
export function chooseAction(
  view: CallBridgeView,
  level: BotLevel = 'normal',
  random: () => number = Math.random,
): CallBridgeAction | null {
  if (view.phase === 'calling' && view.callOptions.length > 0) {
    const value = level === 'easy' ? chooseEasyCall(view, random) : chooseCall(view);
    return { type: 'call', value };
  }
  if (view.phase === 'playing' && view.legal.length > 0) {
    const card =
      level === 'easy'
        ? chooseEasyPlay(view, random)
        : level === 'hard'
          ? chooseHardPlay(view, random)
          : choosePlay(view);
    return { type: 'play', card };
  }
  return null;
}
