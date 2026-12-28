/**
 * The table every trick-taking game shares: seats with avatars round the felt,
 * the deal animation, cards played to the middle, your hand, sounds, the turn timer
 * and reactions. Each game supplies its own parts (bid buttons, seat details,
 * status text, score sheets) through `TrickTableModel`.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cardId, parseCard, sortHand, type CardId, type Rank } from '@ace/engine-core';
import { PlayingCard } from '../../cards/PlayingCard';
import { Avatar, ComputerIcon, PencilIcon } from '../../ui/Avatar';
import { Modal } from '../../ui/Modal';
import { Crown } from '../../ui/Crown';
import { Fireworks } from './Fireworks';
import { RoundCrown } from './RoundCrown';
import { TopBar } from '../../ui/TopBar';
import { PORTRAIT_PHONE_QUERY, useMediaQuery } from '../../ui/gameMode';
import { RotateNotice } from '../../ui/RotateNotice';
import { sound, useSoundOn } from '../../ui/sound';
import { DealAnimation, arrivalTime, useDeal, type Deal } from './DealAnimation';
import './table.css';

export interface PlayedCard {
  seat: number;
  card: CardId;
}

export type SeatNote = 'bot' | 'away' | null;

/** Where the game is: players bidding/calling, passing cards, playing cards, or between rounds. */
export type TableStage = 'bid' | 'pass' | 'play' | 'roundOver' | 'gameOver';

export type PlayCue = 'cut' | 'queen' | 'heartsBroken';

/** What a game's round-end animation gets from the table. */
export interface RoundEndShow {
  /** Where a seat sits on the table (an angle, as for `seatAngle`). */
  angleOf: (seat: number) => number;
  onDone: () => void;
}

/**
 * The cue for the latest card in trick-taking games with spades as trumps: a cut is a
 * spade played when another suit was led.
 */
export function spadeCutCue(
  trick: readonly PlayedCard[],
  lastTrick: { plays: readonly PlayedCard[] } | null,
): PlayCue | null {
  const plays = trick.length > 0 ? trick : (lastTrick?.plays ?? []);
  const led = plays[0]?.card.charAt(1);
  const latest = plays.at(-1)?.card.charAt(1);
  return plays.length > 1 && latest === 'S' && led !== 'S' ? 'cut' : null;
}

/** Active stages: someone has to do something. */
const acting = (stage: TableStage) => stage === 'bid' || stage === 'pass' || stage === 'play';

