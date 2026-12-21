/**
 * Computer players for Judgement.
 *
 * - Normal: estimates how many tricks its cards will take (top cards, trump length,
 *   short suits to trump in), bids that, and then plays to hit it exactly: it wins with
 *   sure winners while it still needs tricks, and ducks with its highest losing card once
 *   it has enough.
 * - Easy: bids loosely and plays a random legal card about a third of the time.
 * - Hard: plays like Normal early on; with few cards left it imagines the hidden hands
 *   many times and plays the card that hits its bid most often.
 */
import type { CardId, Suit } from '@ace/engine-core';
import { DECK } from './config';
import {
  applyAction,
  getPlayerView,
  type JudgementAction,
  type JudgementState,
  type JudgementView,
} from './game';
import { rankValue, roundScore, suitOf, trickWinner, type PlayedCard } from './rules';

export type BotLevel = 'easy' | 'normal' | 'hard';

const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];
const byRank = (a: CardId, b: CardId) => rankValue(a) - rankValue(b);
const lowest = (cards: readonly CardId[]) => cards.slice().sort(byRank)[0] as CardId;
const highest = (cards: readonly CardId[]) => cards.slice().sort(byRank).at(-1) as CardId;

/* ---------- Bidding ---------- */

/** Tuned by simulation (see sim.test.ts). */
export const EST = {
  /** A side-suit ace; a king with the ace gone; a queen with two higher gone. */
  top: [0.81, 0.5, 0.25],
  /** Unprotected king or queen (no guards below it). */
  bare: [0.3, 0.1],
  /** Trumps by how many higher trumps are missing: 0, 1, 2, 3+. */
  trump: [0.97, 0.72, 0.5, 0.3],
  /** Extra for a void or singleton side suit with a spare trump to use on it. */
  ruffVoid: 0.45,
  ruffSingleton: 0.2,
  /** Less chance for side winners with more players (someone trumps them). */
  perPlayer: 0.11,
};

/** Roughly how many tricks these cards take with this trump, at a table of `players`. */
export function estimateTricks(
  hand: readonly CardId[],
  trump: Suit | null,
  players: number,
): number {
  let total = 0;
  let spareTrumps = 0;
  const shortSuits: number[] = [];
  for (const suit of SUITS) {
    const cards = hand
      .filter((c) => suitOf(c) === suit)
      .sort(byRank)
      .reverse();
    const len = cards.length;
    if (suit !== trump && trump !== null) shortSuits.push(len);
    cards.forEach((card, i) => {
      const v = rankValue(card);
      // Higher cards of this suit that someone else holds.
      const higherMine = cards.slice(0, i).length;
      const missing = 12 - v - higherMine;
      if (suit === trump) {
        const p = EST.trump[Math.min(missing, 3)] as number;
        // Low trumps only count when there are several.
        const value = missing >= 3 && len < 3 ? 0.1 : p;
        total += value;
        if (missing >= 2) spareTrumps++;
        return;
      }
      let p = 0;
      if (missing === 0) p = EST.top[0] as number;
      else if (missing === 1) p = len >= 2 ? (EST.top[1] as number) : (EST.bare[0] as number);
      else if (missing === 2) p = len >= 3 ? (EST.top[2] as number) : (EST.bare[1] as number);
      // Long side suits get trumped more often; so do tables with more players.
      const risk = trump === null ? 0 : EST.perPlayer * (players - 3) + 0.05 * Math.max(0, len - 3);
      total += Math.max(0, p - risk);
    });
  }
  if (trump !== null) {
    for (const len of shortSuits) {
      if (spareTrumps <= 0) break;
      if (len === 0) {
        total += EST.ruffVoid;
        spareTrumps--;
      } else if (len === 1) {
        total += EST.ruffSingleton;
        spareTrumps--;
      }
    }
  }
  return Math.min(total, hand.length);
}

function chooseBid(view: JudgementView, level: BotLevel, random: () => number): JudgementAction {
  const options = view.bidOptions;
  let target = estimateTricks(view.hand, view.trump, view.config.players);
  if (level === 'easy') target += (random() - 0.5) * 2;
  const want = Math.max(0, Math.min(view.cards, Math.round(target)));
  // Nearest allowed bid (the dealer may be restricted); ties go towards the estimate.
  const best = options
    .slice()
    .sort(
      (a, b) =>
        Math.abs(a - target) - Math.abs(b - target) || Math.abs(a - want) - Math.abs(b - want),
    )[0];
  return { type: 'bid', value: best ?? want };
}

/* ---------- Play ---------- */

