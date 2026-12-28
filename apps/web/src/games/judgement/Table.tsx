import type { ReactNode } from 'react';
import { SUIT_SYMBOL, parseCard, type CardId, type Suit } from '@ace/engine-core';
import type { JudgementView } from '@ace/judgement';
import { PlayingCard } from '../../cards/PlayingCard';
import { Modal } from '../../ui/Modal';
import { Crown } from '../../ui/Crown';
import {
  TrickTable,
  youLabel,
  type PlayCue,
  type SeatNote,
  type TableStage,
  type TrickTableModel,
} from '../shared/TrickTable';
import { SUIT_NAMES, suitText } from './rulesText';
import './judgement.css';

/** What the Judgement table needs, whether the game runs here (vs computer) or online. */
export interface JudgementController {
  view: JudgementView;
  names: string[];
  avatars: string[];
  me: number | null;
  holding: boolean;
  seatNotes?: SeatNote[];
  bid: (value: number) => void;
  play: (card: CardId) => void;
  nextRound: () => void;
  setPaused?: (paused: boolean) => void;
  turnDeadline?: number | null;
  reactions?: {
    items: { id: number; seat: number; emoji: string }[];
    choices: readonly string[];
    send: (emoji: number) => void;
  };
  editProfile?: () => void;
}

interface JudgementTableProps {
  controller: JudgementController;
  gameOverActions: ReactNode;
  onLeave: () => void;
  leaveWarning: string;
  banner?: ReactNode;
}

const STAGE: Record<JudgementView['phase'], TableStage> = {
  bidding: 'bid',
  playing: 'play',
  roundOver: 'roundOver',
  gameOver: 'gameOver',
};

const cardsText = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;
const tricksText = (n: number) => `${n} ${n === 1 ? 'trick' : 'tricks'}`;

/** "Rafi and Tanvir", "Rafi, Mitu and Tanvir". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

const bidTotal = (view: JudgementView) => view.bids.reduce<number>((sum, b) => sum + (b ?? 0), 0);

export function JudgementTable({
  controller,
  gameOverActions,
  onLeave,
  leaveWarning,
  banner,
}: JudgementTableProps) {
  const { view, names, me } = controller;
  const n = view.config.players;

  const model: TrickTableModel = {
    players: n,
    round: view.round,
    roundLabel: `Round ${view.round} of ${view.totalRounds} · ${cardsText(view.cards)}`,
    dealer: view.dealer,
    stage: STAGE[view.phase],
    turn: view.turn,
    hand: view.hand,
    handCounts: view.handCounts,
    legal: view.legal,
    trick: view.trick,
    lastTrick: view.lastTrick,
    playedCount: view.played.length,
    dealKey: String(view.round),
    freshDeal: view.phase === 'bidding' && view.bids.every((b) => b === null),
    youWon: me !== null && view.winners.includes(me),
    cue: trumpCue(view),
    roundWinners: roundWinnerSeats(view),
    winners: view.phase === 'gameOver' ? view.winners : [],
    status: statusText(view, names, me),
    seatStats: (seat, turnNow) => {
      const bid = view.bids[seat];
      if (bid === null || bid === undefined) {
        return turnNow && view.phase === 'bidding' ? 'Thinking…' : 'No bid yet';
      }
      return (
        <>
          Bid <strong>{bid}</strong>
          <span className="seat-sep" aria-hidden="true" />
          Won <strong>{view.won[seat] ?? 0}</strong>
        </>
      );
    },
    seatFlag: (seat) => {
      const bid = view.bids[seat];
      if (view.phase !== 'playing' || bid === null || bid === undefined) return null;
      const won = view.won[seat] ?? 0;
      if (won > bid) return <span className="jd-flag jd-flag-over">Over</span>;
      if (won === bid) return <span className="jd-flag jd-flag-on">On target</span>;
      return null;
    },
    scoreStrip: <BidStrip view={view} />,
    bidPanel:
      me !== null && view.phase === 'bidding' && view.turn === me ? (
        <BidPanel view={view} names={names} onBid={controller.bid} />
      ) : null,
    scoreSheet: <ScoreSheet view={view} names={names} me={me} />,
    roundResults: (
      <RoundResults
        view={view}
        names={names}
        me={me}
        onNext={controller.nextRound}
        gameOverActions={gameOverActions}
      />
    ),
  };

  return (
    <TrickTable
      model={model}
      names={names}
      avatars={controller.avatars}
      me={me}
      holding={controller.holding}
      seatNotes={controller.seatNotes}
      play={controller.play}
      setPaused={controller.setPaused}
      turnDeadline={controller.turnDeadline}
      reactions={controller.reactions}
      onEditProfile={controller.editProfile}
      onLeave={onLeave}
      leaveWarning={leaveWarning}
      banner={banner}
    />
  );
}

/** A trump played on a trick led in another suit (the "cut" sound). */
function trumpCue(view: JudgementView): PlayCue | null {
  if (view.trump === null) return null;
  const plays = view.trick.length > 0 ? view.trick : (view.lastTrick?.plays ?? []);
  const led = plays[0]?.card.charAt(1);
  const latest = plays.at(-1)?.card.charAt(1);
  return plays.length > 1 && latest === view.trump && led !== view.trump ? 'cut' : null;
}

