import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { parseCard, sortHand, cardId, type CardId } from '@ace/engine-core';
import {
  PRESET_NAMES,
  bigCallThreshold,
  detectPreset,
  formatPoints,
  isBigCall,
  winners,
  type CallBridgeView,
  type PlayedCard,
} from '@ace/call-bridge';
import { PlayingCard } from '../../cards/PlayingCard';
import { Modal } from '../../ui/Modal';
import { TopBar } from '../../ui/TopBar';
import { PORTRAIT_PHONE_QUERY, useMediaQuery } from '../../ui/gameMode';
import { RotateNotice } from '../../ui/RotateNotice';
import { REDEAL_TEXT } from './rulesText';
import './table.css';

/**
 * Everything the table needs, whether the game runs in this browser (vs computer)
 * or on the server (online room). The table itself doesn't know which.
 */
export interface TableController {
  view: CallBridgeView;
  names: string[];
  /** Your seat, or null if you're watching. */
  me: number | null;
  /** A finished trick is on display. */
  holding: boolean;
  /** Small note under a seat, e.g. "Computer" or "Away". */
  seatNotes?: (string | null)[];
  /** Only the host (or you, offline) can end an open-ended game. */
  canEnd: boolean;
  call: (value: number) => void;
  play: (card: CardId) => void;
  nextRound: () => void;
  endGame: () => void;
  /** Offline only: computer players wait while a dialog is open. */
  setPaused?: (paused: boolean) => void;
}

interface TableProps {
  controller: TableController;
  /** Buttons shown when the game is over (play again, back to lobby, ...). */
  gameOverActions: ReactNode;
  /** Leave the table. */
  onLeave: () => void;
  leaveWarning: string;
  /** Shown above the table, e.g. "Reconnecting…". */
  banner?: ReactNode;
}

