/**
 * Game points shown the traditional way, with a six: red pips for points won,
 * black pips for points lost. Six of either colour ends the game.
 */
export function SixTracker({ value }: { value: number }) {
  const filled = Math.min(6, Math.abs(value));
  const colour = value > 0 ? 'red' : value < 0 ? 'black' : 'none';
  const label = value === 0 ? '0' : value > 0 ? `+${value}` : `−${Math.abs(value)}`;
  return (
    <span className={`six six-${colour}`} role="img" aria-label={`${label} game points`}>
      <span className="six-pips" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`six-pip${i < filled ? ' six-pip-on' : ''}`} />
        ))}
      </span>
      <span className="six-value" aria-hidden="true">
        {label}
      </span>
    </span>
  );
}
