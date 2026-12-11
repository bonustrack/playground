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

export const FUN_BACKGROUNDS = [
  { id: 'president', label: 'Presidential office' },
  { id: 'moon', label: 'On the Moon' },
  { id: 'sauna', label: 'Sauna' },
  { id: 'hammam', label: 'Hammam' },
  { id: 'gym', label: 'Gym' },
  { id: 'cows', label: 'Curious cows' },
  { id: 'fridge', label: 'Inside the fridge' },
  { id: 'throne', label: 'Throne room' },
  { id: 'space-station', label: 'Space station' },
  { id: 'hamster', label: 'Hamster cage' },
  { id: 'pirate', label: 'Pirate ship' },
  { id: 'llamas', label: 'Llama farm' },
  { id: 'submarine', label: 'Submarine' },
  { id: 'ball-pit', label: 'Ball pit' },
  { id: 'lair', label: 'Volcano lair' },
  { id: 'penguins', label: 'Penguin colony' },
  { id: 'gold-bath', label: 'Golden bathtub' },
  { id: 'car-wash', label: 'Car wash' },
  { id: 'vault', label: 'Bank vault' },
  { id: 'bouncy-castle', label: 'Bouncy castle' },
  { id: 'court', label: 'Courtroom' },
  { id: 'island', label: 'Desert island' },
  { id: 'dentist', label: 'Dentist' },
  { id: 'disco', label: 'Disco' },
  { id: 'monkeys', label: 'Hot spring with monkeys' },
  { id: 'subway', label: 'Subway at rush hour' },
  { id: 'aquarium', label: 'Shark tunnel' },
  { id: 'surgery', label: 'Operating room' },
  { id: 'balloon', label: 'Hot air balloon' },
  { id: 'karaoke', label: 'Karaoke room' },
  { id: 'news', label: 'News studio' },
  { id: 'laundromat', label: 'Laundromat' },
  { id: 'treehouse', label: 'Jungle treehouse' },
  { id: 'dungeon', label: 'Dungeon' },
  { id: 'cinema', label: 'Cinema' },
  { id: 'igloo', label: 'Igloo' },
  { id: 'coaster', label: 'Rollercoaster' },
  { id: 'haunted', label: 'Haunted house' },
  { id: 'bakery', label: 'Bakery' },
  { id: 'pool', label: 'Bottom of the pool' },
  { id: 'plane', label: 'Plane cockpit' },
  { id: 'bowling', label: 'Bowling alley' },
  { id: 'chapel', label: 'Wedding chapel' },
  { id: 'pit-lane', label: 'Pit lane' },
  { id: 'helipad', label: 'Rooftop helipad' },
] as const;

export type BackgroundId = (typeof BACKGROUNDS)[number]['id'] | (typeof FUN_BACKGROUNDS)[number]['id'];

export const backgroundPhoto = (id: BackgroundId): string => `./backgrounds/${id}.jpg`;
export const backgroundThumb = (id: BackgroundId): string => `./backgrounds/thumbs/${id}.jpg`;

export const FILTER_SLOTS = [
  { id: 'headwear', label: 'Hats and hoods' },
  { id: 'hair', label: 'Hair' },
  { id: 'costume', label: 'Clothes and costumes' },
  { id: 'eyewear', label: 'Glasses' },
  { id: 'beard', label: 'Beard' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'face', label: 'Face mask' },
  { id: 'mouth', label: 'Mouth' },
] as const;

export type FilterSlot = (typeof FILTER_SLOTS)[number]['id'];

export type Tint = 'hair' | 'beard';

interface FilterOption {
  id: string;
  slot: FilterSlot;
  label: string;
  tint?: Tint;
}

