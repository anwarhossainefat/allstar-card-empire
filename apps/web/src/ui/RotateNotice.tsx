/** Covers the game while a phone is held upright (shown and hidden purely by CSS). */
export function RotateNotice() {
  return (
    <div className="rotate-notice" role="alert">
      <svg className="rotate-icon" viewBox="0 0 64 64" aria-hidden="true">
        <rect x="20" y="8" width="24" height="40" rx="4" />
        <path d="M14 50 A22 22 0 0 0 50 50" />
        <path d="M44 46 L50 50 L46 56" />
      </svg>
      <h2>Rotate your phone to play</h2>
      <p>The table needs the width of landscape mode. The game waits for you.</p>
    </div>
  );
}
