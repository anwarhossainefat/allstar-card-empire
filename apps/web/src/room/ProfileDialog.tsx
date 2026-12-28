import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cleanNickname, sameNickname, type HumanAvatar } from '@ace/protocol';
import { AvatarPicker } from '../ui/AvatarPicker';
import { Modal } from '../ui/Modal';
import './profile.css';

interface ProfileDialogProps {
  name: string;
  avatar: HumanAvatar;
  /** Names of everyone else at the table, computer players included. */
  otherNames: readonly string[];
  onSave: (name: string, avatar: HumanAvatar) => void;
  onClose: () => void;
}

/** Change your own name and picture while you're in a room (waiting or playing). */
export function ProfileDialog(props: ProfileDialogProps) {
  const [name, setName] = useState(props.name);
  const [avatar, setAvatar] = useState(props.avatar);
  const input = useRef<HTMLInputElement>(null);

  // With a keyboard and mouse the name box is ready to type over.
  useEffect(() => {
    if (document.activeElement === input.current) input.current?.select();
  }, []);

  const clean = cleanNickname(name);
  const taken =
    clean !== null &&
    clean !== props.name &&
    props.otherNames.some((other) => sameNickname(other, clean));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (clean && !taken) props.onSave(clean, avatar);
  };

  return (
    <Modal title="Your name and picture" onClose={props.onClose}>
      <form className="profile-form" onSubmit={submit}>
        <h2>Your name and picture</h2>
        <div className="profile-name">
          <label className="name-field" htmlFor="profile-name">
            Your name
          </label>
          <input
            ref={input}
            id="profile-name"
            className="text-input"
            value={name}
            maxLength={20}
            autoComplete="nickname"
            enterKeyHint="done"
            aria-invalid={taken}
            aria-describedby="profile-name-note"
            onChange={(e) => setName(e.target.value)}
          />
          <p id="profile-name-note" className="profile-note" role="status">
            {taken ? 'Someone at this table has that name. Try another.' : null}
          </p>
        </div>
        <AvatarPicker value={avatar} onChange={setAvatar} />
        <div className="modal-actions">
          <button type="button" className="btn btn-quiet-dark" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!clean || taken}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
