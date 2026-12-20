/**
 * Twenty-Nine (29) as a pure state machine.
 *
 * A round: deal 4 each → (first bidder with no points may cancel) → bidding → the bidder
 * sets a trump card aside face down (or calls the seventh card) → double / redouble /
 * full set → deal 4 more → cancel questions → single hand question → 8 tricks →
 * (opponents with no trumps but the 7 and 8 may cancel) → score.
 *
 * Several players can be asked something at once (a "decision window"); everything
 * else is one player at a time.
 */
import { createRng, defineGame, shuffle, type CardId, type Suit } from '@ace/engine-core';
import {
  CARDS_EACH,
  DECK_29,
  DEFAULT_TWENTY_NINE_CONFIG,
  PLAYERS,
  TARGET,
  cardPoints,
  hasPoints,
  marriageTarget,
  maxBid,
  nextSeat,
  partnerOf,
  suitOf,
  teamOf,
  validateTwentyNineConfig,
  type TwentyNineConfig,
} from './config';
import { canFollow, isSureWin, legalPlays, trickWinner, type Play } from './rules';

/** What the bidder chose: a trump suit, no trump (Joker), or reverse (no trump, 7 high). */
export type TrumpMode = 'suit' | 'joker' | 'reverse';

export type Phase = 'deciding' | 'bidding' | 'trump' | 'playing' | 'roundOver' | 'gameOver';

/** What a decision window asks. */
export type WindowKind =
  | 'firstNoPoints' // the first bidder has no points in their first four: cancel or play?
  | 'double' // opponents: double?
  | 'redouble' // bidding team: redouble?
  | 'fullSet' // opponents: full set?
  | 'cancel' // no points in eight cards / seventh card without a point trump: cancel or play?
  | 'singleHand' // play single hand?
  | 'confirm' // opponents held no trumps but the 7 and 8: count this round or cancel?
  | 'seventhHidden'; // opponents: the seventh-card trump is still hidden after 7 tricks: cancel?

/** Why a player is asked to cancel the deal. */
export type CancelReason = 'noPoints' | 'seventhNoPointTrump';

export interface DecisionWindow {
  kind: WindowKind;
  /** Who is asked. */
  seats: number[];
  /** Each seat's answer (null until they answer). Yes = cancel, double, play single hand, count… */
  answers: (boolean | null)[];
  /** For 'cancel': why each asked seat may cancel. */
  reasons: CancelReason[][];
}

export type BidEntry =
  | { seat: number; kind: 'bid'; value: number }
  | { seat: number; kind: 'ditto'; value: number }
  | { seat: number; kind: 'pass' };

export interface Bidding {
  /** Whose turn it is to bid. */
  turn: number;
  high: number | null;
  /** Who holds the highest bid. */
  leader: number | null;
  /** Duel: the player in the current contest who may match ("ditto") instead of raising. */
  priority: number | null;
  /** Duel: the player challenging the priority player. */
  challenger: number | null;
  spoken: boolean[];
  out: boolean[];
  /** Auction: passes in a row. */
  passesInRow: number;
  history: BidEntry[];
  /** Each player's highest bid (a ditto counts as its number). */
  best: (number | null)[];
}

export type CancelCause =
  | { kind: 'firstNoPoints'; seat: number }
  | { kind: 'allPass' }
  | { kind: 'noPoints'; seats: number[] }
  | { kind: 'seventhNoPointTrump'; seat: number }
  | { kind: 'trumpNeverShown' }
  | { kind: 'opponentsNoTrump' }
  | { kind: 'seventhHidden' };

export type DoubleLevel = 0 | 1 | 2 | 3;
export const STAKES: Readonly<Record<DoubleLevel, number>> = { 0: 1, 1: 2, 2: 4, 3: 6 };

export interface RoundResult {
  round: number;
  dealer: number;
  cancelled: CancelCause | null;
  bidder: number | null;
  bid: number | null;
  /** Points the bidding team needed (after a marriage). */
  target: number | null;
  marriage: number | null;
  trump: Suit | null;
  /** No trump (Joker) or reverse, when the bidder chose one and it was shown. */
  mode: TrumpMode;
  seventh: boolean;
  level: DoubleLevel;
  /** The double (or redouble) came from the +5 / −4 rule. */
  autoDouble: boolean;
  singleHand: { seat: number; won: boolean } | null;
  /** Card points each team took. */
  points: [number, number];
  tricks: [number, number];
  made: boolean;
  allTricks: boolean;
  /** Game points added to each team. */
  delta: [number, number];
  scores: [number, number];
}

