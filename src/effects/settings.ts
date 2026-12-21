import { translate } from '../language';
export const BACKGROUNDS = [
  { id: 'none', get label() { return translate('No effect'); } },
  { id: 'soft', get label() { return translate('Slight blur'); } },
  { id: 'blur', get label() { return translate('Blur'); } },
  { id: 'image', get label() { return translate('Your image'); } },
] as const;

export const FUN_BACKGROUNDS = [
  { id: 'president', get label() { return translate('Presidential office'); } },
  { id: 'jail', get label() { return translate('Jail cell'); } },
  { id: 'mugshot', get label() { return translate('Mugshot'); } },
  { id: 'moon', get label() { return translate('On the Moon'); } },
  { id: 'sauna', get label() { return translate('Sauna'); } },
  { id: 'hammam', get label() { return translate('Hammam'); } },
  { id: 'gym', get label() { return translate('Gym'); } },
  { id: 'cows', get label() { return translate('Curious cows'); } },
  { id: 'fridge', get label() { return translate('Inside the fridge'); } },
  { id: 'throne', get label() { return translate('Throne room'); } },
  { id: 'space-station', get label() { return translate('Space station'); } },
  { id: 'hamster', get label() { return translate('Hamster cage'); } },
  { id: 'pirate', get label() { return translate('Pirate ship'); } },
  { id: 'llamas', get label() { return translate('Llama farm'); } },
  { id: 'submarine', get label() { return translate('Submarine'); } },
  { id: 'ball-pit', get label() { return translate('Ball pit'); } },
  { id: 'lair', get label() { return translate('Volcano lair'); } },
  { id: 'penguins', get label() { return translate('Penguin colony'); } },
  { id: 'gold-bath', get label() { return translate('Golden bathtub'); } },
  { id: 'car-wash', get label() { return translate('Car wash'); } },
  { id: 'vault', get label() { return translate('Bank vault'); } },
  { id: 'bouncy-castle', get label() { return translate('Bouncy castle'); } },
  { id: 'court', get label() { return translate('Courtroom'); } },
  { id: 'island', get label() { return translate('Desert island'); } },
  { id: 'dentist', get label() { return translate('Dentist'); } },
  { id: 'disco', get label() { return translate('Disco'); } },
  { id: 'monkeys', get label() { return translate('Hot spring with monkeys'); } },
  { id: 'subway', get label() { return translate('Subway at rush hour'); } },
  { id: 'aquarium', get label() { return translate('Shark tunnel'); } },
  { id: 'surgery', get label() { return translate('Operating room'); } },
  { id: 'balloon', get label() { return translate('Hot air balloon'); } },
  { id: 'karaoke', get label() { return translate('Karaoke room'); } },
  { id: 'news', get label() { return translate('News studio'); } },
  { id: 'laundromat', get label() { return translate('Laundromat'); } },
  { id: 'treehouse', get label() { return translate('Jungle treehouse'); } },
  { id: 'dungeon', get label() { return translate('Dungeon'); } },
  { id: 'cinema', get label() { return translate('Cinema'); } },
  { id: 'igloo', get label() { return translate('Igloo'); } },
  { id: 'coaster', get label() { return translate('Rollercoaster'); } },
  { id: 'haunted', get label() { return translate('Haunted house'); } },
  { id: 'bakery', get label() { return translate('Bakery'); } },
  { id: 'pool', get label() { return translate('Bottom of the pool'); } },
  { id: 'plane', get label() { return translate('Plane cockpit'); } },
  { id: 'bowling', get label() { return translate('Bowling alley'); } },
  { id: 'chapel', get label() { return translate('Wedding chapel'); } },
  { id: 'pit-lane', get label() { return translate('Pit lane'); } },
  { id: 'helipad', get label() { return translate('Rooftop helipad'); } },
] as const;

export type BackgroundId = (typeof BACKGROUNDS)[number]['id'] | (typeof FUN_BACKGROUNDS)[number]['id'];

export const backgroundPhoto = (id: BackgroundId): string => `./backgrounds/${id}.jpg`;
export const backgroundThumb = (id: BackgroundId): string => `./backgrounds/thumbs/${id}.jpg`;