/** Everyone who hit their bid in the round that just ended: a crown flies to them. */
function roundWinnerSeats(view: JudgementView): number[] {
  const last = view.results.at(-1);
  if (!last || last.round !== view.round) return [];
  return last.bids.flatMap((b, seat) => (b === last.won[seat] ? [seat] : []));
}

function statusText(view: JudgementView, names: string[], me: number | null): string {
  const name = (seat: number | null) =>
    seat === null ? '' : seat === me ? 'You' : (names[seat] ?? '');
  switch (view.phase) {
    case 'bidding':
      if (view.turn === me) return 'Your bid: how many tricks will you take?';
      return `${name(view.turn)} is bidding.`;
    case 'playing': {
      if (view.turn !== me) return `${name(view.turn)} is playing.`;
      const need = me === null ? 0 : (view.bids[me] ?? 0) - (view.won[me] ?? 0);
      const lead = view.trick.length === 0 ? 'Your lead. ' : 'Your turn. ';
      if (need > 0) return `${lead}You need ${tricksText(need)} more.`;
      if (need === 0) return `${lead}You have your bid: try not to win more.`;
      return `${lead}You are over your bid.`;
    }
    case 'roundOver':
      return 'Round over.';
    case 'gameOver':
      return 'Game over.';
  }
}

/* ---------- Trump and the bids so far ---------- */

/**
 * The trump, in the bar above the table (clear of the seats at any table size): the
 * turned-up card, or a tile with this round's suit.
 */
function TrumpBadge({ view }: { view: JudgementView }) {
  return (
    <span className="jd-trump">
      {view.turnedCard ? (
        <PlayingCard card={parseCard(view.turnedCard)} />
      ) : (
        <span
          className={`jd-trump-tile${view.trump ? ` jd-trump-tile-${view.trump}` : ''}`}
          aria-hidden="true"
        >
          {view.trump ? SUIT_SYMBOL[view.trump] : '—'}
        </span>
      )}
      <span>
        {view.trump ? (
          <>
            Trump <SuitLabel suit={view.trump} />
          </>
        ) : (
          'No trump'
        )}
      </span>
    </span>
  );
}

/** "♠ Spades", with the suit in its deck colour. */
function SuitLabel({ suit }: { suit: Suit }) {
  return (
    <span className={`jd-suit jd-suit-${suit}`}>
      <span aria-hidden="true">{SUIT_SYMBOL[suit]}</span> {SUIT_NAMES[suit]}
    </span>
  );
}

/** Bids so far against the cards: everyone can see if the table is over or under. */
function BidStrip({ view }: { view: JudgementView }) {
  const total = bidTotal(view);
  const allIn = view.bids.every((b) => b !== null);
  const diff = total - view.cards;
  const balance = diff === 0 ? 'exactly the cards' : diff > 0 ? `${diff} over` : `${-diff} under`;
  return (
    <div className="jd-strip" aria-label="Trump and bids this round">
      <TrumpBadge view={view} />
      <span>
        <strong>{cardsText(view.cards)}</strong> each
      </span>
      <span>
        Bids <strong>{total}</strong>
        {allIn ? (
          <span className={`jd-balance${diff > 0 ? ' jd-balance-over' : ''}`}> · {balance}</span>
        ) : (
          ` so far`
        )}
      </span>
      {view.config.hook ? <span className="jd-strip-note">Dealer’s restriction on</span> : null}
    </div>
  );
}

function BidPanel({
  view,
  names,
  onBid,
}: {
  view: JudgementView;
  names: string[];
  onBid: (value: number) => void;
}) {
  const all = Array.from({ length: view.cards + 1 }, (_, i) => i);
  const others = view.bids.flatMap((b, s) =>
    b === null || s === view.seat ? [] : [`${names[s]} ${b}`],
  );
  const forbidden = all.filter((v) => !view.bidOptions.includes(v));
  return (
    <div className="call-panel jd-bid-panel">
      <h2>Your bid</h2>
      <p>
        {cardsText(view.cards)}, trump {view.trump ? suitText(view.trump) : 'none'}.{' '}
        {others.length > 0
          ? `Bids so far: ${bidTotal(view)} (${others.join(', ')}).`
          : 'You bid first.'}
      </p>
      <div className="call-grid jd-bid-grid">
        {all.map((value) => {
          const blocked = forbidden.includes(value);
          return (
            <button
              key={value}
              type="button"
              className={`call-btn${blocked ? ' jd-blocked' : ''}`}
              disabled={blocked}
              onClick={() => onBid(value)}
              aria-label={blocked ? `${value}: not allowed for the dealer` : `Bid ${value}`}
            >
              {value}
            </button>
          );
        })}
      </div>
      {forbidden.length > 0 ? (
        <p className="call-note">
          You’re the dealer: {forbidden[0]} would make the bids add up to {view.cards}, so it’s not
          allowed.
        </p>
      ) : null}
    </div>
  );
}