export interface TwentyNineState {
  config: TwentyNineConfig;
  seed: string;
  round: number;
  dealer: number;
  phase: Phase;
  /** 1 after the first four cards each, 2 after all eight. */
  part: 1 | 2;
  hands: CardId[][];
  /** The second four cards for each player, until they are dealt. */
  stock: CardId[][];
  /** Each player's eight cards as dealt (for the end-of-round trump check). */
  dealt: CardId[][];
  window: DecisionWindow | null;
  /** What to do when the current window closes (internal). */
  bidding: Bidding | null;
  bidder: number | null;
  bid: number | null;
  seventh: boolean;
  /**
   * Seventh card only: the bidder's seventh card, set aside face down as the trump marker
   * until trump is shown (then it goes back to the bidder's hand). Otherwise the marker is
   * the 5 of the trump suit and the bidder keeps all eight cards.
   */
  trumpCard: CardId | null;
  trump: Suit | null;
  /** A trump suit, or no trump (Joker), or reverse. Hidden like the trump until shown. */
  mode: TrumpMode;
  trumpShown: boolean;
  level: DoubleLevel;
  autoDouble: boolean;
  singleHand: number | null;
  marriage: number | null;
  turn: number | null;
  leader: number;
  trick: Play[];
  /** The player who asked for (or showed) trump on this trick: they must play a trump. */
  askedBy: number | null;
  lastTrick: { plays: Play[]; winner: number } | null;
  tricks: { plays: Play[]; winner: number }[];
  /** Tricks completed when trump was shown (null while hidden). */
  shownAtTrick: number | null;
  played: CardId[];
  results: RoundResult[];
  scores: [number, number];
  /** The team that won the game. */
  winner: 0 | 1 | null;
}

export type TwentyNineAction =
  | { type: 'bid'; value: number }
  | { type: 'ditto' }
  | { type: 'pass' }
  /** Choose the trump suit (its 5 goes face down as the marker). */
  | { type: 'trump'; suit: Suit }
  | { type: 'seventh' }
  /** No trump: a Joker goes face down as the marker. */
  | { type: 'joker' }
  /** Reverse: no trump, and once shown a seven is highest and a jack lowest. */
  | { type: 'reverse' }
  | { type: 'decide'; yes: boolean }
  | { type: 'ask' }
  | { type: 'play'; card: CardId }
  | { type: 'marriage' }
  | { type: 'continue' };

const range4 = [0, 1, 2, 3];

/** Playing order from the player after the dealer. */
function orderFrom(dealer: number, config: TwentyNineConfig): number[] {
  const order: number[] = [];
  let seat = nextSeat(dealer, config);
  for (let i = 0; i < PLAYERS; i++) {
    order.push(seat);
    seat = nextSeat(seat, config);
  }
  return order;
}

/** A player's eight cards, including the bidder's seventh card while it is set aside. */
export function fullHand(state: TwentyNineState, seat: number): CardId[] {
  const hand = state.hands[seat] ?? [];
  return seat === state.bidder && state.trumpCard && !state.trumpShown
    ? [...hand, state.trumpCard]
    : hand;
}

/* ---------------- Dealing ---------------- */

function dealRound(
  base: Pick<TwentyNineState, 'config' | 'seed' | 'round' | 'dealer' | 'results' | 'scores'>,
): TwentyNineState {
  const rng = createRng(`${base.seed}/round-${base.round}`);
  const deck = shuffle([...DECK_29], rng);
  const order = orderFrom(base.dealer, base.config);
  const hands: CardId[][] = range4.map(() => []);
  const stock: CardId[][] = range4.map(() => []);
  // Four each, then four each: the first card goes to the player after the dealer.
  deck.forEach((card, i) => {
    const seat = order[i % PLAYERS] as number;
    ((i < 16 ? hands : stock)[seat] as CardId[]).push(card);
  });
  const state: TwentyNineState = {
    ...base,
    phase: 'bidding',
    part: 1,
    hands,
    stock,
    dealt: range4.map((s) => [...(hands[s] as CardId[]), ...(stock[s] as CardId[])]),
    window: null,
    bidding: null,
    bidder: null,
    bid: null,
    seventh: false,
    trumpCard: null,
    trump: null,
    mode: 'suit',
    trumpShown: false,
    level: 0,
    autoDouble: false,
    singleHand: null,
    marriage: null,
    turn: null,
    leader: order[0] as number,
    trick: [],
    askedBy: null,
    lastTrick: null,
    tricks: [],
    shownAtTrick: null,
    played: [],
    winner: null,
  };
  const first = order[0] as number;
  if (base.config.cancelChoices && !hasPoints(hands[first] as CardId[])) {
    return openWindow(state, 'firstNoPoints', [first]);
  }
  return startBidding(state);
}

export function setupTwentyNine(input: {
  config?: TwentyNineConfig;
  seed: string;
  firstDealer?: number;
}): TwentyNineState {
  const config = input.config ?? DEFAULT_TWENTY_NINE_CONFIG;
  validateTwentyNineConfig(config);
  return dealRound({
    config,
    seed: input.seed,
    round: 1,
    // Default: the player on your left deals, so you (seat 0) bid first.
    dealer: input.firstDealer ?? (config.direction === 'counterclockwise' ? 3 : 1),
    results: [],
    scores: [0, 0],
  });
}

function dealSecondHalf(state: TwentyNineState): TwentyNineState {
  const hands = state.hands.map((h, s) => [...h, ...(state.stock[s] as CardId[])]);
  let trumpCard = state.trumpCard;
  let trump = state.trump;
  if (state.seventh && state.bidder !== null) {
    // The bidder's seventh card becomes the trump card.
    const seventhCard = (state.stock[state.bidder] as CardId[])[2] as CardId;
    trumpCard = seventhCard;
    trump = suitOf(seventhCard);
    hands[state.bidder] = (hands[state.bidder] as CardId[]).filter((c) => c !== seventhCard);
  }
  const next: TwentyNineState = {
    ...state,
    part: 2,
    hands,
    stock: range4.map(() => []),
    trumpCard,
    trump,
  };
  return afterSecondDeal(next);
}

