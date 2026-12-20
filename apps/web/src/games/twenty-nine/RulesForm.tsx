import {
  TWENTY_NINE_PRESETS,
  TWENTY_NINE_PRESET_NAMES,
  detectTwentyNinePreset,
  parseTwentyNineConfig,
  type TwentyNineConfig,
  type TwentyNinePreset,
} from '@ace/twenty-nine';
import { Field, Segmented, Toggle } from '../../ui/Form';
import { PresetPicker } from '../../ui/PresetPicker';

const PRESET_BLURB: Record<Exclude<TwentyNinePreset, 'custom'>, string> = {
  bangladeshi:
    'Two bid at a time from 16 with ditto. Seventh card, full set, single hand; points stay hidden.',
  international:
    'Open bidding from 15, clockwise. Must ask for trump, pair after a won trick, points shown.',
};

/** Saved custom rules, if they are still valid and still custom. */
function restoreCustom(saved: unknown): TwentyNineConfig | null {
  const config = parseTwentyNineConfig(saved);
  return config && detectTwentyNinePreset(config) === 'custom' ? config : null;
}

/** Every 29 setting, with presets. Used on the setup screen and in online lobbies. */
export function TwentyNineRulesForm({
  config,
  onChange,
}: {
  config: TwentyNineConfig;
  onChange: (config: TwentyNineConfig) => void;
}) {
  const update = (patch: Partial<TwentyNineConfig>) => onChange({ ...config, ...patch });

  return (
    <>
      <PresetPicker
        presets={(['bangladeshi', 'international'] as const).map((id) => ({
          id,
          name: TWENTY_NINE_PRESET_NAMES[id],
          blurb: PRESET_BLURB[id],
          config: TWENTY_NINE_PRESETS[id],
        }))}
        config={config}
        detected={detectTwentyNinePreset(config)}
        onChange={onChange}
        storageKey="ace.29.customSettings"
        restore={restoreCustom}
      />

      <h3>Bidding</h3>
      <Field label="Play goes">
        <Segmented
          label="Play goes"
          options={[
            { value: 'counterclockwise' as const, label: 'Counter-clockwise' },
            { value: 'clockwise' as const, label: 'Clockwise' },
          ]}
          value={config.direction}
          onChange={(direction) => update({ direction })}
        />
      </Field>
      <Field label="Bidding">
        <Segmented
          label="Bidding"
          options={[
            { value: 'duel' as const, label: 'Two at a time, ditto' },
            { value: 'auction' as const, label: 'Round the table' },
          ]}
          value={config.bidding}
          onChange={(bidding) => update({ bidding })}
        />
      </Field>
      <Field label="Lowest bid">
        <Segmented
          label="Lowest bid"
          options={[
            { value: 15 as const, label: '15' },
            { value: 16 as const, label: '16' },
          ]}
          value={config.minBid as 15 | 16}
          onChange={(minBid) => update({ minBid })}
        />
      </Field>
      <Toggle
        label="Last trick is worth 1 point"
        hint="29 points in all, so bids go up to 29."
        checked={config.lastTrickPoint}
        onChange={(lastTrickPoint) => update({ lastTrickPoint })}
      />

      <h3>Trump</h3>
      <Field label="Can’t follow suit">
        <Segmented
          label="Can’t follow suit"
          options={[
            { value: 'optional' as const, label: 'Throw any card, or ask' },
            { value: 'must' as const, label: 'Must ask' },
          ]}
          value={config.askTrump}
          onChange={(askTrump) => update({ askTrump })}
        />
      </Field>
      <Field label="Marriage (K and Q of trump)">
        <Segmented
          label="Marriage"
          options={[
            { value: 'bangladeshi' as const, label: 'Bangladeshi' },
            { value: 'international' as const, label: 'Pair after a won trick' },
            { value: 'off' as const, label: 'Off' },
          ]}
          value={config.marriage}
          onChange={(marriage) => update({ marriage })}
        />
      </Field>
      <Toggle
        label="Seventh card"
        hint="The bidder may make their seventh card the trump without seeing it."
        checked={config.seventhCard}
        onChange={(seventhCard) => update({ seventhCard })}
      />
      <Toggle
        label="Joker: no trump"
        hint="The bidder may choose no trump. Once it is shown, the suit led wins every trick."
        checked={config.joker}
        onChange={(joker) => update({ joker })}
      />
      <Toggle
        label="Reverse"
        hint="The bidder may choose no trump with 7 highest and J lowest, from the trick where it is shown."
        checked={config.reverse}
        onChange={(reverse) => update({ reverse })}
      />

      <h3>Stakes</h3>
      <Field label="Doubling">
        <Segmented
          label="Doubling"
          options={[
            { value: 'off' as const, label: 'Off' },
            { value: 'redouble' as const, label: 'Double, redouble' },
            { value: 'fullSet' as const, label: 'Up to full set' },
          ]}
          value={config.doubling}
          onChange={(doubling) => update({ doubling })}
        />
      </Field>
      <Toggle
        label="Endgame doubles"
        hint="Bidding team at +5: doubled automatically. At −4: a double is redoubled automatically. At −5: no doubling."
        checked={config.endgameDoubles}
        onChange={(endgameDoubles) => update({ endgameDoubles })}
      />
      <Toggle
        label="All 8 tricks: 1 extra point"
        hint="For the bidding team only."
        checked={config.allTricksBonus}
        onChange={(allTricksBonus) => update({ allTricksBonus })}
      />
      <Toggle
        label="Single hand"
        hint="Win all 8 tricks alone with no trump: +3, or −3."
        checked={config.singleHand}
        onChange={(singleHand) => update({ singleHand })}
      />

      <h3>Deal</h3>
      <Toggle
        label="Cancel a weak deal"
        hint="A player with no points, or opponents with no trumps but the 7 and 8, may cancel."
        checked={config.cancelChoices}
        onChange={(cancelChoices) => update({ cancelChoices })}
      />
      <Toggle
        label="Hide points until the round ends"
        hint="Players count the points themselves."
        checked={config.hiddenPoints}
        onChange={(hiddenPoints) => update({ hiddenPoints })}
      />
    </>
  );
}
