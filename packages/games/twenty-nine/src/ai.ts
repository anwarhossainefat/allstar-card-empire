/**
 * Computer players for 29.
 *
 * - Normal: bids from the strength of its first four cards (tuned by simulation), keeps
 *   the bid when its partner is winning, sets aside its lowest trump, answers the cancel
 *   questions sensibly, feeds points to a partner who is winning, takes point-heavy
 *   tricks with the lowest card that wins, asks for trump when a trick is worth it, and
 *   claims the marriage straight away.
 * - Easy: bids loosely and plays a random legal card about a third of the time.
 * - Hard: plays like Normal until trump is shown and the hands are small, then imagines
 *   the hidden hands many times and plays the card that does best on average.
 */
import type { CardId, Suit } from '@ace/engine-core';
import {
  DECK_29,
  SUITS_29,
  cardPoints,
  maxBid,
  partnerOf,
  power,
  rankPower,
  suitOf,
  teamOf,
} from './config';
import {
  applyAction,
  getPlayerView,
  type TwentyNineAction,
  type TwentyNineState,
  type TwentyNineView,
} from './game';
import { trickWinner, type Play } from './rules';

export type BotLevel = 'easy' | 'normal' | 'hard';

/**
 * Card order for the play helpers below. It is set from the view at the start of each
 * decision: reverse games, once shown, rank a seven highest.
 */
let reversedNow = false;
const pw = (card: CardId) => rankPower(card, reversedNow);
const byPower = (a: CardId, b: CardId) => pw(a) - pw(b);
const lowest = (cards: readonly CardId[]) => cards.slice().sort(byPower)[0] as CardId;
const highest = (cards: readonly CardId[]) => cards.slice().sort(byPower).at(-1) as CardId;

/* ---------- Hand strength (bidding) ---------- */

/** How good these cards are with `trump` as trumps (roughly, points they bring the team). */
export function handValue(cards: readonly CardId[], trump: Suit): number {
  let value = 0;
  for (const card of cards) {
    const rank = card.charAt(0);
    if (suitOf(card) === trump) {
      value += ({ J: 4, '9': 3, A: 2, T: 1.6, K: 1, Q: 1 } as Record<string, number>)[rank] ?? 0.8;
    } else {
      const hasJack = cards.includes(`J${suitOf(card)}` as CardId);
      value +=
        (
          { J: 3, '9': hasJack ? 2.2 : 1.2, A: hasJack ? 1.2 : 0.7, T: 0.5 } as Record<
            string,
            number
          >
        )[rank] ?? 0;
    }
  }
  return value;
}

export function bestTrump(cards: readonly CardId[]): { suit: Suit; value: number } {
  let best: { suit: Suit; value: number } = { suit: suitOf(cards[0] as CardId), value: -1 };
  for (const suit of SUITS_29) {
    if (!cards.some((c) => suitOf(c) === suit)) continue;
    const value = handValue(cards, suit) + 0.01 * cards.filter((c) => suitOf(c) === suit).length;
    if (value > best.value) best = { suit, value };
  }
  return best;
}

/** Tuned so Normal makes most of its bids (see sim.test.ts). */
export const BID = { base: 12.6, perValue: 0.75 };

/** The highest bid these four cards are worth. */
export function bidLimit(cards: readonly CardId[]): number {
  return Math.floor(BID.base + BID.perValue * bestTrump(cards).value);
}

function chooseBid(view: TwentyNineView, wobble: number): TwentyNineAction {
  const opts = view.bidOptions;
  if (opts.bids.length > 0 && !opts.pass) return { type: 'bid', value: opts.bids[0] as number };
  const limit = Math.min(maxBid(view.config), bidLimit(view.hand) + wobble);
  const b = view.bidding;
  const leader = b?.leader ?? null;
  // Don't outbid your own partner unless you're clearly stronger.
  const margin = leader !== null && leader === partnerOf(view.seat) ? 3 : 0;
  const high = b?.high ?? null;
  if (opts.ditto && high !== null && high + margin <= limit) return { type: 'ditto' };
  const next = opts.bids[0];
  if (next !== undefined && next + margin <= limit) return { type: 'bid', value: next };
  return { type: 'pass' };
}

