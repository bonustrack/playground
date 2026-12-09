export const REACTION_EMOJIS = ['❤️', '😂', '👍', '🎉', '😮', '👋', '🔥', '😢'] as const;

export const STICKER_EMOJIS = [
  '😀',
  '😍',
  '🥳',
  '😎',
  '🤔',
  '😴',
  '🤯',
  '🥶',
  '❤️',
  '💔',
  '⭐',
  '✨',
  '🔥',
  '💯',
  '✅',
  '❌',
  '🎉',
  '🎂',
  '🎁',
  '🎈',
  '🏆',
  '👑',
  '🎵',
  '🎮',
  '🐶',
  '🐱',
  '🦄',
  '🐸',
  '🐙',
  '🦖',
  '🌈',
  '☀️',
  '🍕',
  '🍔',
  '🍩',
  '☕',
  '🍿',
  '⚽',
  '🚀',
  '👻',
] as const;

const KNOWN_EMOJIS = new Set<string>([...REACTION_EMOJIS, ...STICKER_EMOJIS]);

export function isKnownEmoji(value: unknown): value is string {
  return typeof value === 'string' && KNOWN_EMOJIS.has(value);
}
