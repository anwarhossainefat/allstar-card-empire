import { useState } from 'react';
import {
  DEFAULT_JUDGEMENT_CONFIG,
  parseJudgementConfig,
  type BotLevel,
  type JudgementConfig,
} from '@ace/judgement';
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
import { JudgementRulesForm } from './RulesForm';
import { JUDGEMENT_RULES_LINES } from './rulesText';
import '../shared/setup.css';

const SETTINGS_KEY = 'ace.judgement.settings';
const LEVEL_KEY = 'ace.judgement.botLevel';

function loadLevel(): BotLevel {
  const saved = storage.get<string>(LEVEL_KEY, 'normal');
  return (BOT_LEVELS as readonly string[]).includes(saved) ? (saved as BotLevel) : 'normal';
}

/** Last used settings, or the standard game for first-time players. */
function loadSettings(): JudgementConfig {
  return parseJudgementConfig(storage.get<unknown>(SETTINGS_KEY, null)) ?? DEFAULT_JUDGEMENT_CONFIG;
}

export function JudgementSetup({
  onStart,
}: {
  onStart: (config: JudgementConfig, playerName: string, botLevel: BotLevel) => void;
}) {
  const [config, setConfig] = useState<JudgementConfig>(loadSettings);
  const [name, setName] = useState(getSavedName);
  const [avatar, setAvatar] = useState(getSavedAvatar);
  const [level, setLevel] = useState<BotLevel>(loadLevel);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remember = () => {
    storage.set(SETTINGS_KEY, config);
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

  const friends = config.players - 1;

  return (
    <div className="page">
      <TopBar>
        <a className="link-quiet" href="#/">
          Home
        </a>
      </TopBar>

      <main className="setup">
        <h1>Judgement</h1>
        <p className="setup-lede">
          Every player for themselves. Look at your cards and bid exactly how many tricks you’ll
          take: not one more, not one less. Only exact bids score, and the hand gets smaller every
          round.
        </p>

        <div className="setup-grid">
          <section className="setup-panel" aria-labelledby="rules-title">
            <h2 id="rules-title">Rules</h2>
            <JudgementRulesForm config={config} onChange={setConfig} />
          </section>

          <aside className="setup-summary" aria-labelledby="summary-title">
            <h2 id="summary-title">How this game plays</h2>
            <ul className="rules-list">
              {JUDGEMENT_RULES_LINES(config).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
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
              Online: send the link to up to {friends} {friends === 1 ? 'friend' : 'friends'}, and
              computer players fill the empty seats.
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
