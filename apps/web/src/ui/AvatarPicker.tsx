import { HUMAN_AVATARS, type HumanAvatar } from '@ace/protocol';
import { Avatar } from './Avatar';
import { AVATAR_LABELS } from './avatars';

/** Choose how you look at the table. Arrow keys move between pictures, like any radio group. */
export function AvatarPicker({
  value,
  onChange,
}: {
  value: HumanAvatar;
  onChange: (avatar: HumanAvatar) => void;
}) {
  return (
    <fieldset className="avatar-picker">
      <legend className="name-field">Your picture</legend>
      <div className="avatar-grid">
        {HUMAN_AVATARS.map((id) => (
          <label key={id} className={`avatar-choice${id === value ? ' avatar-choice-on' : ''}`}>
            <input
              type="radio"
              name="avatar"
              value={id}
              checked={id === value}
              onChange={() => onChange(id)}
              aria-label={AVATAR_LABELS[id]}
            />
            <Avatar id={id} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