/** The cancel questions, then the single-hand question, then play. */
function afterSecondDeal(state: TwentyNineState): TwentyNineState {
  if (state.config.cancelChoices) {
    const reasons: CancelReason[][] = range4.map(() => []);
    for (const seat of range4) {
      if (!hasPoints(fullHand(state, seat))) (reasons[seat] as CancelReason[]).push('noPoints');
    }
    if (state.seventh && state.bidder !== null && state.trump) {
      const pointTrumps = (state.hands[state.bidder] as CardId[]).filter(
        (c) => suitOf(c) === state.trump && cardPoints(c) > 0,
      );
      if (pointTrumps.length === 0) {
        (reasons[state.bidder] as CancelReason[]).push('seventhNoPointTrump');
      }
    }
    const seats = range4.filter((s) => (reasons[s] as CancelReason[]).length > 0);
    if (seats.length > 0) return openWindow(state, 'cancel', seats, reasons);
  }
  return askSingleHand(state);
}

/**
 * Players who may be offered single hand: their eight cards are not a sure win, and
 * they hold the jack of every suit they have except at most one (otherwise winning all
 * eight tricks is practically impossible, so we don't bother them with the question).
 */
export function singleHandCandidate(cards: readonly CardId[]): boolean {
  if (isSureWin(cards)) return false;
  const suits = new Set(cards.map(suitOf));
  let missingJacks = 0;
  for (const suit of suits) if (!cards.includes(`J${suit}` as CardId)) missingJacks++;
  return missingJacks <= 1;
}

function askSingleHand(state: TwentyNineState): TwentyNineState {
  if (state.config.singleHand) {
    const seats = range4.filter((s) => singleHandCandidate(fullHand(state, s)));
    if (seats.length > 0) return openWindow(state, 'singleHand', seats);
  }
  return startPlay(state, null);
}

function startPlay(state: TwentyNineState, single: number | null): TwentyNineState {
  if (single !== null) {
    // No trump: the declarer takes back any card set aside and leads.
    const hands = state.hands.map((h) => [...h]);
    if (state.trumpCard && state.bidder !== null) {
      (hands[state.bidder] as CardId[]).push(state.trumpCard);
    }
    return {
      ...state,
      hands,
      trumpCard: null,
      trump: null,
      mode: 'suit',
      phase: 'playing',
      window: null,
      singleHand: single,
      leader: single,
      turn: single,
    };
  }
  const leader = nextSeat(state.dealer, state.config);
  return { ...state, phase: 'playing', window: null, leader, turn: leader };
}

/* ---------------- Decision windows ---------------- */

function openWindow(
  state: TwentyNineState,
  kind: WindowKind,
  seats: number[],
  reasons: CancelReason[][] = range4.map(() => []),
): TwentyNineState {
  return {
    ...state,
    phase: 'deciding',
    turn: null,
    window: { kind, seats, answers: range4.map(() => null), reasons },
  };
}

function cancelRound(state: TwentyNineState, cause: CancelCause): TwentyNineState {
  const result: RoundResult = {
    round: state.round,
    dealer: state.dealer,
    cancelled: cause,
    bidder: state.bidder,
    bid: state.bid,
    target: null,
    marriage: null,
    trump: state.trumpShown ? state.trump : null,
    mode: state.trumpShown ? state.mode : 'suit',
    seventh: state.seventh,
    level: state.level,
    autoDouble: state.autoDouble,
    singleHand: null,
    points: [0, 0],
    tricks: [0, 0],
    made: false,
    allTricks: false,
    delta: [0, 0],
    scores: state.scores,
  };
  return {
    ...state,
    phase: 'roundOver',
    window: null,
    turn: null,
    results: [...state.results, result],
  };
}

function closeWindow(state: TwentyNineState): TwentyNineState {
  const w = state.window as DecisionWindow;
  const yes = w.seats.filter((s) => w.answers[s] === true);
  const bidTeam = state.bidder === null ? 0 : teamOf(state.bidder);
  switch (w.kind) {
    case 'firstNoPoints':
      return yes.length > 0
        ? cancelRound(state, { kind: 'firstNoPoints', seat: w.seats[0] as number })
        : startBidding({ ...state, window: null });
    case 'double': {
      if (yes.length === 0) return dealSecondHalf({ ...state, window: null });
      const doubled = { ...state, window: null, level: 1 as DoubleLevel };
      if (state.config.endgameDoubles && state.scores[bidTeam] === -(TARGET - 2)) {
        // At −4, losing two would cost the game anyway: the double is redoubled
        // automatically, and there is no full set.
        return dealSecondHalf({ ...doubled, level: 2 as DoubleLevel, autoDouble: true });
      }
      return openWindow(doubled, 'redouble', biddingTeamOf(state));
    }
    case 'redouble': {
      if (yes.length === 0) return dealSecondHalf({ ...state, window: null });
      const redoubled = { ...state, window: null, level: 2 as DoubleLevel };
      return state.config.doubling === 'fullSet'
        ? openWindow(redoubled, 'fullSet', opponentsOf(state))
        : dealSecondHalf(redoubled);
    }
    case 'fullSet':
      return dealSecondHalf({
        ...state,
        window: null,
        level: yes.length > 0 ? 3 : state.level,
      });
    case 'cancel': {
      if (yes.length === 0) return askSingleHand({ ...state, window: null });
      const seventhSeat = yes.find((s) => w.reasons[s]?.includes('seventhNoPointTrump'));
      const noPoints = yes.filter((s) => w.reasons[s]?.includes('noPoints'));
      return cancelRound(
        state,
        noPoints.length > 0
          ? { kind: 'noPoints', seats: noPoints }
          : { kind: 'seventhNoPointTrump', seat: seventhSeat as number },
      );
    }
    case 'singleHand': {
      if (yes.length === 0) return startPlay({ ...state, window: null }, null);
      // The player who bid highest gets it; then the first in playing order.
      const order = orderFrom(state.dealer, state.config);
      const best = (s: number) => state.bidding?.best[s] ?? -1;
      const pick = yes
        .slice()
        .sort((a, b) => best(b) - best(a) || order.indexOf(a) - order.indexOf(b))[0] as number;
      return startPlay({ ...state, window: null }, pick);
    }
    case 'seventhHidden':
      // Cancelled only if both opponents say so; otherwise the last trick is played,
      // and the bidder, left with only the trump card, must show it.
      return w.seats.every((s) => w.answers[s] === true)
        ? cancelRound(state, { kind: 'seventhHidden' })
        : { ...state, phase: 'playing', window: null, turn: state.leader };
    case 'confirm':
      // Counted unless both opponents chose to cancel.
      return w.seats.every((s) => w.answers[s] === false)
        ? cancelRound(state, { kind: 'opponentsNoTrump' })
        : scoreRound({ ...state, window: null });
  }
}

