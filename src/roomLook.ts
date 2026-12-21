import { translate } from './language';
import type { RoomTheme } from './board';

export const ROOM_THEME_LOOKS: Record<RoomTheme, { name: string; light: string | null; dark: string | null }> = {
  default: { get name() { return translate('Plain'); }, light: null, dark: null },
  sand: { get name() { return translate('Sand'); }, light: '#F7F0DF', dark: '#2A2418' },
  mint: { get name() { return translate('Mint'); }, light: '#E3F5EA', dark: '#14261C' },
  sky: { get name() { return translate('Sky'); }, light: '#E2F0FD', dark: '#13212F' },
  rose: { get name() { return translate('Rose'); }, light: '#FCE6EC', dark: '#2C171E' },
  lavender: { get name() { return translate('Lavender'); }, light: '#EEE8FC', dark: '#1F1A31' },
  lemon: { get name() { return translate('Lemon'); }, light: '#FBF5CF', dark: '#28240F' },
};

export function roomBackground(theme: RoomTheme, scheme: 'light' | 'dark', fallback: string): string {
  return ROOM_THEME_LOOKS[theme][scheme] ?? fallback;
}
