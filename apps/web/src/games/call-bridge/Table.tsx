import type { ReactNode } from 'react';
import type { CardId } from '@ace/engine-core';
import {
  PRESET_NAMES,
  bigCallThreshold,
  detectPreset,
  formatPoints,
  isBigCall,
  winners,
  type CallBridgeView,
} from '@ace/call-bridge';
import { Modal } from '../../ui/Modal';
import { Crown } from '../../ui/Crown';
import {
  TrickTable,
  youLabel,
  type SeatNote,
  type TableStage,
  type TrickTableModel,
  spadeCutCue,
} from '../shared/TrickTable';
import { REDEAL_TEXT } from './rulesText';

export type { SeatNote };

/**
 * Everything the table needs, whether the game runs in this browser (vs computer)
 * or on the server (online room). The table itself doesn't know which.
 */
export interface TableController {
  view: CallBridgeView;
  names: string[];
  /** Avatar id per seat. */
  avatars: string[];
  /** Your seat, or null if you're watching. */
  me: number | null;
  /** A finished trick is on display. */
  holding: boolean;
  /** Marks a seat played by the computer, or a player who is offline. */
  seatNotes?: SeatNote[];
  /** Only the host (or you, offline) can end an open-ended game. */
  canEnd: boolean;
  call: (value: number) => void;
  play: (card: CardId) => void;
  nextRound: () => void;
  endGame: () => void;
  /** Offline only: computer players wait while a dialog is open. */
  setPaused?: (paused: boolean) => void;
  /** Online with a turn timer: when the current turn runs out (this device's clock). */
  turnDeadline?: number | null;
  /** Online only: emoji reactions. */
  reactions?: {
    items: { id: number; seat: number; emoji: string }[];
    choices: readonly string[];
    send: (emoji: number) => void;
  };
  /** Online only: change your own name and picture. */
  editProfile?: () => void;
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

const STAGE: Record<CallBridgeView['phase'], TableStage> = {
  calling: 'bid',
  playing: 'play',
  roundOver: 'roundOver',
  gameOver: 'gameOver',
};

export function CallBridgeTable({
  controller,
  gameOverActions,
  onLeave,
  leaveWarning,
  banner,
}: TableProps) {
  const { view, names, me } = controller;
  const model: TrickTableModel = {
    players: view.config.players,
    round: view.round,
    roundLabel:
      view.config.rounds === null
        ? `Round ${view.round}`
        : `Round ${view.round} of ${view.config.rounds}`,
    dealer: view.dealer,
    stage: STAGE[view.phase],
    turn: view.turn,
    hand: view.hand,
    handCounts: view.handCounts,
    legal: view.legal,
    trick: view.trick,
    lastTrick: view.lastTrick,
    playedCount: view.played.length,
    dealKey: `${view.round}-${view.redeals.length}`,
    freshDeal: view.phase === 'calling' && view.calls.every((c) => c === null),
    youWon: me !== null && winners(view).includes(me),
    cue: spadeCutCue(view.trick, view.lastTrick),
    roundWinners: roundWinnerSeats(view),
    winners: view.phase === 'gameOver' ? winners(view) : [],
    status: statusText(view, names, me),
    seatStats: (seat, turnNow) => {
      const call = view.calls[seat];
      if (call === null || call === undefined) {
        return turnNow && view.phase === 'calling' ? 'Thinking…' : 'No call yet';
      }
      return (
        <>
          Call <strong>{call}</strong>
          {isBigCall(call, view.config) ? <span className="big-chip">13</span> : null}
          <span className="seat-sep" aria-hidden="true" />
          Won <strong>{view.tricksWon[seat]}</strong>
        </>
      );
    },
    seatFlag: (seat) =>
      view.sideOff[seat] && view.config.sideOffAnnouncement ? (
        <span className="seat-flag">Side off</span>
      ) : null,
    bidPanel:
      view.callOptions.length > 0 ? <CallPanel view={view} onCall={controller.call} /> : null,
    scoreSheet: <ScoreTable view={view} names={names} me={me} />,
    roundResults: (
      <RoundResults
        view={view}
        names={names}
        me={me}
        canEnd={controller.canEnd}
        onNext={controller.nextRound}
        onEnd={controller.endGame}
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

/* ---------- Status line ---------- */

/** Whoever scored the most this round (everyone tied for the most). */
function roundWinnerSeats(view: CallBridgeView): number[] {
  const last = view.results.at(-1);
  if (!last || last.round !== view.round) return [];
  const best = Math.max(...last.points);
  return last.points.flatMap((p, seat) => (p === best ? [seat] : []));
}

function statusText(view: CallBridgeView, names: string[], me: number | null): string {
  const name = (seat: number | null) => (seat === null ? '' : (names[seat] ?? ''));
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
      {over ? <Crown className="result-crown" /> : null}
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
                <th scope="row">
                  {seat === me ? youLabel(name) : name}
                  {over && top.includes(seat) ? <Crown className="row-crown" /> : null}
                </th>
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