const opponentsOf = (state: TwentyNineState) =>
  range4.filter((s) => teamOf(s) !== teamOf(state.bidder as number));
const biddingTeamOf = (state: TwentyNineState) =>
  range4.filter((s) => teamOf(s) === teamOf(state.bidder as number));

function applyDecision(state: TwentyNineState, seat: number, yes: boolean): TwentyNineState {
  const w = state.window;
  if (state.phase !== 'deciding' || !w) throw new Error('Nothing to decide');
  if (!w.seats.includes(seat)) throw new Error(`Seat ${seat} is not asked`);
  if (w.answers[seat] !== null) throw new Error(`Seat ${seat} has already answered`);
  const answers = w.answers.slice();
  answers[seat] = yes;
  const next = { ...state, window: { ...w, answers } };
  // A double/redouble/full set needs only one "yes" from the team; anything else waits for all.
  const oneIsEnough = ['double', 'redouble', 'fullSet'].includes(w.kind) && yes;
  if (oneIsEnough || w.seats.every((s) => answers[s] !== null)) return closeWindow(next);
  return next;
}

/* ---------------- Bidding ---------------- */

function startBidding(state: TwentyNineState): TwentyNineState {
  const first = nextSeat(state.dealer, state.config);
  return {
    ...state,
    phase: 'bidding',
    window: null,
    turn: first,
    bidding: {
      turn: first,
      high: null,
      leader: null,
      priority: null,
      challenger: null,
      spoken: range4.map(() => false),
      out: range4.map(() => false),
      passesInRow: 0,
      history: [],
      best: range4.map(() => null),
    },
  };
}

/** The bids `seat` may make now (empty if it isn't their turn). */
export function bidOptions(
  state: TwentyNineState,
  seat: number,
): {
  bids: number[];
  ditto: boolean;
  pass: boolean;
} {
  const b = state.bidding;
  const none = { bids: [], ditto: false, pass: false };
  if (state.phase !== 'bidding' || !b || b.turn !== seat) return none;
  const max = maxBid(state.config);
  const from = b.high === null ? state.config.minBid : b.high + 1;
  const bids = Array.from({ length: Math.max(0, max - from + 1) }, (_, i) => from + i);
  if (state.config.bidding === 'auction') {
    // Everyone passed to the dealer: the dealer must bid the minimum.
    const forced = b.high === null && b.passesInRow === PLAYERS - 1;
    return forced
      ? { bids: [state.config.minBid], ditto: false, pass: false }
      : { bids, ditto: false, pass: true };
  }
  const ditto = b.priority === seat && b.leader !== seat && b.high !== null;
  return { bids, ditto, pass: true };
}

function finishBidding(state: TwentyNineState, b: Bidding): TwentyNineState {
  const bidder = b.leader as number;
  return {
    ...state,
    bidding: b,
    phase: 'trump',
    bidder,
    bid: b.high,
    turn: bidder,
  };
}

/** Duel bidding: who challenges next after `loser` drops out. */
function nextChallenger(state: TwentyNineState, b: Bidding, loser: number | null): number | null {
  const order = orderFrom(state.dealer, state.config);
  const unspoken = order.filter((s) => !b.spoken[s] && s !== b.leader);
  if (unspoken.length === 0) return null;
  if (loser !== null) {
    const partner = partnerOf(loser);
    if (unspoken.includes(partner)) return partner;
  }
  return unspoken[0] as number;
}

