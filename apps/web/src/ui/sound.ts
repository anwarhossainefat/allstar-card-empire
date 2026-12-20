import { useSyncExternalStore } from 'react';
import { storage } from '../router';

/**
 * Game sounds, synthesized with the Web Audio API.
 * No audio files: nothing to download or license, and every sound is a few lines.
 *
 * Browsers only allow sound after the person has tapped or clicked something,
 * so `unlockAudio()` runs on the first tap (see main.tsx).
 */

const KEY = 'ace.soundOn';
let enabled = storage.get(KEY, true);
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;
const listeners = new Set<() => void>();

function audio(): AudioContext | null {
  if (!enabled) return null;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    return context;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  audio();
}

export function setSoundOn(on: boolean): void {
  enabled = on;
  storage.set(KEY, on);
  if (on) unlockAudio();
  listeners.forEach((listener) => listener());
}

/** [sound on?, turn it on/off] — shared by every component, remembered between visits. */
export function useSoundOn(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => enabled,
  );
  return [on, setSoundOn];
}

function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (!noise) {
    noise = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** A short filtered noise burst: the "snap" of a card. */
function burst(ac: AudioContext, at: number, length: number, freq: number, volume: number, q = 1) {
  const source = ac.createBufferSource();
  source.buffer = noiseBuffer(ac);
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(ac.destination);
  source.start(at);
  source.stop(at + length + 0.02);
}

/** A soft musical note. */
function tone(
  ac: AudioContext,
  at: number,
  freq: number,
  length: number,
  volume: number,
  type: OscillatorType = 'sine',
) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

export const sound = {
  /** Any card landing on the table. */
  card() {
    const ac = audio();
    if (ac) burst(ac, ac.currentTime, 0.07, 1900, 0.32, 0.9);
  },
  /** One card leaving the deck during the deal animation. */
  dealCard() {
    const ac = audio();
    if (ac) burst(ac, ac.currentTime, 0.045, 2600, 0.07, 1.2);
  },
  /** Your hand turning face up. */
  flip() {
    const ac = audio();
    if (ac) burst(ac, ac.currentTime, 0.12, 1400, 0.12, 0.7);
  },
  /** Cards being dealt (quick version, without the animation). */
  deal(cards: number) {
    const ac = audio();
    if (!ac) return;
    const count = Math.min(cards, 10);
    for (let i = 0; i < count; i++) burst(ac, ac.currentTime + i * 0.045, 0.05, 2600, 0.12, 1.2);
  },
  /** A trick is taken: a bright chime if you won it, a soft sweep otherwise. */
  trick(youWon: boolean) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    if (youWon) {
      tone(ac, t, 880, 0.14, 0.09);
      tone(ac, t + 0.08, 1320, 0.2, 0.07);
    } else {
      burst(ac, t, 0.16, 700, 0.1, 0.4);
    }
  },
  /** It's your turn. */
  yourTurn() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    tone(ac, t, 660, 0.14, 0.07, 'triangle');
    tone(ac, t + 0.11, 990, 0.18, 0.06, 'triangle');
  },
  /** Someone cuts with a trump (can't follow suit and plays a spade): a sharp swish and snap. */
  cut() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    burst(ac, t, 0.12, 4200, 0.16, 0.6);
    burst(ac, t + 0.05, 0.09, 1300, 0.42, 1.1);
    tone(ac, t + 0.05, 150, 0.16, 0.12, 'triangle');
  },
  /** The queen of spades lands (Hearts): a deep thud. */
  queen() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    burst(ac, t, 0.08, 1700, 0.3, 0.9);
    tone(ac, t + 0.02, 98, 0.5, 0.16, 'sine');
    tone(ac, t + 0.02, 147, 0.35, 0.07, 'triangle');
  },
  /** The first heart of the round (Hearts): a short falling chime. */
  heartsBroken() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    burst(ac, t, 0.07, 1900, 0.28, 0.9);
    [1568, 1175, 784].forEach((f, i) => tone(ac, t + 0.03 + i * 0.07, f, 0.22, 0.05, 'triangle'));
  },
  /** One firework bursting: a pop and a crackle. */
  firework() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    burst(ac, t, 0.22, 380, 0.22, 0.5);
    for (let i = 0; i < 7; i++) {
      burst(ac, t + 0.12 + Math.random() * 0.45, 0.03, 3000 + Math.random() * 2500, 0.05, 2);
    }
  },
  /** Shooting the moon (Hearts): a slow, shimmering rise. */
  moon() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    [392, 494, 587, 784, 988].forEach((f, i) => tone(ac, t + i * 0.16, f, 1.1, 0.05, 'sine'));
    tone(ac, t + 0.8, 1568, 1.4, 0.025, 'sine');
  },
  /** Points flying to the other players. */
  whoosh() {
    const ac = audio();
    if (ac) burst(ac, ac.currentTime, 0.35, 900, 0.12, 0.3);
  },
  /** A round's winner gets the crown: a light, rising sparkle. */
  roundWon() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    [784, 988, 1175, 1568].forEach((f, i) => tone(ac, t + 0.15 + i * 0.07, f, 0.35, 0.045, 'sine'));
    burst(ac, t + 0.6, 0.2, 5200, 0.05, 1.5);
  },
  /** Trump is shown (29): a card snap and a bright two-note ring. */
  trumpShown() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    burst(ac, t, 0.09, 2600, 0.3, 0.9);
    tone(ac, t + 0.06, 196, 0.3, 0.12, 'triangle');
    tone(ac, t + 0.12, 1047, 0.45, 0.06, 'sine');
    tone(ac, t + 0.24, 1568, 0.6, 0.05, 'sine');
  },
  /** You hold a marriage you can claim (29): a soft, warm chime. */
  marriage() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    [659, 831, 988].forEach((f, i) => tone(ac, t + i * 0.09, f, 0.5, 0.05, 'sine'));
  },
  gameWon() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => tone(ac, t + i * 0.11, f, 0.3, 0.08, 'triangle'));
  },
  gameLost() {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    tone(ac, t, 392, 0.3, 0.06, 'triangle');
    tone(ac, t + 0.18, 330, 0.4, 0.05, 'triangle');
  },
};