export const FILTERS = [
  { id: 'cap', slot: 'headwear', label: 'Cap' },
  { id: 'cap-back', slot: 'headwear', label: 'Cap worn backwards' },
  { id: 'bob', slot: 'headwear', label: 'Bucket hat' },
  { id: 'hood', slot: 'headwear', label: 'Hood' },
  { id: 'beanie', slot: 'headwear', label: 'Beanie' },
  { id: 'fedora', slot: 'headwear', label: 'Fedora' },
  { id: 'cowboy-hat', slot: 'headwear', label: 'Cowboy hat' },
  { id: 'top-hat', slot: 'headwear', label: 'Top hat' },
  { id: 'beret', slot: 'headwear', label: 'Beret' },
  { id: 'flat-cap', slot: 'headwear', label: 'Flat cap' },
  { id: 'straw-hat', slot: 'headwear', label: 'Straw hat' },
  { id: 'wizard-hat', slot: 'headwear', label: 'Wizard hat' },
  { id: 'santa-hat', slot: 'headwear', label: 'Santa hat' },
  { id: 'crown', slot: 'headwear', label: 'Gold crown' },
  { id: 'tiara', slot: 'headwear', label: 'Tiara' },
  { id: 'knight-helmet', slot: 'headwear', label: 'Knight helmet' },
  { id: 'viking-helmet', slot: 'headwear', label: 'Viking helmet' },
  { id: 'chainmail-coif', slot: 'headwear', label: 'Chainmail coif' },
  { id: 'monk-hood', slot: 'headwear', label: 'Monk hood' },
  { id: 'cloak-hood', slot: 'headwear', label: 'Fur cloak hood' },
  { id: 'parka-hood', slot: 'headwear', label: 'Parka hood' },
  { id: 'jester-hat', slot: 'headwear', label: 'Jester hat' },
  { id: 'pirate-hat', slot: 'headwear', label: 'Pirate hat' },
  { id: 'musketeer-hat', slot: 'headwear', label: 'Musketeer hat' },
  { id: 'chef-hat', slot: 'headwear', label: 'Chef hat' },
  { id: 'samurai-helmet', slot: 'headwear', label: 'Samurai helmet' },
  { id: 'banana-hood', slot: 'headwear', label: 'Banana peel hood' },
  { id: 'bald', slot: 'hair', label: 'Bald' },
  { id: 'hair-long', slot: 'hair', label: 'Long hair', tint: 'hair' },
  { id: 'hair-short', slot: 'hair', label: 'Short hair', tint: 'hair' },
  { id: 'hair-buzz', slot: 'hair', label: 'Buzz cut', tint: 'hair' },
  { id: 'hair-afro', slot: 'hair', label: 'Afro', tint: 'hair' },
  { id: 'hair-curly', slot: 'hair', label: 'Curly hair', tint: 'hair' },
  { id: 'hair-bun', slot: 'hair', label: 'Man bun', tint: 'hair' },
  { id: 'hair-ponytail', slot: 'hair', label: 'Ponytail', tint: 'hair' },
  { id: 'hair-mohawk', slot: 'hair', label: 'Mohawk', tint: 'hair' },
  { id: 'hair-pompadour', slot: 'hair', label: 'Pompadour', tint: 'hair' },
  { id: 'hair-mullet', slot: 'hair', label: 'Mullet', tint: 'hair' },
  { id: 'hair-braids', slot: 'hair', label: 'Box braids', tint: 'hair' },
  { id: 'hair-dreads', slot: 'hair', label: 'Dreadlocks', tint: 'hair' },
  { id: 'hair-pixie', slot: 'hair', label: 'Pixie cut', tint: 'hair' },
  { id: 'hair-wavy', slot: 'hair', label: 'Long wavy hair', tint: 'hair' },
  { id: 'hair-bob', slot: 'hair', label: 'Bob cut', tint: 'hair' },
  { id: 'hair-slick', slot: 'hair', label: 'Slicked back', tint: 'hair' },
  { id: 'costume-knight', slot: 'costume', label: 'Knight armour' },
  { id: 'costume-king', slot: 'costume', label: 'King robe' },
  { id: 'costume-queen', slot: 'costume', label: 'Queen gown' },
  { id: 'costume-monk', slot: 'costume', label: 'Monk robe' },
  { id: 'costume-peasant', slot: 'costume', label: 'Peasant tunic' },
  { id: 'costume-jester', slot: 'costume', label: 'Jester costume' },
  { id: 'costume-pirate', slot: 'costume', label: 'Pirate coat' },
  { id: 'costume-musketeer', slot: 'costume', label: 'Musketeer tunic' },
  { id: 'costume-viking', slot: 'costume', label: 'Viking furs' },
  { id: 'costume-samurai', slot: 'costume', label: 'Samurai armour' },
  { id: 'costume-astronaut', slot: 'costume', label: 'Astronaut suit' },
  { id: 'costume-tuxedo', slot: 'costume', label: 'Tuxedo' },
  { id: 'costume-suit', slot: 'costume', label: 'Suit and tie' },
  { id: 'costume-chef', slot: 'costume', label: 'Chef jacket' },
  { id: 'costume-lab-coat', slot: 'costume', label: 'Lab coat' },
  { id: 'costume-santa', slot: 'costume', label: 'Santa suit' },
  { id: 'costume-elf', slot: 'costume', label: 'Christmas elf' },
  { id: 'costume-firefighter', slot: 'costume', label: 'Firefighter' },
  { id: 'costume-scrubs', slot: 'costume', label: "Doctor's scrubs" },
  { id: 'costume-toga', slot: 'costume', label: 'Roman toga' },
  { id: 'costume-pharaoh', slot: 'costume', label: 'Pharaoh' },
  { id: 'costume-officer', slot: 'costume', label: 'Napoleonic officer' },
  { id: 'costume-sailor', slot: 'costume', label: 'Sailor' },
  { id: 'costume-vampire', slot: 'costume', label: 'Vampire' },
  { id: 'costume-wizard', slot: 'costume', label: 'Wizard robe' },
  { id: 'costume-victorian', slot: 'costume', label: 'Victorian gentleman' },
  { id: 'costume-flapper', slot: 'costume', label: '1920s flapper' },
  { id: 'costume-cowboy', slot: 'costume', label: 'Cowboy' },
  { id: 'costume-detective', slot: 'costume', label: 'Detective' },
  { id: 'costume-ninja', slot: 'costume', label: 'Ninja' },
  { id: 'costume-superhero', slot: 'costume', label: 'Superhero' },
  { id: 'costume-princess', slot: 'costume', label: 'Princess gown' },
  { id: 'costume-archer', slot: 'costume', label: 'Archer' },
  { id: 'costume-blacksmith', slot: 'costume', label: 'Blacksmith' },
  { id: 'costume-banana', slot: 'costume', label: 'Banana suit' },
  { id: 'clothes-tee-white', slot: 'costume', label: 'White t-shirt' },
  { id: 'clothes-tee-black', slot: 'costume', label: 'Black t-shirt' },
  { id: 'clothes-breton', slot: 'costume', label: 'Breton striped top' },
  { id: 'clothes-polo-green', slot: 'costume', label: 'Green polo shirt' },
  { id: 'clothes-jersey', slot: 'costume', label: 'Football jersey' },
  { id: 'clothes-shirt-white', slot: 'costume', label: 'White button-down shirt' },
  { id: 'clothes-denim-shirt', slot: 'costume', label: 'Denim shirt' },
  { id: 'clothes-flannel', slot: 'costume', label: 'Red plaid flannel shirt' },
  { id: 'clothes-hawaiian', slot: 'costume', label: 'Hawaiian shirt' },
  { id: 'clothes-silk-blouse', slot: 'costume', label: 'Silk blouse' },
  { id: 'clothes-sweater-navy', slot: 'costume', label: 'Navy sweater' },
  { id: 'clothes-cable-knit', slot: 'costume', label: 'Cream cable-knit sweater' },
  { id: 'clothes-turtleneck', slot: 'costume', label: 'Black turtleneck' },
  { id: 'clothes-cardigan', slot: 'costume', label: 'Grey cardigan and tee' },
  { id: 'clothes-hoodie-grey', slot: 'costume', label: 'Grey hoodie' },
  { id: 'clothes-hoodie-black', slot: 'costume', label: 'Black zip hoodie' },
  { id: 'clothes-denim-jacket', slot: 'costume', label: 'Denim jacket and white tee' },
  { id: 'clothes-biker-jacket', slot: 'costume', label: 'Black leather biker jacket' },
  { id: 'clothes-blazer-navy', slot: 'costume', label: 'Navy blazer and white shirt' },
  { id: 'clothes-varsity', slot: 'costume', label: 'Varsity jacket' },
  { id: 'clothes-trench', slot: 'costume', label: 'Camel trench coat' },
  { id: 'clothes-raincoat', slot: 'costume', label: 'Yellow raincoat' },
  { id: 'clothes-puffer', slot: 'costume', label: 'Black puffer jacket' },
  { id: 'clothes-little-black-dress', slot: 'costume', label: 'Little black dress' },
  { id: 'clothes-summer-dress', slot: 'costume', label: 'Floral summer dress' },
  { id: 'clothes-dungarees', slot: 'costume', label: 'Denim dungarees' },
  { id: 'glasses-black', slot: 'eyewear', label: 'Black frames' },
  { id: 'glasses-round', slot: 'eyewear', label: 'Round metal frames' },
  { id: 'aviators', slot: 'eyewear', label: 'Aviator sunglasses' },
  { id: 'wayfarers', slot: 'eyewear', label: 'Wayfarer sunglasses' },
  { id: 'beard-full', slot: 'beard', label: 'Full beard', tint: 'beard' },
  { id: 'beard-boxed', slot: 'beard', label: 'Short boxed beard', tint: 'beard' },
  { id: 'beard-ducktail', slot: 'beard', label: 'Ducktail beard', tint: 'beard' },
  { id: 'beard-viking', slot: 'beard', label: 'Viking beard with braids', tint: 'beard' },
  { id: 'beard-circle', slot: 'beard', label: 'Circle beard', tint: 'beard' },
  { id: 'beard-balbo', slot: 'beard', label: 'Balbo beard', tint: 'beard' },
  { id: 'beard-vandyke', slot: 'beard', label: 'Van Dyke', tint: 'beard' },
  { id: 'beard-goatee', slot: 'beard', label: 'Goatee', tint: 'beard' },
  { id: 'beard-muttonchops', slot: 'beard', label: 'Mutton chops', tint: 'beard' },
  { id: 'beard-chinstrap', slot: 'beard', label: 'Chin strap', tint: 'beard' },
  { id: 'beard-soulpatch', slot: 'beard', label: 'Soul patch', tint: 'beard' },
  { id: 'beard-stubble', slot: 'beard', label: 'Stubble', tint: 'beard' },
  { id: 'mustache-chevron', slot: 'mustache', label: 'Chevron mustache', tint: 'beard' },
  { id: 'mustache-handlebar', slot: 'mustache', label: 'Handlebar mustache', tint: 'beard' },
  { id: 'mustache-walrus', slot: 'mustache', label: 'Walrus mustache', tint: 'beard' },
  { id: 'mustache-horseshoe', slot: 'mustache', label: 'Horseshoe mustache', tint: 'beard' },
  { id: 'mustache-imperial', slot: 'mustache', label: 'Imperial mustache', tint: 'beard' },
  { id: 'mustache-english', slot: 'mustache', label: 'English mustache', tint: 'beard' },
  { id: 'mustache-dali', slot: 'mustache', label: 'Dali mustache', tint: 'beard' },
  { id: 'mustache-fumanchu', slot: 'mustache', label: 'Fu Manchu mustache', tint: 'beard' },
  { id: 'mustache-pencil', slot: 'mustache', label: 'Pencil mustache', tint: 'beard' },
  { id: 'mask', slot: 'face', label: 'Surgical mask' },
  { id: 'cigarette', slot: 'mouth', label: 'Cigarette' },
  { id: 'joint', slot: 'mouth', label: 'Joint' },
  { id: 'finger-mouth', slot: 'mouth', label: 'Finger in mouth' },
] as const satisfies readonly FilterOption[];

