import type { Suit } from '@ace/engine-core';

/**
 * Suit symbols drawn as SVG paths (not text characters), so they look identical
 * on every device. Some systems turn the text "♥" into a colorful emoji; paths
 * never do.
 *
 * Every shape is designed inside a 100×100 box.
 */
const HEART = 'M50 90 C22 68 4 50 10 28 C15 10 40 6 50 27 C60 6 85 10 90 28 C96 50 78 68 50 90 Z';

const DIAMOND = 'M50 4 Q64 30 86 50 Q64 70 50 96 Q36 70 14 50 Q36 30 50 4 Z';

const SPADE =
  'M50 5 C60 24 92 40 91 62 C90 79 69 84 56 71 C57 81 61 89 70 95 L30 95 ' +
  'C39 89 43 81 44 71 C31 84 10 79 9 62 C8 40 40 24 50 5 Z';

const CLUB_STEM = 'M45 58 C45 78 40 88 30 95 L70 95 C60 88 55 78 55 58 Z';

export function SuitPath({ suit }: { suit: Suit }) {
  switch (suit) {
    case 'H':
      return <path d={HEART} />;
    case 'D':
      return <path d={DIAMOND} />;
    case 'S':
      return <path d={SPADE} />;
    case 'C':
      return (
        <>
          <circle cx="50" cy="27" r="20" />
          <circle cx="27" cy="58" r="20" />
          <circle cx="73" cy="58" r="20" />
          <path d={CLUB_STEM} />
        </>
      );
  }
}

interface SuitShapeProps {
  suit: Suit;
  /** Center of the symbol, in the parent SVG's units. */
  cx: number;
  cy: number;
  /** Width/height of the symbol. */
  size: number;
  /** Turn upside down (traditional for pips in the bottom half of a card). */
  flip?: boolean;
}

/** Places a suit symbol inside another SVG (used for pips and corner indices). */
export function SuitShape({ suit, cx, cy, size, flip = false }: SuitShapeProps) {
  const scale = size / 100;
  const rotate = flip ? ' rotate(180 50 50)' : '';
  return (
    <g transform={`translate(${cx - size / 2} ${cy - size / 2}) scale(${scale})${rotate}`}>
      <SuitPath suit={suit} />
    </g>
  );
}

/** A standalone inline suit icon, e.g. next to text. */
export function SuitIcon({ suit, className }: { suit: Suit; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <SuitPath suit={suit} />
    </svg>
  );
}
