import type { CSSProperties } from 'react';
import { cardId, type Card } from '@ace/engine-core';
import { PlayingCard } from './PlayingCard';
import './Hand.css';

interface HandProps {
  cards: readonly Card[];
  /** Changes on every new deal so the cards animate in again. */
  dealKey: string;
  /** Total fan angle in degrees. */
  spread?: number;
}

/**
 * Shows a hand of cards fanned out like you'd hold them.
 * Each card is rotated around a point below the hand, which gives the curve.
 */
export function Hand({ cards, dealKey, spread = 56 }: HandProps) {
  const n = cards.length;
  const step = n > 1 ? spread / (n - 1) : 0;
  return (
    <ul className="hand" aria-label={`Your hand, ${n} cards`} style={{ '--n': n } as CSSProperties}>
      {cards.map((card, i) => {
        const angle = -spread / 2 + i * step;
        const style = {
          '--angle': `${angle}deg`,
          '--i': i,
          '--offset': i - (n - 1) / 2,
        } as CSSProperties;
        return (
          <li key={`${dealKey}-${cardId(card)}`} className="hand-card" style={style}>
            <PlayingCard card={card} />
          </li>
        );
      })}
    </ul>
  );
}
