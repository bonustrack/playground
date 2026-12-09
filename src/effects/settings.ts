export const BACKGROUNDS = [
  { id: 'none', label: 'No effect' },
  { id: 'soft', label: 'Slight blur' },
  { id: 'blur', label: 'Blur' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'ocean', label: 'Ocean' },
  { id: 'night', label: 'Starry night' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'studio', label: 'Studio' },
  { id: 'image', label: 'Your image' },
] as const;

export const FILTERS = [
  { id: 'none', label: 'No filter' },
  { id: 'shades', label: 'Shades' },
  { id: 'crown', label: 'Crown' },
  { id: 'puppy', label: 'Puppy' },
  { id: 'kitty', label: 'Kitty' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'hearts', label: 'Hearts' },
  { id: 'party', label: 'Party' },
] as const;

export type BackgroundId = (typeof BACKGROUNDS)[number]['id'];
export type FilterId = (typeof FILTERS)[number]['id'];

export interface EffectSettings {
  background: BackgroundId;
  filter: FilterId;
  image: string | null;
}

export const NO_EFFECTS: EffectSettings = { background: 'none', filter: 'none', image: null };

export const clearEffects = (current: EffectSettings): EffectSettings => ({ ...NO_EFFECTS, image: current.image });

const KEY = 'playground.effects';
const IMAGE_KEY = 'playground.effects.image';

export const hasEffects = (settings: EffectSettings): boolean =>
  settings.filter !== 'none' || (settings.background !== 'none' && (settings.background !== 'image' || settings.image !== null));

export function readEffects(): EffectSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<'background' | 'filter', unknown>>;
    const background = BACKGROUNDS.find((option) => option.id === raw.background)?.id ?? 'none';
    const filter = FILTERS.find((option) => option.id === raw.filter)?.id ?? 'none';
    const image = localStorage.getItem(IMAGE_KEY);
    return { background: background === 'image' && !image ? 'none' : background, filter, image };
  } catch {
    return NO_EFFECTS;
  }
}

export function saveEffects(settings: EffectSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ background: settings.background, filter: settings.filter }));
    if (settings.image) localStorage.setItem(IMAGE_KEY, settings.image);
    else localStorage.removeItem(IMAGE_KEY);
  } catch {
    return;
  }
}

const IMAGE_WIDTH = 1280;

export async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}
