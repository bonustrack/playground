import { createStore, type Store } from './store';

export type QualityChoice = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type QualityLevel = Exclude<QualityChoice, 'auto'>;
export type TimeChoice = 'live' | 'morning' | 'noon' | 'sunset' | 'night';
export type SpeedUnit = 'kmh' | 'mph';

export interface CitySettings {
  sensitivity: number;
  invertY: boolean;
  fov: number;
  quality: QualityChoice;
  volume: number;
  muted: boolean;
  time: TimeChoice;
  ambience: number;
  spatial: boolean;
  units: SpeedUnit;
}

function localUnits(): SpeedUnit {
  const language = typeof navigator === 'undefined' ? '' : navigator.language;
  return /^en-(us|gb|lr|mm)$/i.test(language) ? 'mph' : 'kmh';
}

const DEFAULT_SETTINGS: CitySettings = {
  sensitivity: 1,
  invertY: false,
  fov: 68,
  quality: 'auto',
  volume: 0.8,
  muted: false,
  time: 'live',
  ambience: 0.7,
  spatial: false,
  units: localUnits(),
};

export const SETTING_LIMITS = { sensitivity: { min: 0.2, max: 3 }, fov: { min: 55, max: 95 }, volume: { min: 0, max: 1 } } as const;

export const TIME_HOURS: Record<Exclude<TimeChoice, 'live'>, number> = { morning: 8.5, noon: 13, sunset: 18.6, night: 23 };

const STORAGE_KEY = 'playground.city.settings';
const LEGACY_MUTE_KEY = 'playground.city.muted';
const QUALITIES: readonly QualityChoice[] = ['auto', 'low', 'medium', 'high', 'ultra'];
const TIMES: readonly TimeChoice[] = ['live', 'morning', 'noon', 'sunset', 'night'];

function within(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function readSettings(): CitySettings {
  let saved: Record<string, unknown> = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed === 'object' && parsed !== null) saved = parsed as Record<string, unknown>;
  } catch {
    saved = {};
  }
  const legacyMuted = localStorage.getItem(LEGACY_MUTE_KEY) === '1';
  return {
    sensitivity: within(saved.sensitivity, SETTING_LIMITS.sensitivity.min, SETTING_LIMITS.sensitivity.max, DEFAULT_SETTINGS.sensitivity),
    invertY: saved.invertY === true,
    fov: within(saved.fov, SETTING_LIMITS.fov.min, SETTING_LIMITS.fov.max, DEFAULT_SETTINGS.fov),
    quality: QUALITIES.includes(saved.quality as QualityChoice) ? (saved.quality as QualityChoice) : DEFAULT_SETTINGS.quality,
    volume: within(saved.volume, 0, 1, DEFAULT_SETTINGS.volume),
    muted: typeof saved.muted === 'boolean' ? saved.muted : legacyMuted,
    time: TIMES.includes(saved.time as TimeChoice) ? (saved.time as TimeChoice) : DEFAULT_SETTINGS.time,
    ambience: within(saved.ambience, 0, 1, DEFAULT_SETTINGS.ambience),
    spatial: saved.spatial === true,
    units: saved.units === 'mph' || saved.units === 'kmh' ? saved.units : DEFAULT_SETTINGS.units,
  };
}

export function createSettingsStore(): Store<CitySettings> {
  const store = createStore(readSettings());
  store.subscribe(() => {
    const value = store.get();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      localStorage.setItem(LEGACY_MUTE_KEY, value.muted ? '1' : '0');
    } catch {
      return;
    }
  });
  return store;
}
