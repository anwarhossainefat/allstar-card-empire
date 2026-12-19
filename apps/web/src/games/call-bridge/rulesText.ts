import {
  BIG_CALL_POINTS,
  bigCallThreshold,
  maxCall,
  minTotalCalls,
  removedCards,
  tricksPerRound,
  type CallBridgeConfig,
} from '@ace/call-bridge';
import { cardLabel, parseCard } from '@ace/engine-core';

/** Plain-language rules for the current settings, used on the setup screen. */
export function describeRules(config: CallBridgeConfig): string[] {
  const n = config.players;
  const tricks = tricksPerRound(n);
  const removed = removedCards(n).map((id) => cardLabel(parseCard(id)));
  const lines: string[] = [];

  lines.push(
    removed.length > 0
      ? `${n} players, ${tricks} cards each. ${removed.join(' ')} ${removed.length === 1 ? 'is' : 'are'} taken out so the deck splits evenly.`
      : `${n} players, ${tricks} cards each from a full 52-card deck.`,
  );
  lines.push('Spades are always trump. Aces are high.');
  if (config.sideOffAnnouncement) {
    lines.push(
      'Before calling, the game announces anyone with a side off (a missing suit), without saying which suit.',
    );
  }
  lines.push(
    `Each player calls how many tricks they will win, from ${config.minCall} to ${maxCall(n)}.`,
  );
  lines.push(
    config.scoring === 'callbreak'
      ? 'Win at least your call to score it, plus 0.1 for each extra trick. Fall short and you lose your call.'
      : 'Win exactly your call or one more to score it. Any other result loses your call.',
  );
  if (config.bigCallBonus) {
    lines.push(
      `A call of ${bigCallThreshold(n)} or more is a big call: make it and you score ${BIG_CALL_POINTS}.`,
    );
  }
  lines.push(
    config.mustBeat
      ? 'You must follow the suit that was led, and beat the trick if you can.'
      : 'You must follow the suit that was led, but you may play low and save your high cards.',
  );
  lines.push(
    config.mustTrump
      ? 'Out of that suit? You must play a spade that beats the trick if you have one.'
      : 'Out of that suit? Play any card, spade or not.',
  );
  const redeals: string[] = [];
  if (config.redealNoSpades) redeals.push('someone has no spades');
  if (config.redealNoFaceCards) redeals.push('someone has no ace, king, queen or jack');
  if (config.redealLowCalls) redeals.push(`all calls add up to less than ${minTotalCalls(n)}`);
  if (redeals.length > 0) lines.push(`The cards are redealt if ${redeals.join(', or ')}.`);
  lines.push(
    config.rounds === null
      ? 'Play as many rounds as you like. Highest total wins.'
      : `${config.rounds} rounds. Highest total wins.`,
  );
  return lines;
}

export const REDEAL_TEXT = {
  'no-spades': 'someone had no spades',
  'no-face-cards': 'someone had no face cards',
  'low-calls': 'the calls added up too low',
} as const;
