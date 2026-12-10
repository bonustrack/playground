export const BACKGROUNDS = [
  { id: 'none', label: 'No effect' },
  { id: 'soft', label: 'Slight blur' },
  { id: 'blur', label: 'Blur' },
  { id: 'office', label: 'Home office' },
  { id: 'living', label: 'Living room' },
  { id: 'library', label: 'Library' },
  { id: 'loft', label: 'White loft' },
  { id: 'cafe', label: 'Coffee shop' },
  { id: 'paris', label: 'Paris apartment' },
  { id: 'greenhouse', label: 'Greenhouse' },
  { id: 'zen', label: 'Zen garden' },
  { id: 'beach', label: 'Beach at sunset' },
  { id: 'lake', label: 'Mountain lake' },
  { id: 'skyline', label: 'City at night' },
  { id: 'music', label: 'Music studio' },
  { id: 'image', label: 'Your image' },
] as const;

export type BackgroundId = (typeof BACKGROUNDS)[number]['id'];

export const backgroundPhoto = (id: BackgroundId): string => `./backgrounds/${id}.jpg`;
export const backgroundThumb = (id: BackgroundId): string => `./backgrounds/thumbs/${id}.jpg`;

export const FILTER_SLOTS = [
  { id: 'headwear', label: 'Hats and hoods' },
  { id: 'hair', label: 'Hair' },
  { id: 'eyewear', label: 'Glasses' },
  { id: 'beard', label: 'Beard' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'face', label: 'Face mask' },
  { id: 'mouth', label: 'Smoking' },
] as const;

export type FilterSlot = (typeof FILTER_SLOTS)[number]['id'];

export const FILTERS = [
  { id: 'cap', slot: 'headwear', label: 'Cap' },
  { id: 'cap-back', slot: 'headwear', label: 'Cap worn backwards' },
  { id: 'bob', slot: 'headwear', label: 'Bucket hat' },
  { id: 'hood', slot: 'headwear', label: 'Hood' },
  { id: 'hair-long', slot: 'hair', label: 'Long hair' },
  { id: 'hair-short', slot: 'hair', label: 'Short hair' },
  { id: 'glasses-black', slot: 'eyewear', label: 'Black frames' },
  { id: 'glasses-round', slot: 'eyewear', label: 'Round metal frames' },
  { id: 'aviators', slot: 'eyewear', label: 'Aviator sunglasses' },
  { id: 'wayfarers', slot: 'eyewear', label: 'Wayfarer sunglasses' },
  { id: 'beard-full', slot: 'beard', label: 'Full beard' },
  { id: 'beard-boxed', slot: 'beard', label: 'Short boxed beard' },
  { id: 'beard-ducktail', slot: 'beard', label: 'Ducktail beard' },
  { id: 'beard-viking', slot: 'beard', label: 'Viking beard with braids' },
  { id: 'beard-circle', slot: 'beard', label: 'Circle beard' },
  { id: 'beard-balbo', slot: 'beard', label: 'Balbo beard' },
  { id: 'beard-vandyke', slot: 'beard', label: 'Van Dyke' },
  { id: 'beard-goatee', slot: 'beard', label: 'Goatee' },
  { id: 'beard-muttonchops', slot: 'beard', label: 'Mutton chops' },
  { id: 'beard-chinstrap', slot: 'beard', label: 'Chin strap' },
  { id: 'beard-soulpatch', slot: 'beard', label: 'Soul patch' },
  { id: 'beard-stubble', slot: 'beard', label: 'Stubble' },
  { id: 'mustache-chevron', slot: 'mustache', label: 'Chevron mustache' },
  { id: 'mustache-handlebar', slot: 'mustache', label: 'Handlebar mustache' },
  { id: 'mustache-walrus', slot: 'mustache', label: 'Walrus mustache' },
  { id: 'mustache-horseshoe', slot: 'mustache', label: 'Horseshoe mustache' },
  { id: 'mustache-imperial', slot: 'mustache', label: 'Imperial mustache' },
  { id: 'mustache-english', slot: 'mustache', label: 'English mustache' },
  { id: 'mustache-dali', slot: 'mustache', label: 'Dali mustache' },
  { id: 'mustache-fumanchu', slot: 'mustache', label: 'Fu Manchu mustache' },
  { id: 'mustache-pencil', slot: 'mustache', label: 'Pencil mustache' },
  { id: 'mask', slot: 'face', label: 'Surgical mask' },
  { id: 'cigarette', slot: 'mouth', label: 'Cigarette' },
  { id: 'joint', slot: 'mouth', label: 'Joint' },
] as const;

