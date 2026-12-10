import type { District, FacadeStyle } from '../world/layout';

export type InteriorKind = 'guns' | 'market' | 'club' | 'lobby' | 'garage' | 'bank' | 'barber';
export type MenuKind = 'guns' | 'market' | 'bar' | 'atm' | 'barber';

export interface KindSpec {
  kind: InteriorKind;
  name: string;
  sign: string;
  tagline: string;
  color: string;
  glow: string;
  width: [number, number];
  depth: [number, number];
  height: number;
  count: number;
  districts: readonly District[];
  styles: readonly FacadeStyle[];
}

export const KINDS: readonly KindSpec[] = [
  {
    kind: 'club',
    name: 'Club Flamingo',
    sign: 'FLAMINGO',
    tagline: 'Club',
    color: '#ff3d9a',
    glow: '#ff5fb0',
    width: [14, 18],
    depth: [12, 16],
    height: 6,
    count: 1,
    districts: ['beach', 'midtown'],
    styles: ['deco', 'brick'],
  },
  {
    kind: 'bank',
    name: 'Pacific Bank',
    sign: 'PACIFIC BANK',
    tagline: 'Since 1931',
    color: '#2fb5ff',
    glow: '#ffd9a0',
    width: [13, 16],
    depth: [11, 13],
    height: 6.5,
    count: 1,
    districts: ['downtown', 'midtown'],
    styles: ['stone', 'glass'],
  },
  {
    kind: 'garage',
    name: 'Sunset Garage',
    sign: 'GARAGE',
    tagline: 'Cars to go',
    color: '#ffb000',
    glow: '#fff1d6',
    width: [14, 16],
    depth: [11, 13],
    height: 4.6,
    count: 1,
    districts: ['outskirts', 'midtown'],
    styles: ['brick', 'condo'],
  },
  {
    kind: 'lobby',
    name: 'The Palms',
    sign: 'THE PALMS',
    tagline: 'Residences',
    color: '#7c8cff',
    glow: '#ffd7a1',
    width: [10, 12],
    depth: [9, 10],
    height: 5,
    count: 1,
    districts: ['downtown', 'midtown', 'beach'],
    styles: ['glass', 'deco', 'stone'],
  },
  {
    kind: 'market',
    name: '24/7 Market',
    sign: '24/7',
    tagline: 'Market',
    color: '#34c759',
    glow: '#f4fbff',
    width: [11, 14],
    depth: [9, 11],
    height: 3.8,
    count: 2,
    districts: ['midtown', 'outskirts', 'downtown', 'beach'],
    styles: ['brick', 'condo', 'deco', 'stone'],
  },
  {
    kind: 'guns',
    name: 'Sunset Arms',
    sign: 'SUNSET ARMS',
    tagline: 'Guns and ammo',
    color: '#e5484d',
    glow: '#ffe6c4',
    width: [10, 12],
    depth: [8, 10],
    height: 4.2,
    count: 2,
    districts: ['outskirts', 'midtown'],
    styles: ['brick', 'condo', 'stone'],
  },
  {
    kind: 'barber',
    name: 'Sunset Barbers',
    sign: 'BARBERS',
    tagline: 'Cuts and shaves',
    color: '#d7263d',
    glow: '#ffe2bd',
    width: [8, 10],
    depth: [8, 10],
    height: 3.6,
    count: 1,
    districts: ['midtown', 'beach', 'downtown'],
    styles: ['brick', 'deco', 'condo'],
  },
];

export const THUMBS = [
  'pistol',
  'smg',
  'shotgun',
  'rifle',
  'sniper',
  'grenade',
  'launcher',
  'armor',
  'hotdog',
  'burger',
  'soda',
  'coffee',
  'energy',
  'beer',
  'cocktail',
  'water',
  'ammo',
  'medkit',
  'cash',
  'parcel',
  'bat',
] as const;
export type Thumb = (typeof THUMBS)[number];

export interface WeaponDeal {
  weapon: string;
  label: string;
  detail: string;
  price: number;
  ammoPrice: number;
  rounds: number;
  thumb: Thumb;
}

