/**
 * Computer players for Hearts.
 *
 * - Normal: passes its most dangerous cards, ducks under the winning card, dumps the
 *   queen of spades and high hearts when it can, flushes the queen out with low spades,
 *   and steps in when someone is about to shoot the moon.
 * - Easy: passes at random and makes a random legal play about a third of the time.
 * - Hard: plays like Normal early on, then (with a few cards left) imagines the hidden
 *   hands many times over and picks the card that does best on average.
 */
import type { CardId, Seat } from '@ace/engine-core';
import { QUEEN_OF_SPADES, deckFor } from './config';
import type { HeartsAction, HeartsView } from './game';
import {
  cardPoints,
  currentWinner,
  isPointCard,
  legalPlays,
  rankValue,
  scoreRound,
  suitOf,
  type PlayedCard,
} from './rules';

export type BotLevel = 'easy' | 'normal' | 'hard';

const byRank = (a: CardId, b: CardId) => rankValue(a) - rankValue(b);
const highest = (cards: readonly CardId[]) => cards.slice().sort(byRank).at(-1) as CardId;
const lowest = (cards: readonly CardId[]) => cards.slice().sort(byRank)[0] as CardId;
const inSuit = (cards: readonly CardId[], suit: string) => cards.filter((c) => suitOf(c) === suit);

/* ---------- Passing ---------- */

/** How much we'd like to get rid of each card (higher = pass it). */
function passDanger(card: CardId, hand: readonly CardId[], passCount: number): number {
  const suit = suitOf(card);
  const rank = rankValue(card);
  const suitCards = inSuit(hand, suit);
  const spades = inSuit(hand, 'S');
  const lowSpades = spades.filter((c) => rankValue(c) < rankValue('QS')).length;
  if (card === QUEEN_OF_SPADES) return lowSpades >= 4 ? 4 : 40;
  if (suit === 'S') {
    if (rank > rankValue('QS')) {
      // The ace and king attract the queen unless we hold enough spades to stay low.
      return hand.includes(QUEEN_OF_SPADES) || lowSpades >= 4 ? 3 : 25 + rank;
    }
    return -10; // Low spades protect us.
  }
  if (suit === 'H') return 6 + rank * 1.4;
  // Clubs and diamonds: high cards win tricks; a short suit can be emptied ("voided").
  const voidBonus = suitCards.length <= passCount ? 8 - suitCards.length : 0;
  return rank + voidBonus;
}

export function choosePass(view: HeartsView): CardId[] {
  const count = view.config.passCount;
  const scored = view.hand
    .map((card) => ({ card, danger: passDanger(card, view.hand, count) }))
    .sort((a, b) => b.danger - a.danger);
  return scored.slice(0, count).map((s) => s.card);
}

/* ---------- Playing ---------- */

interface Situation {
  /** A shooter we must stop, or null. */
  shooter: Seat | null;
  /** We could be shooting the moon ourselves. */
  shooting: boolean;
  queenOut: boolean;
  unseen: Set<CardId>;
}

function unseenCards(view: HeartsView): Set<CardId> {
  const seen = new Set<CardId>([...view.hand, ...view.played]);
  // The cards we passed are with someone else, but they are known, not "unseen" in a useful way.
  return new Set(deckFor(view.config.players).filter((c) => !seen.has(c)));
}

function situation(view: HeartsView): Situation {
  const unseen = unseenCards(view);
  const total = view.taken.reduce((a, b) => a + b, 0);
  const takers = view.taken.flatMap((p, s) => (p > 0 ? [s] : []));
  const queenTaken =
    view.played.includes(QUEEN_OF_SPADES) && !view.trick.some((p) => p.card === QUEEN_OF_SPADES);
  let shooter: Seat | null = null;
  let shooting = false;
  if (takers.length === 1 && queenTaken && total >= 16) {
    const s = takers[0] as Seat;
    if (s === view.seat) {
      // Keep going only with mostly winning cards left.
      const bosses = view.hand.filter((c) => isBoss(c, unseen)).length;
      shooting = bosses >= view.hand.length - 1;
    } else {
      shooter = s;
    }
  }
  return { shooter, shooting, queenOut: !view.played.includes(QUEEN_OF_SPADES), unseen };
}

