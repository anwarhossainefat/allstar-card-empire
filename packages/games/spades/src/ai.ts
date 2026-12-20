/**
 * Spades computer player. Like every ACE bot it sees only its own SpadesView.
 *
 * Bidding: estimate tricks from high cards, spade length and short suits;
 *   bid Nil with a hand that has no way to win a trick.
 * Playing, as a partnership:
 *   - our team still needs tricks: win cheaply, but don't overtake a partner who is winning;
 *   - our team has its bid: duck, to avoid bags;
 *   - I bid Nil: never win a trick if I can help it;
 *   - partner bid Nil: cover them, winning tricks they might otherwise take;
 *   - an opponent bid Nil: play under them so they're forced to win.
 * Hard also imagines the hidden hands near the end of a round and plays each one out.
 */
import {
  RANKS,
  SUITS,
  cardId,
  parseCard,
  standardDeck,
  type Card,
  type CardId,
  type Seat,
  type Suit,
} from '@ace/engine-core';
import { SPADES_PLAYERS, TRICKS_PER_ROUND, partnerOf, teamOf } from './config';
import type { SpadesAction, SpadesView } from './game';
import { beats, currentWinner, legalPlays, rankValue, scoreTeam, type PlayedCard } from './rules';

export type BotLevel = 'easy' | 'normal' | 'hard';

const byRank = (a: Card, b: Card) => rankValue(a) - rankValue(b);
const suitCards = (hand: readonly Card[], suit: Suit) =>
  hand.filter((c) => c.suit === suit).sort(byRank);
const lowest = (cards: Card[]) => cards.slice().sort(byRank)[0] as Card;
const highest = (cards: Card[]) => cards.slice().sort(byRank)[cards.length - 1] as Card;
const idOf = (c: Card): CardId => `${c.rank}${c.suit}`;

/* ---------- Bidding ---------- */

/** Rough number of tricks a hand should win. */
export function estimateTricks(handIds: readonly CardId[]): number {
  const hand = handIds.map(parseCard);
  const spades = suitCards(hand, 'S');
  let estimate = 0;
  for (const card of spades) {
    if (card.rank === 'A') estimate += 1;
    else if (card.rank === 'K') estimate += spades.length >= 2 ? 0.9 : 0.35;
    else if (card.rank === 'Q') estimate += spades.length >= 3 ? 0.6 : 0.2;
    else if (card.rank === 'J') estimate += spades.length >= 4 ? 0.35 : 0.1;
  }
  estimate += Math.max(0, spades.length - 3) * 0.7;

  let spare = Math.max(0, spades.length - 2);
  for (const suit of SUITS) {
    if (suit === 'S') continue;
    const cards = suitCards(hand, suit);
    const len = cards.length;
    for (const card of cards) {
      if (card.rank === 'A') estimate += len <= 5 ? 0.95 : 0.7;
      else if (card.rank === 'K' && len >= 2) estimate += len <= 4 ? 0.7 : 0.4;
      else if (card.rank === 'Q' && len >= 3) estimate += len <= 3 ? 0.35 : 0.15;
    }
    if (spare > 0 && len === 0) {
      const use = Math.min(2, spare);
      estimate += use * 0.7;
      spare -= use;
    } else if (spare > 0 && len === 1) {
      estimate += 0.45;
      spare -= 1;
    }
  }
  return estimate;
}

/**
 * How likely this hand is to take a trick it doesn't want (0 = perfectly safe Nil).
 * High spades and unprotected high side cards are the danger.
 */
export function nilRisk(handIds: readonly CardId[]): number {
  const hand = handIds.map(parseCard);
  let risk = 0;
  const spades = suitCards(hand, 'S');
  for (const c of spades) {
    const v = rankValue(c); // 0 = two ... 12 = ace
    if (v >= 11)
      risk += 3; // K, A
    else if (v >= 9)
      risk += 1.5; // J, Q
    else if (v >= 7) risk += 0.6; // 9, 10
  }
  if (spades.length >= 4) risk += (spades.length - 3) * 1.2;
  for (const suit of SUITS) {
    if (suit === 'S') continue;
    const cards = suitCards(hand, suit);
    // Low cards protect the high ones: with enough small cards you can always play under.
    const lows = cards.filter((c) => rankValue(c) <= 5).length;
    for (const c of cards) {
      const v = rankValue(c);
      if (v === 12) risk += 2;
      else if (v === 11) risk += lows >= 2 ? 0.7 : 1.4;
      else if (v === 10) risk += lows >= 2 ? 0.3 : 0.8;
    }
  }
  return risk;
}

