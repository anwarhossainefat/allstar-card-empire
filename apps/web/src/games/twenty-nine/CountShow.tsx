import { useEffect, useMemo, useRef, useState } from 'react';
import { parseCard, type CardId } from '@ace/engine-core';
import { cardPoints, partnerOf, teamOf, type TwentyNineView } from '@ace/twenty-nine';
import { PlayingCard } from '../../cards/PlayingCard';
import { sound } from '../../ui/sound';

const PER_CARD_MS = 70;
const NEW_PLAYER_PAUSE_MS = 320;
const HOLD_MS = 1500;

interface Step {
  card: CardId;
  team: 0 | 1;
  seat: number;
  /** First card of a new player's pile (a short pause before it). */
  newPile: boolean;
}

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** The order of counting: the bidder, their partner, then the two opponents. */
function countingSteps(view: TwentyNineView): Step[] {
  const bidder = view.bidder as number;
  const opponents = [0, 1, 2, 3].filter((s) => teamOf(s) !== teamOf(bidder));
  const steps: Step[] = [];
  for (const seat of [bidder, partnerOf(bidder), ...opponents]) {
    const cards = view.tricks
      .filter((t) => t.winner === seat)
      .flatMap((t) => t.plays.map((p) => p.card));
    cards.forEach((card, i) => steps.push({ card, team: teamOf(seat), seat, newPile: i === 0 }));
  }
  return steps;
}

/**
 * After the last trick: each team's won cards flip in one by one, fast, with a running
 * total. The bidder first, then their partner's cards are added to the same total, then
 * the opponents. It ends with the result against the target. Tap to skip.
 */
export function CountShow({
  view,
  names,
  me,
  onDone,
}: {
  view: TwentyNineView;
  names: string[];
  me: number | null;
  onDone: () => void;
}) {
  const { tricks, bidder: bidderSeat } = view;
  const steps = useMemo(
    () => countingSteps({ ...view, tricks, bidder: bidderSeat }),
    // Only the tricks and the bidder matter; the rest of the view can change freely.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tricks, bidderSeat],
  );
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  const [shown, setShown] = useState(() => (reducedMotion() ? steps.length : 0));

  useEffect(() => {
    if (shown >= steps.length) {
      const t = setTimeout(() => done.current(), HOLD_MS);
      return () => clearTimeout(t);
    }
    const next = steps[shown] as Step;
    const t = setTimeout(
      () => {
        if (cardPoints(next.card) > 0) sound.dealCard();
        setShown((n) => n + 1);
      },
      next.newPile && shown > 0 ? NEW_PLAYER_PAUSE_MS : PER_CARD_MS,
    );
    return () => clearTimeout(t);
  }, [shown, steps]);

  const bidder = view.bidder as number;
  const bidTeam = teamOf(bidder);
  const lastBonus = (team: number) => {
    if (!view.config.lastTrickPoint || shown < steps.length) return 0;
    const last = view.tricks.at(-1);
    return last && teamOf(last.winner) === team ? 1 : 0;
  };
  const totals = [0, 1].map(
    (team) =>
      steps
        .slice(0, shown)
        .reduce((sum, s) => sum + (s.team === team ? cardPoints(s.card) : 0), 0) + lastBonus(team),
  );
  const current = steps[Math.min(shown, steps.length - 1)];
  const finished = shown >= steps.length;
  const target = view.target ?? view.bid ?? 0;
  const made = (totals[bidTeam] as number) >= target;
  const who = (seat: number) => (seat === me ? 'Your' : `${names[seat]}’s`);
  const teamLabel = (team: number) =>
    [team, team + 2].map((s) => (s === me ? 'you' : names[s])).join(' & ');

  return (
    <div
      className="tn-count"
      role="button"
      tabIndex={0}
      aria-label="Counting the points. Tap to skip."
      onClick={() => done.current()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') done.current();
      }}
    >
      <div className="tn-count-dim" aria-hidden="true" />
      <div className="tn-count-panel">
        <p className="tn-count-title">
          {finished
            ? made
              ? `${totals[bidTeam]} of ${target} needed: made!`
              : `${totals[bidTeam]} of ${target} needed: missed.`
            : current
              ? `Counting ${who(current.seat)} tricks`
              : 'Counting'}
        </p>
        {[bidTeam, 1 - bidTeam].map((team) => {
          const cards = steps
            .map((s, i) => ({ ...s, i }))
            .filter((s) => s.team === team && s.i < shown);
          return (
            <div key={team} className={`tn-count-row team-score-${team}`}>
              <div className="tn-count-name">
                <strong>{team === bidTeam ? 'Bidders' : 'Opponents'}</strong>
                <span>{teamLabel(team)}</span>
              </div>
              <div className="tn-count-cards" aria-hidden="true">
                {cards.map((s) => (
                  <span
                    key={s.i}
                    className={`tn-count-card${cardPoints(s.card) > 0 ? ' tn-count-card-points' : ''}${s.newPile ? ' tn-count-card-pile' : ''}`}
                  >
                    <PlayingCard card={parseCard(s.card)} />
                  </span>
                ))}
              </div>
              <div className="tn-count-total">
                {totals[team]}
                {team === bidTeam ? <small>/ {target}</small> : null}
              </div>
            </div>
          );
        })}
        {finished && lastBonus(0) + lastBonus(1) > 0 ? (
          <p className="tn-count-note">Including 1 point for the last trick.</p>
        ) : null}
      </div>
    </div>
  );
}