function unseenCards(view: JudgementView): Set<CardId> {
  const seen = new Set<CardId>([...view.hand, ...view.played]);
  if (view.turnedCard) seen.add(view.turnedCard);
  return new Set(DECK.filter((c) => !seen.has(c)));
}

/** No unseen card of the same suit is higher. */
function isTop(card: CardId, unseen: Set<CardId>): boolean {
  for (const c of unseen)
    if (suitOf(c) === suitOf(card) && rankValue(c) > rankValue(card)) return false;
  return true;
}

/** Would `card` win the trick as it stands? */
function winsNow(view: JudgementView, card: CardId): boolean {
  const trick = [...view.trick, { seat: view.seat, card }];
  return (trickWinner(trick, view.trump) as PlayedCard).seat === view.seat;
}

/** Could anyone still to play beat `card` (assuming it is winning now)? */
function couldBeBeaten(view: JudgementView, card: CardId, unseen: Set<CardId>): boolean {
  const after = view.config.players - view.trick.length - 1;
  if (after <= 0) return false;
  const led = view.trick.length === 0 ? suitOf(card) : suitOf((view.trick[0] as PlayedCard).card);
  const suit = suitOf(card);
  for (const c of unseen) {
    if (suitOf(c) === suit && rankValue(c) > rankValue(card)) return true;
    // Someone out of the led suit could trump a non-trump winner.
    if (view.trump !== null && suit !== view.trump && suitOf(c) === view.trump && suit === led) {
      const ledLeft = [...unseen].filter((u) => suitOf(u) === led).length;
      if (ledLeft < after * 2) return true;
    }
  }
  return false;
}

/** Cheapest card to throw away when we don't want the trick: our highest that still loses. */
function duck(view: JudgementView, cards: readonly CardId[]): CardId {
  const losers = cards.filter((c) => !winsNow(view, c));
  if (losers.length > 0) {
    // Get rid of the most dangerous card that still loses (trumps count as dangerous).
    return losers
      .slice()
      .sort((a, b) => danger(view, a) - danger(view, b))
      .at(-1) as CardId;
  }
  return lowest(cards);
}

const danger = (view: JudgementView, card: CardId) =>
  rankValue(card) + (view.trump !== null && suitOf(card) === view.trump ? 13 : 0);

export function choosePlay(view: JudgementView): CardId {
  const legal = view.legal;
  if (legal.length === 1) return legal[0] as CardId;
  const me = view.seat;
  const need = (view.bids[me] ?? 0) - (view.won[me] ?? 0);
  const left = view.hand.length;
  const unseen = unseenCards(view);
  const trumps = (cards: readonly CardId[]) => cards.filter((c) => suitOf(c) === view.trump);

  if (view.trick.length === 0) {
    // Leading.
    if (need > 0) {
      const sure = legal.filter((c) => isTop(c, unseen) && !couldBeBeaten(view, c, unseen));
      if (sure.length > 0) return highest(sure);
      // Need every trick from here: lead the strongest card.
      if (need >= left) return highest(trumps(legal).length > 0 ? trumps(legal) : legal);
      // Otherwise a low card from the shortest side suit, to run out of it and trump later.
      const side = legal.filter((c) => suitOf(c) !== view.trump);
      if (side.length > 0) {
        const count = (c: CardId) => side.filter((d) => suitOf(d) === suitOf(c)).length;
        return side.slice().sort((a, b) => count(a) - count(b) || byRank(a, b))[0] as CardId;
      }
      return lowest(legal);
    }
    // Enough tricks: lead the card most likely to lose (many higher cards still out).
    const under = (c: CardId) =>
      [...unseen].filter((u) => suitOf(u) === suitOf(c) && rankValue(u) > rankValue(c)).length -
      (suitOf(c) === view.trump ? 6 : 0);
    return legal.slice().sort((a, b) => under(b) - under(a) || byRank(a, b))[0] as CardId;
  }

  // Following.
  const winners = legal.filter((c) => winsNow(view, c));
  const last = view.trick.length === view.config.players - 1;
  if (need > 0) {
    if (winners.length === 0) return duck(view, legal);
    if (last) return lowest(winners);
    const safe = winners.filter((c) => !couldBeBeaten(view, c, unseen));
    if (safe.length > 0) return lowest(safe);
    // No sure winner: fight for it when tricks are running short, else keep our high cards.
    if (need * 2 >= left) return highest(winners);
    const losers = legal.filter((c) => !winners.includes(c));
    return losers.length > 0 ? lowest(losers) : lowest(winners);
  }
  // Enough tricks: lose this one if we can.
  if (winners.length < legal.length) return duck(view, legal);
  // Every card wins: if someone can still beat us, play low; if we're last, dump the highest.
  return last ? highest(legal) : lowest(legal);
}

