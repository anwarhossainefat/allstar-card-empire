import {
  MAX_PLAYERS_IN_APP,
  MIN_PLAYERS,
  PRESET_NAMES,
  detectPreset,
  makeConfig,
  validateConfig,
  type CallBridgeConfig,
  type PresetId,
} from '@ace/call-bridge';
import { Field, Segmented, Toggle } from '../../ui/Form';
import { PresetPicker } from '../../ui/PresetPicker';

const PRESET_BLURB: Record<Exclude<PresetId, 'custom'>, string> = {
  international: 'Call Break rules used by most apps: +0.1 per extra trick, strict play.',
  bangladesh: 'Exactly your call or one more. Play any card when you are out of a suit.',
};

const PLAYER_OPTIONS = Array.from(
  { length: MAX_PLAYERS_IN_APP - MIN_PLAYERS + 1 },
  (_, i) => i + MIN_PLAYERS,
);
const ROUND_OPTIONS: (number | null)[] = [3, 5, 10, null];

interface RulesFormProps {
  config: CallBridgeConfig;
  onChange: (config: CallBridgeConfig) => void;
}

/**
 * Saved custom rules for this table: the players and rounds stay as they are now.
 * Null if they are no longer valid, or now match a preset.
 */
function restoreCustom(saved: unknown, current: CallBridgeConfig): CallBridgeConfig | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const config = {
    ...current,
    ...(saved as Partial<CallBridgeConfig>),
    players: current.players,
    rounds: current.rounds,
  };
  try {
    validateConfig(config);
  } catch {
    return null;
  }
  return detectPreset(config) === 'custom' ? config : null;
}

/** Every Call Bridge setting, with presets. Used on the setup screen and in online lobbies. */
export function RulesForm({ config, onChange }: RulesFormProps) {
  const update = (patch: Partial<CallBridgeConfig>) => onChange({ ...config, ...patch });

  return (
    <>
      <PresetPicker
        presets={(['bangladesh', 'international'] as const).map((id) => ({
          id,
          name: PRESET_NAMES[id],
          blurb: PRESET_BLURB[id],
          config: makeConfig(id, config.players, config.rounds),
        }))}
        config={config}
        detected={detectPreset(config)}
        onChange={onChange}
        storageKey="ace.callBridge.customSettings"
        restore={(saved) => restoreCustom(saved, config)}
      />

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
    </>
  );
}