/** No-trump strength of these cards with the order turned over (sevens high). */
export function reverseValue(cards: readonly CardId[]): number {
  let value = 0;
  for (const card of cards) {
    const has = (rank: string) => cards.includes(`${rank}${suitOf(card)}` as CardId);
    const rank = card.charAt(0);
    value +=
      (
        { '7': 3, '8': has('7') ? 2.2 : 1.2, Q: has('7') ? 1.2 : 0.7, K: 0.5 } as Record<
          string,
          number
        >
      )[rank] ?? 0;
    // Our own jacks and nines become losers that give points away.
    value -= cardPoints(card) * 0.6;
  }
  return value;
}

/** No-trump strength (suit led wins, normal order). */
export function noTrumpValue(cards: readonly CardId[]): number {
  return handValue(cards, 'none' as Suit);
}

function chooseTrump(view: TwentyNineView): TwentyNineAction {
  const best = bestTrump(view.hand);
  if (view.config.reverse && reverseValue(view.hand) > best.value + 1) return { type: 'reverse' };
  // No trump when no suit is worth more than one card of it.
  const longest = Math.max(
    ...SUITS_29.map((suit) => view.hand.filter((c) => suitOf(c) === suit).length),
  );
  if (view.config.joker && longest === 1 && noTrumpValue(view.hand) >= best.value - 1.2) {
    return { type: 'joker' };
  }
  return { type: 'trump', suit: best.suit };
}

/* ---------- Decisions ---------- */

/** Defence strength of four or eight cards (jacks and nines in any suit). */
function defence(cards: readonly CardId[]): number {
  return cards.reduce((s, c) => s + cardPoints(c) + (c.charAt(0) === 'J' ? 1 : 0), 0);
}

/** Chance (0–1) a no-trump single hand wins all eight tricks, by sampling the other hands. */
export function singleHandChance(
  hand: readonly CardId[],
  random: () => number,
  samples = 40,
): number {
  const unknown = DECK_29.filter((c) => !hand.includes(c));
  let wins = 0;
  for (let i = 0; i < samples; i++) {
    const cards = unknown.slice();
    for (let j = cards.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [cards[j], cards[k]] = [cards[k] as CardId, cards[j] as CardId];
    }
    // Partner gets the first 8 (sits out); the two opponents get the rest.
    const opponents = [cards.slice(8, 16), cards.slice(16, 24)];
    if (winsAllAgainst(hand, opponents)) wins++;
  }
  return wins / samples;
}

/** Leading from the top in each suit, could these opponents ever beat us? */
function winsAllAgainst(hand: readonly CardId[], opponents: CardId[][]): boolean {
  for (const suit of SUITS_29) {
    const mine = hand
      .filter((c) => suitOf(c) === suit)
      .map(power)
      .sort((a, b) => b - a);
    if (mine.length === 0) continue;
    for (const opp of opponents) {
      const theirs = opp.filter((c) => suitOf(c) === suit).map(power);
      if (theirs.length === 0) continue;
      const best = Math.max(...theirs);
      const leads = Math.min(mine.length, theirs.length);
      for (let k = 0; k < leads; k++) if ((mine[k] as number) < best) return false;
    }
  }
  return true;
}

function chooseDecision(view: TwentyNineView, level: BotLevel, random: () => number): boolean {
  const w = view.window;
  if (!w) return false;
  const bidTeam = view.bidder === null ? null : teamOf(view.bidder);
  const mine = view.trumpCard ? [...view.hand, view.trumpCard] : view.hand;
  switch (w.kind) {
    case 'firstNoPoints':
      return level === 'easy' ? random() < 0.6 : true;
    case 'cancel':
      return level === 'easy' ? random() < 0.6 : true;
    case 'double':
      return level !== 'easy' && defence(view.hand) >= 8 && (view.bid ?? 0) >= 19;
    case 'redouble':
      return (
        level !== 'easy' && view.seat === view.bidder && bidLimit(view.hand) >= (view.bid ?? 0) + 3
      );
    case 'fullSet':
      return level !== 'easy' && defence(view.hand) >= 10;
    case 'singleHand':
      return level !== 'easy' && singleHandChance(mine, random) >= 0.85;
    case 'confirm': {
      // Count the round if the bidders failed; cancel it if they made their bid.
      const points = teamPointsFromTricks(view);
      const made = bidTeam !== null && points[bidTeam] >= (view.target ?? 0);
      return !made;
    }
    case 'seventhHidden': {
      // Cancel when the bidders are close to their bid: the last trick could get them there.
      const points = teamPointsFromTricks(view);
      return bidTeam !== null && points[bidTeam] + 4 >= (view.target ?? 0);
    }
  }
}

