import { SUIT_SYMBOL, parseCard, type CardId } from '@ace/engine-core';
import {
  cardsEach,
  firstLeadCard,
  removedCards,
  roundPoints,
  type HeartsConfig,
  type PassCycle,
} from '@ace/hearts';

/** "2♣", "Q♠". */
export function cardText(card: CardId): string {
  const c = parseCard(card);
  const rank = c.rank === 'T' ? '10' : c.rank;
  return `${rank}${SUIT_SYMBOL[c.suit]}`;
}

export const PASS_CYCLE_NAMES: Readonly<Record<PassCycle, string>> = {
  'left-right-none': 'Left, right, no pass',
  'left-right': 'Left, right',
  left: 'Always left',
};

function passLine(config: HeartsConfig): string {
  if (config.passCount === 0) return 'No passing: play the cards you are dealt.';
  const cards = `${config.passCount} ${config.passCount === 1 ? 'card' : 'cards'}`;
  switch (config.passCycle) {
    case 'left-right-none':
      return `Pass ${cards} before each round: to the left, then the right, then no pass.`;
    case 'left-right':
      return `Pass ${cards} before each round: to the left, then the right.`;
    case 'left':
      return `Pass ${cards} to the left before every round.`;
  }
}

/** The rules in plain words, for the setup page and the lobby. */
export function HEARTS_RULES_LINES(config: HeartsConfig): string[] {
  const n = config.players;
  const removed = removedCards(n);
  const max = roundPoints(n);
  return [
    `${n} players, ${cardsEach(n)} cards each.` +
      (removed.length > 0
        ? ` The ${removed.map(cardText).join(', ')} ${removed.length === 1 ? 'is' : 'are'} taken out.`
        : ''),
    passLine(config),
    `The ${cardText(firstLeadCard(n))} leads the first trick. No hearts or Q♠ on that trick (a hand of only hearts plays a heart).`,
    'Follow suit if you can. There are no trumps.',
    'Hearts can’t be led until a heart has been played.',
    'Each heart is 1 point and the Q♠ is 13. Points are bad.',
    `Take every point (shoot the moon) and everyone else gets ${max} instead.`,
    `The game ends when someone reaches ${config.target}. The lowest score wins.`,
  ];
}