/**
 * Subtracted from the estimate before rounding. Slightly negative = bid a little high:
 * measured over hundreds of simulated games, this makes about 9 in 10 bids with
 * roughly one bag a round, and wins the most points per round.
 */
export const BID_MARGIN = -0.3;

/** The bid a Normal or Hard player makes. */
export function chooseBid(view: SpadesView, margin = BID_MARGIN): number {
  const options = view.bidOptions;
  const partnerBid = view.bids[partnerOf(view.seat)];
  const expected = estimateTricks(view.hand);
  // Nil with a weak, safe hand, unless partner already bid Nil.
  if (options.includes(0) && partnerBid !== 0 && expected < 1.6 && nilRisk(view.hand) <= 2.2) {
    return 0;
  }
  // Covering a partner's Nil takes extra tricks: bid a little lower to be safe.
  const adjust = partnerBid === 0 ? 0.4 : 0;
  const bid = Math.round(expected - margin - adjust);
  return Math.min(TRICKS_PER_ROUND, Math.max(1, bid));
}

/* ---------- Playing ---------- */

/** Cards of `suit` not yet seen by this player. */
function outstanding(view: SpadesView, suit: Suit): Card[] {
  const seen = new Set<CardId>([...view.played, ...view.hand, ...view.trick.map((p) => p.card)]);
  return RANKS.filter((rank) => !seen.has(`${rank}${suit}`)).map((rank) => ({ rank, suit }));
}

function isBoss(card: Card, view: SpadesView): boolean {
  return outstanding(view, card.suit).every((c) => rankValue(c) < rankValue(card));
}

/** Prefer non-spades; among those the lowest card of the shortest suit (to make a void). */
function cheapestDiscard(cards: Card[], hand: Card[]): Card {
  const nonSpades = cards.filter((c) => c.suit !== 'S');
  const pool = nonSpades.length > 0 ? nonSpades : cards;
  return pool.slice().sort((a, b) => {
    const len = suitCards(hand, a.suit).length - suitCards(hand, b.suit).length;
    return len !== 0 ? len : rankValue(a) - rankValue(b);
  })[0] as Card;
}

/** The highest card that still loses the trick (or the lowest card, if none loses). */
function bestDuck(legal: Card[], winning: Card | null, led: Suit | null): Card {
  if (!winning || !led) {
    const nonSpades = legal.filter((c) => c.suit !== 'S');
    return lowest(nonSpades.length > 0 ? nonSpades : legal);
  }
  const losers = legal.filter((c) => !beats(c, winning, led));
  if (losers.length === 0) return lowest(legal);
  // Throw away dangerous high cards while it's safe; keep spades for later.
  const nonSpade = losers.filter((c) => c.suit !== 'S');
  return highest(nonSpade.length > 0 ? nonSpade : losers);
}

interface Situation {
  me: Seat;
  partner: Seat;
  myNil: boolean;
  partnerNil: boolean;
  /** Opponents still trying to make a Nil (no tricks yet). */
  openNilOpponents: Seat[];
  /** Tricks our team still needs for its bid (≤ 0: made). */
  need: number;
}

function situation(view: SpadesView): Situation {
  const me = view.seat;
  const partner = partnerOf(me);
  const bids = view.bids.map((b) => b ?? 0);
  const myNil = bids[me] === 0;
  const partnerNil = bids[partner] === 0;
  const team = [me, partner].filter((s) => bids[s] !== 0);
  const bid = team.reduce((sum, s) => sum + (bids[s] ?? 0), 0);
  const won = team.reduce((sum, s) => sum + (view.tricksWon[s] ?? 0), 0);
  const openNilOpponents = [0, 1, 2, 3].filter(
    (s) => teamOf(s) !== teamOf(me) && bids[s] === 0 && (view.tricksWon[s] ?? 0) === 0,
  );
  return { me, partner, myNil, partnerNil, openNilOpponents, need: bid - won };
}

