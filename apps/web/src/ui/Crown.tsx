/** A small gold crown, for the winner's seat and name. */
export function Crown({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`crown ${className}`}
      viewBox="0 0 32 22"
      role="img"
      aria-label="Winner"
      focusable="false"
    >
      <defs>
        <linearGradient id="crown-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbe3a0" />
          <stop offset="0.55" stopColor="#e2b84f" />
          <stop offset="1" stopColor="#a87a22" />
        </linearGradient>
      </defs>
      <path
        d="M2 7 L9 13 L16 3 L23 13 L30 7 L27 19 L5 19 Z"
        fill="url(#crown-gold)"
        stroke="#6b4a12"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect
        x="5"
        y="17.5"
        width="22"
        height="3.5"
        rx="1"
        fill="#c9962f"
        stroke="#6b4a12"
        strokeWidth="1"
      />
      <circle cx="2" cy="6" r="2" fill="#fbe3a0" stroke="#6b4a12" strokeWidth="0.8" />
      <circle cx="16" cy="2.2" r="2" fill="#fbe3a0" stroke="#6b4a12" strokeWidth="0.8" />
      <circle cx="30" cy="6" r="2" fill="#fbe3a0" stroke="#6b4a12" strokeWidth="0.8" />
      <circle cx="16" cy="13.5" r="1.8" fill="#b3202e" />
      <circle cx="9.5" cy="15" r="1.3" fill="#2a5fb0" />
      <circle cx="22.5" cy="15" r="1.3" fill="#2e8a4a" />
    </svg>
  );
}