function teamPointsFromTricks(view: TwentyNineView): [number, number] {
  const points: [number, number] = [0, 0];
  view.tricks.forEach((t, i) => {
    points[teamOf(t.winner)] += t.plays.reduce((s, p) => s + cardPoints(p.card), 0);
    if (view.config.lastTrickPoint && i === 7) points[teamOf(t.winner)] += 1;
  });
  return points;
}

/* ---------- Play ---------- */

function unseenCards(view: TwentyNineView): Set<CardId> {
  const seen = new Set<CardId>([...view.hand, ...view.played]);
  if (view.trumpCard) seen.add(view.trumpCard);
  return new Set(DECK_29.filter((c) => !seen.has(c)));
}

/** No unseen card of the suit is higher. */
function isBoss(card: CardId, unseen: Set<CardId>): boolean {
  for (const c of unseen) if (suitOf(c) === suitOf(card) && pw(c) > pw(card)) return false;
  return true;
}

/** Cheapest card to throw away: no points, low, not a trump. */
function throwAway(cards: readonly CardId[], trump: Suit | null): CardId {
  return cards
    .slice()
    .sort(
      (a, b) =>
        cardPoints(a) * 10 +
        pw(a) +
        (suitOf(a) === trump ? 30 : 0) -
        (cardPoints(b) * 10 + pw(b) + (suitOf(b) === trump ? 30 : 0)),
    )[0] as CardId;
}

/** The card worth most to give a partner who is winning. */
function feed(cards: readonly CardId[], trump: Suit | null): CardId {
  const pool = cards.filter((c) => suitOf(c) !== trump || cards.every((d) => suitOf(d) === trump));
  return (pool.length > 0 ? pool : cards)
    .slice()
    .sort((a, b) => cardPoints(b) - cardPoints(a) || pw(a) - pw(b))[0] as CardId;
}

function beats(card: CardId, winning: Play, trumpShown: Suit | null, led: Suit): boolean {
  const isTrump = trumpShown !== null && suitOf(card) === trumpShown;
  if (winning.trump) return isTrump && pw(card) > pw(winning.card);
  if (isTrump) return led !== trumpShown || pw(card) > pw(winning.card);
  return suitOf(card) === led && pw(card) > pw(winning.card);
}

function choosePlayCard(view: TwentyNineView): TwentyNineAction {
  reversedNow = view.reversed;
  const legal = view.legal;
  if (legal.length === 1) return { type: 'play', card: legal[0] as CardId };
  const trumpShown = view.trumpShown ? view.trump : null;
  const knownTrump = view.trump;
  const unseen = unseenCards(view);
  const trick = view.trick;
  const inPlay = view.singleHand === null ? 4 : 3;
  const last = trick.length === inPlay - 1;

  if (trick.length === 0) {
    // Lead: a sure winner that carries points, else the lowest card of a long side suit.
    const bosses = legal.filter((c) => isBoss(c, unseen));
    const drawTrumps =
      trumpShown !== null &&
      view.bidder !== null &&
      teamOf(view.bidder) === teamOf(view.seat) &&
      [...unseen].some((c) => suitOf(c) === trumpShown);
    if (drawTrumps) {
      const bossTrump = bosses.filter((c) => suitOf(c) === trumpShown);
      if (bossTrump.length > 0) return { type: 'play', card: highest(bossTrump) };
    }
    const pointBosses = bosses.filter((c) => suitOf(c) !== knownTrump || trumpShown !== null);
    if (pointBosses.length > 0) {
      return {
        type: 'play',
        card: pointBosses.sort(
          (a, b) => cardPoints(b) - cardPoints(a) || pw(b) - pw(a),
        )[0] as CardId,
      };
    }
    const side = legal.filter((c) => suitOf(c) !== knownTrump);
    const pool = side.length > 0 ? side : legal;
    return { type: 'play', card: throwAway(pool, knownTrump) };
  }

  const led = suitOf((trick[0] as Play).card);
  const winning = trickWinner(trick, view.reversed) as Play;
  const partnerWinning = teamOf(winning.seat) === teamOf(view.seat);
  const points = trick.reduce((s, p) => s + cardPoints(p.card), 0);
  const following = legal.some((c) => suitOf(c) === led);
  const partnerSafe =
    partnerWinning &&
    (last ||
      (winning.trump
        ? isBoss(winning.card, new Set([...unseen].filter((c) => suitOf(c) === trumpShown)))
        : isBoss(winning.card, unseen) && trumpShown === null));

  if (partnerSafe) return { type: 'play', card: feed(legal, knownTrump) };

  const winners = legal.filter((c) => beats(c, winning, trumpShown, led));
  if (!partnerWinning && winners.length > 0) {
    const sure = winners.filter(
      (c) =>
        last ||
        (suitOf(c) === led && isBoss(c, unseen) && trumpShown === null) ||
        (trumpShown !== null &&
          suitOf(c) === trumpShown &&
          isBoss(c, new Set([...unseen].filter((u) => suitOf(u) === trumpShown)))),
    );
    const worth = points + Math.max(...legal.map(cardPoints)) >= 2 || points >= 1;
    if (last && (points > 0 || winners.some((c) => cardPoints(c) > 0)))
      return { type: 'play', card: lowest(winners) };
    if (sure.length > 0 && worth) return { type: 'play', card: lowest(sure) };
    if (following && worth && winners.length > 0 && !last) {
      const boss = winners.filter((c) => isBoss(c, unseen));
      if (boss.length > 0) return { type: 'play', card: lowest(boss) };
    }
  }
  if (!following && !partnerWinning && winners.length > 0 && points >= 1) {
    return { type: 'play', card: lowest(winners) };
  }
  if (partnerWinning) {
    // Partner is winning but might be beaten: don't give away points.
    return { type: 'play', card: throwAway(legal, knownTrump) };
  }
  return { type: 'play', card: throwAway(legal, knownTrump) };
}

