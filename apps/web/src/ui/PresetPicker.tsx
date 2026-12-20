import { useEffect, useRef, useState } from 'react';
import { storage } from '../router';

export interface PresetOption<T> {
  id: string;
  name: string;
  blurb: string;
  config: T;
}

interface PresetPickerProps<T> {
  presets: readonly PresetOption<T>[];
  config: T;
  /** The preset id these settings match, or 'custom'. */
  detected: string;
  onChange: (config: T) => void;
  /** Where the last custom rules are remembered on this device. */
  storageKey: string;
  /** Turns remembered rules back into settings for this table, or null if unusable. */
  restore: (saved: unknown) => T | null;
}

/**
 * The rule presets plus Custom. Choosing Custom brings back your last custom rules;
 * the first time, it starts from the current rules and takes you to the options below.
 */
export function PresetPicker<T>({
  presets,
  config,
  detected,
  onChange,
  storageKey,
  restore,
}: PresetPickerProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  /** Custom was chosen, but no rule has been changed yet. */
  const [startedCustom, setStartedCustom] = useState(false);
  const isCustom = detected === 'custom';
  const customChecked = isCustom || startedCustom;

  // Remember custom rules so choosing Custom later brings them back.
  useEffect(() => {
    if (isCustom) storage.set(storageKey, config);
  }, [isCustom, config, storageKey]);

  const showOptions = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    listRef.current?.nextElementSibling?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const chooseCustom = () => {
    if (isCustom) return showOptions();
    const saved = restore(storage.get<unknown>(storageKey, null));
    if (saved !== null) {
      setStartedCustom(false);
      onChange(saved);
    } else {
      setStartedCustom(true);
    }
    showOptions();
  };

  const startingFrom = presets.find((p) => p.id === detected)?.name;
  const hasSaved = !isCustom && restore(storage.get<unknown>(storageKey, null)) !== null;
  const customBlurb = isCustom
    ? 'Your own rules. Change any rule below.'
    : startedCustom
      ? `Starting from the ${startingFrom ?? 'current'} rules. Change any rule below.`
      : hasSaved
        ? 'Brings back your last custom rules.'
        : 'Make your own: change any rule below.';

  return (
    <div className="preset-list" role="radiogroup" aria-label="Rule preset" ref={listRef}>
      {presets.map((preset) => (
        <button
          key={preset.id}
          type="button"
          role="radio"
          aria-checked={!customChecked && detected === preset.id}
          className="preset"
          onClick={() => {
            setStartedCustom(false);
            onChange(preset.config);
          }}
        >
          <span className="preset-name">{preset.name}</span>
          <span className="preset-blurb">{preset.blurb}</span>
        </button>
      ))}
      <button
        type="button"
        role="radio"
        aria-checked={customChecked}
        className="preset"
        onClick={chooseCustom}
      >
        <span className="preset-name">Custom</span>
        <span className="preset-blurb">{customBlurb}</span>
      </button>
    </div>
  );
}