/** No unseen card of the same suit is higher. */
function isBoss(card: CardId, unseen: Set<CardId>): boolean {
  const suit = suitOf(card);
  for (const c of unseen) if (suitOf(c) === suit && rankValue(c) > rankValue(card)) return false;
  return true;
}

/** Unseen cards in the suit that are lower than `card` (0 = it can never win if anyone follows). */
function lowerUnseen(card: CardId, unseen: Set<CardId>): number {
  let n = 0;
  for (const c of unseen) if (suitOf(c) === suitOf(card) && rankValue(c) < rankValue(card)) n++;
  return n;
}

function chooseLead(view: HeartsView, legal: CardId[], sit: Situation): CardId {
  if (legal.length === 1) return legal[0] as CardId;
  if (sit.shooting) {
    const bosses = legal.filter((c) => isBoss(c, sit.unseen));
    return highest(bosses.length > 0 ? bosses : legal);
  }
  const holdQueen = view.hand.includes(QUEEN_OF_SPADES);
  const spades = inSuit(legal, 'S');
  const highSpades = spades.filter((c) => rankValue(c) > rankValue('QS'));
  // Flush out the queen: lead low spades while someone else holds her.
  if (sit.queenOut && !holdQueen && highSpades.length === 0) {
    const low = spades.filter((c) => rankValue(c) < rankValue('QS'));
    if (low.length > 0) return highest(low);
  }
  // Otherwise lead the card least likely to win: fewest unseen cards below it.
  let best = legal[0] as CardId;
  let bestScore = Infinity;
  for (const card of legal) {
    if (card === QUEEN_OF_SPADES) continue;
    let score = lowerUnseen(card, sit.unseen) * 10 + rankValue(card);
    if (suitOf(card) === 'H') score += 4; // Hearts lead points into the trick.
    if (suitOf(card) === 'S' && rankValue(card) > rankValue('QS') && sit.queenOut) score += 60;
    // Nobody else has this suit left: whoever leads it takes the trick.
    if (![...sit.unseen].some((c) => suitOf(c) === suitOf(card))) score += 80;
    if (score < bestScore) {
      best = card;
      bestScore = score;
    }
  }
  return best;
}

function chooseFollow(view: HeartsView, legal: CardId[], sit: Situation): CardId {
  if (legal.length === 1) return legal[0] as CardId;
  const n = view.config.players;
  const trick = view.trick;
  const led = suitOf((trick[0] as PlayedCard).card);
  const winning = (currentWinner(trick) as PlayedCard).card;
  const last = trick.length === n - 1;
  const points = trick.reduce((sum, p) => sum + cardPoints(p.card), 0);
  const following = suitOf(legal[0] as CardId) === led;

  if (sit.shooting) {
    const winners = legal.filter((c) => suitOf(c) === led && rankValue(c) > rankValue(winning));
    return winners.length > 0 ? highest(winners) : lowest(legal);
  }

  if (following) {
    const under = legal.filter((c) => rankValue(c) < rankValue(winning));
    const over = legal.filter((c) => rankValue(c) > rankValue(winning));
    // Stop a moon: take a trick that has points in it.
    if (sit.shooter !== null && points > 0 && over.length > 0) {
      const plain = over.filter((c) => c !== QUEEN_OF_SPADES);
      return lowest(plain.length > 0 ? plain : over);
    }
    // The queen goes on a trick someone else is winning with the ace or king.
    if (led === 'S' && legal.includes(QUEEN_OF_SPADES) && rankValue(winning) > rankValue('QS')) {
      return QUEEN_OF_SPADES;
    }
    if (under.length > 0) {
      const safeUnder = under.filter((c) => c !== QUEEN_OF_SPADES);
      // Duck as high as possible.
      return highest(safeUnder.length > 0 ? safeUnder : under);
    }
    // We'll win the trick unless someone after us goes higher.
    const noQueen = over.filter((c) => c !== QUEEN_OF_SPADES);
    const choices = noQueen.length > 0 ? noQueen : over;
    if (last) return highest(choices); // We take it anyway: shed our highest.
    if (led === 'S' && sit.queenOut && !view.hand.includes(QUEEN_OF_SPADES)) return lowest(choices);
    if (points > 0) return lowest(choices);
    return highest(choices);
  }

  // Can't follow: throw away trouble.
  const currentTaker = (currentWinner(trick) as PlayedCard).seat;
  const feedingShooter = sit.shooter !== null && currentTaker === sit.shooter;
  if (!feedingShooter) {
    if (legal.includes(QUEEN_OF_SPADES)) return QUEEN_OF_SPADES;
    if (sit.queenOut && !view.hand.includes(QUEEN_OF_SPADES)) {
      const big = legal.filter((c) => suitOf(c) === 'S' && rankValue(c) > rankValue('QS'));
      if (big.length > 0) return highest(big);
    }
    const hearts = inSuit(legal, 'H');
    if (hearts.length > 0) return highest(hearts);
  }
  const safe = legal.filter((c) => !isPointCard(c));
  const pool = safe.length > 0 ? safe : legal;
  // Highest card, preferring short suits so they empty out.
  let best = pool[0] as CardId;
  let bestScore = -Infinity;
  for (const card of pool) {
    const length = inSuit(view.hand, suitOf(card)).length;
    const score = rankValue(card) * 2 - length;
    if (score > bestScore) {
      best = card;
      bestScore = score;
    }
  }
  return best;
}

