import { useEffect, useState, type CSSProperties } from 'react';
import { DEAL_TIMING, dealTimeline } from '@ace/protocol';
import { PlayingCard } from '../../cards/PlayingCard';
import { useMediaQuery } from '../../ui/gameMode';
import { sound } from '../../ui/sound';

/** A deal in progress: who gets each card, and when your hand turns over. */
export interface Deal {
  key: string;
  /** Seat that receives the first card (the player after the dealer). */
  first: number;
  /** 1: the next seat gets the next card (counter-clockwise); players − 1: clockwise. */
  step: number;
  players: number;
  cards: number;
  flipAt: number;
  total: number;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Time (ms from the start of the deal) at which `seat` receives its k-th card. */
export function arrivalTime(deal: Deal, seat: number, k: number): number {
  const n = deal.players;
  const turn = ((((seat - deal.first) * (deal.step === 1 ? 1 : -1)) % n) + n) % n;
  return (k * deal.players + turn) * DEAL_TIMING.perCard + DEAL_TIMING.flight;
}

/** What the deal animation needs to know about the current hand. */
export interface DealInfo {
  /** Changes with every new deal (round number, plus redeals). */
  key: string;
  /** Nobody has called or bid yet: the cards were only just dealt. */
  fresh: boolean;
  players: number;
  dealer: number;
  /** Cards in each player's hand. */
  handCounts: readonly number[];
  /** Cards dealt now, when only part of a hand is dealt (29 deals four, then four more). */
  cardsNow?: number;
  /** Cards go round clockwise (the seat on your left gets the next card). */
  clockwise?: boolean;
}

/**
 * Starts a deal animation whenever a fresh hand is dealt (a new round or a redeal),
 * and ends it when the cards are in, or when the player taps to skip.
 * Rejoining a round that's already under way shows the cards straight away.
 */
export function useDeal(info: DealInfo) {
  const reduced = useMediaQuery(REDUCED_MOTION);
  const { key, fresh } = info;
  const [seen, setSeen] = useState<string | null>(null);
  const [deal, setDeal] = useState<Deal | null>(null);
  /** The hand that was dealt with the animation (stays set after it ends). */
  const [animatedKey, setAnimatedKey] = useState<string | null>(null);

  // Adjust state while rendering (not in an effect) when a new hand arrives.
  if (key !== seen) {
    setSeen(key);
    if (fresh && !reduced) {
      const { players } = info;
      const cards = info.cardsNow ?? info.handCounts.reduce((a, b) => a + b, 0);
      const step = info.clockwise ? players - 1 : 1;
      const first = (info.dealer + step) % players;
      setDeal({ key, first, step, players, cards, ...dealTimeline(cards) });
      setAnimatedKey(key);
    } else {
      setDeal(null);
    }
  }

  useEffect(() => {
    if (!deal) return;
    let sent = 0;
    const tick = setInterval(() => {
      sound.dealCard();
      sent += 1;
      if (sent >= deal.cards) clearInterval(tick);
    }, DEAL_TIMING.perCard);
    const flip = setTimeout(() => sound.flip(), deal.flipAt);
    const done = setTimeout(() => setDeal(null), deal.total);
    return () => {
      clearInterval(tick);
      clearTimeout(flip);
      clearTimeout(done);
    };
  }, [deal]);

  return { deal, animated: animatedKey === key, skip: () => setDeal(null) };
}

/** The deck in the middle and the face-down cards flying out to every seat. */
export function DealAnimation({
  deal,
  bottom,
  seatAngle,
  onSkip,
}: {
  deal: Deal;
  /** Your seat (drawn at the bottom). */
  bottom: number;
  seatAngle: (position: number, n: number) => number;
  onSkip: () => void;
}) {
  const n = deal.players;
  const flights = Array.from({ length: deal.cards }, (_, i) => {
    const seat = (deal.first + i * deal.step) % n;
    const position = (seat - bottom + n) % n;
    const angle = seatAngle(position, n);
    const k = Math.floor(i / n);
    const style = {
      '--cos': Math.cos(angle),
      '--sin': Math.sin(angle),
      '--delay': `${i * DEAL_TIMING.perCard}ms`,
      '--fly': `${DEAL_TIMING.flight}ms`,
      // A little scatter so each seat's pile looks hand-dealt.
      '--rot': `${((i * 37) % 17) - 8}deg`,
      '--nudge': `${(k % 3) - 1}px`,
    } as CSSProperties;
    return (
      <div
        key={i}
        className={`deal-fly${position === 0 ? ' deal-fly-you' : ''}`}
        style={style}
        aria-hidden="true"
      >
        <PlayingCard faceDown />
      </div>
    );
  });

  const deckStyle = {
    '--deck-out': `${(deal.cards - 1) * DEAL_TIMING.perCard + 60}ms`,
    '--fade-at': `${deal.flipAt}ms`,
  } as CSSProperties;

  return (
    <div className="deal" style={deckStyle}>
      <div className="deal-deck" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="deal-deck-card" style={{ '--d': i } as CSSProperties}>
            <PlayingCard faceDown />
          </div>
        ))}
      </div>
      {flights}
      <button type="button" className="deal-skip" onClick={onSkip}>
        <span>Dealing… tap to skip</span>
      </button>
    </div>
  );
}
