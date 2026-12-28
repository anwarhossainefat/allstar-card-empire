import type { ReactNode } from 'react';
import type { CardId } from '@ace/engine-core';
import { teamOf, teamSeats, type SpadesView, type Team, type TeamRound } from '@ace/spades';
import { Modal } from '../../ui/Modal';
import { Crown } from '../../ui/Crown';
import {
  TrickTable,
  type SeatNote,
  type TableStage,
  type TrickTableModel,
  spadeCutCue,
} from '../shared/TrickTable';
import './spades.css';

/** What the Spades table needs, whether the game runs here (vs computer) or online. */
export interface SpadesController {
  view: SpadesView;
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

interface SpadesTableProps {
  controller: SpadesController;
  gameOverActions: ReactNode;
  onLeave: () => void;
  leaveWarning: string;
  banner?: ReactNode;
}

const STAGE: Record<SpadesView['phase'], TableStage> = {
  bidding: 'bid',
  playing: 'play',
  roundOver: 'roundOver',
  gameOver: 'gameOver',
};

/** A minus sign that looks right, e.g. "−40". */
const num = (n: number) => n.toString().replace('-', '−');
const signed = (n: number) => (n > 0 ? `+${n}` : num(n));
const bagsText = (n: number) => `${n} ${n === 1 ? 'bag' : 'bags'}`;

/** "Your team" / "Opponents" from your seat; "Team 1" / "Team 2" when watching. */
function teamName(team: Team, me: number | null): string {
  if (me === null) return `Team ${team + 1}`;
  return teamOf(me) === team ? 'Your team' : 'Opponents';
}

function teamPlayers(team: Team, names: string[], me: number | null): string {
  return teamSeats(team)
    .map((s) => (s === me ? 'you' : (names[s] ?? '')))
    .join(' & ');
}

export function SpadesTable({
  controller,
  gameOverActions,
  onLeave,
  leaveWarning,
  banner,
}: SpadesTableProps) {
  const { view, names, me } = controller;
  const bidsIn = view.bids.every((b) => b !== null);
  const teams: Team[] = me !== null && teamOf(me) === 1 ? [1, 0] : [0, 1];

  const model: TrickTableModel = {
    players: 4,
    round: view.round,
    roundLabel: `Round ${view.round}`,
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
    youWon: me !== null && view.winner === teamOf(me),
    cue: spadeCutCue(view.trick, view.lastTrick),
    roundWinners: roundWinnerSeats(view, names.length),
    winners:
      view.phase === 'gameOver' && view.winner !== null
        ? names.map((_, seat) => seat).filter((seat) => teamOf(seat) === view.winner)
        : [],
    status: statusText(view, names, me),
    seatClass: (seat) => `seat-team seat-team-${teamOf(seat)}`,
    seatStats: (seat, turnNow) => {
      const bid = view.bids[seat];
      if (bid === null || bid === undefined) {
        return turnNow && view.phase === 'bidding' ? 'Thinking…' : 'No bid yet';
      }
      const won = view.tricksWon[seat] ?? 0;
      if (bid === 0) {
        return (
          <>
            <span className={`nil-chip${won > 0 ? ' nil-chip-broken' : ''}`}>Nil</span>
            {won > 0 ? (
              <>
                <span className="seat-sep" aria-hidden="true" />
                Won <strong>{won}</strong>
              </>
            ) : null}
          </>
        );
      }
      return (
        <>
          Bid <strong>{bid}</strong>
          <span className="seat-sep" aria-hidden="true" />
          Won <strong>{won}</strong>
        </>
      );
    },
    scoreStrip: (
      <div className="team-strip" aria-label="Team scores">
        {teams.map((team) => {
          const [a, b] = teamSeats(team);
          const bids = [view.bids[a], view.bids[b]];
          const bid = bids.reduce<number>((sum, x) => sum + (x ?? 0), 0);
          const won = (view.tricksWon[a] ?? 0) + (view.tricksWon[b] ?? 0);
          return (
            <div key={team} className={`team-score team-score-${team}`}>
              <span className="team-score-name">
                {teamName(team, me)}
                <span className="team-score-players">{teamPlayers(team, names, me)}</span>
              </span>
              <strong className="team-score-total">{num(view.scores[team])}</strong>
              <span className="team-score-detail">
                {bagsText(view.bags[team])}
                {bidsIn && view.phase === 'playing' ? ` · bid ${bid}, won ${won}` : ''}
              </span>
            </div>
          );
        })}
      </div>
    ),
    bidPanel:
      view.bidOptions.length > 0 ? (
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

/** Both players of the team that scored more this round (none on a tie). */
function roundWinnerSeats(view: SpadesView, players: number): number[] {
  const last = view.results.at(-1);
  if (!last || last.round !== view.round) return [];
  const [a, b] = [last.teams[0].points, last.teams[1].points];
  if (a === b) return [];
  const team = a > b ? 0 : 1;
  return Array.from({ length: players }, (_, s) => s).filter((s) => teamOf(s) === team);
}

function statusText(view: SpadesView, names: string[], me: number | null): string {
  const name = (seat: number | null) => (seat === null ? '' : (names[seat] ?? ''));
  switch (view.phase) {
    case 'bidding':
      return view.turn === me ? 'Your bid.' : `${name(view.turn)} is bidding.`;
    case 'playing':
      if (view.turn !== me) return `${name(view.turn)} is playing.`;
      if (view.trick.length === 0) {
        return view.spadesBroken
          ? 'Your lead. Play any card.'
          : "Your lead. Spades aren't broken yet.";
      }
      return 'Your turn. Tap a highlighted card.';
    case 'roundOver':
      return 'Round over.';
    case 'gameOver':
      return 'Game over.';
  }
}

/* ---------- Bidding ---------- */

function BidPanel({
  view,
  names,
  onBid,
}: {
  view: SpadesView;
  names: string[];
  onBid: (value: number) => void;
}) {
  const partner = (view.seat + 2) % 4;
  const partnerBid = view.bids[partner];
  const numbers = view.bidOptions.filter((v) => v > 0);
  return (
    <div className="call-panel bid-panel">
      <h2>Your bid</h2>
      <p>
        {partnerBid === null || partnerBid === undefined
          ? 'How many tricks will you win? Your partner’s bid is added to yours.'
          : partnerBid === 0
            ? `${names[partner]} bid Nil. You’ll need to cover them.`
            : `${names[partner]} bid ${partnerBid}. How many will you add?`}
      </p>
      <div className="call-grid bid-grid">
        {numbers.map((value) => (
          <button
            key={value}
            type="button"
            className="call-btn"
            onClick={() => onBid(value)}
            aria-label={`Bid ${value}`}
          >
            {value}
          </button>
        ))}
      </div>
      {view.bidOptions.includes(0) ? (
        <button type="button" className="call-btn nil-btn" onClick={() => onBid(0)}>
          Nil <span>win no tricks: +100, or −100</span>
        </button>
      ) : null}
    </div>
  );
}

/* ---------- Scores ---------- */

function ScoreSheet({ view, names, me }: { view: SpadesView; names: string[]; me: number | null }) {
  if (view.results.length === 0) return <p>No rounds finished yet.</p>;
  const teams: Team[] = [0, 1];
  return (
    <div className="score-scroll">
      <table className="score-table">
        <thead>
          <tr>
            <th scope="col">Round</th>
            {teams.map((t) => (
              <th key={t} scope="col">
                {teamName(t, me)}
                <span className="score-detail">{teamPlayers(t, names, me)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.results.map((r) => (
            <tr key={r.round}>
              <th scope="row">{r.round}</th>
              {r.teams.map((t, i) => (
                <td key={i} className={t.points < 0 ? 'neg' : undefined}>
                  {signed(t.points)}
                  <span className="score-detail">{teamRoundLine(t)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {teams.map((t) => (
              <td key={t}>
                {num(view.scores[t])}
                <span className="score-detail">{bagsText(view.bags[t])}</span>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="score-key">Small numbers show bid / won. First to {view.config.target} wins.</p>
    </div>
  );
}

function teamRoundLine(t: TeamRound): string {
  const parts: string[] = [];
  if (t.bid > 0) parts.push(`${t.bid}/${t.tricks}`);
  for (const n of t.nils) parts.push(n.made ? 'Nil ✓' : 'Nil ✗');
  if (t.bagPenalty < 0) parts.push('bag penalty');
  return parts.join(', ');
}

function RoundResults({
  view,
  names,
  me,
  onNext,
  gameOverActions,
}: {
  view: SpadesView;
  names: string[];
  me: number | null;
  onNext: () => void;
  gameOverActions: ReactNode;
}) {
  const last = view.results[view.results.length - 1];
  if (!last) return null;
  const over = view.phase === 'gameOver';
  const winner = view.winner;
  const title =
    over && winner !== null
      ? me !== null && teamOf(me) === winner
        ? 'Your team wins!'
        : `${teamPlayers(winner, names, me).replace(/^you/, 'You')} win`
      : `Round ${last.round} results`;
  const order: Team[] = me !== null && teamOf(me) === 1 ? [1, 0] : [0, 1];

  const row = (label: string, cell: (t: TeamRound) => ReactNode) => (
    <tr>
      <th scope="row">{label}</th>
      {order.map((team) => (
        <td key={team}>{cell(last.teams[team])}</td>
      ))}
    </tr>
  );

  return (
    <Modal title={title}>
      {over ? <Crown className="result-crown" /> : null}
      <h2>{title}</h2>
      {over ? (
        <p>
          {view.results.length} {view.results.length === 1 ? 'round' : 'rounds'}. Final score{' '}
          {order.map((t) => num(view.scores[t])).join(' to ')}.
        </p>
      ) : null}
      <table className="result-table spades-result">
        <thead>
          <tr>
            <th scope="col" />
            {order.map((team) => (
              <th
                key={team}
                scope="col"
                className={me !== null && teamOf(me) === team ? 'you' : undefined}
              >
                {teamName(team, me)}
                <span className="score-detail">{teamPlayers(team, names, me)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row('Bid / won', (t) => (t.bid > 0 ? `${t.bid} / ${t.tricks}` : '—'))}
          {row('Bid points', (t) => (
            <Points n={t.bidPoints} />
          ))}
          {last.teams.some((t) => t.nils.length > 0)
            ? row('Nil', (t) =>
                t.nils.length === 0 ? (
                  '—'
                ) : (
                  <>
                    {t.nils.map((n) => (
                      <span key={n.seat} className="nil-line">
                        {n.seat === me ? 'You' : names[n.seat]} {n.made ? 'made it' : 'failed'}
                      </span>
                    ))}
                    <Points n={t.nilPoints} />
                  </>
                ),
              )
            : null}
          {row('Bags', (t) => (t.bagsGained > 0 ? `+${t.bagsGained}` : '0'))}
          {last.teams.some((t) => t.bagPenalty < 0)
            ? row('Bag penalty', (t) => (t.bagPenalty < 0 ? <Points n={t.bagPenalty} /> : '—'))
            : null}
          {row('This round', (t) => (
            <Points n={t.points} strong />
          ))}
          {row('Total', (t) => (
            <>
              <strong>{num(t.score)}</strong>
              <span className="score-detail">{bagsText(t.bags)}</span>
            </>
          ))}
        </tbody>
      </table>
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

function Points({ n, strong }: { n: number; strong?: boolean }) {
  const text = signed(n);
  return <span className={n < 0 ? 'neg' : 'pos'}>{strong ? <strong>{text}</strong> : text}</span>;
}
