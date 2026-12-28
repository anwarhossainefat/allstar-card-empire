import './avatars.css';
import { avatarUrl, AVATAR_LABELS } from './avatars';

/** A round player picture. Crowned avatars stick out a little above the circle. */
export function Avatar({ id, className }: { id: string; className?: string }) {
  return (
    <img
      className={className ? `avatar ${className}` : 'avatar'}
      src={avatarUrl(id)}
      alt={AVATAR_LABELS[id] ?? ''}
      width={160}
      height={160}
      draggable={false}
      decoding="async"
    />
  );
}

/** A small computer screen: marks seats played by the computer. */
export function ComputerIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <rect
        x="2"
        y="3"
        width="20"
        height="13"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M8 21 H16 M12 16 V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="9" cy="9.5" r="1.4" fill="currentColor" />
      <circle cx="15" cy="9.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

/** A small pencil: marks something you can change. */
export function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        d="M4 20 L5 15.5 L16 4.5 a2.1 2.1 0 0 1 3 0 l0.5 0.5 a2.1 2.1 0 0 1 0 3 L8.5 19 Z M14 6.5 L17.5 10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