/** Should we ask for (or show) trump now? Only when the trick is worth taking. */
function wantsToAsk(view: TwentyNineView): boolean {
  if (view.mustAsk) return true;
  if (!view.canAsk) return false;
  const trick = view.trick;
  if (trick.length === 0) return true; // Bidder with only the trump card left.
  // No trump or reverse: the bidder shows it at the first chance (unshown, the deal is off).
  if (view.seat === view.bidder && view.mode !== 'suit') return true;
  const winning = trickWinner(trick, view.reversed) as Play;
  if (teamOf(winning.seat) === teamOf(view.seat)) return false;
  const points = trick.reduce((s, p) => s + cardPoints(p.card), 0);
  if (view.seat === view.bidder) {
    // The bidder knows whether it has trumps to play.
    const trumps =
      view.hand.filter((c) => suitOf(c) === view.trump).length + (view.trumpCard ? 1 : 0);
    return trumps > 0 && points >= 1;
  }
  return points >= 2 || (points >= 1 && trick.length === 3);
}

/* ---------- Hard: imagine the hidden hands once trump is known ---------- */

export const HARD = { lookahead: 4, samples: 8 };

function voids(view: TwentyNineView): Set<string> {
  const out = new Set<string>();
  for (const t of [...view.tricks, { plays: view.trick, winner: -1 }]) {
    const first = t.plays[0];
    if (!first) continue;
    const led = suitOf(first.card);
    for (const p of t.plays.slice(1)) if (suitOf(p.card) !== led) out.add(`${p.seat}:${led}`);
  }
  return out;
}

function sampleHands(view: TwentyNineView, random: () => number): CardId[][] | null {
  const me = view.seat;
  const unknown = [...unseenCards(view)];
  const v = voids(view);
  for (let attempt = 0; attempt < 20; attempt++) {
    const hands: CardId[][] = [[], [], [], []];
    hands[me] = view.hand.slice();
    const need = view.handCounts.map((n, s) => (s === me ? 0 : n));
    const cards = unknown.slice();
    for (let j = cards.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [cards[j], cards[k]] = [cards[k] as CardId, cards[j] as CardId];
    }
    let ok = true;
    for (const card of cards) {
      const seats = [0, 1, 2, 3].filter(
        (s) => (need[s] ?? 0) > 0 && (attempt > 14 || !v.has(`${s}:${suitOf(card)}`)),
      );
      if (seats.length === 0) {
        ok = false;
        break;
      }
      const s = seats[Math.floor(random() * seats.length)] as number;
      (hands[s] as CardId[]).push(card);
      need[s] = (need[s] ?? 0) - 1;
    }
    if (ok && need.every((n) => n === 0)) return hands;
  }
  return null;
}

