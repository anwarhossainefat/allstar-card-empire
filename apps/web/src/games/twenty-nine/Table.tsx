import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SUIT_SYMBOL, parseCard, type CardId, type Rank, type Suit } from '@ace/engine-core';
import {
  teamOf,
  type BidEntry,
  type CancelCause,
  type RoundResult,
  type TwentyNineAction,
  type TwentyNineView,
  type WindowKind,
} from '@ace/twenty-nine';
import { PlayingCard } from '../../cards/PlayingCard';
import { Modal } from '../../ui/Modal';
import { Crown } from '../../ui/Crown';
import { sound } from '../../ui/sound';
import {
  TrickTable,
  type PlayCue,
  type SeatNote,
  type TableStage,
  type TrickTableModel,
} from '../shared/TrickTable';
import { SixTracker } from './SixTracker';
import { CountShow } from './CountShow';
import { SUIT_NAMES } from './rulesText';
import '../spades/spades.css';
import './twentynine.css';

/** What the 29 table needs, whether the game runs here (vs computer) or online. */
export interface TwentyNineController {
  view: TwentyNineView;
  names: string[];
  avatars: string[];
  me: number | null;
  holding: boolean;
  seatNotes?: SeatNote[];
  send: (action: TwentyNineAction) => void;
  setPaused?: (paused: boolean) => void;
  turnDeadline?: number | null;
  reactions?: {
    items: { id: number; seat: number; emoji: string }[];
    choices: readonly string[];
    send: (emoji: number) => void;
  };
  editProfile?: () => void;
}

interface Props {
  controller: TwentyNineController;
  gameOverActions: ReactNode;
  onLeave: () => void;
  leaveWarning: string;
  banner?: ReactNode;
}

const STAGE: Record<TwentyNineView['phase'], TableStage> = {
  deciding: 'pass',
  bidding: 'bid',
  trump: 'bid',
  playing: 'play',
  roundOver: 'roundOver',
  gameOver: 'gameOver',
};

const num = (n: number) => n.toString().replace('-', '−');
const signed = (n: number) => (n > 0 ? `+${n}` : num(n));
const teamSeats = (team: number) => [team, team + 2];
const LEVEL_NAMES = ['', 'Double', 'Redouble', 'Full set'] as const;
/** 29's card order, lowest first: 7 8 Q K 10 A 9 J. */
const RANK_ORDER_29: readonly Rank[] = ['7', '8', 'Q', 'K', 'T', 'A', '9', 'J'];
/** Reverse games once shown: J lowest, 7 highest. */
const RANK_ORDER_REVERSED: readonly Rank[] = RANK_ORDER_29.slice().reverse();

function teamName(team: number, me: number | null): string {
  if (me === null) return `Team ${team + 1}`;
  return teamOf(me) === team ? 'Your team' : 'Opponents';
}

/** "Rafi and Tanvir". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function lastBid(history: readonly BidEntry[], seat: number): BidEntry | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const e = history[i] as BidEntry;
    if (e.seat === seat) return e;
  }
  return null;
}

const bidText = (e: BidEntry) =>
  e.kind === 'pass' ? 'Pass' : e.kind === 'ditto' ? `Ditto ${e.value}` : `Bid ${e.value}`;

/** A trump that cut a trick (a counted trump on another suit's trick). */
function cutCue(view: TwentyNineView): PlayCue | null {
  const plays = view.trick.length > 0 ? view.trick : (view.lastTrick?.plays ?? []);
  const latest = plays.at(-1);
  const led = plays[0]?.card.charAt(1);
  return plays.length > 1 && latest?.trump && latest.card.charAt(1) !== led ? 'cut' : null;
}

/** Seats that won the round that just ended: the bidders if they made it, else the opponents. */
function roundWinnerSeats(view: TwentyNineView): number[] {
  const last = view.results.at(-1);
  if (!last || last.round !== view.round || last.cancelled) return [];
  if (last.singleHand) {
    const team = teamOf(last.singleHand.seat);
    return teamSeats(last.singleHand.won ? team : 1 - team);
  }
  const bidTeam = teamOf(last.bidder as number);
  return teamSeats(last.made ? bidTeam : 1 - bidTeam);
}

