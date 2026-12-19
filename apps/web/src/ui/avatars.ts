import { BOT_AVATARS, HUMAN_AVATARS } from '@ace/protocol';

/** Where an avatar's picture lives (files in /public/avatars). */
export function avatarUrl(id: string): string {
  return `/avatars/${id}.webp`;
}

/** Short descriptions, used as the pictures' alternative text. */
export const AVATAR_LABELS: Readonly<Record<string, string>> = {
  'man-classic': 'Man with short dark hair',
  'man-bearded': 'Man with a beard',
  'man-curly': 'Young man with curly hair',
  'man-glasses': 'Man with glasses',
  'man-elder': 'Older man with a white moustache',
  'man-flatcap': 'Man in a flat cap',
  'man-king': 'King with a crown',
  'woman-wavy': 'Woman with long wavy hair',
  'woman-hijab': 'Woman in a hijab',
  'woman-bun': 'Woman with her hair in a bun',
  'woman-glasses': 'Woman with glasses',
  'woman-braid': 'Woman with a braid',
  'woman-elder': 'Older woman with glasses',
  'woman-queen': 'Queen with a tiara',
  'bot-easy': 'Computer player, easy',
  'bot-normal': 'Computer player, normal',
  'bot-hard': 'Computer player, hard',
};

export function preloadAvatars(): void {
  for (const id of [...HUMAN_AVATARS, ...Object.values(BOT_AVATARS)]) {
    const img = new Image();
    img.decoding = 'async';
    img.src = avatarUrl(id);
  }
}