export function CallBridgeTable({
  controller,
  gameOverActions,
  onLeave,
  leaveWarning,
  banner,
}: TableProps) {
  const { view, names, me, holding } = controller;
  const [showScores, setShowScores] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const upright = useMediaQuery(PORTRAIT_PHONE_QUERY);
  const n = view.config.players;
  const setPaused = controller.setPaused;

  useEffect(() => {
    setPaused?.(showScores || confirmLeave || upright);
  }, [setPaused, showScores, confirmLeave, upright]);

  const roundLabel =
    view.config.rounds === null
      ? `Round ${view.round}`
      : `Round ${view.round} of ${view.config.rounds}`;

  const roundFinished = (view.phase === 'roundOver' || view.phase === 'gameOver') && !holding;
  const shownTrick = holding && view.lastTrick ? view.lastTrick.plays : view.trick;
  const trickWinner = holding && view.lastTrick ? view.lastTrick.winner : null;
  /** Seats are drawn relative to you, so you're always at the bottom. */
  const bottom = me ?? 0;

  return (
    <div className="page page-game">
      <TopBar />
      <RotateNotice />

      <main className="game">
        <div className="game-bar">
          <span className="round-label">{roundLabel}</span>
          <p className="game-status" role="status" aria-live="polite">
            {statusText(view, names, me, holding)}
          </p>
          <div className="game-actions">
            <button type="button" className="btn btn-quiet" onClick={() => setShowScores(true)}>
              Scores
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmLeave(true)}>
              Leave
            </button>
          </div>
        </div>
        {banner}

        <div className="felt" style={{ '--n': n } as CSSProperties}>
          {names.map((name, seat) => (
            <Seat
              key={seat}
              view={view}
              seat={seat}
              position={(seat - bottom + n) % n}
              name={name}
              isYou={seat === me}
              note={controller.seatNotes?.[seat] ?? null}
            />
          ))}

          <div className="trick" aria-label="Cards on the table">
            {shownTrick.map((play) => (
              <TrickCard
                key={play.card}
                play={play}
                position={(play.seat - bottom + n) % n}
                n={n}
                won={play.seat === trickWinner}
              />
            ))}
          </div>

          {view.callOptions.length > 0 ? <CallPanel view={view} onCall={controller.call} /> : null}
        </div>

        {me !== null ? (
          <Hand view={view} me={me} holding={holding} onPlay={controller.play} />
        ) : (
          <p className="watching-note">You're watching this game.</p>
        )}
      </main>

      {roundFinished ? (
        <RoundResults
          view={view}
          names={names}
          me={me}
          canEnd={controller.canEnd}
          onNext={controller.nextRound}
          onEnd={controller.endGame}
          gameOverActions={gameOverActions}
        />
      ) : null}

      {showScores ? (
        <Modal title="Scores" onClose={() => setShowScores(false)}>
          <h2>Scores</h2>
          <ScoreTable view={view} names={names} me={me} />
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" onClick={() => setShowScores(false)}>
              Back to the table
            </button>
          </div>
        </Modal>
      ) : null}

      {confirmLeave ? (
        <Modal title="Leave the game?" onClose={() => setConfirmLeave(false)}>
          <h2>Leave the game?</h2>
          <p>{leaveWarning}</p>
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-quiet-dark"
              onClick={() => setConfirmLeave(false)}
            >
              Keep playing
            </button>
            <button type="button" className="btn btn-primary" onClick={onLeave}>
              Leave game
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/* ---------- Status line ---------- */

function statusText(
  view: CallBridgeView,
  names: string[],
  me: number | null,
  holding: boolean,
): string {
  const name = (seat: number | null) => (seat === null ? '' : (names[seat] ?? ''));
  if (holding && view.lastTrick) {
    return view.lastTrick.winner === me
      ? 'You win the trick.'
      : `${name(view.lastTrick.winner)} wins the trick.`;
  }
  const redeal =
    view.redeals.length > 0 && view.phase === 'calling'
      ? ` Redealt because ${REDEAL_TEXT[view.redeals[view.redeals.length - 1]!]}.`
      : '';
  switch (view.phase) {
    case 'calling': {
      const sideOffs = view.config.sideOffAnnouncement ? sideOffText(view, names, me) : '';
      const who = view.turn === me ? 'Your call.' : `${name(view.turn)} is calling.`;
      return `${who}${sideOffs}${redeal}`;
    }
    case 'playing':
      if (view.turn !== me) return `${name(view.turn)} is playing.`;
      if (view.trick.length === 0) return 'Your lead. Play any card.';
      return 'Your turn. Tap a highlighted card.';
    case 'roundOver':
      return 'Round over.';
    case 'gameOver':
      return 'Game over.';
  }
}

function sideOffText(view: CallBridgeView, names: string[], me: number | null): string {
  const seats = view.sideOff.flatMap((off, seat) => (off ? [seat] : []));
  if (seats.length === 0) return ' No side offs this round.';
  const list = seats.map((s) => (s === me ? 'you' : names[s])).join(', ');
  return ` Side off: ${list}.`;
}

/* ---------- Seats around the table ---------- */

/** "Anwar (you)", or just "You" if no name was entered. */
function youLabel(name: string): string {
  return name === 'You' ? 'You' : `${name} (you)`;
}

/**
 * Seats go counter-clockwise from you at the bottom: the next player sits to your right.
 * `position` is the seat counted from you. Angles are in screen coordinates
 * (y points down), so 90° is the bottom.
 */
function seatAngle(position: number, n: number): number {
  return ((90 - (position * 360) / n) * Math.PI) / 180;
}

interface SeatProps {
  view: CallBridgeView;
  seat: number;
  position: number;
  name: string;
  isYou: boolean;
  note: string | null;
}

function Seat({ view, seat, position, name, isYou, note }: SeatProps) {
  const angle = seatAngle(position, view.config.players);
  const style = { '--cos': Math.cos(angle), '--sin': Math.sin(angle) } as CSSProperties;
  const call = view.calls[seat];
  const isTurn = view.turn === seat && (view.phase === 'calling' || view.phase === 'playing');
  const sideOff = view.sideOff[seat];

  return (
    <div className={`seat${isTurn ? ' seat-turn' : ''}${isYou ? ' seat-you' : ''}`} style={style}>
      <span className="seat-name">
        {isYou ? youLabel(name) : name}
        {view.dealer === seat ? (
          <span className="dealer-chip" title="Dealer">
            D
          </span>
        ) : null}
      </span>
      <span className="seat-stats">
        {call === null || call === undefined ? (
          isTurn && view.phase === 'calling' ? (
            'Thinking…'
          ) : (
            'No call yet'
          )
        ) : (
          <>
            Call <strong>{call}</strong>
            {isBigCall(call, view.config) ? <span className="big-chip">13</span> : null}
            <span className="seat-sep" aria-hidden="true" />
            Won <strong>{view.tricksWon[seat]}</strong>
          </>
        )}
      </span>
      {note ? <span className="seat-note">{note}</span> : null}
      {sideOff && view.config.sideOffAnnouncement ? (
        <span className="seat-flag">Side off</span>
      ) : null}
    </div>
  );
}

function TrickCard({
  play,
  position,
  n,
  won,
}: {
  play: PlayedCard;
  position: number;
  n: number;
  won: boolean;
}) {
  const angle = seatAngle(position, n);
  const style = { '--cos': Math.cos(angle), '--sin': Math.sin(angle) } as CSSProperties;
  return (
    <div className={`trick-card${won ? ' trick-card-won' : ''}`} style={style}>
      <PlayingCard card={parseCard(play.card)} />
    </div>
  );
}

/* ---------- Calling ---------- */

function CallPanel({ view, onCall }: { view: CallBridgeView; onCall: (value: number) => void }) {
  const threshold = bigCallThreshold(view.config.players);
  return (
    <div className="call-panel">
      <h2>Your call</h2>
      <p>How many tricks will you win?</p>
      <div className="call-grid">
        {view.callOptions.map((value) => {
          const big = view.config.bigCallBonus && value >= threshold;
          return (
            <button
              key={value}
              type="button"
              className={`call-btn${big ? ' call-btn-big' : ''}`}
              onClick={() => onCall(value)}
              aria-label={big ? `Call ${value}, big call worth 13 points` : `Call ${value}`}
            >
              {value}
            </button>
          );
        })}
      </div>
      {view.config.bigCallBonus ? (
        <p className="call-note">Gold calls are big calls: make one and score 13.</p>
      ) : null}
    </div>
  );
}

/* ---------- Your hand ---------- */

function Hand({
  view,
  me,
  holding,
  onPlay,
}: {
  view: CallBridgeView;
  me: number;
  holding: boolean;
  onPlay: (card: CardId) => void;
}) {
  const cards = sortHand(view.hand.map(parseCard));
  const legal = new Set(view.legal);
  const yourTurn = view.phase === 'playing' && view.turn === me && !holding;
  const count = cards.length;

  return (
    <div className="your-hand" style={{ '--count': Math.max(count, 1) } as CSSProperties}>
      <ul className="hand-row" aria-label={`Your hand, ${count} cards`}>
        {cards.map((card, i) => {
          const id = cardId(card);
          const playable = yourTurn && legal.has(id);
          return (
            <li key={id} className="hand-slot" style={{ '--i': i } as CSSProperties}>
              <button
                type="button"
                className={`hand-btn${playable ? ' hand-btn-playable' : ''}${yourTurn && !playable ? ' hand-btn-dim' : ''}`}
                disabled={!playable}
                onClick={() => onPlay(id)}
              >
                <PlayingCard card={card} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- Scores ---------- */

/** Total with a proper minus sign, e.g. "−3". */
function total(tenths: number): string {
  return formatPoints(tenths).replace('-', '−');
}

/** Round points with an explicit sign, e.g. "+4.2" or "−3". */
function signed(tenths: number): string {
  return tenths > 0 ? `+${formatPoints(tenths)}` : total(tenths);
}

function ScoreTable({
  view,
  names,
  me,
}: {
  view: CallBridgeView;
  names: string[];
  me: number | null;
}) {
  if (view.results.length === 0) return <p>No rounds finished yet.</p>;
  return (
    <div className="score-scroll">
      <table className="score-table">
        <thead>
          <tr>
            <th scope="col">Round</th>
            {names.map((name, seat) => (
              <th key={seat} scope="col">
                {seat === me ? 'You' : name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.results.map((r) => (
            <tr key={r.round}>
              <th scope="row">{r.round}</th>
              {r.points.map((p, seat) => (
                <td key={seat} className={p < 0 ? 'neg' : undefined}>
                  {signed(p)}
                  <span className="score-detail">
                    {r.calls[seat]}/{r.tricks[seat]}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {view.totals.map((t, seat) => (
              <td key={seat}>{total(t)}</td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="score-key">Small numbers show call / tricks won.</p>
    </div>
  );
}

interface RoundResultsProps {
  view: CallBridgeView;
  names: string[];
  me: number | null;
  canEnd: boolean;
  onNext: () => void;
  onEnd: () => void;
  gameOverActions: ReactNode;
}

function RoundResults({
  view,
  names,
  me,
  canEnd,
  onNext,
  onEnd,
  gameOverActions,
}: RoundResultsProps) {
  const last = view.results[view.results.length - 1];
  if (!last) return null;
  const over = view.phase === 'gameOver';
  const top = winners(view);
  const label = (s: number) => (s === me ? 'you' : (names[s] ?? ''));
  const title = over
    ? top.length > 1
      ? `It's a tie: ${top.map(label).join(' and ')}`
      : top[0] === me
        ? 'You win!'
        : `${names[top[0]!]} wins`
    : `Round ${last.round} results`;

  const order = names
    .map((name, seat) => ({ name, seat }))
    .sort((a, b) => (over ? (view.totals[b.seat] ?? 0) - (view.totals[a.seat] ?? 0) : 0));

  return (
    <Modal title={title}>
      <h2>{title}</h2>
      {over ? (
        <p>
          {PRESET_NAMES[detectPreset(view.config)]} rules, {view.results.length}{' '}
          {view.results.length === 1 ? 'round' : 'rounds'}.
        </p>
      ) : null}
      <table className="result-table">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Call</th>
            <th scope="col">Won</th>
            <th scope="col">{over ? 'Last round' : 'Points'}</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {order.map(({ name, seat }) => {
            const points = last.points[seat] ?? 0;
            return (
              <tr key={seat} className={seat === me ? 'you' : undefined}>
                <th scope="row">{seat === me ? youLabel(name) : name}</th>
                <td>{last.calls[seat]}</td>
                <td>{last.tricks[seat]}</td>
                <td className={points < 0 ? 'neg' : 'pos'}>{signed(points)}</td>
                <td>
                  <strong>{total(view.totals[seat] ?? 0)}</strong>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="modal-actions">
        {over ? (
          gameOverActions
        ) : me === null ? (
          <p className="modal-wait">Waiting for the players to start the next round.</p>
        ) : (
          <>
            {view.config.rounds === null && canEnd ? (
              <button type="button" className="btn btn-quiet-dark" onClick={onEnd}>
                End game
              </button>
            ) : null}
            <button type="button" className="btn btn-primary" onClick={onNext}>
              Next round
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