function applyBid(state: TwentyNineState, seat: number, action: TwentyNineAction): TwentyNineState {
  const b = state.bidding;
  if (state.phase !== 'bidding' || !b) throw new Error('Not the bidding phase');
  if (b.turn !== seat) throw new Error(`Not seat ${seat}'s turn to bid`);
  const options = bidOptions(state, seat);
  const best = b.best.slice();
  const spoken = b.spoken.slice();
  const out = b.out.slice();
  spoken[seat] = true;

  if (action.type === 'bid' && !options.bids.includes(action.value)) {
    throw new Error(`Seat ${seat} may not bid ${action.value}`);
  }
  if (action.type === 'ditto' && !options.ditto) throw new Error('Ditto is not allowed now');
  if (action.type === 'pass' && !options.pass) throw new Error('You must bid');

  const entry: BidEntry =
    action.type === 'pass'
      ? { seat, kind: 'pass' }
      : action.type === 'ditto'
        ? { seat, kind: 'ditto', value: b.high as number }
        : { seat, kind: 'bid', value: (action as { value: number }).value };
  const history = [...b.history, entry];
  if (entry.kind !== 'pass') best[seat] = Math.max(best[seat] ?? 0, entry.value);

  if (state.config.bidding === 'auction') {
    const order = orderFrom(state.dealer, state.config);
    const nextTurn = order[(order.indexOf(seat) + 1) % PLAYERS] as number;
    if (entry.kind === 'pass') {
      const passesInRow = b.passesInRow + 1;
      const done = b.leader !== null && passesInRow >= PLAYERS - 1;
      const nb = { ...b, history, spoken, best, passesInRow, turn: nextTurn };
      return done ? finishBidding(state, nb) : { ...state, bidding: nb, turn: nextTurn };
    }
    const nb = {
      ...b,
      history,
      spoken,
      best,
      high: entry.value,
      leader: seat,
      passesInRow: 0,
      turn: nextTurn,
    };
    // Nobody can go higher than the maximum: bidding ends.
    if (entry.value >= maxBid(state.config)) return finishBidding(state, nb);
    return { ...state, bidding: nb, turn: nextTurn };
  }

  // Duel bidding.
  let nb: Bidding = { ...b, history, spoken, out, best };
  if (b.leader === null) {
    // Opening: players in order until someone bids; if the first three pass, the deal is off.
    if (entry.kind === 'pass') {
      out[seat] = true;
      const order = orderFrom(state.dealer, state.config);
      const opener = order[order.indexOf(seat) + 1] as number;
      if (order.indexOf(seat) >= PLAYERS - 2) return cancelRound(state, { kind: 'allPass' });
      nb = { ...nb, turn: opener };
      return { ...state, bidding: nb, turn: opener };
    }
    nb = { ...nb, high: entry.value, leader: seat, priority: seat };
    const challenger = nextChallenger(state, nb, lastPasser(nb));
    if (challenger === null) return finishBidding(state, nb);
    nb = { ...nb, challenger, turn: challenger };
    return { ...state, bidding: nb, turn: challenger };
  }

  const priority = b.priority as number;
  const challenger = b.challenger as number;
  if (entry.kind === 'pass') {
    out[seat] = true;
    // The other player in the contest now holds the bid.
    const holder = seat === priority ? challenger : priority;
    nb = { ...nb, leader: holder, priority: holder, challenger: null };
    const next = nextChallenger(state, nb, seat);
    if (next === null) return finishBidding(state, nb);
    nb = { ...nb, challenger: next, turn: next };
    return { ...state, bidding: nb, turn: next };
  }
  // A bid or ditto: the other player in the contest answers.
  const other = seat === priority ? challenger : priority;
  nb = { ...nb, high: entry.value, leader: seat, turn: other };
  return { ...state, bidding: nb, turn: other };
}

function lastPasser(b: Bidding): number | null {
  for (let i = b.history.length - 1; i >= 0; i--) {
    const e = b.history[i] as BidEntry;
    if (e.kind === 'pass') return e.seat;
  }
  return null;
}

/* ---------------- Trump ---------------- */

function applyTrump(
  state: TwentyNineState,
  seat: number,
  action: TwentyNineAction,
): TwentyNineState {
  if (state.phase !== 'trump' || state.bidder !== seat) throw new Error('Not your trump to choose');
  let next: TwentyNineState;
  if (action.type === 'seventh') {
    if (!state.config.seventhCard) throw new Error('The seventh card is not allowed');
    next = { ...state, seventh: true, turn: null };
  } else if (action.type === 'trump') {
    if (!['S', 'H', 'D', 'C'].includes(action.suit)) throw new Error('Choose a suit');
    next = { ...state, trump: action.suit, turn: null };
  } else if (action.type === 'joker' || action.type === 'reverse') {
    if (!state.config[action.type]) throw new Error(`${action.type} is not allowed`);
    next = { ...state, mode: action.type, turn: null };
  } else {
    throw new Error('Choose a trump');
  }
  return startDoubling(next);
}

function startDoubling(state: TwentyNineState): TwentyNineState {
  const bidTeam = teamOf(state.bidder as number);
  if (state.config.endgameDoubles && state.scores[bidTeam] >= TARGET - 1) {
    // One point from winning: the round is doubled automatically, nothing to ask.
    return dealSecondHalf({ ...state, level: 1, autoDouble: true });
  }
  if (state.config.endgameDoubles && state.scores[bidTeam] <= -(TARGET - 1)) {
    // At −5 any loss ends the game: nobody needs to double, so nothing is asked.
    return dealSecondHalf(state);
  }
  if (state.config.doubling === 'off') return dealSecondHalf(state);
  return openWindow(state, 'double', opponentsOf(state));
}

/* ---------------- Play ---------------- */

