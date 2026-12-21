import { MAX_PLAYERS, MIN_PLAYERS, startOptionsFor, type JudgementConfig } from '@ace/judgement';
import { Field, Segmented, Toggle } from '../../ui/Form';

const PLAYER_OPTIONS = Array.from(
  { length: MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

/** The Judgement settings the host can change. Used on the setup screen and in online lobbies. */
export function JudgementRulesForm({
  config,
  onChange,
}: {
  config: JudgementConfig;
  onChange: (config: JudgementConfig) => void;
}) {
  const update = (patch: Partial<JudgementConfig>) => onChange({ ...config, ...patch });
  const starts = startOptionsFor(config.players);
  return (
    <>
      <h3>Table</h3>
      <Field label="Players">
        <Segmented
          label="Players"
          options={PLAYER_OPTIONS.map((n) => ({ value: n, label: String(n) }))}
          value={config.players}
          onChange={(players) => {
            // Fewer cards fit at a bigger table: keep the first round as close as we can.
            const fits = startOptionsFor(players);
            const startCards = fits.includes(config.startCards)
              ? config.startCards
              : (fits.filter((n) => n <= config.startCards).at(-1) ?? fits[0] ?? 5);
            update({ players, startCards });
          }}
        />
      </Field>

      <h3>Rounds</h3>
      <Field label="Cards in round 1">
        <Segmented
          label="Cards in round 1"
          options={starts.map((n) => ({ value: n, label: String(n) }))}
          value={config.startCards}
          onChange={(startCards) => update({ startCards })}
        />
      </Field>
      <Field label="Rounds">
        <Segmented
          label="Rounds"
          options={[
            { value: 'down' as const, label: 'Down to 1' },
            { value: 'downUp' as const, label: 'Down to 1 and back up' },
          ]}
          value={config.sequence}
          onChange={(sequence) => update({ sequence })}
        />
      </Field>

      <h3>Trump and bidding</h3>
      <Field label="Trump">
        <Segmented
          label="Trump"
          options={[
            { value: 'rotate' as const, label: 'Rotate ♠ ♦ ♣ ♥' },
            { value: 'turnUp' as const, label: 'Turn up a card' },
          ]}
          value={config.trump}
          onChange={(trump) => update({ trump })}
        />
      </Field>
      <Toggle
        label="Dealer’s restriction"
        hint="The dealer bids last and may not make the bids add up to the number of cards."
        checked={config.hook}
        onChange={(hook) => update({ hook })}
      />
      <Field label="Exact bid scores">
        <Segmented
          label="Exact bid scores"
          options={[
            { value: 'tenPlusBid' as const, label: '10 + bid' },
            { value: 'tenTimesBid' as const, label: '10 × bid' },
          ]}
          value={config.scoring}
          onChange={(scoring) => update({ scoring })}
        />
      </Field>
    </>
  );
}