/** Everything about the game that the shared table draws. Built by each game from its view. */
export interface TrickTableModel {
  players: number;
  round: number;
  /** "Round 3 of 5", "Round 3". */
  roundLabel: string;
  dealer: number;
  /** Play and dealing go clockwise (default: counter-clockwise). */
  clockwise?: boolean;
  stage: TableStage;
  turn: number | null;
  hand: readonly CardId[];
  handCounts: readonly number[];
  legal: readonly CardId[];
  trick: readonly PlayedCard[];
  lastTrick: { plays: readonly PlayedCard[]; winner: number } | null;
  /** Cards played so far this round (drives the card sound). */
  playedCount: number;
  /** Changes with every new deal. */
  dealKey: string;
  /** Nobody has bid yet: the cards were only just dealt. */
  freshDeal: boolean;
  /** At game over: did you win? (for the sound) */
  youWon: boolean;
  /** The status line when nothing shared (dealing, a trick being shown) takes priority. */
  status: string;
  /** The line under a seat's name (bid, tricks won, ...). */
  seatStats: (seat: number, turnNow: boolean) => ReactNode;
  /** A tag under the seat (e.g. "Side off"), shown once the cards are dealt. */
  seatFlag?: (seat: number) => ReactNode;
  /** Extra class on a seat (e.g. a team colour). */
  seatClass?: (seat: number) => string;
  /** Shown in the middle of the table when it's your turn to bid or call (or to pass cards). */
  bidPanel: ReactNode;
  /** Choosing cards from your hand (passing in Hearts): tap cards to pick them. */
  picking?: { selected: readonly CardId[]; toggle: (card: CardId) => void };
  /** Cards to mark in your hand (e.g. the ones you were just passed). */
  marked?: readonly CardId[];
  /**
   * When only part of a hand is dealt (29: four cards, then four more), the cards each
   * player gets now, and which of your cards are the new ones.
   */
  partialDeal?: { perPlayer: number; yours: readonly CardId[] } | null;
  /** Buttons just above your hand (29: Ask for trump, Marriage). */
  handActions?: ReactNode;
  /** Something kept on the table in the upper-left (29: the trump card). */
  tableCorner?: ReactNode;
  /** Shown for a moment just above your hand (29: your seventh card, the trump). */
  handOverlay?: ReactNode;
  /** Rank order for sorting your hand, lowest first (29: 7 8 Q K 10 A 9 J). */
  rankOrder?: readonly Rank[];
  /** A special sound for the card just played: a trump cut, the Q♠, hearts broken. */
  cue?: PlayCue | null;
  /** Seats that won the game: they get a crown. */
  winners?: readonly number[];
  /** Seats that won the round that just ended (a team, or several on a tie): a crown flies to them. */
  roundWinners?: readonly number[];
  /** Shown when a round ends, before the results (Hearts: shooting the moon). */
  roundEndShow?: ((show: RoundEndShow) => ReactNode) | null;
  /** Shown above the table (e.g. team scores). */
  scoreStrip?: ReactNode;
  /** The Scores dialog body. */
  scoreSheet: ReactNode;
  /** The end-of-round dialog (shown when a round or the game finishes). */
  roundResults: ReactNode;
}

export interface TrickTableProps {
  model: TrickTableModel;
  names: string[];
  avatars: string[];
  /** Your seat, or null if you're watching. */
  me: number | null;
  /** A finished trick is on display. */
  holding: boolean;
  seatNotes?: SeatNote[];
  play: (card: CardId) => void;
  /** Offline only: computer players wait while a dialog is open or cards are dealt. */
  setPaused?: (paused: boolean) => void;
  /** Online with a turn timer: when the current turn runs out (this device's clock). */
  turnDeadline?: number | null;
  /** Online only: emoji reactions. */
  reactions?: {
    items: { id: number; seat: number; emoji: string }[];
    choices: readonly string[];
    send: (emoji: number) => void;
  };
  /** Online only: change your own name and picture (tap your picture). */
  onEditProfile?: () => void;
  /** Leave the table. */
  onLeave: () => void;
  leaveWarning: string;
  /** Shown above the table, e.g. "Reconnecting…". */
  banner?: ReactNode;
}

