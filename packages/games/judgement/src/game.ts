/**
 * Judgement: the full game as a pure state machine.
 *
 * Seats 0..n-1 in playing order (the next seat sits on your right at the table).
 * Each round: deal (one card fewer than last round), set trump, everyone bids in turn
 * from the player after the dealer (the dealer last), then the player after the dealer
 * leads the first trick. Only exact bids score. The highest total after the last round wins.
 */
import {
  createRng,
  defineGame,
  shuffle,
  type CardId,
  type Seat,
  type Suit,
} from '@ace/engine-core';
import {
  DECK,
  DEFAULT_JUDGEMENT_CONFIG,
  TRUMP_ROTATION,
  handSizes,
  validateJudgementConfig,
  type JudgementConfig,
} from './config';
import {
  hookedBid,
  leaders,
  legalPlays,
  roundScore,
  suitOf,
  trickWinner,
  type PlayedCard,
} from './rules';

export type JudgementPhase = 'bidding' | 'playing' | 'roundOver' | 'gameOver';

export type JudgementAction =
  { type: 'bid'; value: number } | { type: 'play'; card: CardId } | { type: 'continue' };

export interface JudgementRoundResult {
  round: number;
  dealer: Seat;
  /** Cards each this round. */
  cards: number;
  trump: Suit | null;
  bids: number[];
  won: number[];
  /** Points added this round. */
  points: number[];
  /** Totals after this round. */
  scores: number[];
}

export interface JudgementState {
  config: JudgementConfig;
  seed: string;
  /** Round number, from 1. */
  round: number;
  dealer: Seat;
  phase: JudgementPhase;
  /** Cards each this round. */
  cards: number;
  /** Null: no trump this round (a turned-up rule with every card dealt). */
  trump: Suit | null;
  /** The card turned up to set trump ('turnUp' rule). */
  turnedCard: CardId | null;
  hands: CardId[][];
  bids: (number | null)[];
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  tricks: { plays: PlayedCard[]; winner: Seat }[];
  /** Tricks each player has taken this round. */
  won: number[];
  played: CardId[];
  results: JudgementRoundResult[];
  scores: number[];
  /** Everyone with the top score once the game is over (several if they tie). */
  winners: Seat[];
}

export interface JudgementView {
  config: JudgementConfig;
  seat: Seat;
  round: number;
  /** How many rounds the game has, and the cards each round. */
  totalRounds: number;
  sizes: number[];
  dealer: Seat;
  phase: JudgementPhase;
  cards: number;
  trump: Suit | null;
  turnedCard: CardId | null;
  hand: CardId[];
  handCounts: number[];
  bids: (number | null)[];
  /** The bids you may make now (empty unless it's your turn to bid). */
  bidOptions: number[];
  /** The bid the dealer may not make (dealer's restriction), once it is known. */
  hooked: number | null;
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  tricks: { plays: PlayedCard[]; winner: Seat }[];
  won: number[];
  played: CardId[];
  legal: CardId[];
  results: JudgementRoundResult[];
  scores: number[];
  winners: Seat[];
}

const next = (seat: Seat, players: number): Seat => (seat + 1) % players;

type Carry = Pick<JudgementState, 'config' | 'seed' | 'round' | 'dealer' | 'results' | 'scores'>;

function dealRound(base: Carry): JudgementState {
  const { config } = base;
  const n = config.players;
  const cards = handSizes(config)[base.round - 1] as number;
  const rng = createRng(`${base.seed}/round-${base.round}`);
  const deck = shuffle(DECK, rng);
  // One card at a time, starting with the player after the dealer.
  const hands: CardId[][] = Array.from({ length: n }, () => []);
  const first = next(base.dealer, n);
  for (let i = 0; i < cards * n; i++) {
    (hands[(first + i) % n] as CardId[]).push(deck[i] as CardId);
  }
  let trump: Suit | null;
  let turnedCard: CardId | null = null;
  if (config.trump === 'rotate') {
    trump = TRUMP_ROTATION[(base.round - 1) % TRUMP_ROTATION.length] as Suit;
  } else {
    // The next card is turned up; with every card dealt there is none, so no trump.
    turnedCard = (deck[cards * n] as CardId | undefined) ?? null;
    trump = turnedCard ? suitOf(turnedCard) : null;
  }
  return {
    ...base,
    phase: 'bidding',
    cards,
    trump,
    turnedCard,
    hands,
    bids: Array.from({ length: n }, () => null),
    turn: first,
    leader: first,
    trick: [],
    lastTrick: null,
    tricks: [],
    won: Array.from({ length: n }, () => 0),
    played: [],
    winners: [],
  };
}

export function setupJudgement(input: {
  config?: JudgementConfig;
  seed: string;
  /** Who deals first. Defaults to the last seat, so seat 0 bids and leads first. */
  firstDealer?: Seat;
}): JudgementState {
  const config = input.config ?? DEFAULT_JUDGEMENT_CONFIG;
  validateJudgementConfig(config);
  return dealRound({
    config,
    seed: input.seed,
    round: 1,
    dealer: input.firstDealer ?? config.players - 1,
    results: [],
    scores: Array.from({ length: config.players }, () => 0),
  });
}

/** The bids `seat` may make now. The dealer bids last and may be restricted. */
export function bidOptions(state: JudgementState, seat: Seat): number[] {
  if (state.phase !== 'bidding' || state.turn !== seat) return [];
  const all = Array.from({ length: state.cards + 1 }, (_, i) => i);
  if (!state.config.hook || seat !== state.dealer) return all;
  const others = state.bids.filter((b, s): b is number => s !== seat && b !== null);
  const hooked = hookedBid(others, state.cards);
  return all.filter((b) => b !== hooked);
}

