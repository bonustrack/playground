import { createStore, type Store } from './store';

export type QualityChoice = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type QualityLevel = Exclude<QualityChoice, 'auto'>;

export interface CitySettings {
  sensitivity: number;
  touchSensitivity: number;
  invertY: boolean;
  fov: number;
  quality: QualityChoice;
  exposure: number;
  fastFrames: boolean;
  barrel: boolean;
  hdr: boolean;
  volume: number;
  muted: boolean;
}

const DEFAULT_SETTINGS: CitySettings = {
  sensitivity: 2,
  touchSensitivity: 1,
  invertY: false,
  fov: 68,
  quality: 'auto',
  exposure: 0,
  fastFrames: false,
  barrel: false,
  hdr: false,
  volume: 0.8,
  muted: false,
};

export const SETTING_LIMITS = {
  sensitivity: { min: 0.2, max: 6 },
  touchSensitivity: { min: 0.3, max: 3 },
  fov: { min: 60, max: 90 },
  volume: { min: 0, max: 1 },
} as const;

const STORAGE_KEY = 'playground.city.settings';
const VERSION_KEY = 'playground.city.settings.v';
const VERSION = '2';
const QUALITIES: readonly QualityChoice[] = ['auto', 'low', 'medium', 'high', 'ultra'];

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
  const current = localStorage.getItem(VERSION_KEY) === VERSION;
  return {
    sensitivity: current
      ? within(saved.sensitivity, SETTING_LIMITS.sensitivity.min, SETTING_LIMITS.sensitivity.max, DEFAULT_SETTINGS.sensitivity)
      : DEFAULT_SETTINGS.sensitivity,
    touchSensitivity: within(saved.touchSensitivity, SETTING_LIMITS.touchSensitivity.min, SETTING_LIMITS.touchSensitivity.max, DEFAULT_SETTINGS.touchSensitivity),
    invertY: saved.invertY === true,
    fov: within(saved.fov, SETTING_LIMITS.fov.min, SETTING_LIMITS.fov.max, DEFAULT_SETTINGS.fov),
    quality: QUALITIES.includes(saved.quality as QualityChoice) ? (saved.quality as QualityChoice) : DEFAULT_SETTINGS.quality,
    exposure: within(saved.exposure, -2, 2, 0),
    fastFrames: saved.fastFrames === true,
    barrel: saved.barrel === true,
    hdr: saved.hdr === true,
    volume: within(saved.volume, 0, 1, DEFAULT_SETTINGS.volume),
    muted: saved.muted === true,
  };
}

export function createSettingsStore(): Store<CitySettings> {
  const store = createStore(readSettings());
  store.subscribe(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store.get()));
      localStorage.setItem(VERSION_KEY, VERSION);
    } catch {
      return;
    }
  });
  return store;
}