/** The bidder has chosen a trump suit, no trump or reverse. */
const trumpChosen = (state: TwentyNineState) => state.trump !== null || state.mode !== 'suit';

/** A reverse game that has been shown: a seven is highest, a jack lowest. */
export const isReversed = (state: { mode: TrumpMode; trumpShown: boolean }) =>
  state.mode === 'reverse' && state.trumpShown;

/** Whether `seat` may ask for (or, as the bidder, show) the trump now. */
export function canAsk(state: TwentyNineState, seat: number): boolean {
  if (state.phase !== 'playing' || state.turn !== seat || state.trumpShown) return false;
  if (state.singleHand !== null || !trumpChosen(state)) return false;
  const hand = state.hands[seat] ?? [];
  if (seat === state.bidder && hand.length === 0) return true; // Only the trump card left.
  return state.trick.length > 0 && !canFollow(hand, state.trick);
}

/** A player who can't follow suit must ask first ("must" rule, or the bidder with only the trump card left). */
function mustAsk(state: TwentyNineState, seat: number): boolean {
  if (!canAsk(state, seat)) return false;
  if ((state.hands[seat] ?? []).length === 0) return true;
  return state.config.askTrump === 'must';
}

export function legalCards(state: TwentyNineState, seat: number): CardId[] {
  if (state.phase !== 'playing' || state.turn !== seat) return [];
  if (mustAsk(state, seat)) return [];
  return legalPlays(state.hands[seat] ?? [], state.trick, {
    trumpShown: state.trumpShown ? state.trump : null,
    mustTrump: state.askedBy === seat,
  });
}

function revealTrump(state: TwentyNineState, seat: number): TwentyNineState {
  if (!canAsk(state, seat))
    throw new Error('You can only ask for trump when you cannot follow suit');
  const hands = state.hands.slice();
  if (state.bidder !== null && state.trumpCard) {
    hands[state.bidder] = [...(hands[state.bidder] as CardId[]), state.trumpCard];
  }
  return {
    ...state,
    hands,
    trumpShown: true,
    shownAtTrick: state.tricks.length,
    askedBy: seat,
  };
}

/** Whether `seat` can claim the marriage (K and Q of trump) now. */
export function canClaimMarriage(state: TwentyNineState, seat: number): boolean {
  const c = state.config;
  if (c.marriage === 'off' || state.phase !== 'playing') return false;
  if (!state.trumpShown || state.trump === null || state.marriage !== null) return false;
  if (state.singleHand !== null) return false;
  const king = `K${state.trump}` as CardId;
  const queen = `Q${state.trump}` as CardId;
  const hand = state.hands[seat] ?? [];
  const inTrick = (card: CardId) => state.trick.some((p) => p.seat === seat && p.card === card);
  // Both in hand, or one being played on this (unfinished) trick with the other still in hand.
  const held =
    (hand.includes(king) || inTrick(king)) &&
    (hand.includes(queen) || inTrick(queen)) &&
    !(inTrick(king) && inTrick(queen));
  if (!held) return false;
  if (c.marriage === 'international') {
    // Only right after your side has won a trick since trump was shown.
    const last = state.tricks.at(-1);
    return (
      !!last &&
      state.shownAtTrick !== null &&
      state.tricks.length > state.shownAtTrick &&
      teamOf(last.winner) === teamOf(seat)
    );
  }
  return true;
}

function applyPlay(state: TwentyNineState, seat: number, card: CardId): TwentyNineState {
  if (state.phase !== 'playing' || state.turn !== seat) throw new Error(`Not seat ${seat}'s turn`);
  if (!legalCards(state, seat).includes(card))
    throw new Error(`Seat ${seat} may not play ${card} now`);
  const hands = state.hands.slice();
  hands[seat] = (hands[seat] as CardId[]).filter((c) => c !== card);
  const counts = state.trumpShown && state.trump !== null && suitOf(card) === state.trump;
  const trick = [...state.trick, { seat, card, trump: counts }];
  const played = [...state.played, card];
  const inPlay = state.singleHand === null ? 4 : 3;
  const skip = state.singleHand === null ? null : partnerOf(state.singleHand);
  if (trick.length < inPlay) {
    let turn = nextSeat(seat, state.config);
    if (turn === skip) turn = nextSeat(turn, state.config);
    return {
      ...state,
      hands,
      trick,
      played,
      turn,
      askedBy: state.askedBy === seat ? null : state.askedBy,
    };
  }

  const winner = (trickWinner(trick, isReversed(state)) as Play).seat;
  const done = { plays: trick, winner };
  const tricks = [...state.tricks, done];
  const base = {
    ...state,
    hands,
    trick: [],
    played,
    tricks,
    lastTrick: done,
    askedBy: null,
  };
  const singleLost = state.singleHand !== null && winner !== state.singleHand;
  if (tricks.length < CARDS_EACH && !singleLost) {
    const next = { ...base, leader: winner, turn: winner };
    if (
      tricks.length === CARDS_EACH - 1 &&
      state.seventh &&
      !state.trumpShown &&
      state.singleHand === null &&
      state.config.cancelChoices
    ) {
      // Seven tricks and the seventh card is still hidden: the opponents may cancel.
      return openWindow(next, 'seventhHidden', opponentsOf(state));
    }
    return next;
  }
  return endOfPlay({ ...base, turn: null });
}