function chooseLead(view: SpadesView, hand: Card[], legal: Card[], sit: Situation): Card {
  if (sit.myNil)
    return lowest(
      legal.filter((c) => c.suit !== 'S').length ? legal.filter((c) => c.suit !== 'S') : legal,
    );
  if (sit.openNilOpponents.length > 0) {
    // Lead low to make the Nil player go over us.
    const nonSpades = legal.filter((c) => c.suit !== 'S');
    return lowest(nonSpades.length > 0 ? nonSpades : legal);
  }
  if (sit.partnerNil || sit.need > 0) {
    const bosses = legal.filter((c) => c.suit !== 'S' && isBoss(c, view));
    if (bosses.length > 0) return highest(bosses);
    const spades = legal.filter((c) => c.suit === 'S');
    const top = spades.length > 0 ? highest(spades) : null;
    if (top && isBoss(top, view)) return top;
    if (sit.partnerNil)
      return highest(
        legal.filter((c) => c.suit !== 'S').length ? legal.filter((c) => c.suit !== 'S') : legal,
      );
    return cheapestDiscard(legal, hand);
  }
  // Bid made: lead low and let others take the tricks.
  const nonSpades = legal.filter((c) => c.suit !== 'S');
  return lowest(nonSpades.length > 0 ? nonSpades : legal);
}

function chooseFollow(view: SpadesView, hand: Card[], legal: Card[], sit: Situation): Card {
  const led = parseCard((view.trick[0] as PlayedCard).card).suit;
  const winningPlay = currentWinner(view.trick) as PlayedCard;
  const winning = parseCard(winningPlay.card);
  const toPlay = SPADES_PLAYERS - view.trick.length - 1;
  const played = new Set(view.trick.map((p) => p.seat));
  const winners = legal.filter((c) => beats(c, winning, led));

  if (sit.myNil) return bestDuck(legal, winning, led);

  // An opponent on Nil is winning this trick: let them keep it.
  if (sit.openNilOpponents.includes(winningPlay.seat)) return bestDuck(legal, winning, led);
  // An opponent on Nil still has to play: stay low so they might be forced over us.
  if (sit.openNilOpponents.some((s) => !played.has(s)) && sit.need <= 0) {
    return bestDuck(legal, winning, led);
  }

  if (sit.partnerNil) {
    // Cover the partner: take the trick if they're winning or still to play.
    const partnerWinning = winningPlay.seat === sit.partner;
    const partnerToPlay = !played.has(sit.partner);
    if ((partnerWinning || partnerToPlay) && winners.length > 0) {
      return partnerToPlay ? highest(winners) : lowest(winners);
    }
  }

  if (sit.need > 0) {
    // Partner already winning with a card likely to hold: don't waste ours.
    if (
      winningPlay.seat === sit.partner &&
      (toPlay === 0 || isBoss(winning, view) || (winning.suit === 'S' && led !== 'S'))
    ) {
      return bestDuck(legal, winning, led);
    }
    if (winners.length === 0) return cheapestDiscard(legal, hand);
    if (toPlay === 0) return lowest(winners);
    const safe = winners.filter(
      (c) => (c.suit === led && led !== 'S' && isBoss(c, view)) || c.suit === 'S',
    );
    if (safe.length > 0) return lowest(safe);
    const losers = legal.filter((c) => !beats(c, winning, led));
    return losers.length > 0 ? cheapestDiscard(losers, hand) : lowest(winners);
  }

  // Bid made: avoid bags.
  return bestDuck(legal, winning, led);
}

export function choosePlay(view: SpadesView): CardId {
  if (view.legal.length === 0) throw new Error('AI asked to play with no legal cards');
  if (view.legal.length === 1) return view.legal[0] as CardId;
  const hand = view.hand.map(parseCard);
  const legal = view.legal.map(parseCard);
  const sit = situation(view);
  const card =
    view.trick.length === 0
      ? chooseLead(view, hand, legal, sit)
      : chooseFollow(view, hand, legal, sit);
  return idOf(card);
}

/* ---------- Easy ---------- */

function chooseEasyBid(view: SpadesView, random: () => number): number {
  const wobble = Math.floor(random() * 3) - 1;
  return Math.min(8, Math.max(1, Math.round(estimateTricks(view.hand)) + wobble));
}

function chooseEasyPlay(view: SpadesView, random: () => number): CardId {
  if (random() < 0.35) return view.legal[Math.floor(random() * view.legal.length)] as CardId;
  return choosePlay(view);
}

/* ---------- Hard: imagines the hidden hands and plays the round out ---------- */

export function inferVoids(view: Pick<SpadesView, 'tricks' | 'trick'>): Set<string> {
  const voids = new Set<string>();
  for (const trick of [...view.tricks, view.trick]) {
    const first = trick[0];
    if (!first) continue;
    const led = first.card.charAt(1);
    for (const play of trick.slice(1)) {
      if (play.card.charAt(1) !== led) voids.add(`${play.seat}:${led}`);
    }
  }
  return voids;
}

