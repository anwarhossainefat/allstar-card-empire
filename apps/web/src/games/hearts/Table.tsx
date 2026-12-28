import { useState, type ReactNode } from 'react';
import type { CardId } from '@ace/engine-core';
import { QUEEN_OF_SPADES, currentWinner, type HeartsView } from '@ace/hearts';
import { Modal } from '../../ui/Modal';
import { Crown } from '../../ui/Crown';
import {
  TrickTable,
  youLabel,
  type SeatNote,
  type PlayCue,
  type TableStage,
  type TrickTableModel,
} from '../shared/TrickTable';
import { MoonShow } from './MoonShow';
import { cardText } from './rulesText';
import './hearts.css';

/** What the Hearts table needs, whether the game runs here (vs computer) or online. */
export interface HeartsController {
  view: HeartsView;
  names: string[];
  avatars: string[];
  me: number | null;
  holding: boolean;
  seatNotes?: SeatNote[];
  pass: (cards: CardId[]) => void;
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

interface HeartsTableProps {
  controller: HeartsController;
  gameOverActions: ReactNode;
  onLeave: () => void;
  leaveWarning: string;
  banner?: ReactNode;
}

const STAGE: Record<HeartsView['phase'], TableStage> = {
  passing: 'pass',
  playing: 'play',
  roundOver: 'roundOver',
  gameOver: 'gameOver',
};

const DIRECTION_WORD = { left: 'on your left', right: 'on your right', none: '' } as const;

const pointsText = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/** "Rafi and Tanvir", "Rafi, Mitu and Tanvir". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Who took the queen of spades this round (from the finished tricks). */
function queenTaker(view: HeartsView): number | null {
  const trick = view.tricks.find((t) => t.some((p) => p.card === QUEEN_OF_SPADES));
  return trick ? (currentWinner(trick)?.seat ?? null) : null;
}

export function HeartsTable({
  controller,
  gameOverActions,
  onLeave,
  leaveWarning,
  banner,
}: HeartsTableProps) {
  const { view, names, me } = controller;
  const n = view.config.players;
  const needToPass = me !== null && view.phase === 'passing' && view.myPass === null;

  // Cards picked to pass. Remembered per round, so a new round starts with none.
  const [picked, setPicked] = useState<{ round: number; cards: CardId[] }>({
    round: view.round,
    cards: [],
  });
  const selected = needToPass && picked.round === view.round ? picked.cards : [];
  const toggle = (card: CardId) => {
    const current = picked.round === view.round ? picked.cards : [];
    const cards = current.includes(card)
      ? current.filter((c) => c !== card)
      : current.length < view.config.passCount
        ? [...current, card]
        : // Already full: the newest pick replaces the oldest.
          [...current.slice(1), card];
    setPicked({ round: view.round, cards });
  };

  const queen = queenTaker(view);

  const model: TrickTableModel = {
    players: n,
    round: view.round,
    roundLabel: `Round ${view.round} · to ${view.config.target}`,
    dealer: view.dealer,
    stage: STAGE[view.phase],
    // While passing, the "turn" is yours until you've passed (for the glow and the timer).
    turn: view.phase === 'passing' ? (needToPass ? me : null) : view.turn,
    hand: view.hand,
    handCounts: view.handCounts,
    legal: view.legal,
    trick: view.trick,
    lastTrick: view.lastTrick,
    playedCount: view.played.length,
    dealKey: String(view.round),
    freshDeal:
      view.played.length === 0 &&
      (view.phase === 'passing' ? view.passed.every((p) => !p) : view.passDirection === 'none'),
    youWon: me !== null && view.winner === me,
    cue: heartsCue(view),
    roundWinners: roundWinnerSeats(view),
    winners: view.phase === 'gameOver' && view.winner !== null ? [view.winner] : [],
    roundEndShow: moonShow(view, names, me),
    status: statusText(view, names, me),
    seatStats: (seat) => {
      const score = view.scores[seat] ?? 0;
      if (view.phase === 'passing') {
        return (
          <>
            Score <strong>{score}</strong>
            <span className="seat-sep" aria-hidden="true" />
            {view.passed[seat] ? (
              <span className="passed-mark">Passed</span>
            ) : (
              <span className="choosing-mark">Choosing…</span>
            )}
          </>
        );
      }
      return (
        <>
          Score <strong>{score}</strong>
          <span className="seat-sep" aria-hidden="true" />
          <span
            className="taken-points"
            title="Points taken this round"
            aria-label={`${pointsText(view.taken[seat] ?? 0)} this round`}
          >
            <span className="taken-heart" aria-hidden="true">
              ♥
            </span>
            <strong aria-hidden="true">{view.taken[seat] ?? 0}</strong>
          </span>
        </>
      );
    },
    seatFlag: (seat) =>
      queen === seat && view.phase === 'playing' ? (
        <span className="queen-flag" title="Took the queen of spades: 13 points">
          Q♠ taken
        </span>
      ) : null,
    bidPanel:
      me !== null && view.phase === 'passing' ? (
        <PassPanel
          view={view}
          names={names}
          selected={selected}
          onPass={() => {
            controller.pass(selected);
            setPicked({ round: view.round, cards: [] });
          }}
        />
      ) : null,
    picking: needToPass ? { selected, toggle } : undefined,
    marked: view.phase === 'playing' && view.tricks.length === 0 ? view.received : [],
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

/** Whoever added the fewest points this round (the shooter, after a moon). */
function roundWinnerSeats(view: HeartsView): number[] {
  const last = view.results.at(-1);
  if (!last || last.round !== view.round) return [];
  const best = Math.min(...last.points);
  return last.points.flatMap((p, seat) => (p === best ? [seat] : []));
}

/** The Q♠ landing, or the first heart of the round. */
function heartsCue(view: HeartsView): PlayCue | null {
  const latest = view.played.at(-1);
  if (!latest) return null;
  if (latest === QUEEN_OF_SPADES) return 'queen';
  const isHeart = (c: CardId) => c.charAt(1) === 'H';
  return isHeart(latest) && !view.played.slice(0, -1).some(isHeart) ? 'heartsBroken' : null;
}

/** The moon animation, when the round just ended with someone taking every point. */
function moonShow(
  view: HeartsView,
  names: string[],
  me: number | null,
): TrickTableModel['roundEndShow'] {
  const last = view.results.at(-1);
  const ended = view.phase === 'roundOver' || view.phase === 'gameOver';
  if (!ended || !last || last.round !== view.round || last.moon === null) return null;
  const shooter = last.moon;
  const caption = shooter === me ? 'You shot the moon!' : `${names[shooter]} shot the moon!`;
  return ({ angleOf, onDone }) => (
    <MoonShow
      shooterAngle={angleOf(shooter)}
      otherAngles={names
        .map((_, s) => s)
        .filter((s) => s !== shooter)
        .map(angleOf)}
      points={view.roundMax}
      caption={caption}
      onDone={onDone}
    />
  );
}

function statusText(view: HeartsView, names: string[], me: number | null): string {
  const name = (seat: number | null) => (seat === null ? '' : (names[seat] ?? ''));
  switch (view.phase) {
    case 'passing': {
      if (me !== null && view.myPass === null && view.passTo !== null) {
        return `Choose ${view.config.passCount} to pass to ${name(view.passTo)}.`;
      }
      const waiting = view.passed.flatMap((p, s) => (p ? [] : [name(s)]));
      return `Waiting for ${listNames(waiting)} to pass.`;
    }
    case 'playing': {
      const firstTrick = view.tricks.length === 0 && view.trick.length === 0;
      if (view.turn !== me) {
        if (firstTrick && view.passDirection === 'none') {
          return `No passing this round. ${name(view.turn)} leads.`;
        }
        if (view.tricks.length === 0 && view.received.length > 0) {
          return `${name(view.turn)} is playing. Your new cards are marked.`;
        }
        return `${name(view.turn)} is playing.`;
      }
      if (view.trick.length === 0) {
        if (firstTrick) return `Your lead. Start with the ${cardText(view.firstLead)}.`;
        return view.heartsBroken ? 'Your lead.' : "Your lead. Hearts aren't broken yet.";
      }
      return 'Your turn. Tap a highlighted card.';
    }
    case 'roundOver':
      return 'Round over.';
    case 'gameOver':
      return 'Game over.';
  }
}

/* ---------- Passing ---------- */

function PassPanel({
  view,
  names,
  selected,
  onPass,
}: {
  view: HeartsView;
  names: string[];
  selected: readonly CardId[];
  onPass: () => void;
}) {
  const count = view.config.passCount;
  const to = view.passTo === null ? '' : (names[view.passTo] ?? '');
  const where = DIRECTION_WORD[view.passDirection];

  if (view.myPass !== null) {
    const waiting = view.passed.flatMap((p, s) => (p ? [] : [names[s] ?? '']));
    return (
      <div className="call-panel pass-panel pass-panel-done" role="status">
        <p>
          Your cards are going to {to}. Waiting for {listNames(waiting)}.
        </p>
      </div>
    );
  }

  const ready = selected.length === count;
  return (
    <div className="call-panel pass-panel">
      <h2>
        Pass {count} {count === 1 ? 'card' : 'cards'} to {to}
      </h2>
      <p>{where ? `${to} sits ${where}. ` : ''}Tap cards in your hand to pick them.</p>
      <div className="pass-slots" aria-label={`${selected.length} of ${count} chosen`}>
        {Array.from({ length: count }, (_, i) => {
          const card = selected[i];
          return (
            <span key={i} className={`pass-slot${card ? ' pass-slot-full' : ''}`}>
              {card ? cardText(card) : ''}
            </span>
          );
        })}
      </div>
      <button type="button" className="btn btn-primary" disabled={!ready} onClick={onPass}>
        {ready ? `Pass to ${to}` : `Choose ${count - selected.length} more`}
      </button>
    </div>
  );
}

/* ---------- Scores ---------- */

function ScoreSheet({ view, names, me }: { view: HeartsView; names: string[]; me: number | null }) {
  if (view.results.length === 0) return <p>No rounds finished yet.</p>;
  const seats = names.map((_, s) => s);
  const low = Math.min(...view.scores);
  return (
    <div className="score-scroll">
      <table className="score-table">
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
              <th scope="row">{r.round}</th>
              {seats.map((s) => (
                <td key={s}>
                  +{r.points[s]}
                  {r.moon === s ? <span className="score-detail">shot the moon</span> : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {seats.map((s) => (
              <td key={s} className={view.scores[s] === low ? 'hearts-low' : undefined}>
                {view.scores[s]}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="score-key">Lowest score wins when someone reaches {view.config.target}.</p>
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
  view: HeartsView;
  names: string[];
  me: number | null;
  onNext: () => void;
  gameOverActions: ReactNode;
}) {
  const last = view.results[view.results.length - 1];
  if (!last) return null;
  const over = view.phase === 'gameOver';
  const who = (seat: number) => (seat === me ? 'You' : (names[seat] ?? ''));
  const title =
    over && view.winner !== null
      ? view.winner === me
        ? 'You win!'
        : `${names[view.winner]} wins`
      : `Round ${last.round} results`;
  const seats = names.map((_, s) => s);
  // At the end, list players from best to worst.
  const order = over
    ? seats.slice().sort((a, b) => (last.scores[a] ?? 0) - (last.scores[b] ?? 0))
    : seats;
  const low = Math.min(...last.scores);
  const reached = last.scores.some((s) => s >= view.config.target);
  const tie = !over && reached && last.scores.filter((s) => s === low).length > 1;

  return (
    <Modal title={title}>
      {over ? <Crown className="result-crown" /> : null}
      <h2>{title}</h2>
      {last.moon !== null ? (
        <p className="moon-note">
          {last.moon === me ? 'You shot the moon!' : `${names[last.moon]} shot the moon!`} Everyone
          else gets {view.roundMax}.
        </p>
      ) : null}
      {over ? (
        <p>
          {view.results.length} {view.results.length === 1 ? 'round' : 'rounds'}, lowest score wins.
        </p>
      ) : null}
      {tie ? (
        <p className="moon-note">
          Someone reached {view.config.target}, but the lowest score is tied. One more round.
        </p>
      ) : null}
      <table className="result-table hearts-result">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Taken</th>
            <th scope="col">This round</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {order.map((s) => (
            <tr key={s} className={s === me ? 'you' : undefined}>
              <th scope="row">
                {s === me ? youLabel(names[s] ?? 'You') : who(s)}
                {over && view.winner === s ? <Crown className="row-crown" /> : null}
              </th>
              <td>{pointsText(last.taken[s] ?? 0)}</td>
              <td>+{last.points[s]}</td>
              <td className={last.scores[s] === low ? 'hearts-low' : undefined}>
                <strong>{last.scores[s]}</strong>
              </td>
            </tr>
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