/* ---------- Scores ---------- */

function ScoreSheet({
  view,
  names,
  me,
}: {
  view: JudgementView;
  names: string[];
  me: number | null;
}) {
  if (view.results.length === 0) return <p>No rounds finished yet.</p>;
  const seats = names.map((_, s) => s);
  const best = Math.max(...view.scores);
  return (
    <div className="score-scroll">
      <table className="score-table jd-score-table">
        <thead>
          <tr>
            <th scope="col">Round</th>
            {seats.map((s) => (
              <th key={s} scope="col" className={s === me ? 'you' : undefined}>
                {s === me ? 'You' : names[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.results.map((r) => (
            <tr key={r.round}>
              <th scope="row">
                {r.round}
                <span className="score-detail">
                  {cardsText(r.cards)} · {r.trump ? SUIT_SYMBOL[r.trump] : 'no trump'}
                </span>
              </th>
              {seats.map((s) => {
                const hit = r.bids[s] === r.won[s];
                return (
                  <td key={s} className={hit ? 'jd-hit' : 'jd-miss'}>
                    {hit ? `+${r.points[s]}` : '0'}
                    <span className="score-detail">
                      bid {r.bids[s]}, won {r.won[s]}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {seats.map((s) => (
              <td key={s} className={view.scores[s] === best ? 'jd-best' : undefined}>
                {view.scores[s]}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="score-key">
        {view.totalRounds} rounds in all. Only exact bids score; the highest total wins.
      </p>
    </div>
  );
}

function RoundResults({
  view,
  names,
  me,
  onNext,
  gameOverActions,
}: {
  view: JudgementView;
  names: string[];
  me: number | null;
  onNext: () => void;
  gameOverActions: ReactNode;
}) {
  const last = view.results.at(-1);
  if (!last) return null;
  const over = view.phase === 'gameOver';
  const who = (seat: number) => (seat === me ? 'You' : (names[seat] ?? ''));
  const winners = view.winners;
  const title = over
    ? winners.length === 1
      ? winners[0] === me
        ? 'You win!'
        : `${names[winners[0] as number]} wins`
      : `${listNames(winners.map(who))} share the win`
    : `Round ${last.round} results`;
  const seats = names.map((_, s) => s);
  const order = over
    ? seats.slice().sort((a, b) => (last.scores[b] ?? 0) - (last.scores[a] ?? 0))
    : seats;
  const hits = seats.filter((s) => last.bids[s] === last.won[s]);
  const nextCards = view.sizes[last.round];

  return (
    <Modal title={title}>
      {over ? <Crown className="result-crown" /> : null}
      <h2>{title}</h2>
      <p>
        {cardsText(last.cards)}, {last.trump ? `${suitText(last.trump)} trump` : 'no trump'}.{' '}
        {hits.length === 0
          ? 'Nobody made their bid.'
          : `Made their bid: ${listNames(hits.map((s, i) => (s === me && i > 0 ? 'you' : who(s))))}.`}
      </p>
      <table className="result-table jd-result">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Bid</th>
            <th scope="col">Won</th>
            <th scope="col">This round</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {order.map((s) => {
            const hit = last.bids[s] === last.won[s];
            return (
              <tr key={s} className={s === me ? 'you' : undefined}>
                <th scope="row">
                  {s === me ? youLabel(names[s] ?? 'You') : who(s)}
                  {over && winners.includes(s) ? <Crown className="row-crown" /> : null}
                </th>
                <td>{last.bids[s]}</td>
                <td>{last.won[s]}</td>
                <td className={hit ? 'jd-hit' : 'jd-miss'}>{hit ? `+${last.points[s]}` : '0'}</td>
                <td>
                  <strong>{last.scores[s]}</strong>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!over && nextCards !== undefined ? (
        <p className="jd-next">Next round: {cardsText(nextCards)} each.</p>
      ) : null}
      <div className="modal-actions">
        {over ? (
          gameOverActions
        ) : me === null ? (
          <p className="modal-wait">Waiting for the players to start the next round.</p>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onNext}>
            Next round
          </button>
        )}
      </div>
    </Modal>
  );
}
