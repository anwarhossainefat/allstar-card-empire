import { useId } from 'react';
import { RANK_LABEL, cardName, isRed, type Card, type Rank } from '@ace/engine-core';
import { SuitShape } from './SuitShape';

/**
 * An original playing-card design, drawn entirely in SVG.
 * The card is 100 × 140 units (the classic 2.5" × 3.5" proportion) and scales
 * to whatever width its container gives it.
 */

const W = 100;
const H = 140;

// Pip columns and rows for number cards.
const L = 31;
const C = 50;
const R = 69;
const TOP = 32;
const BOTTOM = 108;
const MID = 70;
const ROW4 = [32, 57.3, 82.7, 108] as const;

type Pip = readonly [x: number, y: number];

/** Traditional pip layouts for 2–10. */
const PIP_LAYOUTS: Partial<Record<Rank, readonly Pip[]>> = {
  '2': [
    [C, TOP],
    [C, BOTTOM],
  ],
  '3': [
    [C, TOP],
    [C, MID],
    [C, BOTTOM],
  ],
  '4': [
    [L, TOP],
    [R, TOP],
    [L, BOTTOM],
    [R, BOTTOM],
  ],
  '5': [
    [L, TOP],
    [R, TOP],
    [C, MID],
    [L, BOTTOM],
    [R, BOTTOM],
  ],
  '6': [
    [L, TOP],
    [R, TOP],
    [L, MID],
    [R, MID],
    [L, BOTTOM],
    [R, BOTTOM],
  ],
  '7': [
    [L, TOP],
    [R, TOP],
    [C, 51],
    [L, MID],
    [R, MID],
    [L, BOTTOM],
    [R, BOTTOM],
  ],
  '8': [
    [L, TOP],
    [R, TOP],
    [C, 51],
    [L, MID],
    [R, MID],
    [C, 89],
    [L, BOTTOM],
    [R, BOTTOM],
  ],
  '9': [
    [L, ROW4[0]],
    [R, ROW4[0]],
    [L, ROW4[1]],
    [R, ROW4[1]],
    [C, MID],
    [L, ROW4[2]],
    [R, ROW4[2]],
    [L, ROW4[3]],
    [R, ROW4[3]],
  ],
  T: [
    [L, ROW4[0]],
    [R, ROW4[0]],
    [C, 44.6],
    [L, ROW4[1]],
    [R, ROW4[1]],
    [L, ROW4[2]],
    [R, ROW4[2]],
    [C, 95.4],
    [L, ROW4[3]],
    [R, ROW4[3]],
  ],
};

export const CARD_COLORS = {
  red: '#b3202d',
  black: '#1f1b24',
  stock: '#faf6ec',
  edge: '#d9cfb8',
  brass: '#c79a3e',
  back: '#4a1520',
} as const;

function CornerIndex({ card, flip }: { card: Card; flip?: boolean }) {
  const label = RANK_LABEL[card.rank];
  return (
    <g transform={flip ? `rotate(180 ${W / 2} ${H / 2})` : undefined}>
      <text
        x="11.5"
        y="21"
        textAnchor="middle"
        className="card-index"
        fontSize={label.length > 1 ? 15 : 18}
        letterSpacing={label.length > 1 ? -1.2 : 0}
      >
        {label}
      </text>
      <SuitShape suit={card.suit} cx={11.5} cy={30} size={10} />
    </g>
  );
}

/** Jack, Queen and King: a framed panel with a large letter and a simple emblem. */
function CourtPanel({ card, ink }: { card: Card; ink: string }) {
  const emblem =
    card.rank === 'K'
      ? 'M36 47 L40 33 L46 41 L50 29 L54 41 L60 33 L64 47 Z' // crown
      : card.rank === 'Q'
        ? 'M38 46 Q50 30 62 46 Q56 41 50 41 Q44 41 38 46 Z' // tiara
        : 'M42 31 L58 31 L58 40 Q58 46 50 49 Q42 46 42 40 Z'; // shield
  return (
    <g>
      <rect
        x="22"
        y="17"
        width="56"
        height="106"
        rx="3"
        fill="none"
        stroke={ink}
        strokeWidth="1.1"
      />
      <rect
        x="25"
        y="20"
        width="50"
        height="100"
        rx="2"
        fill={ink}
        fillOpacity="0.06"
        stroke={CARD_COLORS.brass}
        strokeWidth="0.8"
      />
      <path d={emblem} fill={CARD_COLORS.brass} />
      <text x="50" y="86" textAnchor="middle" className="card-court" fontSize="40">
        {card.rank}
      </text>
      <SuitShape suit={card.suit} cx={50} cy={105} size={13} />
    </g>
  );
}

function Face({ card }: { card: Card }) {
  const ink = isRed(card) ? CARD_COLORS.red : CARD_COLORS.black;
  const pips = PIP_LAYOUTS[card.rank];
  return (
    <g fill={ink}>
      <CornerIndex card={card} />
      <CornerIndex card={card} flip />
      {card.rank === 'A' ? (
        <SuitShape suit={card.suit} cx={50} cy={70} size={card.suit === 'S' ? 46 : 36} />
      ) : pips ? (
        pips.map(([x, y], i) => (
          <SuitShape key={i} suit={card.suit} cx={x} cy={y} size={17} flip={y > MID + 1} />
        ))
      ) : (
        <CourtPanel card={card} ink={ink} />
      )}
    </g>
  );
}

function Back({ patternId }: { patternId: string }) {
  return (
    <g>
      <defs>
        <pattern id={patternId} width="10" height="10" patternUnits="userSpaceOnUse">
          <path
            d="M5 0 L10 5 L5 10 L0 5 Z"
            fill="none"
            stroke={CARD_COLORS.brass}
            strokeWidth="0.6"
            strokeOpacity="0.55"
          />
        </pattern>
      </defs>
      <rect x="6" y="6" width="88" height="128" rx="4" fill={CARD_COLORS.back} />
      <rect x="6" y="6" width="88" height="128" rx="4" fill={`url(#${patternId})`} />
      <rect
        x="9"
        y="9"
        width="82"
        height="122"
        rx="3"
        fill="none"
        stroke={CARD_COLORS.brass}
        strokeWidth="0.8"
      />
      <ellipse
        cx="50"
        cy="70"
        rx="24"
        ry="17"
        fill={CARD_COLORS.back}
        stroke={CARD_COLORS.brass}
        strokeWidth="1"
      />
      <text
        x="50"
        y="76.5"
        textAnchor="middle"
        className="card-monogram"
        fontSize="17"
        fill={CARD_COLORS.stock}
      >
        ACE
      </text>
    </g>
  );
}

interface PlayingCardProps {
  card?: Card;
  /** Show the back instead of the face (or pass no card at all). */
  faceDown?: boolean;
  className?: string;
}

export function PlayingCard({ card, faceDown = false, className }: PlayingCardProps) {
  const patternId = `back-${useId().replace(/:/g, '')}`;
  const showFace = card !== undefined && !faceDown;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      role="img"
      aria-label={showFace ? cardName(card) : 'Face-down card'}
    >
      <rect
        x="0.5"
        y="0.5"
        width={W - 1}
        height={H - 1}
        rx="7"
        fill={CARD_COLORS.stock}
        stroke={CARD_COLORS.edge}
      />
      {showFace ? <Face card={card} /> : <Back patternId={patternId} />}
    </svg>
  );
}
