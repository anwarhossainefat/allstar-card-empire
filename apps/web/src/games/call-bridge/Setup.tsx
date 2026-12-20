import { useState } from 'react';
import {
  BOT_LEVELS,
  BOT_LEVEL_NAMES,
  MAX_PLAYERS_IN_APP,
  PRESET_NAMES,
  detectPreset,
  makeConfig,
  tricksPerRound,
  validateConfig,
  type BotLevel,
  type CallBridgeConfig,
} from '@ace/call-bridge';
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
import { RulesForm } from './RulesForm';
import { describeRules } from './rulesText';
import { enterGameMode } from '../../ui/gameMode';
import '../shared/setup.css';

const SETTINGS_KEY = 'ace.callBridge.settings';
const LEVEL_KEY = 'ace.callBridge.botLevel';

function loadLevel(): BotLevel {
  const saved = storage.get<string>(LEVEL_KEY, 'normal');
  return (BOT_LEVELS as readonly string[]).includes(saved) ? (saved as BotLevel) : 'normal';
}

/** Last used settings, or Bangladesh classic for first-time players. */
function loadSettings(): CallBridgeConfig {
  const fallback = makeConfig('bangladesh', 4, 5);
  const saved = storage.get<Partial<CallBridgeConfig>>(SETTINGS_KEY, {});
  const merged = { ...fallback, ...saved };
  try {
    validateConfig(merged);
    return merged.players > MAX_PLAYERS_IN_APP ? fallback : merged;
  } catch {
    return fallback;
  }
}

interface SetupProps {
  onStart: (config: CallBridgeConfig, playerName: string, botLevel: BotLevel) => void;
}

export function CallBridgeSetup({ onStart }: SetupProps) {
  const [config, setConfig] = useState<CallBridgeConfig>(loadSettings);
  const [name, setName] = useState(getSavedName);
  const [avatar, setAvatar] = useState(getSavedAvatar);
  const [level, setLevel] = useState<BotLevel>(loadLevel);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preset = detectPreset(config);
  const tooManyMinCalls = config.minCall * config.players > tricksPerRound(config.players);

  const remember = () => {
    storage.set(SETTINGS_KEY, config);
    storage.set(LEVEL_KEY, level);
    saveName(name);
  };

  const playComputer = () => {
    remember();
    // On Android this goes fullscreen in landscape; elsewhere it does nothing.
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
        <h1>Call Bridge</h1>
        <p className="setup-lede">
          Call how many tricks you will win, then make it happen. Play against the computer, or
          create a room and invite friends.
        </p>

        <div className="setup-grid">
          <section className="setup-panel" aria-labelledby="rules-title">
            <h2 id="rules-title">Rules</h2>
            <RulesForm config={config} onChange={setConfig} />
          </section>

          <aside className="setup-summary" aria-labelledby="summary-title">
            <h2 id="summary-title">How this game plays</h2>
            <p className="summary-preset">{PRESET_NAMES[preset]} rules</p>
            <ul className="rules-list">
              {describeRules(config).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {tooManyMinCalls ? (
              <p className="setup-warning">
                With {config.players} players there are only {tricksPerRound(config.players)}{' '}
                tricks, so not everyone can make a call of {config.minCall}. Expect some missed
                calls every round.
              </p>
            ) : null}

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
              Online: you get a link to send to friends. Empty seats are filled by computer players
              when you start.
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