function sampleHands(
  view: SpadesView,
  unseen: readonly CardId[],
  voids: Set<string>,
  random: () => number,
): CardId[][] | null {
  for (let attempt = 0; attempt < 30; attempt++) {
    const respectVoids = attempt < 25;
    const capacity = view.handCounts.slice();
    capacity[view.seat] = 0;
    const hands: CardId[][] = [[], [], [], []];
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
      for (let s = 0; s < SPADES_PLAYERS; s++) {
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

/** Plays the round out from a guessed deal; returns our team's lead over the opponents this round. */
function rollout(view: SpadesView, hands: CardId[][], firstCard: CardId): number {
  const me = view.seat;
  const handsLeft = hands.map((h) => h.slice());
  handsLeft[me] = (handsLeft[me] as CardId[]).filter((c) => c !== firstCard);
  const tricksWon = view.tricksWon.slice();
  const played = [...view.played, firstCard];
  let broken = view.spadesBroken || firstCard.charAt(1) === 'S';
  let trick: PlayedCard[] = [...view.trick, { seat: me, card: firstCard }];
  let seat = (me + 1) % SPADES_PLAYERS;
  for (let guard = 0; guard < 200; guard++) {
    if (trick.length === SPADES_PLAYERS) {
      const winner = (currentWinner(trick) as PlayedCard).seat;
      tricksWon[winner] = (tricksWon[winner] ?? 0) + 1;
      trick = [];
      seat = winner;
      if ((handsLeft[winner] as CardId[]).length === 0) break;
    }
    const hand = handsLeft[seat] as CardId[];
    if (hand.length === 0) break;
    const legal = legalPlays(hand, trick, broken);
    const mini = {
      ...view,
      seat,
      hand,
      legal,
      trick,
      played,
      tricksWon,
      tricks: [],
      spadesBroken: broken,
    } as SpadesView;
    const card = legal.length === 1 ? (legal[0] as CardId) : choosePlay(mini);
    handsLeft[seat] = hand.filter((c) => c !== card);
    played.push(card);
    if (card.charAt(1) === 'S') broken = true;
    trick = [...trick, { seat, card }];
    seat = (seat + 1) % SPADES_PLAYERS;
  }
  const bids = view.bids.map((b) => b ?? 0);
  const mine = teamOf(me);
  const us = scoreTeam(mine, bids, tricksWon, 0, view.bags[mine], view.config).points;
  const them = scoreTeam(
    mine === 0 ? 1 : 0,
    bids,
    tricksWon,
    0,
    view.bags[mine === 0 ? 1 : 0],
    view.config,
  ).points;
  return us - them;
}

export const HARD_LOOKAHEAD_CARDS = 7;
const HARD_MAX_SAMPLES = 16;
const HARD_MIN_SAMPLES = 4;
/** Keeps one decision around a millisecond (server CPU limits). */
const HARD_WORK_BUDGET = 3200;

function chooseHardPlay(view: SpadesView, random: () => number): CardId {
  if (view.legal.length === 1) return view.legal[0] as CardId;
  if (view.hand.length > HARD_LOOKAHEAD_CARDS) return choosePlay(view);
  const seen = new Set<CardId>([...view.hand, ...view.played, ...view.trick.map((p) => p.card)]);
  const unseen = standardDeck()
    .map(cardId)
    .filter((id) => !seen.has(id));
  const voids = inferVoids(view);
  const totals = new Map<CardId, number>(view.legal.map((c) => [c, 0]));
  const budget = Math.floor(
    HARD_WORK_BUDGET / (view.legal.length * view.hand.length * SPADES_PLAYERS),
  );
  const target = Math.max(HARD_MIN_SAMPLES, Math.min(HARD_MAX_SAMPLES, budget));
  let samples = 0;
  for (let i = 0; i < target; i++) {
    const hands = sampleHands(view, unseen, voids, random);
    if (!hands) continue;
    samples++;
    for (const card of view.legal)
      totals.set(card, (totals.get(card) ?? 0) + rollout(view, hands, card));
  }
  const normal = choosePlay(view);
  if (samples === 0) return normal;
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

export function chooseAction(
  view: SpadesView,
  level: BotLevel = 'normal',
  random: () => number = Math.random,
): SpadesAction | null {
  if (view.phase === 'bidding' && view.bidOptions.length > 0) {
    return { type: 'bid', value: level === 'easy' ? chooseEasyBid(view, random) : chooseBid(view) };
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