/** A game state built from what this player can see, with guessed hands for the others. */
function imagine(view: TwentyNineView, hands: CardId[][]): TwentyNineState {
  return {
    config: view.config,
    seed: 'imagined',
    round: view.round,
    dealer: view.dealer,
    phase: 'playing',
    part: 2,
    hands,
    stock: [[], [], [], []],
    dealt: hands,
    window: null,
    bidding: null,
    bidder: view.bidder,
    bid: view.bid,
    seventh: view.seventh,
    trumpCard: null,
    trump: view.trump,
    mode: view.mode ?? 'suit',
    trumpShown: true,
    level: view.level,
    autoDouble: view.autoDouble,
    singleHand: null,
    marriage: view.marriage,
    turn: view.turn,
    leader: view.leader,
    trick: view.trick,
    askedBy: null,
    lastTrick: view.lastTrick,
    tricks: view.tricks,
    shownAtTrick: 0,
    played: view.played,
    results: [],
    scores: view.scores,
    winner: null,
  };
}

function rolloutValue(view: TwentyNineView, hands: CardId[][], first: CardId): number {
  let state = imagine(view, hands);
  try {
    state = applyAction(state, view.seat, { type: 'play', card: first });
    for (let guard = 0; guard < 40 && state.phase === 'playing' && state.turn !== null; guard++) {
      const seat = state.turn;
      const v = getPlayerView(state, seat);
      const action = choosePlayCard(v);
      state = applyAction(state, seat, action);
    }
  } catch {
    return 0;
  }
  const points: [number, number] = [0, 0];
  for (const t of state.tricks)
    points[teamOf(t.winner)] += t.plays.reduce((s, p) => s + cardPoints(p.card), 0);
  const bidTeam = teamOf(view.bidder as number);
  const made = points[bidTeam] >= (view.target ?? 0);
  const mine = teamOf(view.seat);
  return (made === (mine === bidTeam) ? 10 : -10) + points[mine] * 0.15;
}

function chooseHardPlay(view: TwentyNineView, random: () => number): TwentyNineAction {
  const normal = choosePlayCard(view);
  if (
    view.legal.length < 2 ||
    !view.trumpShown ||
    view.singleHand !== null ||
    view.bidder === null ||
    view.hand.length > HARD.lookahead
  ) {
    return normal;
  }
  const totals = new Map<CardId, number>(view.legal.map((c) => [c, 0]));
  let samples = 0;
  for (let i = 0; i < HARD.samples; i++) {
    const hands = sampleHands(view, random);
    if (!hands) continue;
    samples++;
    for (const card of view.legal)
      totals.set(card, (totals.get(card) ?? 0) + rolloutValue(view, hands, card));
  }
  if (samples === 0) return normal;
  let best = (normal as { card: CardId }).card;
  let bestScore = totals.get(best) ?? -Infinity;
  for (const [card, score] of totals) {
    if (score > bestScore + 0.01) {
      best = card;
      bestScore = score;
    }
  }
  return { type: 'play', card: best };
}

/* ---------- Choosing an action ---------- */

/** The computer's move for this view, or null if it has nothing to do. */
export function chooseAction(
  view: TwentyNineView,
  level: BotLevel = 'normal',
  random: () => number = Math.random,
): TwentyNineAction | null {
  switch (view.phase) {
    case 'deciding': {
      const w = view.window;
      if (!w || !w.seats.includes(view.seat) || w.answered[view.seat]) return null;
      return { type: 'decide', yes: chooseDecision(view, level, random) };
    }
    case 'bidding': {
      if (view.bidding?.turn !== view.seat) return null;
      const wobble = level === 'easy' ? Math.floor(random() * 5) - 2 : 0;
      return chooseBid(view, wobble);
    }
    case 'trump':
      if (view.bidder !== view.seat) return null;
      return chooseTrump(view);
    case 'playing': {
      if (view.turn !== view.seat) {
        return view.canMarriage ? { type: 'marriage' } : null;
      }
      if (view.canMarriage) return { type: 'marriage' };
      if (wantsToAsk(view)) return { type: 'ask' };
      if (view.legal.length === 0) return null;
      if (level === 'easy' && random() < 0.35) {
        return {
          type: 'play',
          card: view.legal[Math.floor(random() * view.legal.length)] as CardId,
        };
      }
      return level === 'hard' ? chooseHardPlay(view, random) : choosePlayCard(view);
    }
    default:
      return null;
  }
}
