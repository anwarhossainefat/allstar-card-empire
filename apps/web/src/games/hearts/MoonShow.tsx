import { useEffect, useRef, type CSSProperties } from 'react';
import { sound } from '../../ui/sound';

const LENGTH_MS = 4000;
const REDUCED_LENGTH_MS = 2000;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

const at = (angle: number) =>
  ({ '--cos': Math.cos(angle), '--sin': Math.sin(angle) }) as CSSProperties;

/**
 * Someone shot the moon: a full moon rises from their seat to the middle of the table,
 * shines, and sends the points flying to everyone else ("+26"). Tap to skip.
 * Drawn inside the felt, so seat positions line up.
 */
export function MoonShow({
  shooterAngle,
  otherAngles,
  points,
  caption,
  onDone,
}: {
  shooterAngle: number;
  otherAngles: number[];
  points: number;
  caption: string;
  onDone: () => void;
}) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const calm = reducedMotion();
    sound.moon();
    const whoosh = calm ? null : setTimeout(() => sound.whoosh(), 1900);
    const finish = setTimeout(() => done.current(), calm ? REDUCED_LENGTH_MS : LENGTH_MS);
    return () => {
      if (whoosh) clearTimeout(whoosh);
      clearTimeout(finish);
    };
  }, []);

  return (
    <div
      className="moon-show"
      role="button"
      tabIndex={0}
      aria-label={`${caption}. Everyone else gets ${points}. Tap to continue.`}
      onClick={() => done.current()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') done.current();
      }}
    >
      <div className="moon-dim" aria-hidden="true" />
      <div className="moon" style={at(shooterAngle)} aria-hidden="true">
        <span className="moon-rays" />
        <span className="moon-face" />
      </div>
      {otherAngles.map((angle, i) => (
        <div key={i} aria-hidden="true">
          <span
            className="moon-fly moon-fly-heart"
            style={{ ...at(angle), '--d': '0ms' } as CSSProperties}
          >
            ♥
          </span>
          <span
            className="moon-fly moon-fly-queen"
            style={{ ...at(angle), '--d': '120ms' } as CSSProperties}
          >
            Q♠
          </span>
          <span
            className="moon-fly moon-fly-heart"
            style={{ ...at(angle), '--d': '240ms' } as CSSProperties}
          >
            ♥
          </span>
          <span className="moon-plus" style={at(angle)}>
            +{points}
          </span>
        </div>
      ))}
      <span className="moon-plus moon-zero" style={at(shooterAngle)} aria-hidden="true">
        0
      </span>
      <p className="moon-caption">{caption}</p>
    </div>
  );
}
