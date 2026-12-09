import type { RoomTheme } from './board';

export const ROOM_THEME_LOOKS: Record<RoomTheme, { name: string; light: string | null; dark: string | null }> = {
  default: { name: 'Plain', light: null, dark: null },
  sand: { name: 'Sand', light: '#F7F0DF', dark: '#2A2418' },
  mint: { name: 'Mint', light: '#E3F5EA', dark: '#14261C' },
  sky: { name: 'Sky', light: '#E2F0FD', dark: '#13212F' },
  rose: { name: 'Rose', light: '#FCE6EC', dark: '#2C171E' },
  lavender: { name: 'Lavender', light: '#EEE8FC', dark: '#1F1A31' },
  lemon: { name: 'Lemon', light: '#FBF5CF', dark: '#28240F' },
};

export function roomBackground(theme: RoomTheme, scheme: 'light' | 'dark', fallback: string): string {
  return ROOM_THEME_LOOKS[theme][scheme] ?? fallback;
}