export function TwentyNineTable({
  controller,
  gameOverActions,
  onLeave,
  leaveWarning,
  banner,
}: Props) {
  const { view, names, me, send } = controller;
  const name = (seat: number | null) =>
    seat === null ? '' : seat === me ? 'You' : (names[seat] ?? '');
  const myTurn = me !== null && view.turn === me;

  // Show the trump card turning over once, when trump is first shown this round.
  const revealKey = view.trumpShown ? `${view.round}` : '';
  const [seenReveal, setSeenReveal] = useState<string>(revealKey);
  const revealing = revealKey !== '' && seenReveal !== revealKey;

  // Your seventh card is trump: show it to you for a moment above your hand.
  const seventhKey = view.seventh && view.trumpCard && view.part === 2 ? `${view.round}` : '';
  const [seenSeventh, setSeenSeventh] = useState<string>('');
  const showSeventh = seventhKey !== '' && seenSeventh !== seventhKey;

  // A soft chime, for you alone, when you can claim a marriage.
  // Load the Joker and Reverse cards ahead of time when they can turn up.
  const extrasOn = view.config.joker || view.config.reverse;
  useEffect(() => {
    if (!extrasOn) return;
    for (const mode of ['joker', 'reverse']) new Image().src = `/cards/${mode}.webp`;
  }, [extrasOn]);

  const couldMarry = useRef(false);
  useEffect(() => {
    if (view.canMarriage && !couldMarry.current) sound.marriage();
    couldMarry.current = view.canMarriage;
  }, [view.canMarriage]);

  // The bidder, unable to follow, about to throw a trump without showing it: check first.
  const [pendingTrump, setPendingTrump] = useState<CardId | null>(null);
  const play = (card: CardId) => {
    const risky =
      me !== null &&
      view.seat === view.bidder &&
      !view.trumpShown &&
      view.canAsk &&
      view.trick.length > 0 &&
      view.trump !== null &&
      card.charAt(1) === view.trump;
    if (risky) setPendingTrump(card);
    else send({ type: 'play', card });
  };

  const needToDecide =
    me !== null &&
    view.phase === 'deciding' &&
    !!view.window?.seats.includes(me) &&
    !view.window.answered[me];

  const model: TrickTableModel = {
    players: 4,
    round: view.round,
    roundLabel: `Round ${view.round}`,
    dealer: view.dealer,
    stage: STAGE[view.phase],
    turn:
      view.phase === 'deciding'
        ? needToDecide
          ? me
          : null
        : view.phase === 'bidding'
          ? (view.bidding?.turn ?? null)
          : view.phase === 'trump'
            ? view.bidder
            : view.turn,
    hand: view.hand,
    clockwise: view.config.direction === 'clockwise',
    handCounts: view.handCounts.map(
      (n, s) => n + (s === view.bidder && view.trumpCardDown ? 1 : 0),
    ),
    legal: view.legal,
    trick: view.trick,
    lastTrick: view.lastTrick,
    playedCount: view.played.length,
    dealKey: `${view.round}:${view.part}`,
    freshDeal:
      view.part === 1
        ? (view.bidding?.history.length ?? 0) === 0 && view.bidder === null
        : view.played.length === 0 && view.phase !== 'roundOver',
    partialDeal: view.part === 2 ? { perPlayer: 4, yours: view.secondHalf } : null,
    youWon: me !== null && view.winner === teamOf(me),
    status: statusText(view, names, me),
    cue: cutCue(view),
    winners: view.phase === 'gameOver' && view.winner !== null ? teamSeats(view.winner) : [],
    roundWinners: roundWinnerSeats(view),
    roundEndShow: countShow(view, names, me),
    tableCorner: <TrumpSpot view={view} />,
    seatClass: (seat) => `seat-team seat-team-${teamOf(seat)}`,
    seatStats: (seat, turnNow) => seatStats(view, seat, turnNow),
    seatFlag: (seat) => seatFlag(view, seat),
    bidPanel: revealing ? (
      <TrumpReveal view={view} onDone={() => setSeenReveal(revealKey)} />
    ) : (
      <CenterPanel view={view} names={names} me={me} send={send} />
    ),
    rankOrder: view.reversed ? RANK_ORDER_REVERSED : RANK_ORDER_29,
    handOverlay: showSeventh ? (
      <SeventhCard card={view.trumpCard as CardId} onDone={() => setSeenSeventh(seventhKey)} />
    ) : null,
    handActions:
      me !== null && view.phase === 'playing' ? (
        <>
          {view.canMarriage ? (
            <button
              type="button"
              className="btn hand-action marriage-btn"
              onClick={() => send({ type: 'marriage' })}
            >
              {marriageWord(view)} {SUIT_SYMBOL[view.trump as Suit]}K{' '}
              {SUIT_SYMBOL[view.trump as Suit]}Q
            </button>
          ) : null}
          {myTurn && view.canAsk ? (
            <button
              type="button"
              className="btn btn-primary hand-action"
              onClick={() => send({ type: 'ask' })}
            >
              {view.seat !== view.bidder
                ? 'Ask for trump'
                : view.mode === 'joker'
                  ? 'Show no trump'
                  : view.mode === 'reverse'
                    ? 'Show reverse'
                    : 'Show trump'}
            </button>
          ) : null}
        </>
      ) : null,
    scoreStrip: <TeamStrip view={view} names={names} me={me} />,
    scoreSheet: <ScoreSheet view={view} names={names} me={me} />,
    roundResults: (
      <RoundResults
        view={view}
        names={names}
        me={me}
        name={name}
        onNext={() => send({ type: 'continue' })}
        gameOverActions={gameOverActions}
      />
    ),
  };

  return (
    <>
      <TrickTable
        model={model}
        names={names}
        avatars={controller.avatars}
        me={me}
        holding={controller.holding}
        seatNotes={controller.seatNotes}
        play={play}
        setPaused={controller.setPaused}
        turnDeadline={controller.turnDeadline}
        reactions={controller.reactions}
        onEditProfile={controller.editProfile}
        onLeave={onLeave}
        leaveWarning={leaveWarning}
        banner={banner}
      />
      {pendingTrump && view.trump ? (
        <Modal title="Throw your trump without showing it?" onClose={() => setPendingTrump(null)}>
          <h2>That’s your trump</h2>
          <p>
            The {cardLabel(pendingTrump)} is a trump ({SUIT_SYMBOL[view.trump]}), but trump is still
            hidden. Thrown now without showing, it counts as an ordinary card and can’t win this
            trick.
          </p>
          <div className="modal-actions tn-warn-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                send({ type: 'ask' });
                send({ type: 'play', card: pendingTrump });
                setPendingTrump(null);
              }}
            >
              Show trump and play it
            </button>
            <button
              type="button"
              className="btn btn-quiet-dark"
              onClick={() => {
                send({ type: 'play', card: pendingTrump });
                setPendingTrump(null);
              }}
            >
              Throw it without showing
            </button>
            <button
              type="button"
              className="btn btn-quiet-dark"
              onClick={() => setPendingTrump(null)}
            >
              Cancel
            </button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/** The counting animation, when a round has just been played out (not cancelled, not single hand). */
function countShow(
  view: TwentyNineView,
  names: string[],
  me: number | null,
): TrickTableModel['roundEndShow'] {
  const last = view.results.at(-1);
  const ended = view.phase === 'roundOver' || view.phase === 'gameOver';
  if (!ended || !last || last.round !== view.round || last.cancelled || last.singleHand)
    return null;
  if (view.bidder === null || view.tricks.length === 0) return null;
  return ({ onDone }) => <CountShow view={view} names={names} me={me} onDone={onDone} />;
}

type ExtraMode = 'joker' | 'reverse';
const isExtra = (mode: TwentyNineView['mode']): mode is ExtraMode =>
  mode === 'joker' || mode === 'reverse';

/** The Joker (no trump) or Reverse marker card. */
function ExtraCard({ mode, className }: { mode: ExtraMode; className?: string }) {
  return (
    <img
      className={className ? `playing-card ${className}` : 'playing-card'}
      src={`/cards/${mode}.webp`}
      alt={mode === 'joker' ? 'Joker: no trump' : 'Reverse card'}
      width={330}
      height={461}
      draggable={false}
      decoding="async"
    />
  );
}

/** What the bidder chose, in words: "No trump", "Reverse (7 high)". */
const EXTRA_NAMES: Record<ExtraMode, string> = {
  joker: 'No trump',
  reverse: 'Reverse (7 high)',
};

/** The trump card on the table, full size: face down until it is shown. */
function TrumpSpot({ view }: { view: TwentyNineView }) {
  const chosen =
    view.bidder !== null &&
    view.singleHand === null &&
    view.phase !== 'bidding' &&
    view.phase !== 'trump' &&
    !(view.phase === 'roundOver' && view.results.at(-1)?.cancelled?.kind === 'allPass');
  if (!chosen) return null;
  const trump = view.trump;
  const extra = isExtra(view.mode) ? view.mode : null;
  const known = trump !== null || extra !== null;
  const shown = view.trumpShown && known;
  // The bidder sees their own trump, dimmed (it is still hidden from everyone else).
  const peek = !shown && view.seat === view.bidder && known;
  const face: CardId | null =
    extra !== null
      ? null
      : shown
        ? (`5${trump}` as CardId)
        : peek
          ? (view.trumpCard ?? (`5${trump}` as CardId))
          : null;
  return (
    <div className={`tn-trump-spot${shown ? ' tn-trump-spot-shown' : ''}`}>
      {extra !== null && (shown || peek) ? (
        <ExtraCard mode={extra} className={peek ? 'tn-peek' : undefined} />
      ) : face ? (
        <PlayingCard card={parseCard(face)} className={peek ? 'tn-peek' : undefined} />
      ) : (
        <PlayingCard faceDown />
      )}
      <span className="tn-trump-spot-label">
        {shown && extra ? (
          EXTRA_NAMES[extra]
        ) : shown && trump ? (
          <>
            Trump <SuitLabel suit={trump} />
          </>
        ) : peek && extra ? (
          <>Your {extra === 'joker' ? 'no trump' : 'reverse'} (hidden)</>
        ) : peek && trump ? (
          <>Your trump (hidden)</>
        ) : view.seventh ? (
          'Trump: seventh card'
        ) : (
          'Trump'
        )}
      </span>
    </div>
  );
}

/* ---------- Seats ---------- */

function seatStats(view: TwentyNineView, seat: number, turnNow: boolean): ReactNode {
  if (view.phase === 'bidding' || view.phase === 'trump') {
    const entry = view.bidding ? lastBid(view.bidding.history, seat) : null;
    if (view.phase === 'trump' && seat === view.bidder) return <strong>Choosing trump…</strong>;
    if (!entry) return turnNow ? 'Thinking…' : '—';
    return entry.kind === 'pass' ? 'Pass' : <strong>{bidText(entry)}</strong>;
  }
  if (view.phase === 'deciding' && view.window?.seats.includes(seat)) {
    return view.window.answered[seat] ? (
      <span className="passed-mark">Decided</span>
    ) : (
      <span className="choosing-mark">Deciding…</span>
    );
  }
  if (view.singleHand !== null && seat === (view.singleHand + 2) % 4) return 'Sits out';
  const won = view.tricks.filter((t) => t.winner === seat).length;
  return (
    <>
      Tricks <strong>{won}</strong>
    </>
  );
}

function seatFlag(view: TwentyNineView, seat: number): ReactNode {
  const flags: ReactNode[] = [];
  if (view.singleHand === seat)
    flags.push(
      <span key="s" className="tn-chip tn-chip-gold">
        Single hand
      </span>,
    );
  else if (seat === view.bidder && view.phase !== 'bidding') {
    flags.push(
      <span key="b" className="tn-chip tn-chip-gold">
        Bid {view.bid}
      </span>,
    );
  }
  if (view.marriage === seat)
    flags.push(
      <span key="m" className="tn-chip">
        {marriageWord(view)}
      </span>,
    );
  return flags.length > 0 ? <>{flags}</> : null;
}

/** International rules call the king and queen of trump a pair. */
const marriageWord = (view: TwentyNineView) =>
  view.config.marriage === 'international' ? 'Pair' : 'Marriage';

function statusText(view: TwentyNineView, names: string[], me: number | null): string {
  const name = (seat: number | null) =>
    seat === null ? '' : seat === me ? 'You' : (names[seat] ?? '');
  switch (view.phase) {
    case 'bidding': {
      const b = view.bidding;
      if (!b) return '';
      if (b.turn !== me) return `${name(b.turn)} is bidding.`;
      if (!view.bidOptions.pass) return `Everyone passed: you must bid ${view.config.minBid}.`;
      if (b.high === null) return `Your bid: ${view.config.minBid} or more, or pass.`;
      return view.bidOptions.ditto
        ? `${name(b.leader)} bid ${b.high}. Stay at ${b.high}, raise or pass.`
        : `${name(b.leader)} bid ${b.high}. Raise or pass.`;
    }
    case 'trump':
      return view.bidder === me ? 'Choose your trump.' : `${name(view.bidder)} is choosing trump.`;
    case 'deciding':
      return view.window ? decidingText(view.window.kind, view, names, me) : '';
    case 'playing': {
      if (view.turn !== me) return `${name(view.turn)} is playing.`;
      if (view.mustAsk)
        return view.seat === view.bidder
          ? 'Show your trump to play it.'
          : 'You can’t follow suit: ask for trump.';
      if (view.canAsk) return 'You can’t follow suit: throw any card, or ask for trump.';
      return view.trick.length === 0 ? 'Your lead.' : 'Your turn.';
    }
    case 'roundOver':
      return 'Round over.';
    case 'gameOver':
      return 'Game over.';
  }
}

function decidingText(
  kind: WindowKind,
  view: TwentyNineView,
  names: string[],
  me: number | null,
): string {
  const asked = me !== null && !!view.window?.seats.includes(me) && !view.window.answered[me];
  const bidder = view.bidder === null ? '' : view.bidder === me ? 'you' : names[view.bidder];
  switch (kind) {
    case 'firstNoPoints':
      return asked
        ? 'No points in your first four cards.'
        : 'The first bidder has no points: cancel or play on?';
    case 'double':
      return asked
        ? `Double ${bidder}’s ${view.bid}?`
        : 'The opponents are deciding whether to double.';
    case 'redouble':
      return asked ? 'Doubled! Redouble?' : 'The bidding team is deciding whether to redouble.';
    case 'fullSet':
      return asked ? 'Redoubled! Full set?' : 'The opponents are deciding on a full set.';
    case 'cancel':
      return asked ? 'Cancel this deal, or play on?' : 'Waiting: someone may cancel the deal.';
    case 'singleHand':
      return asked ? 'Play single hand?' : 'Waiting for single-hand decisions.';
    case 'confirm':
      return asked
        ? 'Count this round, or cancel it?'
        : 'The opponents had no trumps but the 7 and 8: count or cancel?';
    case 'seventhHidden':
      return asked
        ? 'The seventh card is still hidden: cancel the deal?'
        : 'The seventh card is still hidden: the opponents may cancel.';
  }
}

/* ---------- The middle of the table ---------- */

function CenterPanel({
  view,
  names,
  me,
  send,
}: {
  view: TwentyNineView;
  names: string[];
  me: number | null;
  send: (action: TwentyNineAction) => void;
}) {
  if (me === null) return null;
  const name = (seat: number | null) =>
    seat === null ? '' : seat === me ? 'you' : (names[seat] ?? '');

  if (view.phase === 'bidding' && view.bidding?.turn === me) {
    const b = view.bidding;
    const opts = view.bidOptions;
    return (
      <div className="call-panel tn-bid-panel">
        <h2>Your bid</h2>
        <p>
          {!opts.pass
            ? `Everyone passed, so the dealer must bid ${view.config.minBid}.`
            : b.high === null
              ? `Open the bidding with ${view.config.minBid} or more, or pass.`
              : `${name(b.leader)} ${b.leader === me ? 'hold' : 'holds'} ${b.high}.${opts.ditto ? ` You may stay at ${b.high} (ditto) or go higher.` : ''}`}
        </p>
        <div className="call-grid tn-bid-grid">
          {/* Holding the same number (ditto) is simply the first choice. */}
          {opts.ditto && b.high !== null ? (
            <button
              type="button"
              className="call-btn tn-ditto"
              onClick={() => send({ type: 'ditto' })}
              aria-label={`Stay at ${b.high} (ditto)`}
            >
              {b.high}
            </button>
          ) : null}
          {opts.bids.map((value) => (
            <button
              key={value}
              type="button"
              className="call-btn"
              onClick={() => send({ type: 'bid', value })}
            >
              {value}
            </button>
          ))}
        </div>
        {opts.pass ? (
          <div className="tn-row">
            <button
              type="button"
              className="call-btn tn-wide"
              onClick={() => send({ type: 'pass' })}
            >
              Pass
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (view.phase === 'trump' && view.bidder === me) {
    const suits: Suit[] = ['S', 'H', 'D', 'C'];
    return (
      <div className="call-panel tn-trump-panel">
        <h2>Choose trump</h2>
        <p>Only you will know it until someone asks.</p>
        <div className="tn-suits">
          {suits.map((suit) => (
            <button
              key={suit}
              type="button"
              className={`call-btn tn-suit tn-suit-${suit}`}
              onClick={() => send({ type: 'trump', suit })}
              aria-label={`Trump: ${SUIT_NAMES[suit]}`}
            >
              <span aria-hidden="true">{SUIT_SYMBOL[suit]}</span>
              <small>{view.hand.filter((c) => c.charAt(1) === suit).length}</small>
            </button>
          ))}
        </div>
        {view.config.seventhCard ? (
          <button
            type="button"
            className="call-btn tn-wide tn-seventh"
            onClick={() => send({ type: 'seventh' })}
          >
            Seventh card <span>your 7th card sets trump; everyone is told</span>
          </button>
        ) : null}
        {view.config.joker || view.config.reverse ? (
          <div className="tn-extras">
            {view.config.joker ? (
              <button
                type="button"
                className="call-btn tn-extra"
                onClick={() => send({ type: 'joker' })}
              >
                <ExtraCard mode="joker" />
                <span>
                  No trump <small>the suit led wins</small>
                </span>
              </button>
            ) : null}
            {view.config.reverse ? (
              <button
                type="button"
                className="call-btn tn-extra"
                onClick={() => send({ type: 'reverse' })}
              >
                <ExtraCard mode="reverse" />
                <span>
                  Reverse <small>no trump, 7 high</small>
                </span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  if (view.phase === 'deciding' && view.window) {
    const w = view.window;
    const asked = w.seats.includes(me) && !w.answered[me];
    if (!asked) {
      const waiting = w.seats.filter((s) => !w.answered[s]).map((s) => names[s] ?? '');
      return (
        <div className="call-panel tn-wait" role="status">
          <p>Waiting for {listNames(waiting)}.</p>
        </div>
      );
    }
    const q = QUESTIONS[w.kind](view, names, me);
    return (
      <div className="call-panel tn-question">
        <h2>{q.title}</h2>
        <p>{q.text}</p>
        <div className="tn-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => send({ type: 'decide', yes: true })}
          >
            {q.yes}
          </button>
          <button
            type="button"
            className="btn btn-quiet-dark"
            onClick={() => send({ type: 'decide', yes: false })}
          >
            {q.no}
          </button>
        </div>
      </div>
    );
  }
  return null;
}

type Question = { title: string; text: string; yes: string; no: string };

const QUESTIONS: Record<
  NonNullable<TwentyNineView['window']>['kind'],
  (view: TwentyNineView, names: string[], me: number | null) => Question
> = {
  firstNoPoints: () => ({
    title: 'No points',
    text: 'Your first four cards have no points. Cancel this deal, or play on?',
    yes: 'Cancel deal',
    no: 'Play on',
  }),
  double: (view, names) => ({
    title: 'Double?',
    text: `${names[view.bidder as number]} bid ${view.bid}. Double the stakes to 2 game points?`,
    yes: 'Double',
    no: 'No',
  }),
  redouble: () => ({
    title: 'Redouble?',
    text: 'The opponents doubled. Redouble to 4 game points?',
    yes: 'Redouble',
    no: 'No',
  }),
  fullSet: () => ({
    title: 'Full set?',
    text: 'They redoubled. Call full set: 6 game points, won or lost?',
    yes: 'Full set',
    no: 'No',
  }),
  cancel: (view) => ({
    title: 'Cancel the deal?',
    text: view.window?.myReasons.includes('noPoints')
      ? 'You have no points in your eight cards.'
      : 'Your only point trump would be the seventh card.',
    yes: 'Cancel deal',
    no: 'Play on',
  }),
  singleHand: () => ({
    title: 'Single hand?',
    text: 'Play alone with no trump: win all 8 tricks for +3, or lose 3. Your partner sits out.',
    yes: 'Single hand',
    no: 'No',
  }),
  seventhHidden: (view, names) => ({
    title: 'Seventh card still hidden',
    text: `Seven tricks are done and ${names[view.bidder as number]}’s seventh card is still hidden. Cancel the deal, or play the last trick?`,
    yes: 'Cancel deal',
    no: 'Play on',
  }),
  confirm: () => ({
    title: 'Count this round?',
    text: 'You and your partner had no trumps except the 7 and 8. Count this round, or cancel it?',
    yes: 'Count it',
    no: 'Cancel it',
  }),
};

/** The trump card turning over in the middle when trump is first shown. */
function TrumpReveal({ view, onDone }: { view: TwentyNineView; onDone: () => void }) {
  const trump = view.trump as Suit;
  const extra = isExtra(view.mode) ? view.mode : null;
  const card = view.shownCard ?? (`5${trump}` as CardId);
  useEffect(() => {
    sound.trumpShown();
  }, []);
  return (
    <div
      className="tn-reveal"
      role="status"
      onAnimationEnd={(e) => {
        if (e.animationName === 'tn-reveal-out') onDone();
      }}
      onClick={onDone}
    >
      <div className="tn-reveal-card">
        <div className="tn-reveal-back">
          <PlayingCard faceDown />
        </div>
        <div className="tn-reveal-face">
          {extra ? <ExtraCard mode={extra} /> : <PlayingCard card={parseCard(card)} />}
        </div>
      </div>
      {extra === 'joker' ? (
        <p>No trump! The suit led wins.</p>
      ) : extra === 'reverse' ? (
        <p>Reverse! 7 is high, J is low.</p>
      ) : (
        <p>
          Trump: <SuitLabel suit={trump} />
        </p>
      )}
    </div>
  );
}

/** "10♠", "J♥". */
const cardLabel = (card: CardId) =>
  `${card.charAt(0) === 'T' ? '10' : card.charAt(0)}${SUIT_SYMBOL[card.charAt(1) as Suit]}`;

/** "♥ Hearts", with the suit in its deck colour. */
function SuitLabel({ suit }: { suit: Suit }) {
  return (
    <span className={`tn-suit-label tn-suit-label-${suit}`}>
      <span aria-hidden="true">{SUIT_SYMBOL[suit]}</span> {SUIT_NAMES[suit]}
    </span>
  );
}

/** Your seventh card (the trump) shown for a moment, then it goes to the hidden marker. */
function SeventhCard({ card, onDone }: { card: CardId; onDone: () => void }) {
  return (
    <div
      className="tn-seventh-show"
      role="status"
      onAnimationEnd={(e) => {
        if (e.animationName === 'tn-seventh-show') onDone();
      }}
    >
      <PlayingCard card={parseCard(card)} />
      <p>Your seventh card is trump</p>
    </div>
  );
}

/* ---------- Team strip ---------- */

function TeamStrip({
  view,
  names,
  me,
}: {
  view: TwentyNineView;
  names: string[];
  me: number | null;
}) {
  const order = me === null ? [0, 1] : [teamOf(me), 1 - teamOf(me)];
  return (
    <div className="team-strip tn-strip" aria-label="Game points">
      {order.map((team, i) => (
        <div
          key={team}
          className={`team-score team-score-${team} tn-team${i === 1 ? ' tn-team-right' : ''}`}
        >
          <span className="team-score-name">
            {teamName(team, me)}
            <span className="team-score-players">
              {teamSeats(team)
                .map((s) => (s === me ? 'you' : names[s]))
                .join(' & ')}
            </span>
            {view.points !== null && view.bidder !== null && view.singleHand === null ? (
              <span className="tn-team-points">
                {view.points[team]} {view.points[team] === 1 ? 'point' : 'points'}
              </span>
            ) : null}
          </span>
          <SixTracker value={view.scores[team] as number} />
        </div>
      ))}
      {view.bidder !== null ? (
        <div className="tn-contract">
          {view.singleHand !== null ? (
            <span>
              <strong>Single hand</strong> · {names[view.singleHand]}
            </span>
          ) : (
            <span>
              Bid <strong>{view.bid}</strong> · {names[view.bidder]}
              {view.target !== null && view.target !== view.bid ? (
                <>
                  {' '}
                  · needs <strong>{view.target}</strong>
                </>
              ) : null}
              {view.level > 0 ? (
                <>
                  {' '}
                  · {LEVEL_NAMES[view.level]}
                  {view.autoDouble ? ' (auto)' : ''}
                </>
              ) : null}
              {view.seventh && !view.trumpShown ? ' · Seventh card' : null}
              {view.trumpShown && view.trump ? (
                <>
                  {' '}
                  · Trump <SuitLabel suit={view.trump} />
                </>
              ) : null}
              {view.trumpShown && isExtra(view.mode) ? ` · ${EXTRA_NAMES[view.mode]}` : null}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Scores ---------- */

function cancelText(cause: CancelCause, names: string[], me: number | null): string {
  const who = (s: number) => (s === me ? 'You' : (names[s] ?? ''));
  switch (cause.kind) {
    case 'firstNoPoints':
      return `${who(cause.seat)} had no points in the first four cards.`;
    case 'allPass':
      return 'The first three players passed.';
    case 'noPoints':
      return `${listNames(cause.seats.map(who))} had no points in eight cards.`;
    case 'seventhNoPointTrump':
      return `${who(cause.seat)} had no point trump besides the seventh card.`;
    case 'trumpNeverShown':
      return 'Nobody asked for trump all round.';
    case 'opponentsNoTrump':
      return 'The opponents had no trumps except the 7 and 8.';
    case 'seventhHidden':
      return 'The seventh card was still hidden after seven tricks.';
  }
}

function ScoreSheet({
  view,
  names,
  me,
}: {
  view: TwentyNineView;
  names: string[];
  me: number | null;
}) {
  if (view.results.length === 0) return <p>No rounds finished yet.</p>;
  const teams = me === null ? [0, 1] : [teamOf(me), 1 - teamOf(me)];
  return (
    <div className="score-scroll">
      <table className="score-table tn-sheet">
        <thead>
          <tr>
            <th scope="col">Round</th>
            <th scope="col">Bid</th>
            <th scope="col">Result</th>
            {teams.map((t) => (
              <th key={t} scope="col">
                {teamName(t, me)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.results.map((r) => (
            <tr key={r.round}>
              <th scope="row">{r.round}</th>
              <td>
                {r.cancelled
                  ? '—'
                  : r.singleHand
                    ? `Single hand, ${names[r.singleHand.seat]}`
                    : `${r.bid} by ${names[r.bidder as number]}${r.level > 0 ? ` (${LEVEL_NAMES[r.level].toLowerCase()})` : ''}`}
              </td>
              <td>{r.cancelled ? 'Cancelled' : r.made ? 'Made' : 'Missed'}</td>
              {teams.map((t) => (
                <td key={t}>
                  {r.delta[t] !== 0 ? <strong>{signed(r.delta[t] as number)}</strong> : null}
                  <span className="score-detail">{num(r.scores[t] as number)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="score-key">First team to +6 wins; a team at −6 loses.</p>
    </div>
  );
}

function RoundResults({
  view,
  names,
  me,
  name,
  onNext,
  gameOverActions,
}: {
  view: TwentyNineView;
  names: string[];
  me: number | null;
  name: (seat: number | null) => string;
  onNext: () => void;
  gameOverActions: ReactNode;
}) {
  const r = view.results.at(-1) as RoundResult | undefined;
  if (!r) return null;
  const over = view.phase === 'gameOver';
  const myTeam = me === null ? null : teamOf(me);
  const title = over
    ? view.winner === myTeam
      ? 'Your team wins!'
      : `${teamSeats(view.winner as number)
          .map((s) => names[s])
          .join(' & ')} win`
    : r.cancelled
      ? 'Deal cancelled'
      : `Round ${r.round}`;

  let summary: ReactNode;
  if (r.cancelled) {
    summary = <p>{cancelText(r.cancelled, names, me)} Nobody scores; the next player deals.</p>;
  } else if (r.singleHand) {
    summary = (
      <p>
        {name(r.singleHand.seat)} played single hand and{' '}
        {r.singleHand.won ? 'won all 8 tricks' : 'lost a trick'}.
      </p>
    );
  } else {
    const bidTeam = teamOf(r.bidder as number);
    summary = (
      <>
        <p>
          {name(r.bidder)} bid <strong>{r.bid}</strong>
          {r.trump ? (
            <>
              {' '}
              in <SuitLabel suit={r.trump} />
            </>
          ) : isExtra(r.mode) ? (
            ` with ${r.mode === 'joker' ? 'no trump' : 'reverse'}`
          ) : null}
          {r.target !== r.bid ? (
            <>
              , needing {r.target} after the {marriageWord(view).toLowerCase()}
            </>
          ) : null}
          . {r.made ? 'Made it!' : 'Missed it.'}
        </p>
        <table className="result-table tn-result">
          <tbody>
            {[bidTeam, 1 - bidTeam].map((t) => (
              <tr key={t} className={t === myTeam ? 'you' : undefined}>
                <th scope="row">
                  {teamName(t, me)} {t === bidTeam ? '(bidders)' : ''}
                </th>
                <td>{r.points[t]} points</td>
                <td>
                  {r.tricks[t]} {r.tricks[t] === 1 ? 'trick' : 'tricks'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="tn-stakes">
          {r.level > 0
            ? `${LEVEL_NAMES[r.level]}${r.autoDouble ? ' (automatic)' : ''}: worth ${[1, 2, 4, 6][r.level]}. `
            : ''}
          {r.allTricks && r.made && view.config.allTricksBonus ? 'All 8 tricks: +1 extra. ' : ''}
        </p>
      </>
    );
  }

  return (
    <Modal title={title}>
      {over ? <Crown className="result-crown" /> : null}
      <h2>{title}</h2>
      {summary}
      <div className="tn-totals">
        {(myTeam === null ? [0, 1] : [myTeam, 1 - myTeam]).map((t) => (
          <div key={t} className={`tn-total team-score-${t}`}>
            <span>
              {teamName(t, me)}
              {over && view.winner === t ? <Crown className="row-crown" /> : null}
            </span>
            <SixTracker value={view.scores[t] as number} />
            {r.delta[t] !== 0 ? <strong>{signed(r.delta[t] as number)}</strong> : null}
          </div>
        ))}
      </div>
      <div className="modal-actions">
        {over ? (
          gameOverActions
        ) : me === null ? (
          <p className="modal-wait">Waiting for the players to start the next round.</p>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onNext}>
            {r.cancelled ? 'Next deal' : 'Next round'}
          </button>
        )}
      </div>
    </Modal>
  );
}