function endOfPlay(state: TwentyNineState): TwentyNineState {
  if (state.singleHand !== null) return scoreRound(state);
  if (!state.trumpShown) return cancelRound(state, { kind: 'trumpNeverShown' });
  if (state.config.cancelChoices && state.trump !== null) {
    const opponents = opponentsOf(state);
    const trump = state.trump;
    const realTrumps = opponents.flatMap((s) =>
      (state.dealt[s] as CardId[]).filter(
        (c) => suitOf(c) === trump && c.charAt(0) !== '7' && c.charAt(0) !== '8',
      ),
    );
    if (realTrumps.length === 0) return openWindow(state, 'confirm', opponents);
  }
  return scoreRound(state);
}

function scoreRound(state: TwentyNineState): TwentyNineState {
  const bidder = state.bidder as number;
  const team = teamOf(bidder);
  const points: [number, number] = [0, 0];
  const tricks: [number, number] = [0, 0];
  state.tricks.forEach((t, i) => {
    const side = teamOf(t.winner);
    points[side] += t.plays.reduce((s, p) => s + cardPoints(p.card), 0);
    tricks[side] += 1;
    if (state.config.lastTrickPoint && i === CARDS_EACH - 1) points[side] += 1;
  });
  const delta: [number, number] = [0, 0];
  let made: boolean;
  let target: number | null = null;
  let allTricks = false;
  let singleHand: RoundResult['singleHand'] = null;
  if (state.singleHand !== null) {
    const won =
      state.tricks.length === CARDS_EACH &&
      state.tricks.every((t) => t.winner === state.singleHand);
    singleHand = { seat: state.singleHand, won };
    made = won;
    delta[teamOf(state.singleHand)] = won ? 3 : -3;
  } else {
    target =
      state.marriage === null
        ? (state.bid as number)
        : marriageTarget(state.bid as number, teamOf(state.marriage) === team, state.config);
    made = points[team] >= target;
    allTricks = tricks[team] === CARDS_EACH;
    const stake = STAKES[state.level];
    delta[team] = made ? stake + (allTricks && state.config.allTricksBonus ? 1 : 0) : -stake;
  }
  const scores: [number, number] = [state.scores[0] + delta[0], state.scores[1] + delta[1]];
  const result: RoundResult = {
    round: state.round,
    dealer: state.dealer,
    cancelled: null,
    bidder,
    bid: state.bid,
    target,
    marriage: state.marriage,
    trump: state.singleHand === null ? state.trump : null,
    mode: state.singleHand === null ? state.mode : 'suit',
    seventh: state.seventh,
    level: state.level,
    autoDouble: state.autoDouble,
    singleHand,
    points,
    tricks,
    made,
    allTricks,
    delta,
    scores,
  };
  const winner: 0 | 1 | null =
    scores[0] >= TARGET || scores[1] <= -TARGET
      ? 0
      : scores[1] >= TARGET || scores[0] <= -TARGET
        ? 1
        : null;
  return {
    ...state,
    phase: winner === null ? 'roundOver' : 'gameOver',
    window: null,
    turn: null,
    results: [...state.results, result],
    scores,
    winner,
  };
}

/* ---------------- Actions ---------------- */

/** Seats that must act now: one player, or several at once in a decision window. */
export function waitingSeats(state: TwentyNineState): number[] {
  if (state.phase === 'deciding' && state.window) {
    return state.window.seats.filter((s) => state.window?.answers[s] === null);
  }
  if (
    (state.phase === 'bidding' || state.phase === 'trump' || state.phase === 'playing') &&
    state.turn !== null
  ) {
    return [state.turn];
  }
  return [];
}

export function applyAction(
  state: TwentyNineState,
  seat: number,
  action: TwentyNineAction,
): TwentyNineState {
  switch (action.type) {
    case 'bid':
    case 'ditto':
    case 'pass':
      return applyBid(state, seat, action);
    case 'trump':
    case 'seventh':
    case 'joker':
    case 'reverse':
      return applyTrump(state, seat, action);
    case 'decide':
      return applyDecision(state, seat, action.yes);
    case 'ask':
      return revealTrump(state, seat);
    case 'play':
      return applyPlay(state, seat, action.card);
    case 'marriage':
      if (!canClaimMarriage(state, seat)) throw new Error('No marriage to claim');
      return { ...state, marriage: seat };
    case 'continue':
      if (state.phase !== 'roundOver') throw new Error('The round is not over');
      return dealRound({
        config: state.config,
        seed: state.seed,
        round: state.round + 1,
        dealer: nextSeat(state.dealer, state.config),
        results: state.results,
        scores: state.scores,
      });
  }
}

/* ---------------- Player view ---------------- */