export function choosePlay(view: HeartsView): CardId {
  const sit = situation(view);
  return view.trick.length === 0
    ? chooseLead(view, view.legal, sit)
    : chooseFollow(view, view.legal, sit);
}

/* ---------- Easy ---------- */

function randomPass(view: HeartsView, random: () => number): CardId[] {
  const cards = view.hand.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j] as CardId, cards[i] as CardId];
  }
  return cards.slice(0, view.config.passCount);
}

/* ---------- Hard: imagines the hidden hands and plays the round out ---------- */

function inferVoids(view: HeartsView): Set<string> {
  const voids = new Set<string>();
  for (const trick of [...view.tricks, view.trick]) {
    const first = trick[0];
    if (!first) continue;
    const led = suitOf(first.card);
    for (const play of trick.slice(1)) {
      if (suitOf(play.card) !== led) voids.add(`${play.seat}:${led}`);
    }
  }
  return voids;
}

function sampleHands(view: HeartsView, random: () => number): CardId[][] | null {
  const n = view.config.players;
  const me = view.seat;
  const voids = inferVoids(view);
  const hands: CardId[][] = Array.from({ length: n }, () => []);
  const capacity = view.handCounts.slice();
  capacity[me] = 0;
  const played = new Set(view.played);
  const mine = new Set(view.hand);
  // We know where the cards we passed went, if they haven't been played.
  const known: CardId[] = [];
  if (view.myPass && view.passTo !== null && view.phase === 'playing') {
    for (const card of view.myPass) {
      if (played.has(card)) continue;
      (hands[view.passTo] as CardId[]).push(card);
      capacity[view.passTo] = (capacity[view.passTo] ?? 0) - 1;
      known.push(card);
    }
  }
  const knownSet = new Set(known);
  const unseen = deckFor(n).filter((c) => !played.has(c) && !mine.has(c) && !knownSet.has(c));
  for (let attempt = 0; attempt < 30; attempt++) {
    const respectVoids = attempt < 25;
    const cap = capacity.slice();
    const trial = hands.map((h) => h.slice());
    const cards = unseen.slice();
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j] as CardId, cards[i] as CardId];
    }
    let ok = true;
    for (const card of cards) {
      const suit = suitOf(card);
      let weight = 0;
      const seats: Seat[] = [];
      for (let s = 0; s < n; s++) {
        if ((cap[s] ?? 0) > 0 && !(respectVoids && voids.has(`${s}:${suit}`))) {
          seats.push(s);
          weight += cap[s] ?? 0;
        }
      }
      if (seats.length === 0) {
        ok = false;
        break;
      }
      let pick = random() * weight;
      let chosen = seats[0] as Seat;
      for (const s of seats) {
        pick -= cap[s] ?? 0;
        if (pick <= 0) {
          chosen = s;
          break;
        }
      }
      (trial[chosen] as CardId[]).push(card);
      cap[chosen] = (cap[chosen] ?? 0) - 1;
    }
    if (ok && cap.every((c) => c === 0)) {
      trial[me] = view.hand.slice();
      return trial;
    }
  }
  return null;
}

