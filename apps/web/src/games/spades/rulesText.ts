import type { SpadesConfig } from '@ace/spades';

/** The rules in plain words, for the setup page and the lobby. */
export function SPADES_RULES_LINES(config: SpadesConfig): string[] {
  return [
    '4 players in 2 teams. Partners sit opposite each other.',
    'Spades are always trump. You must follow suit if you can.',
    "Spades can't be led until one has been played, unless you have nothing else.",
    'Each player bids. Partners’ bids are added together as the team’s target.',
    'Make it: 10 points per trick bid, plus 1 for each extra trick (a bag).',
    'Miss it: lose 10 points per trick bid.',
    ...(config.nil ? ['Nil: bid zero for +100 if you win no tricks, −100 if you win any.'] : []),
    `Every ${config.bagLimit} bags cost ${config.bagPenalty} points.`,
    `First team to ${config.target} wins. A team at ${config.loseAt.toString().replace('-', '−')} loses.`,
  ];
}
