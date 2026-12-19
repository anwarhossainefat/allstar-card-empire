import { useState, type ReactNode } from 'react';
import {
  MAX_PLAYERS_IN_APP,
  MIN_PLAYERS,
  PRESET_NAMES,
  detectPreset,
  makeConfig,
  tricksPerRound,
  validateConfig,
  type CallBridgeConfig,
  type PresetId,
} from '@ace/call-bridge';
import { TopBar } from '../../ui/TopBar';
import { storage } from '../../router';
import { describeRules } from './rulesText';
import { enterGameMode } from '../../ui/gameMode';
import './setup.css';

const SETTINGS_KEY = 'ace.callBridge.settings';
const NAME_KEY = 'ace.playerName';

const PRESET_BLURB: Record<Exclude<PresetId, 'custom'>, string> = {
  international: 'Call Break rules used by most apps: +0.1 per extra trick, strict play.',
  bangladesh: 'Exactly your call or one more. Play any card when you are out of a suit.',
};

const PLAYER_OPTIONS = Array.from(
  { length: MAX_PLAYERS_IN_APP - MIN_PLAYERS + 1 },
  (_, i) => i + MIN_PLAYERS,
);
const ROUND_OPTIONS: (number | null)[] = [3, 5, 10, null];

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
  onStart: (config: CallBridgeConfig, playerName: string) => void;
}

export function CallBridgeSetup({ onStart }: SetupProps) {
  const [config, setConfig] = useState<CallBridgeConfig>(loadSettings);
  const [name, setName] = useState(() => storage.get(NAME_KEY, ''));
  const preset = detectPreset(config);

  const update = (patch: Partial<CallBridgeConfig>) => setConfig((c) => ({ ...c, ...patch }));
  const choosePreset = (id: Exclude<PresetId, 'custom'>) =>
    setConfig((c) => makeConfig(id, c.players, c.rounds));

  const tooManyMinCalls = config.minCall * config.players > tricksPerRound(config.players);

  const start = () => {
    const playerName = name.trim() || 'You';
    storage.set(SETTINGS_KEY, config);
    storage.set(NAME_KEY, name.trim());
    // On Android this goes fullscreen in landscape; elsewhere it does nothing.
    void enterGameMode();
    onStart(config, playerName);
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
          Call how many tricks you will win, then make it happen. You play against three computer
          players (or two to five, depending on the table size).
        </p>

        <div className="setup-grid">
          <section className="setup-panel" aria-labelledby="rules-title">
            <h2 id="rules-title">Rules</h2>
            <div className="preset-list" role="radiogroup" aria-label="Rule preset">
              {(['bangladesh', 'international'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={preset === id}
                  className="preset"
                  onClick={() => choosePreset(id)}
                >
                  <span className="preset-name">{PRESET_NAMES[id]}</span>
                  <span className="preset-blurb">{PRESET_BLURB[id]}</span>
                </button>
              ))}
              <div
                className="preset preset-custom"
                role="radio"
                aria-checked={preset === 'custom'}
                aria-disabled="true"
              >
                <span className="preset-name">Custom</span>
                <span className="preset-blurb">
                  {preset === 'custom'
                    ? 'You have changed the rules below.'
                    : 'Change any rule below to make your own.'}
                </span>
              </div>
            </div>

            <h3>Table</h3>
            <Field label="Players">
              <Segmented
                label="Players"
                options={PLAYER_OPTIONS.map((n) => ({ value: n, label: String(n) }))}
                value={config.players}
                onChange={(players) => update({ players })}
              />
            </Field>
            <Field label="Rounds">
              <Segmented
                label="Rounds"
                options={ROUND_OPTIONS.map((r) => ({
                  value: r,
                  label: r === null ? 'Until we stop' : String(r),
                }))}
                value={config.rounds}
                onChange={(rounds) => update({ rounds })}
              />
            </Field>

            <h3>Calling and scoring</h3>
            <Field label="Scoring">
              <Segmented
                label="Scoring"
                options={[
                  { value: 'exact-or-one-more' as const, label: 'Exact or one more' },
                  { value: 'callbreak' as const, label: 'At least, +0.1 extra' },
                ]}
                value={config.scoring}
                onChange={(scoring) => update({ scoring })}
              />
            </Field>
            <Field label="Lowest call">
              <Segmented
                label="Lowest call"
                options={[
                  { value: 1 as const, label: '1' },
                  { value: 2 as const, label: '2' },
                ]}
                value={config.minCall}
                onChange={(minCall) => update({ minCall })}
              />
            </Field>
            <Toggle
              label="Big call scores 13"
              hint="A call of about 60% of the tricks or more (8+ with 4 players)."
              checked={config.bigCallBonus}
              onChange={(bigCallBonus) => update({ bigCallBonus })}
            />
            <Toggle
              label="Announce side offs"
              hint="Before calling, show who is missing a suit (not which one)."
              checked={config.sideOffAnnouncement}
              onChange={(sideOffAnnouncement) => update({ sideOffAnnouncement })}
            />

            <h3>Playing cards</h3>
            <Toggle
              label="Must beat when following suit"
              hint="Off: you may play a low card and keep your big one."
              checked={config.mustBeat}
              onChange={(mustBeat) => update({ mustBeat })}
            />
            <Toggle
              label="Must trump when out of a suit"
              hint="Off: play any card when you can't follow suit."
              checked={config.mustTrump}
              onChange={(mustTrump) => update({ mustTrump })}
            />

            <h3>Redeals</h3>
            <Toggle
              label="If someone has no spades"
              checked={config.redealNoSpades}
              onChange={(redealNoSpades) => update({ redealNoSpades })}
            />
            <Toggle
              label="If someone has no face cards"
              checked={config.redealNoFaceCards}
              onChange={(redealNoFaceCards) => update({ redealNoFaceCards })}
            />
            <Toggle
              label="If all calls add up too low"
              checked={config.redealLowCalls}
              onChange={(redealLowCalls) => update({ redealLowCalls })}
            />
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

            <label className="name-field" htmlFor="player-name">
              Your name
            </label>
            <input
              id="player-name"
              className="text-input"
              value={name}
              maxLength={20}
              placeholder="You"
              autoComplete="nickname"
              onChange={(e) => setName(e.target.value)}
            />
            <button type="button" className="btn btn-primary btn-large btn-block" onClick={start}>
              Start game
            </button>
          </aside>
        </div>
      </main>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
    </div>
  );
}

interface SegmentedProps<T> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

function Segmented<T>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented segmented-light" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

interface ToggleProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function Toggle({ label, hint, checked, onChange }: ToggleProps) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        {hint ? <span className="toggle-hint">{hint}</span> : null}
      </span>
    </label>
  );
}