/** The dealer's forbidden bid, once everyone else has bid (null if none or no restriction). */
export function currentHook(state: JudgementState): number | null {
  if (!state.config.hook || state.phase !== 'bidding') return null;
  const others = state.bids.filter((_, s) => s !== state.dealer);
  if (others.some((b) => b === null)) return null;
  return hookedBid(others as number[], state.cards);
}

export function waitingSeats(state: JudgementState): Seat[] {
  return (state.phase === 'bidding' || state.phase === 'playing') && state.turn !== null
    ? [state.turn]
    : [];
}

export function legalActions(state: JudgementState, seat: Seat): JudgementAction[] {
  switch (state.phase) {
    case 'bidding':
      return bidOptions(state, seat).map((value) => ({ type: 'bid', value }));
    case 'playing':
      return state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick).map((card) => ({ type: 'play', card }))
        : [];
    case 'roundOver':
      return [{ type: 'continue' }];
    case 'gameOver':
      return [];
  }
}

function applyBid(state: JudgementState, seat: Seat, value: number): JudgementState {
  if (state.phase !== 'bidding') throw new Error('Not the bidding phase');
  if (state.turn !== seat) throw new Error(`Not seat ${seat}'s turn to bid`);
  if (!bidOptions(state, seat).includes(value))
    throw new Error(`Seat ${seat} may not bid ${value}`);
  const bids = state.bids.slice();
  bids[seat] = value;
  const n = state.config.players;
  if (seat === state.dealer) {
    const leader = next(state.dealer, n);
    return { ...state, bids, phase: 'playing', leader, turn: leader };
  }
  return { ...state, bids, turn: next(seat, n) };
}

function applyPlay(state: JudgementState, seat: Seat, card: CardId): JudgementState {
  if (state.phase !== 'playing') throw new Error('Not the playing phase');
  if (state.turn !== seat) throw new Error(`Not seat ${seat}'s turn to play`);
  const hand = state.hands[seat] ?? [];
  if (!legalPlays(hand, state.trick).includes(card)) {
    throw new Error(`Seat ${seat} may not play ${card} now`);
  }
  const n = state.config.players;
  const hands = state.hands.slice();
  hands[seat] = hand.filter((c) => c !== card);
  const trick = [...state.trick, { seat, card }];
  const played = [...state.played, card];
  if (trick.length < n) return { ...state, hands, trick, played, turn: next(seat, n) };

  const winner = (trickWinner(trick, state.trump) as PlayedCard).seat;
  const won = state.won.slice();
  won[winner] = (won[winner] ?? 0) + 1;
  const done = { plays: trick, winner };
  const base = {
    ...state,
    hands,
    played,
    won,
    trick: [],
    lastTrick: done,
    tricks: [...state.tricks, done],
  };
  if ((hands[winner] ?? []).length > 0) return { ...base, leader: winner, turn: winner };

  // Round over: only exact bids score.
  const bids = state.bids as number[];
  const points = bids.map((bid, s) => roundScore(bid, won[s] ?? 0, state.config.scoring));
  const scores = state.scores.map((total, s) => total + (points[s] ?? 0));
  const result: JudgementRoundResult = {
    round: state.round,
    dealer: state.dealer,
    cards: state.cards,
    trump: state.trump,
    bids,
    won,
    points,
    scores,
  };
  const last = state.round >= handSizes(state.config).length;
  return {
    ...base,
    turn: null,
    results: [...state.results, result],
    scores,
    phase: last ? 'gameOver' : 'roundOver',
    winners: last ? leaders(scores) : [],
  };
}

export function applyAction(
  state: JudgementState,
  seat: Seat,
  action: JudgementAction,
): JudgementState {
  switch (action.type) {
    case 'bid':
      return applyBid(state, seat, action.value);
    case 'play':
      return applyPlay(state, seat, action.card);
    case 'continue':
      if (state.phase !== 'roundOver') throw new Error('The round is not over');
      return dealRound({
        config: state.config,
        seed: state.seed,
        round: state.round + 1,
        dealer: next(state.dealer, state.config.players),
        results: state.results,
        scores: state.scores,
      });
  }
}

export function getPlayerView(state: JudgementState, seat: Seat): JudgementView {
  const n = state.config.players;
  const seated = seat >= 0 && seat < n;
  const sizes = handSizes(state.config);
  return {
    config: state.config,
    seat,
    round: state.round,
    totalRounds: sizes.length,
    sizes,
    dealer: state.dealer,
    phase: state.phase,
    cards: state.cards,
    trump: state.trump,
    turnedCard: state.turnedCard,
    hand: seated ? (state.hands[seat] ?? []) : [],
    handCounts: state.hands.map((h) => h.length),
    bids: state.bids,
    bidOptions: seated ? bidOptions(state, seat) : [],
    hooked: currentHook(state),
    turn: state.turn,
    leader: state.leader,
    trick: state.trick,
    lastTrick: state.lastTrick,
    tricks: state.tricks,
    won: state.won,
    played: state.played,
    legal:
      seated && state.phase === 'playing' && state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick)
        : [],
    results: state.results,
    scores: state.scores,
    winners: state.winners,
  };
}

export const judgement = defineGame<
  JudgementState,
  JudgementAction,
  JudgementConfig,
  JudgementView
>({
  meta: {
    id: 'judgement',
    name: 'Judgement',
    minPlayers: 3,
    maxPlayers: 7,
    tagline: 'Bid exactly how many tricks you will take. Only exact bids score.',
  },
  defaultConfig: DEFAULT_JUDGEMENT_CONFIG,
  setup: ({ config, seed }) => setupJudgement({ config, seed }),
  currentSeat: (state) => state.turn,
  legalActions,
  applyAction,
  getPlayerView,
  isGameOver: (state) => state.phase === 'gameOver',
  scores: (state) => state.scores,
});
