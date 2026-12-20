import {
  MAX_PLAYERS_IN_APP,
  MIN_PLAYERS,
  PASS_COUNT_OPTIONS,
  PASS_CYCLES,
  TARGET_OPTIONS,
  type HeartsConfig,
} from '@ace/hearts';
import { Field, Segmented } from '../../ui/Form';
import { PASS_CYCLE_NAMES } from './rulesText';

const PLAYER_OPTIONS = Array.from(
  { length: MAX_PLAYERS_IN_APP - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

/** The Hearts settings the host can change. Used on the setup screen and in online lobbies. */
export function HeartsRulesForm({
  config,
  onChange,
}: {
  config: HeartsConfig;
  onChange: (config: HeartsConfig) => void;
}) {
  const update = (patch: Partial<HeartsConfig>) => onChange({ ...config, ...patch });
  return (
    <>
      <h3>Table</h3>
      <Field label="Players">
        <Segmented
          label="Players"
          options={PLAYER_OPTIONS.map((n) => ({ value: n, label: String(n) }))}
          value={config.players}
          onChange={(players) => update({ players })}
        />
      </Field>
      <Field label="Game ends at">
        <Segmented
          label="Game ends at"
          options={TARGET_OPTIONS.map((t) => ({ value: t, label: String(t) }))}
          value={config.target}
          onChange={(target) => update({ target })}
        />
      </Field>

      <h3>Passing</h3>
      <Field label="Cards to pass">
        <Segmented
          label="Cards to pass"
          options={PASS_COUNT_OPTIONS.map((n) => ({
            value: n,
            label: n === 0 ? 'No passing' : String(n),
          }))}
          value={config.passCount}
          onChange={(passCount) => update({ passCount })}
        />
      </Field>
      {config.passCount > 0 ? (
        <Field label="Direction">
          <Segmented
            label="Direction"
            options={PASS_CYCLES.map((c) => ({ value: c, label: PASS_CYCLE_NAMES[c] }))}
            value={config.passCycle}
            onChange={(passCycle) => update({ passCycle })}
          />
        </Field>
      ) : null}
    </>
  );
}