export interface TwentyNineView {
  config: TwentyNineConfig;
  seat: number;
  round: number;
  dealer: number;
  phase: Phase;
  part: 1 | 2;
  hand: CardId[];
  handCounts: number[];
  /** Cards you were dealt in the second half (for the deal animation). */
  secondHalf: CardId[];
  window: {
    kind: WindowKind;
    seats: number[];
    answered: boolean[];
    /** Your reasons, if you're asked to cancel. */
    myReasons: CancelReason[];
  } | null;
  bidding: {
    turn: number;
    high: number | null;
    leader: number | null;
    priority: number | null;
    challenger: number | null;
    history: BidEntry[];
    out: boolean[];
  } | null;
  bidOptions: { bids: number[]; ditto: boolean; pass: boolean };
  bidder: number | null;
  bid: number | null;
  /** The target after a marriage (null until there's a bid). */
  target: number | null;
  seventh: boolean;
  /** The trump card set aside: only the bidder sees which card it is. */
  trumpCard: CardId | null;
  /** Whether the seventh card is set aside face down beside the bidder. */
  trumpCardDown: boolean;
  /** Seventh card games, once trump is shown: the card that was set aside (everyone sees it). */
  shownCard: CardId | null;
  /** The trump suit: known to everyone once shown, and always to the bidder. */
  trump: Suit | null;
  /** Suit, no trump (Joker) or reverse: known like the trump (null while you can't know). */
  mode: TrumpMode | null;
  /** A reverse game has been shown: a seven is highest. */
  reversed: boolean;
  trumpShown: boolean;
  level: DoubleLevel;
  autoDouble: boolean;
  singleHand: number | null;
  marriage: number | null;
  turn: number | null;
  leader: number;
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  tricks: { plays: Play[]; winner: number }[];
  tricksWon: [number, number];
  /** Card points taken so far (null while hidden). */
  points: [number, number] | null;
  played: CardId[];
  legal: CardId[];
  canAsk: boolean;
  /** You can't follow suit and must ask (or show) before playing. */
  mustAsk: boolean;
  canMarriage: boolean;
  results: RoundResult[];
  scores: [number, number];
  winner: 0 | 1 | null;
}

export function getPlayerView(state: TwentyNineState, seat: number): TwentyNineView {
  const seated = seat >= 0 && seat < PLAYERS;
  const isBidder = seated && seat === state.bidder;
  const w = state.window;
  const tricksWon: [number, number] = [0, 0];
  const points: [number, number] = [0, 0];
  state.tricks.forEach((t, i) => {
    tricksWon[teamOf(t.winner)] += 1;
    points[teamOf(t.winner)] += t.plays.reduce((s, p) => s + cardPoints(p.card), 0);
    if (state.config.lastTrickPoint && i === CARDS_EACH - 1) points[teamOf(t.winner)] += 1;
  });
  const target =
    state.bid === null
      ? null
      : state.marriage === null
        ? state.bid
        : marriageTarget(
            state.bid,
            teamOf(state.marriage) === teamOf(state.bidder as number),
            state.config,
          );
  return {
    config: state.config,
    seat,
    round: state.round,
    dealer: state.dealer,
    phase: state.phase,
    part: state.part,
    hand: seated ? (state.hands[seat] ?? []) : [],
    handCounts: state.hands.map((h) => h.length),
    secondHalf: seated && state.part === 2 ? (state.dealt[seat] ?? []).slice(4) : [],
    window: w
      ? {
          kind: w.kind,
          seats: w.seats,
          answered: w.answers.map((a) => a !== null),
          myReasons: seated ? (w.reasons[seat] ?? []) : [],
        }
      : null,
    bidding: state.bidding
      ? {
          turn: state.bidding.turn,
          high: state.bidding.high,
          leader: state.bidding.leader,
          priority: state.bidding.priority,
          challenger: state.bidding.challenger,
          history: state.bidding.history,
          out: state.bidding.out,
        }
      : null,
    bidOptions: seated ? bidOptions(state, seat) : { bids: [], ditto: false, pass: false },
    bidder: state.bidder,
    bid: state.bid,
    target,
    seventh: state.seventh,
    trumpCard: isBidder && !state.trumpShown ? state.trumpCard : null,
    trumpCardDown: state.trumpCard !== null && !state.trumpShown && state.singleHand === null,
    shownCard: state.seventh && state.trumpShown ? state.trumpCard : null,
    trump: state.trumpShown || isBidder ? state.trump : null,
    mode: state.trumpShown || isBidder ? state.mode : null,
    reversed: isReversed(state),
    trumpShown: state.trumpShown,
    level: state.level,
    autoDouble: state.autoDouble,
    singleHand: state.singleHand,
    marriage: state.marriage,
    turn: state.turn,
    leader: state.leader,
    trick: state.trick,
    lastTrick: state.lastTrick,
    tricks: state.tricks,
    tricksWon,
    points: state.config.hiddenPoints ? null : points,
    played: state.played,
    legal: seated ? legalCards(state, seat) : [],
    canAsk: seated && canAsk(state, seat),
    mustAsk: seated && mustAsk(state, seat),
    canMarriage: seated && canClaimMarriage(state, seat),
    results: state.results,
    scores: state.scores,
    winner: state.winner,
  };
}

export const twentyNine = defineGame<
  TwentyNineState,
  TwentyNineAction,
  TwentyNineConfig,
  TwentyNineView
>({
  meta: {
    id: 'twenty-nine',
    name: 'Twenty-Nine',
    minPlayers: 4,
    maxPlayers: 4,
    tagline: 'Bid, hide your trump, and win the jacks and nines.',
  },
  defaultConfig: DEFAULT_TWENTY_NINE_CONFIG,
  setup: ({ config, seed }) => setupTwentyNine({ config, seed }),
  currentSeat: (state) => state.turn,
  legalActions: () => [],
  applyAction,
  getPlayerView,
  isGameOver: (state) => state.phase === 'gameOver',
  scores: (state) => [state.scores[0], state.scores[1], state.scores[0], state.scores[1]],
});