export const FILTER_SLOTS = [
  { id: 'headwear', get label() { return translate('Hats and hoods'); } },
  { id: 'hair', get label() { return translate('Hair'); } },
  { id: 'costume', get label() { return translate('Clothes and costumes'); } },
  { id: 'eyewear', get label() { return translate('Glasses'); } },
  { id: 'beard', get label() { return translate('Beard'); } },
  { id: 'mustache', get label() { return translate('Mustache'); } },
  { id: 'face', get label() { return translate('Face mask'); } },
  { id: 'mouth', get label() { return translate('Mouth'); } },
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
  { id: 'cap', slot: 'headwear', get label() { return translate('Cap'); } },
  { id: 'cap-back', slot: 'headwear', get label() { return translate('Cap worn backwards'); } },
  { id: 'bob', slot: 'headwear', get label() { return translate('Bucket hat'); } },
  { id: 'hood', slot: 'headwear', get label() { return translate('Hood'); } },
  { id: 'beanie', slot: 'headwear', get label() { return translate('Beanie'); } },
  { id: 'fedora', slot: 'headwear', get label() { return translate('Fedora'); } },
  { id: 'cowboy-hat', slot: 'headwear', get label() { return translate('Cowboy hat'); } },
  { id: 'top-hat', slot: 'headwear', get label() { return translate('Top hat'); } },
  { id: 'beret', slot: 'headwear', get label() { return translate('Beret'); } },
  { id: 'flat-cap', slot: 'headwear', get label() { return translate('Flat cap'); } },
  { id: 'straw-hat', slot: 'headwear', get label() { return translate('Straw hat'); } },
  { id: 'wizard-hat', slot: 'headwear', get label() { return translate('Wizard hat'); } },
  { id: 'santa-hat', slot: 'headwear', get label() { return translate('Santa hat'); } },
  { id: 'crown', slot: 'headwear', get label() { return translate('Gold crown'); } },
  { id: 'tiara', slot: 'headwear', get label() { return translate('Tiara'); } },
  { id: 'knight-helmet', slot: 'headwear', get label() { return translate('Knight helmet'); } },
  { id: 'viking-helmet', slot: 'headwear', get label() { return translate('Viking helmet'); } },
  { id: 'chainmail-coif', slot: 'headwear', get label() { return translate('Chainmail coif'); } },
  { id: 'monk-hood', slot: 'headwear', get label() { return translate('Monk hood'); } },
  { id: 'cloak-hood', slot: 'headwear', get label() { return translate('Fur cloak hood'); } },
  { id: 'parka-hood', slot: 'headwear', get label() { return translate('Parka hood'); } },
  { id: 'jester-hat', slot: 'headwear', get label() { return translate('Jester hat'); } },
  { id: 'pirate-hat', slot: 'headwear', get label() { return translate('Pirate hat'); } },
  { id: 'musketeer-hat', slot: 'headwear', get label() { return translate('Musketeer hat'); } },
  { id: 'chef-hat', slot: 'headwear', get label() { return translate('Chef hat'); } },
  { id: 'samurai-helmet', slot: 'headwear', get label() { return translate('Samurai helmet'); } },
  { id: 'banana-hood', slot: 'headwear', get label() { return translate('Banana peel hood'); } },
  { id: 'space-helmet', slot: 'headwear', get label() { return translate('Space helmet'); } },
  { id: 'bald', slot: 'hair', get label() { return translate('Bald'); } },
  { id: 'hair-long', slot: 'hair', get label() { return translate('Long hair'); }, tint: 'hair' },
  { id: 'hair-short', slot: 'hair', get label() { return translate('Short hair'); }, tint: 'hair' },
  { id: 'hair-buzz', slot: 'hair', get label() { return translate('Buzz cut'); }, tint: 'hair' },
  { id: 'hair-afro', slot: 'hair', get label() { return translate('Afro'); }, tint: 'hair' },
  { id: 'hair-curly', slot: 'hair', get label() { return translate('Curly hair'); }, tint: 'hair' },
  { id: 'hair-bun', slot: 'hair', get label() { return translate('Man bun'); }, tint: 'hair' },
  { id: 'hair-ponytail', slot: 'hair', get label() { return translate('Ponytail'); }, tint: 'hair' },
  { id: 'hair-mohawk', slot: 'hair', get label() { return translate('Mohawk'); }, tint: 'hair' },
  { id: 'hair-pompadour', slot: 'hair', get label() { return translate('Pompadour'); }, tint: 'hair' },
  { id: 'hair-mullet', slot: 'hair', get label() { return translate('Mullet'); }, tint: 'hair' },
  { id: 'hair-braids', slot: 'hair', get label() { return translate('Box braids'); }, tint: 'hair' },
  { id: 'hair-dreads', slot: 'hair', get label() { return translate('Dreadlocks'); }, tint: 'hair' },
  { id: 'hair-pixie', slot: 'hair', get label() { return translate('Pixie cut'); }, tint: 'hair' },
  { id: 'hair-wavy', slot: 'hair', get label() { return translate('Long wavy hair'); }, tint: 'hair' },
  { id: 'hair-bob', slot: 'hair', get label() { return translate('Bob cut'); }, tint: 'hair' },
  { id: 'hair-slick', slot: 'hair', get label() { return translate('Slicked back'); }, tint: 'hair' },
  { id: 'costume-knight', slot: 'costume', get label() { return translate('Knight armour'); } },
  { id: 'costume-king', slot: 'costume', get label() { return translate('King robe'); } },
  { id: 'costume-queen', slot: 'costume', get label() { return translate('Queen gown'); } },
  { id: 'costume-monk', slot: 'costume', get label() { return translate('Monk robe'); } },
  { id: 'costume-peasant', slot: 'costume', get label() { return translate('Peasant tunic'); } },
  { id: 'costume-jester', slot: 'costume', get label() { return translate('Jester costume'); } },
  { id: 'costume-pirate', slot: 'costume', get label() { return translate('Pirate coat'); } },
  { id: 'costume-musketeer', slot: 'costume', get label() { return translate('Musketeer tunic'); } },
  { id: 'costume-viking', slot: 'costume', get label() { return translate('Viking furs'); } },
  { id: 'costume-samurai', slot: 'costume', get label() { return translate('Samurai armour'); } },
  { id: 'costume-astronaut', slot: 'costume', get label() { return translate('Astronaut suit'); } },
  { id: 'costume-tuxedo', slot: 'costume', get label() { return translate('Tuxedo'); } },
  { id: 'costume-suit', slot: 'costume', get label() { return translate('Suit and tie'); } },
  { id: 'costume-chef', slot: 'costume', get label() { return translate('Chef jacket'); } },
  { id: 'costume-lab-coat', slot: 'costume', get label() { return translate('Lab coat'); } },
  { id: 'costume-santa', slot: 'costume', get label() { return translate('Santa suit'); } },
  { id: 'costume-elf', slot: 'costume', get label() { return translate('Christmas elf'); } },
  { id: 'costume-firefighter', slot: 'costume', get label() { return translate('Firefighter'); } },
  { id: 'costume-scrubs', slot: 'costume', get label() { return translate("Doctor's scrubs"); } },
  { id: 'costume-toga', slot: 'costume', get label() { return translate('Roman toga'); } },
  { id: 'costume-pharaoh', slot: 'costume', get label() { return translate('Pharaoh'); } },
  { id: 'costume-officer', slot: 'costume', get label() { return translate('Napoleonic officer'); } },
  { id: 'costume-sailor', slot: 'costume', get label() { return translate('Sailor'); } },
  { id: 'costume-vampire', slot: 'costume', get label() { return translate('Vampire'); } },
  { id: 'costume-wizard', slot: 'costume', get label() { return translate('Wizard robe'); } },
  { id: 'costume-victorian', slot: 'costume', get label() { return translate('Victorian gentleman'); } },
  { id: 'costume-flapper', slot: 'costume', get label() { return translate('1920s flapper'); } },
  { id: 'costume-cowboy', slot: 'costume', get label() { return translate('Cowboy'); } },
  { id: 'costume-detective', slot: 'costume', get label() { return translate('Detective'); } },
  { id: 'costume-ninja', slot: 'costume', get label() { return translate('Ninja'); } },
  { id: 'costume-superhero', slot: 'costume', get label() { return translate('Superhero'); } },
  { id: 'costume-princess', slot: 'costume', get label() { return translate('Princess gown'); } },
  { id: 'costume-archer', slot: 'costume', get label() { return translate('Archer'); } },
  { id: 'costume-blacksmith', slot: 'costume', get label() { return translate('Blacksmith'); } },
  { id: 'costume-banana', slot: 'costume', get label() { return translate('Banana suit'); } },
  { id: 'costume-prison-orange', slot: 'costume', get label() { return translate('Orange jumpsuit'); } },
  { id: 'costume-prison-stripes', slot: 'costume', get label() { return translate('Striped prison uniform'); } },
  { id: 'clothes-tee-white', slot: 'costume', get label() { return translate('White t-shirt'); } },
  { id: 'clothes-tee-black', slot: 'costume', get label() { return translate('Black t-shirt'); } },
  { id: 'clothes-breton', slot: 'costume', get label() { return translate('Breton striped top'); } },
  { id: 'clothes-polo-green', slot: 'costume', get label() { return translate('Green polo shirt'); } },
  { id: 'clothes-jersey', slot: 'costume', get label() { return translate('Football jersey'); } },
  { id: 'clothes-shirt-white', slot: 'costume', get label() { return translate('White button-down shirt'); } },
  { id: 'clothes-denim-shirt', slot: 'costume', get label() { return translate('Denim shirt'); } },
  { id: 'clothes-flannel', slot: 'costume', get label() { return translate('Red plaid flannel shirt'); } },
  { id: 'clothes-hawaiian', slot: 'costume', get label() { return translate('Hawaiian shirt'); } },
  { id: 'clothes-silk-blouse', slot: 'costume', get label() { return translate('Silk blouse'); } },
  { id: 'clothes-sweater-navy', slot: 'costume', get label() { return translate('Navy sweater'); } },
  { id: 'clothes-cable-knit', slot: 'costume', get label() { return translate('Cream cable-knit sweater'); } },
  { id: 'clothes-turtleneck', slot: 'costume', get label() { return translate('Black turtleneck'); } },
  { id: 'clothes-cardigan', slot: 'costume', get label() { return translate('Grey cardigan and tee'); } },
  { id: 'clothes-hoodie-grey', slot: 'costume', get label() { return translate('Grey hoodie'); } },
  { id: 'clothes-hoodie-black', slot: 'costume', get label() { return translate('Black zip hoodie'); } },
  { id: 'clothes-denim-jacket', slot: 'costume', get label() { return translate('Denim jacket and white tee'); } },
  { id: 'clothes-biker-jacket', slot: 'costume', get label() { return translate('Black leather biker jacket'); } },
  { id: 'clothes-blazer-navy', slot: 'costume', get label() { return translate('Navy blazer and white shirt'); } },
  { id: 'clothes-varsity', slot: 'costume', get label() { return translate('Varsity jacket'); } },
  { id: 'clothes-trench', slot: 'costume', get label() { return translate('Camel trench coat'); } },
  { id: 'clothes-raincoat', slot: 'costume', get label() { return translate('Yellow raincoat'); } },
  { id: 'clothes-puffer', slot: 'costume', get label() { return translate('Black puffer jacket'); } },
  { id: 'clothes-little-black-dress', slot: 'costume', get label() { return translate('Little black dress'); } },
  { id: 'clothes-summer-dress', slot: 'costume', get label() { return translate('Floral summer dress'); } },
  { id: 'clothes-dungarees', slot: 'costume', get label() { return translate('Denim dungarees'); } },
  { id: 'glasses-black', slot: 'eyewear', get label() { return translate('Black frames'); } },
  { id: 'glasses-round', slot: 'eyewear', get label() { return translate('Round metal frames'); } },
  { id: 'aviators', slot: 'eyewear', get label() { return translate('Aviator sunglasses'); } },
  { id: 'wayfarers', slot: 'eyewear', get label() { return translate('Wayfarer sunglasses'); } },
  { id: 'beard-full', slot: 'beard', get label() { return translate('Full beard'); }, tint: 'beard' },
  { id: 'beard-boxed', slot: 'beard', get label() { return translate('Short boxed beard'); }, tint: 'beard' },
  { id: 'beard-ducktail', slot: 'beard', get label() { return translate('Ducktail beard'); }, tint: 'beard' },
  { id: 'beard-viking', slot: 'beard', get label() { return translate('Viking beard with braids'); }, tint: 'beard' },
  { id: 'beard-circle', slot: 'beard', get label() { return translate('Circle beard'); }, tint: 'beard' },
  { id: 'beard-balbo', slot: 'beard', get label() { return translate('Balbo beard'); }, tint: 'beard' },
  { id: 'beard-vandyke', slot: 'beard', get label() { return translate('Van Dyke'); }, tint: 'beard' },
  { id: 'beard-goatee', slot: 'beard', get label() { return translate('Goatee'); }, tint: 'beard' },
  { id: 'beard-muttonchops', slot: 'beard', get label() { return translate('Mutton chops'); }, tint: 'beard' },
  { id: 'beard-chinstrap', slot: 'beard', get label() { return translate('Chin strap'); }, tint: 'beard' },
  { id: 'beard-soulpatch', slot: 'beard', get label() { return translate('Soul patch'); }, tint: 'beard' },
  { id: 'beard-stubble', slot: 'beard', get label() { return translate('Stubble'); }, tint: 'beard' },
  { id: 'mustache-chevron', slot: 'mustache', get label() { return translate('Chevron mustache'); }, tint: 'beard' },
  { id: 'mustache-handlebar', slot: 'mustache', get label() { return translate('Handlebar mustache'); }, tint: 'beard' },
  { id: 'mustache-walrus', slot: 'mustache', get label() { return translate('Walrus mustache'); }, tint: 'beard' },
  { id: 'mustache-horseshoe', slot: 'mustache', get label() { return translate('Horseshoe mustache'); }, tint: 'beard' },
  { id: 'mustache-imperial', slot: 'mustache', get label() { return translate('Imperial mustache'); }, tint: 'beard' },
  { id: 'mustache-english', slot: 'mustache', get label() { return translate('English mustache'); }, tint: 'beard' },
  { id: 'mustache-dali', slot: 'mustache', get label() { return translate('Dali mustache'); }, tint: 'beard' },
  { id: 'mustache-fumanchu', slot: 'mustache', get label() { return translate('Fu Manchu mustache'); }, tint: 'beard' },
  { id: 'mustache-pencil', slot: 'mustache', get label() { return translate('Pencil mustache'); }, tint: 'beard' },
  { id: 'mask', slot: 'face', get label() { return translate('Surgical mask'); } },
  { id: 'cigarette', slot: 'mouth', get label() { return translate('Cigarette'); } },
  { id: 'joint', slot: 'mouth', get label() { return translate('Joint'); } },
  { id: 'finger-mouth', slot: 'mouth', get label() { return translate('Finger in mouth'); } },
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
  { id: 'look-king', get label() { return translate('Medieval king'); }, filters: ['crown', 'costume-king', 'beard-full'] },
  { id: 'look-queen', get label() { return translate('Medieval queen'); }, filters: ['tiara', 'costume-queen', 'hair-wavy'] },
  { id: 'look-knight', get label() { return translate('Knight'); }, filters: ['knight-helmet', 'costume-knight'] },
  { id: 'look-monk', get label() { return translate('Monk'); }, filters: ['monk-hood', 'costume-monk'] },
  { id: 'look-jester', get label() { return translate('Jester'); }, filters: ['jester-hat', 'costume-jester'] },
  { id: 'look-peasant', get label() { return translate('Peasant'); }, filters: ['straw-hat', 'costume-peasant', 'beard-stubble'] },
  { id: 'look-viking', get label() { return translate('Viking'); }, filters: ['viking-helmet', 'costume-viking', 'beard-viking'] },
  { id: 'look-pirate', get label() { return translate('Pirate captain'); }, filters: ['pirate-hat', 'costume-pirate', 'beard-ducktail'] },
  { id: 'look-musketeer', get label() { return translate('Musketeer'); }, filters: ['musketeer-hat', 'costume-musketeer', 'hair-wavy', 'beard-vandyke'] },
  { id: 'look-samurai', get label() { return translate('Samurai'); }, filters: ['samurai-helmet', 'costume-samurai'] },
  { id: 'look-gentleman', get label() { return translate('Gentleman'); }, filters: ['top-hat', 'costume-tuxedo', 'mustache-handlebar'] },
  { id: 'look-astronaut', get label() { return translate('Astronaut'); }, filters: ['space-helmet', 'costume-astronaut', 'hair-short'] },
  { id: 'look-banana', get label() { return translate('Banana'); }, filters: ['banana-hood', 'costume-banana'] },
  { id: 'look-prisoner', get label() { return translate('Prisoner'); }, filters: ['costume-prison-stripes', 'beard-stubble'] },
];

export const lookThumb = (id: string): string => `./effects/thumbs/${id}.webp`;

export const HAIR_COLORS = [
  { id: 'brown', get label() { return translate('Brown'); }, swatch: '#6a4731', ramp: null },
  { id: 'black', get label() { return translate('Black'); }, swatch: '#1c1917', ramp: ['#080707', '#221e1b', '#5a524b'] },
  { id: 'blond', get label() { return translate('Blond'); }, swatch: '#c9a86e', ramp: ['#4d3823', '#a98a5e', '#eedfbd'] },
  { id: 'ginger', get label() { return translate('Ginger'); }, swatch: '#a4512a', ramp: ['#2c1208', '#7c3d1e', '#c8845a'] },
  { id: 'grey', get label() { return translate('Grey'); }, swatch: '#a3a19d', ramp: ['#3d3c3a', '#8c8a86', '#d8d5cf'] },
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
    if (!context) throw new Error(translate('No 2D canvas'));
    context.drawImage(bitmap, (bitmap.width - cropWidth) / 2, (bitmap.height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    bitmap.close();
  }
}