/* ---------- Hard: imagine the hidden hands near the end of the round ---------- */

export const HARD = { lookahead: 6, samples: 10 };

function voids(view: JudgementView): Set<string> {
  const out = new Set<string>();
  for (const t of [...view.tricks, { plays: view.trick, winner: -1 }]) {
    const first = t.plays[0];
    if (!first) continue;
    const led = suitOf(first.card);
    for (const p of t.plays.slice(1)) if (suitOf(p.card) !== led) out.add(`${p.seat}:${led}`);
  }
  return out;
}

function sampleHands(view: JudgementView, random: () => number): CardId[][] | null {
  const n = view.config.players;
  const pool = [...unseenCards(view)];
  const v = voids(view);
  for (let attempt = 0; attempt < 20; attempt++) {
    const hands: CardId[][] = Array.from({ length: n }, () => []);
    hands[view.seat] = view.hand.slice();
    const need = view.handCounts.map((count, s) => (s === view.seat ? 0 : count));
    const cards = pool.slice();
    for (let j = cards.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [cards[j], cards[k]] = [cards[k] as CardId, cards[j] as CardId];
    }
    for (const card of cards) {
      const seats = need.flatMap((left, s) =>
        left > 0 && (attempt > 14 || !v.has(`${s}:${suitOf(card)}`)) ? [s] : [],
      );
      if (seats.length === 0) continue; // Undealt cards stay out.
      const s = seats[Math.floor(random() * seats.length)] as number;
      (hands[s] as CardId[]).push(card);
      need[s] = (need[s] ?? 0) - 1;
    }
    if (need.every((left) => left === 0)) return hands;
  }
  return null;
}

function imagine(view: JudgementView, hands: CardId[][]): JudgementState {
  return {
    config: view.config,
    seed: 'imagined',
    round: view.round,
    dealer: view.dealer,
    phase: 'playing',
    cards: view.cards,
    trump: view.trump,
    turnedCard: view.turnedCard,
    hands,
    bids: view.bids,
    turn: view.turn,
    leader: view.leader,
    trick: view.trick,
    lastTrick: view.lastTrick,
    tricks: view.tricks,
    won: view.won,
    played: view.played,
    // Only this round matters: pretend it is the last.
    results: [],
    scores: view.scores.map(() => 0),
    winners: [],
  };
}

function rollout(view: JudgementView, hands: CardId[][], first: CardId): number {
  let state = imagine(view, hands);
  state = applyAction(state, view.seat, { type: 'play', card: first });
  for (let guard = 0; guard < 120 && state.phase === 'playing' && state.turn !== null; guard++) {
    const seat = state.turn;
    state = applyAction(state, seat, {
      type: 'play',
      card: choosePlay(getPlayerView(state, seat)),
    });
  }
  const me = view.seat;
  const bid = view.bids[me] ?? 0;
  const won = state.won[me] ?? 0;
  // Hitting the bid is what counts; being one off is a little better than being far off.
  return roundScore(bid, won, view.config.scoring) - Math.abs(bid - won);
}

function chooseHardPlay(view: JudgementView, random: () => number): CardId {
  const normal = choosePlay(view);
  if (view.legal.length < 2 || view.hand.length > HARD.lookahead) return normal;
  const totals = new Map<CardId, number>(view.legal.map((c) => [c, 0]));
  let samples = 0;
  for (let i = 0; i < HARD.samples; i++) {
    const hands = sampleHands(view, random);
    if (!hands) continue;
    samples++;
    for (const card of view.legal)
      totals.set(card, (totals.get(card) ?? 0) + rollout(view, hands, card));
  }
  if (samples === 0) return normal;
  let best = normal;
  let bestScore = totals.get(normal) ?? -Infinity;
  for (const [card, score] of totals) {
    if (score > bestScore + 0.01) {
      best = card;
      bestScore = score;
    }
  }
  return best;
}

/* ---------- Choosing an action ---------- */

/** The computer's move for this view, or null if it has nothing to do. */
export function chooseAction(
  view: JudgementView,
  level: BotLevel = 'normal',
  random: () => number = Math.random,
): JudgementAction | null {
  if (view.phase === 'bidding') {
    return view.turn === view.seat ? chooseBid(view, level, random) : null;
  }
  if (view.phase !== 'playing' || view.turn !== view.seat || view.legal.length === 0) return null;
  if (level === 'easy' && random() < 0.35) {
    return { type: 'play', card: view.legal[Math.floor(random() * view.legal.length)] as CardId };
  }
  const card = level === 'hard' ? chooseHardPlay(view, random) : choosePlay(view);
  return { type: 'play', card };
}
