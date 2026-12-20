import { useEffect, useRef, type CSSProperties } from 'react';
import { Crown } from '../../ui/Crown';
import { sound } from '../../ui/sound';

const LENGTH_MS = 2100;

/**
 * The end of a round: a small gold crown flies from the middle of the table to the
 * round's winner (or to each winner, for a team or a tie), with a burst of light as it
 * lands. Tap to skip. Drawn inside the felt, so seat positions line up.
 */
export function RoundCrown({
  angles,
  caption,
  onDone,
}: {
  angles: number[];
  caption: string;
  onDone: () => void;
}) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    sound.roundWon();
    const finish = setTimeout(() => done.current(), LENGTH_MS);
    return () => clearTimeout(finish);
  }, []);

  return (
    <div
      className="round-crown"
      role="button"
      tabIndex={0}
      aria-label={`${caption}. Tap to continue.`}
      onClick={() => done.current()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') done.current();
      }}
    >
      <p className="round-crown-caption">{caption}</p>
      {angles.map((angle, i) => {
        const style = { '--cos': Math.cos(angle), '--sin': Math.sin(angle) } as CSSProperties;
        return (
          <div key={i} aria-hidden="true">
            <span className="round-crown-trail" style={style} />
            <span className="round-crown-fly" style={style}>
              <Crown />
            </span>
            <span className="round-crown-burst" style={style} />
          </div>
        );
      })}
    </div>
  );
}