export function TrickTable(props: TrickTableProps) {
  const { model, names, me, holding, setPaused } = props;
  const [showScores, setShowScores] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const upright = useMediaQuery(PORTRAIT_PHONE_QUERY);
  const n = model.players;

  const {
    deal,
    animated: dealtWithAnimation,
    skip: skipDeal,
  } = useDeal({
    key: model.dealKey,
    fresh: model.freshDeal,
    players: n,
    dealer: model.dealer,
    handCounts: model.handCounts,
    cardsNow: model.partialDeal ? model.partialDeal.perPlayer * n : undefined,
    clockwise: model.clockwise,
  });
  const dealing = deal !== null;

  useEffect(() => {
    setPaused?.(showScores || confirmLeave || upright || dealing);
  }, [setPaused, showScores, confirmLeave, upright, dealing]);

  const secondsLeft = useSecondsLeft(props.turnDeadline ?? null);
  useTableSounds(model, me, holding, dealing);
  const sweep = useTrickSweep(model, holding, me ?? 0);

  const roundEnded = (model.stage === 'roundOver' || model.stage === 'gameOver') && !holding;
  const bottom = me ?? 0;
  const angleOf = (seat: number) => seatAngle((seat - bottom + n) % n, n);

  // When a round ends while you watch: first the game's own show (the moon in Hearts),
  // then fireworks if the game is over, then the results. Rounds that had already
  // ended when you arrived (a reload, joining late) go straight to the results.
  const endKey = `${model.dealKey}:${model.stage}`;
  const [seenEnd, setSeenEnd] = useState<string | null>(roundEnded ? endKey : null);
  const [endStep, setEndStep] = useState<{ key: string; step: number }>({ key: '', step: 0 });
  const roundWinners = model.roundWinners ?? [];
  const steps: ('show' | 'roundCrown' | 'fireworks')[] = [];
  if (model.roundEndShow) steps.push('show');
  // A crown for the round's winner; at the end of the game the fireworks do that job.
  if (model.stage === 'roundOver' && roundWinners.length > 0 && roundWinners.length < n) {
    steps.push('roundCrown');
  }
  if (model.stage === 'gameOver' && (model.winners?.length ?? 0) > 0) steps.push('fireworks');
  const celebrating = roundEnded && seenEnd !== endKey && steps.length > 0;
  const step = endStep.key === endKey ? endStep.step : 0;
  const nextStep = () => {
    if (step + 1 >= steps.length) setSeenEnd(endKey);
    else setEndStep({ key: endKey, step: step + 1 });
  };
  const roundFinished = roundEnded && !celebrating;
  const winnersTitle = winnersText(model.winners ?? [], names, me);

  // The last finished trick, on request, until the next one finishes.
  const lastKey = model.lastTrick ? model.lastTrick.plays.map((p) => p.card).join('') : '';
  const [openLast, setOpenLast] = useState<string | null>(null);
  const canSeeLast = model.stage === 'play' && !holding && !dealing && model.lastTrick !== null;
  const showLast = canSeeLast && openLast === lastKey;
  const shownTrick = holding && model.lastTrick ? model.lastTrick.plays : model.trick;
  const trickWinner = holding && model.lastTrick ? model.lastTrick.winner : null;

  let status = model.status;
  if (dealing) status = 'Dealing the cards…';
  else if (holding && model.lastTrick) {
    const w = model.lastTrick.winner;
    status = w === me ? 'You win the trick.' : `${names[w] ?? ''} wins the trick.`;
  }

  return (
    <div className="page page-game">
      <TopBar />
      <RotateNotice />

      <main className="game">
        <div className="game-bar">
          <span className="round-label">{model.roundLabel}</span>
          <p className="game-status" role="status" aria-live="polite">
            {status}
            {secondsLeft !== null && model.turn === me && !dealing ? (
              <span className={`status-timer${secondsLeft <= 5 ? ' status-timer-low' : ''}`}>
                {' '}
                {secondsLeft}s
              </span>
            ) : null}
          </p>
          <div className="game-actions">
            {props.reactions ? <ReactionPicker reactions={props.reactions} /> : null}
            <SoundToggle />
            {canSeeLast ? (
              <button
                type="button"
                className={`btn btn-quiet${showLast ? ' btn-quiet-on' : ''}`}
                aria-expanded={showLast}
                onClick={() => setOpenLast(showLast ? null : lastKey)}
              >
                Last trick
              </button>
            ) : null}
            <button type="button" className="btn btn-quiet" onClick={() => setShowScores(true)}>
              Scores
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmLeave(true)}>
              Leave
            </button>
          </div>
        </div>
        {model.scoreStrip}
        {props.banner}

        <div className="felt" style={{ '--n': n } as CSSProperties}>
          {names.map((name, seat) => {
            const isTurn = !dealing && model.turn === seat && acting(model.stage);
            const angle = seatAngle((seat - bottom + n) % n, n);
            return (
              <Seat
                key={seat}
                angle={angle}
                name={name}
                avatar={props.avatars[seat] ?? ''}
                isYou={seat === me}
                isDealer={model.dealer === seat}
                isTurn={isTurn}
                note={props.seatNotes?.[seat] ?? null}
                secondsLeft={isTurn ? secondsLeft : null}
                stats={model.seatStats(seat, isTurn)}
                flag={dealing ? null : (model.seatFlag?.(seat) ?? null)}
                extraClass={[
                  model.seatClass?.(seat) ?? '',
                  trickWinner === seat ? 'seat-won' : '',
                ].join(' ')}
                crowned={model.stage === 'gameOver' && (model.winners ?? []).includes(seat)}
                onEdit={seat === me ? props.onEditProfile : undefined}
              />
            );
          })}

          {props.reactions?.items.map((r) => (
            <ReactionBubble key={r.id} emoji={r.emoji} position={(r.seat - bottom + n) % n} n={n} />
          ))}

          {sweep ? (
            <div className="trick trick-sweep" key={sweep.key} aria-hidden="true">
              {sweep.plays.map((play) => {
                const from = seatAngle((play.seat - bottom + n) % n, n);
                const to = seatAngle(sweep.winnerPosition, n);
                const style = {
                  '--cos': Math.cos(from),
                  '--sin': Math.sin(from),
                  '--to-cos': Math.cos(to),
                  '--to-sin': Math.sin(to),
                } as CSSProperties;
                return (
                  <div key={play.card} className="trick-card trick-card-sweep" style={style}>
                    <PlayingCard card={parseCard(play.card)} />
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="trick" aria-label="Cards on the table">
            {shownTrick.map((play) => {
              const angle = seatAngle((play.seat - bottom + n) % n, n);
              const style = { '--cos': Math.cos(angle), '--sin': Math.sin(angle) } as CSSProperties;
              return (
                <div
                  key={play.card}
                  className={`trick-card${play.seat === trickWinner ? ' trick-card-won' : ''}`}
                  style={style}
                >
                  <PlayingCard card={parseCard(play.card)} />
                </div>
              );
            })}
          </div>

          {!dealing ? model.bidPanel : null}

          {showLast && model.lastTrick ? (
            <LastTrickPanel
              trick={model.lastTrick}
              names={names}
              me={me}
              onClose={() => setOpenLast(null)}
            />
          ) : null}

          {celebrating && steps[step] === 'show' && model.roundEndShow
            ? model.roundEndShow({ angleOf, onDone: nextStep })
            : null}

          {celebrating && steps[step] === 'roundCrown' ? (
            <RoundCrown
              key={endKey}
              angles={roundWinners.map(angleOf)}
              caption={roundWinnersText(roundWinners, names, me)}
              onDone={nextStep}
            />
          ) : null}

          {deal ? (
            <DealAnimation
              key={deal.key}
              deal={deal}
              bottom={bottom}
              seatAngle={seatAngle}
              onSkip={skipDeal}
            />
          ) : null}

          {model.handActions && !dealing ? (
            <div className="hand-actions">{model.handActions}</div>
          ) : null}

          {model.tableCorner ? <div className="table-corner">{model.tableCorner}</div> : null}

          {model.handOverlay && !dealing ? (
            <div className="hand-overlay">{model.handOverlay}</div>
          ) : null}
        </div>

        {me !== null ? (
          <Hand
            model={model}
            me={me}
            holding={holding}
            deal={deal}
            dealtWithAnimation={dealtWithAnimation}
            onPlay={props.play}
          />
        ) : (
          <p className="watching-note">You're watching this game.</p>
        )}
      </main>

      {celebrating && steps[step] === 'fireworks' ? (
        <Fireworks key={endKey} title={winnersTitle} onDone={nextStep} />
      ) : null}

      {roundFinished ? model.roundResults : null}

      {showScores ? (
        <Modal title="Scores" onClose={() => setShowScores(false)}>
          <h2>Scores</h2>
          {model.scoreSheet}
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
          <p>{props.leaveWarning}</p>
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-quiet-dark"
              onClick={() => setConfirmLeave(false)}
            >
              Keep playing
            </button>
            <button type="button" className="btn btn-primary" onClick={props.onLeave}>
              Leave game
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/** "You win!", "Nadia wins!", "Nadia and Rafi win!" */
function winnersText(winners: readonly number[], names: string[], me: number | null): string {
  if (winners.length === 0) return '';
  const others = winners.filter((s) => s !== me).map((s) => names[s] ?? '');
  if (me !== null && winners.includes(me)) {
    return others.length === 0 ? 'You win!' : `You and ${others.join(' and ')} win!`;
  }
  return others.length === 1 ? `${others[0]} wins!` : `${others.join(' and ')} win!`;
}

/** "You win the round", "Nadia wins the round", "You and Rafi win the round" */
function roundWinnersText(winners: readonly number[], names: string[], me: number | null): string {
  const text = winnersText(winners, names, me).replace(/!$/, '');
  return `${text} the round`;
}

/** The last finished trick: each player's card and who took it. */
function LastTrickPanel({
  trick,
  names,
  me,
  onClose,
}: {
  trick: { plays: readonly PlayedCard[]; winner: number };
  names: string[];
  me: number | null;
  onClose: () => void;
}) {
  const winnerName = trick.winner === me ? 'You' : (names[trick.winner] ?? '');
  return (
    <section className="last-trick" aria-label="Last trick">
      <div className="last-trick-head">
        <h2>Last trick</h2>
        <span>{winnerName} took it</span>
        <button type="button" className="last-trick-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <ol className="last-trick-cards">
        {trick.plays.map((play) => (
          <li key={play.card} className={play.seat === trick.winner ? 'last-trick-won' : undefined}>
            <PlayingCard card={parseCard(play.card)} />
            <span className="last-trick-name">{play.seat === me ? 'You' : names[play.seat]}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- Seats ---------- */

/** "Anwar (you)", or just "You" if no name was entered. */
export function youLabel(name: string): string {
  return name === 'You' ? 'You' : `${name} (you)`;
}

/**
 * Seats go counter-clockwise from you at the bottom: the next player sits to your right.
 * `position` is the seat counted from you. Angles are in screen coordinates
 * (y points down), so 90° is the bottom.
 */
export function seatAngle(position: number, n: number): number {
  return ((90 - (position * 360) / n) * Math.PI) / 180;
}

interface SeatProps {
  angle: number;
  name: string;
  avatar: string;
  isYou: boolean;
  isDealer: boolean;
  isTurn: boolean;
  note: SeatNote;
  secondsLeft: number | null;
  stats: ReactNode;
  flag: ReactNode;
  extraClass: string;
  crowned: boolean;
  /** Your own seat, online: tap the picture to change your name and picture. */
  onEdit?: () => void;
}

function Seat(props: SeatProps) {
  const { angle, name, avatar, isYou, isTurn, note, secondsLeft } = props;
  const style = { '--cos': Math.cos(angle), '--sin': Math.sin(angle) } as CSSProperties;
  const classes = [
    'seat',
    isTurn ? 'seat-turn' : '',
    isYou ? 'seat-you' : '',
    props.crowned ? 'seat-crowned' : '',
    props.extraClass.trim(),
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} style={style}>
      {props.crowned ? <Crown className="seat-crown" /> : null}
      {avatar && props.onEdit ? (
        <button
          type="button"
          className="seat-edit"
          aria-label="Edit your name and picture"
          title="Edit your name and picture"
          onClick={props.onEdit}
        >
          <Avatar id={avatar} className="seat-avatar" />
          <span className="seat-edit-badge">
            <PencilIcon />
          </span>
        </button>
      ) : avatar ? (
        <Avatar id={avatar} className="seat-avatar" />
      ) : null}
      <div className="seat-info">
        <span className="seat-name">
          {isYou ? youLabel(name) : name}
          {props.isDealer ? (
            <span className="dealer-chip" title="Dealer">
              D
            </span>
          ) : null}
          {note === 'bot' ? (
            <span className="note-icon" title="Computer player" aria-label="Computer player">
              <ComputerIcon />
            </span>
          ) : note === 'away' ? (
            <span className="note-chip" title="Offline: the computer is playing for them">
              <ComputerIcon />
              Away
            </span>
          ) : null}
          {secondsLeft !== null ? (
            <span className={`timer-chip${secondsLeft <= 5 ? ' timer-chip-low' : ''}`}>
              {secondsLeft}s
            </span>
          ) : null}
        </span>
        <span className="seat-stats">{props.stats}</span>
        {props.flag}
      </div>
    </div>
  );
}

/* ---------- Your hand ---------- */

function Hand({
  model,
  me,
  holding,
  deal,
  dealtWithAnimation,
  onPlay,
}: {
  model: TrickTableModel;
  me: number;
  holding: boolean;
  /** While cards are being dealt: your cards arrive face down, then turn over. */
  deal: Deal | null;
  /** This hand came in with the deal animation (so the quick fly-in is not repeated). */
  dealtWithAnimation: boolean;
  onPlay: (card: CardId) => void;
}) {
  const cards = sortHand(model.hand.map(parseCard), { rankOrder: model.rankOrder });
  const legal = new Set(model.legal);
  const yourTurn = model.stage === 'play' && model.turn === me && !holding;
  const picking = model.picking;
  const picked = new Set(picking?.selected ?? []);
  const marked = new Set(model.marked ?? []);
  const count = cards.length;

  return (
    <div className="your-hand" style={{ '--count': Math.max(count, 1) } as CSSProperties}>
      {/* A new key each deal re-mounts the cards, which replays the deal animation. */}
      <ul
        key={`deal-${model.dealKey}`}
        className={`hand-row${deal ? ' hand-row-dealing' : dealtWithAnimation ? ' hand-row-dealt' : ''}`}
        aria-label={`Your hand, ${count} cards`}
      >
        {cards.map((card, i) => {
          const id = cardId(card);
          const fresh = model.partialDeal ? model.partialDeal.yours.indexOf(id) : i;
          if (deal && fresh >= 0) {
            const style = {
              '--i': i,
              '--arrive': `${arrivalTime(deal, me, fresh)}ms`,
              '--flip': `${deal.flipAt}ms`,
            } as CSSProperties;
            return (
              <li key={id} className="hand-slot" style={style}>
                <div className="deal-arrive">
                  <div className="deal-turn">
                    <div className="deal-turn-face">
                      <PlayingCard card={card} />
                    </div>
                    <div className="deal-turn-back">
                      <PlayingCard faceDown />
                    </div>
                  </div>
                </div>
              </li>
            );
          }
          if (picking) {
            const on = picked.has(id);
            return (
              <li key={id} className="hand-slot" style={{ '--i': i } as CSSProperties}>
                <button
                  type="button"
                  className={`hand-btn hand-btn-pickable${on ? ' hand-btn-picked' : ''}`}
                  aria-pressed={on}
                  onClick={() => picking.toggle(id)}
                >
                  <PlayingCard card={card} />
                </button>
              </li>
            );
          }
          const playable = yourTurn && legal.has(id);
          const classes = [
            'hand-btn',
            playable ? 'hand-btn-playable' : '',
            yourTurn && !playable ? 'hand-btn-dim' : '',
            marked.has(id) ? 'hand-btn-new' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li key={id} className="hand-slot" style={{ '--i': i } as CSSProperties}>
              <button
                type="button"
                className={classes}
                disabled={!playable}
                aria-label={marked.has(id) ? 'New card, passed to you' : undefined}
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

/* ---------- Turn timer, sounds, trick sweep ---------- */

/** Whole seconds until `deadline` (this device's clock), updated a few times a second. */
function useSecondsLeft(deadline: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [deadline]);
  if (deadline === null) return null;
  // `now` can be a moment old right after a new deadline arrives; never show more than 60s.
  return Math.max(0, Math.ceil((deadline - Math.max(now, deadline - 60_000)) / 1000));
}

/** Plays sounds when things happen at the table. */
function useTableSounds(
  model: TrickTableModel,
  me: number | null,
  holding: boolean,
  dealing: boolean,
) {
  const previous = useRef<{
    dealKey: string;
    played: number;
    holding: boolean;
    myTurn: boolean;
    stage: TableStage;
  } | null>(null);

  useEffect(() => {
    const myTurn = me !== null && model.turn === me && !holding && !dealing && acting(model.stage);
    const p = previous.current;
    if (!p || model.dealKey !== p.dealKey) {
      // The deal animation makes its own sounds, one per card.
      if (model.freshDeal && acting(model.stage) && !dealing) sound.deal(model.hand.length || 13);
    } else if (model.playedCount > p.played) {
      if (model.cue === 'cut') sound.cut();
      else if (model.cue === 'queen') sound.queen();
      else if (model.cue === 'heartsBroken') sound.heartsBroken();
      else sound.card();
    }
    if (p && holding && !p.holding && model.lastTrick) sound.trick(model.lastTrick.winner === me);
    if (myTurn && !p?.myTurn) sound.yourTurn();
    if (p && model.stage === 'gameOver' && p.stage !== 'gameOver') {
      if (model.youWon) sound.gameWon();
      else sound.gameLost();
    }
    previous.current = {
      dealKey: model.dealKey,
      played: model.playedCount,
      holding,
      myTurn,
      stage: model.stage,
    };
  }, [model, me, holding, dealing]);
}

interface Sweep {
  key: number;
  plays: readonly PlayedCard[];
  winnerPosition: number;
}

let sweepCounter = 0;

/** When a finished trick clears, its cards glide toward the player who won it. */
function useTrickSweep(model: TrickTableModel, holding: boolean, bottom: number): Sweep | null {
  const [prevHolding, setPrevHolding] = useState(holding);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  // Adjusting state while rendering (instead of in an effect) is React's recommended
  // way to respond to a prop change: https://react.dev/learn/you-might-not-need-an-effect
  if (holding !== prevHolding) {
    setPrevHolding(holding);
    if (!holding && model.lastTrick) {
      const n = model.players;
      setSweep({
        key: ++sweepCounter,
        plays: model.lastTrick.plays,
        winnerPosition: (model.lastTrick.winner - bottom + n) % n,
      });
    }
  }
  useEffect(() => {
    if (!sweep) return;
    const timer = setTimeout(() => setSweep(null), 480);
    return () => clearTimeout(timer);
  }, [sweep]);
  return sweep;
}

/* ---------- Buttons in the game bar ---------- */

function SoundToggle() {
  const [on, setOn] = useSoundOn();
  return (
    <button
      type="button"
      className="btn btn-quiet btn-icon"
      aria-pressed={on}
      aria-label={on ? 'Sound on. Tap to mute.' : 'Sound off. Tap to unmute.'}
      title={on ? 'Mute' : 'Unmute'}
      onClick={() => setOn(!on)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        {on ? (
          <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" className="icon-stroke" />
        ) : (
          <path d="M16 9l6 6M22 9l-6 6" className="icon-stroke" />
        )}
      </svg>
    </button>
  );
}

function ReactionPicker({ reactions }: { reactions: NonNullable<TrickTableProps['reactions']> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="reaction-picker">
      <button
        type="button"
        className="btn btn-quiet btn-icon"
        aria-expanded={open}
        aria-label="Send a reaction"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">😊</span>
      </button>
      {open ? (
        <div className="reaction-menu" role="menu">
          {reactions.choices.map((emoji, i) => (
            <button
              key={emoji}
              type="button"
              role="menuitem"
              className="reaction-choice"
              onClick={() => {
                reactions.send(i);
                setOpen(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ReactionBubble({ emoji, position, n }: { emoji: string; position: number; n: number }) {
  const angle = seatAngle(position, n);
  const style = { '--cos': Math.cos(angle), '--sin': Math.sin(angle) } as CSSProperties;
  return (
    <span className="reaction-bubble" style={style} aria-hidden="true">
      {emoji}
    </span>
  );
}