const WEAPON_DEALS: Record<string, Omit<WeaponDeal, 'weapon' | 'label'>> = {
  bat: { detail: 'Hardwood, close range', price: 60, ammoPrice: 0, rounds: 1, thumb: 'bat' },
  smg: { detail: 'Fast and light, 120 rounds', price: 650, ammoPrice: 90, rounds: 120, thumb: 'smg' },
  shotgun: { detail: 'Brutal up close, 24 shells', price: 900, ammoPrice: 70, rounds: 24, thumb: 'shotgun' },
  rifle: { detail: 'Accurate at range, 90 rounds', price: 1200, ammoPrice: 110, rounds: 90, thumb: 'rifle' },
  sniper: { detail: 'Scoped for long shots, 15 rounds', price: 2200, ammoPrice: 150, rounds: 15, thumb: 'sniper' },
  grenade: { detail: 'Pack of 3, throw with G', price: 250, ammoPrice: 250, rounds: 3, thumb: 'grenade' },
  rocket: { detail: 'Rocket launcher, 3 rockets', price: 3500, ammoPrice: 600, rounds: 3, thumb: 'launcher' },
};

const SKIPPED = new Set(['pistol', 'fists']);

function guessThumb(id: string): Thumb {
  if (/snip/.test(id)) return 'sniper';
  if (/grenade|molotov|bomb/.test(id)) return 'grenade';
  if (/rocket|rpg|launch/.test(id)) return 'launcher';
  if (/shot/.test(id)) return 'shotgun';
  if (/smg|uzi|sub/.test(id)) return 'smg';
  if (/rifle|carbine|ak|m4/.test(id)) return 'rifle';
  if (/bat|knife|club|melee/.test(id)) return 'bat';
  return 'ammo';
}

export function weaponDeals(ids: readonly string[], label: (id: string) => string): WeaponDeal[] {
  return ids
    .filter((id) => !SKIPPED.has(id))
    .map((id) => {
      const known = WEAPON_DEALS[id];
      return {
        weapon: id,
        label: label(id),
        ...(known ?? { detail: '60 rounds', price: 900, ammoPrice: 100, rounds: 60, thumb: guessThumb(id) }),
      };
    })
    .sort((a, b) => a.price - b.price);
}

export const ARMOR_PRICE = 250;

export interface FoodItem {
  id: string;
  label: string;
  detail: string;
  price: number;
  heal: number;
  boost?: number;
  thumb: Thumb;
}

export const MARKET_FOOD: readonly FoodItem[] = [
  { id: 'water', label: 'Water', detail: '+10 health', price: 2, heal: 10, thumb: 'water' },
  { id: 'soda', label: 'Soda', detail: '+15 health', price: 3, heal: 15, thumb: 'soda' },
  { id: 'coffee', label: 'Coffee', detail: '+15 health, run faster for 30 s', price: 5, heal: 15, boost: 30, thumb: 'coffee' },
  { id: 'hotdog', label: 'Hot dog', detail: '+35 health', price: 6, heal: 35, thumb: 'hotdog' },
  { id: 'burger', label: 'Cheeseburger', detail: '+50 health', price: 9, heal: 50, thumb: 'burger' },
  { id: 'energy', label: 'Energy drink', detail: '+20 health, run faster for 45 s', price: 7, heal: 20, boost: 45, thumb: 'energy' },
  { id: 'medkit', label: 'First aid kit', detail: 'Full health', price: 45, heal: 100, thumb: 'medkit' },
];

export const BAR_DRINKS: readonly FoodItem[] = [
  { id: 'water', label: 'Sparkling water', detail: '+10 health', price: 3, heal: 10, thumb: 'water' },
  { id: 'beer', label: 'Cold beer', detail: '+15 health', price: 6, heal: 15, thumb: 'beer' },
  { id: 'cocktail', label: 'Flamingo cocktail', detail: '+30 health', price: 14, heal: 30, thumb: 'cocktail' },
  { id: 'energy', label: 'Energy drink', detail: '+20 health, run faster for 45 s', price: 8, heal: 20, boost: 45, thumb: 'energy' },
];

export interface CarDeal {
  model: 'sedan' | 'coupe' | 'suv' | 'van' | 'taxi';
  label: string;
  price: number;
  color: string;
}

export const GARAGE_CARS: readonly CarDeal[] = [
  { model: 'coupe', label: 'Sports car', price: 250, color: '#c8102e' },
  { model: 'sedan', label: 'Sedan', price: 40, color: '#1d3557' },
  { model: 'suv', label: 'SUV', price: 80, color: '#1c1c1f' },
  { model: 'van', label: 'Van', price: 60, color: '#e8e4da' },
];

export const ATM_AMOUNTS = [100, 250, 500] as const;
export const BANK_START = 300;
export const BANK_PER_MINUTE = 40;
export const BANK_CAP = 3000;
export const KO_REWARD = 100;
export const NPC_REWARD = 20;
export const REGISTER_COOLDOWN_MS = 180_000;
export const VAULT_COOLDOWN_MS = 300_000;
export const VAULT_SECONDS = 12;
export const VAULT_REWARD = 1500;
