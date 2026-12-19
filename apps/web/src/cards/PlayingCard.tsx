import { cardId, cardName, RANKS, SUITS, type Card } from '@ace/engine-core';

/**
 * The ACE deck: one painted image per card, plus the crest card back.
 * Images live in /public/cards and are named by card id (AS.webp, TD.webp, ...).
 * The card is 731 × 1022 (the classic 2.5" × 3.5" shape) and scales to its container.
 */

export const CARD_ASPECT = 731 / 1022;
export const CARD_BACK_URL = '/cards/back.webp';

export function cardImageUrl(card: Card): string {
  return `/cards/${cardId(card)}.webp`;
}

/** Fetch every card image in the background so the first deal shows no gaps. */
export function preloadCards(): void {
  const urls = [CARD_BACK_URL];
  for (const suit of SUITS) for (const rank of RANKS) urls.push(`/cards/${rank}${suit}.webp`);
  for (const url of urls) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}

interface PlayingCardProps {
  card?: Card;
  /** Show the back instead of the face (or pass no card at all). */
  faceDown?: boolean;
  className?: string;
}

export function PlayingCard({ card, faceDown = false, className }: PlayingCardProps) {
  const showFace = card !== undefined && !faceDown;
  return (
    <img
      className={className ? `playing-card ${className}` : 'playing-card'}
      src={showFace ? cardImageUrl(card) : CARD_BACK_URL}
      alt={showFace ? cardName(card) : 'Face-down card'}
      width={330}
      height={461}
      draggable={false}
      decoding="async"
    />
  );
}