export type FilterId = (typeof FILTERS)[number]['id'];

export const filterThumb = (id: FilterId): string => `./effects/thumbs/${id}.webp`;

export const HAIR_COLORS = [
  { id: 'brown', label: 'Brown', swatch: '#6a4731', ramp: null },
  { id: 'black', label: 'Black', swatch: '#1c1917', ramp: ['#080707', '#221e1b', '#5a524b'] },
  { id: 'blond', label: 'Blond', swatch: '#c9a86e', ramp: ['#4d3823', '#a98a5e', '#eedfbd'] },
  { id: 'ginger', label: 'Ginger', swatch: '#a4512a', ramp: ['#2c1208', '#7c3d1e', '#c8845a'] },
  { id: 'grey', label: 'Grey', swatch: '#a3a19d', ramp: ['#3d3c3a', '#8c8a86', '#d8d5cf'] },
] as const;

export type HairColor = (typeof HAIR_COLORS)[number]['id'];

export const TINT_CONTRAST = 0.86;

export const rampOf = (color: HairColor): readonly [string, string, string] | null => HAIR_COLORS.find((option) => option.id === color)?.ramp ?? null;

export interface EffectSettings {
  background: BackgroundId;
  filters: readonly FilterId[];
  hairColor: HairColor;
  beardColor: HairColor;
  image: string | null;
}

const NO_EFFECTS: EffectSettings = { background: 'none', filters: [], hairColor: 'brown', beardColor: 'brown', image: null };

export const slotOf = (id: FilterId): FilterSlot => FILTERS.find((option) => option.id === id)?.slot ?? 'headwear';

export function toggleFilter(filters: readonly FilterId[], id: FilterId): FilterId[] {
  if (filters.includes(id)) return filters.filter((other) => other !== id);
  const slot = slotOf(id);
  return [...filters.filter((other) => slotOf(other) !== slot), id];
}

export const clearEffects = (current: EffectSettings): EffectSettings => ({ ...current, background: 'none', filters: [] });

const KEY = 'playground.effects';
const IMAGE_KEY = 'playground.effects.image';

export const hasEffects = (settings: EffectSettings): boolean =>
  settings.filters.length > 0 || (settings.background !== 'none' && (settings.background !== 'image' || settings.image !== null));

const colorOf = (value: unknown): HairColor => HAIR_COLORS.find((option) => option.id === value)?.id ?? 'brown';

export function readEffects(): EffectSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<keyof EffectSettings, unknown>>;
    const background = BACKGROUNDS.find((option) => option.id === raw.background)?.id ?? 'none';
    const listed = Array.isArray(raw.filters) ? (raw.filters as unknown[]) : [];
    const filters = listed.reduce<FilterId[]>((kept, value) => {
      const known = FILTERS.find((option) => option.id === value)?.id;
      return known && !kept.includes(known) ? toggleFilter(kept, known) : kept;
    }, []);
    const image = localStorage.getItem(IMAGE_KEY);
    return {
      background: background === 'image' && !image ? 'none' : background,
      filters,
      hairColor: colorOf(raw.hairColor),
      beardColor: colorOf(raw.beardColor),
      image,
    };
  } catch {
    return NO_EFFECTS;
  }
}

export function saveEffects(settings: EffectSettings): void {
  try {
    const { background, filters, hairColor, beardColor } = settings;
    localStorage.setItem(KEY, JSON.stringify({ background, filters, hairColor, beardColor }));
    if (settings.image) localStorage.setItem(IMAGE_KEY, settings.image);
    else localStorage.removeItem(IMAGE_KEY);
  } catch {
    return;
  }
}

const IMAGE_LONG = 1600;
const IMAGE_ASPECT = 16 / 9;

export async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const cropWidth = Math.min(bitmap.width, bitmap.height * IMAGE_ASPECT);
    const cropHeight = Math.min(bitmap.height, bitmap.width * IMAGE_ASPECT);
    const scale = Math.min(1, IMAGE_LONG / Math.max(cropWidth, cropHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(cropWidth * scale));
    canvas.height = Math.max(1, Math.round(cropHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas');
    context.drawImage(bitmap, (bitmap.width - cropWidth) / 2, (bitmap.height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    bitmap.close();
  }
}
