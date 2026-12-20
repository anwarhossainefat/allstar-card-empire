import { useState } from 'react';
import { DEFAULT_TWENTY_NINE_CONFIG, type BotLevel, type TwentyNineConfig } from '@ace/twenty-nine';
import { BOT_LEVELS, BOT_LEVEL_NAMES } from '@ace/call-bridge';
import { cleanNickname } from '@ace/protocol';
import { TopBar } from '../../ui/TopBar';
import { navigate, storage } from '../../router';
import {
  createOnlineRoom,
  getSavedAvatar,
  getSavedName,
  saveAvatar,
  saveName,
} from '../../net/session';
import { AvatarPicker } from '../../ui/AvatarPicker';
import { Field, Segmented } from '../../ui/Form';
import { enterGameMode } from '../../ui/gameMode';
import { TWENTY_NINE_RULES_LINES } from './rulesText';
import '../shared/setup.css';

const LEVEL_KEY = 'ace.29.botLevel';

function loadLevel(): BotLevel {
  const saved = storage.get<string>(LEVEL_KEY, 'normal');
  return (BOT_LEVELS as readonly string[]).includes(saved) ? (saved as BotLevel) : 'normal';
}

export function TwentyNineSetup({
  onStart,
}: {
  onStart: (config: TwentyNineConfig, playerName: string, botLevel: BotLevel) => void;
}) {
  const config = DEFAULT_TWENTY_NINE_CONFIG;
  const [name, setName] = useState(getSavedName);
  const [avatar, setAvatar] = useState(getSavedAvatar);
  const [level, setLevel] = useState<BotLevel>(loadLevel);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remember = () => {
    storage.set(LEVEL_KEY, level);
    saveName(name);
  };

  const playComputer = () => {
    remember();
    void enterGameMode();
    onStart(config, name.trim() || 'You', level);
  };

  const createRoom = async () => {
    if (!cleanNickname(name)) {
      setError('Type your name first, so your friends know who you are.');
      return;
    }
    remember();
    setError(null);
    setCreating(true);
    try {
      const code = await createOnlineRoom(config, { turnSeconds: null, botLevel: level });
      navigate(`/room/${code}`);
    } catch (err) {
      setError((err as Error).message || 'Could not create a room. Check your connection.');
      setCreating(false);
    }
  };

  return (
    <div className="page">
      <TopBar>
        <a className="link-quiet" href="#/">
          Home
        </a>
      </TopBar>

      <main className="setup">
        <h1>29</h1>
        <p className="setup-lede">
          Bangladesh’s favourite: bid on your first four cards, hide your trump, and win the jacks
          and nines with your partner. Against the computer you partner with a computer player;
          online, you choose who sits together.
        </p>

        <div className="setup-grid">
          <section className="setup-panel" aria-labelledby="rules-title">
            <h2 id="rules-title">Rules</h2>
            <ul className="rules-list rules-list-dark">
              {TWENTY_NINE_RULES_LINES(config).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>

          <aside className="setup-summary" aria-labelledby="summary-title">
            <h2 id="summary-title">Your table</h2>
            <div className="level-field">
              <Field label="Computer players">
                <Segmented
                  label="Computer players"
                  options={BOT_LEVELS.map((l) => ({ value: l, label: BOT_LEVEL_NAMES[l] }))}
                  value={level}
                  onChange={setLevel}
                />
              </Field>
            </div>

            <label className="name-field" htmlFor="player-name">
              Your name
            </label>
            <input
              id="player-name"
              className="text-input"
              value={name}
              maxLength={20}
              placeholder="e.g. Anwar"
              autoComplete="nickname"
              onChange={(e) => setName(e.target.value)}
            />
            <AvatarPicker
              value={avatar}
              onChange={(a) => {
                setAvatar(a);
                saveAvatar(a);
              }}
            />
            <div className="start-buttons">
              <button type="button" className="btn btn-primary btn-large" onClick={playComputer}>
                Play vs computer
              </button>
              <button
                type="button"
                className="btn btn-outline-light btn-large"
                onClick={createRoom}
                disabled={creating}
              >
                {creating ? 'Creating room…' : 'Create online room'}
              </button>
            </div>
            <p className="start-hint">
              Online: send the link to three friends, or fewer, and computer players fill the empty
              seats. In the lobby you can move people to pick the teams.
            </p>
            {error ? (
              <p className="setup-error" role="alert">
                {error}
              </p>
            ) : null}
          </aside>
        </div>
      </main>
    </div>
  );
}