/** Plays the round out from a guessed deal; returns how far below the others' average we end. */
function rollout(view: HeartsView, hands: CardId[][], firstCard: CardId): number {
  const n = view.config.players;
  const me = view.seat;
  const handsLeft = hands.map((h) => h.slice());
  handsLeft[me] = (handsLeft[me] as CardId[]).filter((c) => c !== firstCard);
  const taken = view.taken.slice();
  const played = [...view.played, firstCard];
  const tricks = view.tricks.slice();
  let broken = view.heartsBroken || suitOf(firstCard) === 'H';
  let trick: PlayedCard[] = [...view.trick, { seat: me, card: firstCard }];
  let seat = (me + 1) % n;
  for (let guard = 0; guard < 400; guard++) {
    if (trick.length === n) {
      const winner = (currentWinner(trick) as PlayedCard).seat;
      taken[winner] = (taken[winner] ?? 0) + trick.reduce((s, p) => s + cardPoints(p.card), 0);
      tricks.push(trick);
      trick = [];
      seat = winner;
      if ((handsLeft[winner] as CardId[]).length === 0) break;
    }
    const hand = handsLeft[seat] as CardId[];
    if (hand.length === 0) break;
    const legal = legalPlays(hand, trick, {
      firstTrick: tricks.length === 0,
      heartsBroken: broken,
      firstLead: view.firstLead,
    });
    const card =
      legal.length === 1
        ? (legal[0] as CardId)
        : choosePlay({
            ...view,
            seat,
            hand,
            legal,
            trick,
            played,
            taken,
            tricks,
            heartsBroken: broken,
          });
    handsLeft[seat] = hand.filter((c) => c !== card);
    played.push(card);
    if (suitOf(card) === 'H') broken = true;
    trick = [...trick, { seat, card }];
    seat = (seat + 1) % n;
  }
  const { points } = scoreRound(taken, view.roundMax);
  const others = points.reduce((a, b) => a + b, 0) - (points[me] ?? 0);
  return others / (n - 1) - (points[me] ?? 0);
}

/** Hard's search size. The work budget keeps one decision around a millisecond (server CPU limits). */
export const HARD = { lookahead: 7, maxSamples: 16, minSamples: 4, workBudget: 3200 };

function chooseHardPlay(view: HeartsView, random: () => number): CardId {
  if (view.legal.length === 1) return view.legal[0] as CardId;
  if (view.hand.length > HARD.lookahead) return choosePlay(view);
  const n = view.config.players;
  const totals = new Map<CardId, number>(view.legal.map((c) => [c, 0]));
  const budget = Math.floor(HARD.workBudget / (view.legal.length * view.hand.length * n));
  const target = Math.max(HARD.minSamples, Math.min(HARD.maxSamples, budget));
  let samples = 0;
  for (let i = 0; i < target; i++) {
    const hands = sampleHands(view, random);
    if (!hands) continue;
    samples++;
    for (const card of view.legal) {
      totals.set(card, (totals.get(card) ?? 0) + rollout(view, hands, card));
    }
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

/** The computer's move for this view, or null if it has nothing to do. */
export function chooseAction(
  view: HeartsView,
  level: BotLevel = 'normal',
  random: () => number = Math.random,
): HeartsAction | null {
  if (view.phase === 'passing' && view.myPass === null && view.passTo !== null) {
    return { type: 'pass', cards: level === 'easy' ? randomPass(view, random) : choosePass(view) };
  }
  if (view.phase === 'playing' && view.legal.length > 0) {
    if (level === 'easy' && random() < 0.35) {
      return { type: 'play', card: view.legal[Math.floor(random() * view.legal.length)] as CardId };
    }
    return {
      type: 'play',
      card: level === 'hard' ? chooseHardPlay(view, random) : choosePlay(view),
    };
  }
  return null;
}