export type FilterId = (typeof FILTERS)[number]['id'];

export const filterThumb = (id: FilterId): string => `./effects/thumbs/${id}.webp`;

export const tintOf = (id: FilterId): Tint | undefined => (FILTERS as readonly FilterOption[]).find((option) => option.id === id)?.tint;

export interface Look {
  id: string;
  label: string;
  filters: readonly FilterId[];
}

export const LOOKS: readonly Look[] = [
  { id: 'look-king', label: 'Medieval king', filters: ['crown', 'costume-king', 'beard-full'] },
  { id: 'look-queen', label: 'Medieval queen', filters: ['tiara', 'costume-queen', 'hair-wavy'] },
  { id: 'look-knight', label: 'Knight', filters: ['knight-helmet', 'costume-knight'] },
  { id: 'look-monk', label: 'Monk', filters: ['monk-hood', 'costume-monk'] },
  { id: 'look-jester', label: 'Jester', filters: ['jester-hat', 'costume-jester'] },
  { id: 'look-peasant', label: 'Peasant', filters: ['straw-hat', 'costume-peasant', 'beard-stubble'] },
  { id: 'look-viking', label: 'Viking', filters: ['viking-helmet', 'costume-viking', 'beard-viking'] },
  { id: 'look-pirate', label: 'Pirate captain', filters: ['pirate-hat', 'costume-pirate', 'beard-ducktail'] },
  { id: 'look-musketeer', label: 'Musketeer', filters: ['musketeer-hat', 'costume-musketeer', 'hair-wavy', 'beard-vandyke'] },
  { id: 'look-samurai', label: 'Samurai', filters: ['samurai-helmet', 'costume-samurai'] },
  { id: 'look-gentleman', label: 'Gentleman', filters: ['top-hat', 'costume-tuxedo', 'mustache-handlebar'] },
  { id: 'look-astronaut', label: 'Astronaut', filters: ['costume-astronaut', 'hair-short'] },
  { id: 'look-banana', label: 'Banana', filters: ['banana-hood', 'costume-banana'] },
];

export const lookThumb = (id: string): string => `./effects/thumbs/${id}.webp`;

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

export const lookOn = (filters: readonly FilterId[], look: Look): boolean => look.filters.every((id) => filters.includes(id));

export function applyLook(filters: readonly FilterId[], look: Look): FilterId[] {
  if (lookOn(filters, look)) return filters.filter((id) => !look.filters.includes(id));
  return look.filters.reduce<FilterId[]>((kept, id) => (kept.includes(id) ? kept : toggleFilter(kept, id)), [...filters]);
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
    const background = [...BACKGROUNDS, ...FUN_BACKGROUNDS].find((option) => option.id === raw.background)?.id ?? 'none';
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
