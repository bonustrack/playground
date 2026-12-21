import { translate } from '../language';
const CARDS: readonly (readonly [string, string])[] = [
  ['moon-meadow', 'A huge moon resting in a meadow'],
  ['stairs-in-fog', 'Stone stairs ending in the fog'],
  ['desert-puddle', 'A desert puddle reflecting a rainforest'],
  ['giant-dandelion', 'A dandelion as tall as a house'],
  ['mushroom-path', 'Glowing mushrooms lighting a path'],
  ['frozen-waterfall', 'A waterfall frozen inside a hall'],
  ['iceberg-garden', 'A garden on an iceberg'],
  ['tree-doors', 'Little doors in an old oak'],
  ['floating-houses', 'Houses floating above a river'],
  ['red-umbrella', 'A red umbrella on a rainy street'],
  ['rooftop-clouds', 'A rooftop garden above the clouds'],
  ['street-to-sky', 'A lane curling up into the sky'],
  ['snow-carousel', 'A carousel in the snow'],
  ['subway-shore', 'Subway doors opening onto a beach'],
  ['city-lighthouse', 'A lighthouse among towers'],
  ['key-in-ice', 'A key frozen in ice'],
  ['armchair-wheat', 'An armchair in a wheat field'],
  ['hourglass-tide', 'A beach inside an hourglass'],
  ['suitcase-valley', 'A valley inside a suitcase'],
  ['snow-mirror', 'A mirror in the snow showing summer'],
  ['paper-boats', 'Paper boats on a flooded lane'],
  ['glowing-envelope', 'A glowing envelope'],
  ['sky-whale', 'A whale in the sky'],
  ['library-fox', 'A fox in a library'],
  ['lantern-owl', 'An owl on a lantern'],
  ['elephant-mirror', 'An elephant reflected as a mouse'],
  ['jellyfish-lamps', 'Jellyfish glowing like street lamps'],
  ['corridor-horse', 'A white horse in a corridor'],
  ['tortoise-cottage', 'A tortoise carrying a cottage'],
  ['beach-doorway', 'A doorway on an empty beach'],
  ['star-rain', 'Stars falling like rain'],
  ['giant-shadow', 'A child with a giant shadow'],
  ['rooftop-dance', 'Two people dancing on a rooftop'],
  ['wheat-rower', 'Rowing across a sea of wheat'],
  ['yellow-coat', 'A yellow coat in a grey crowd'],
  ['cliff-kite', 'A red kite over a sea cliff'],
  ['cloud-swimmer', 'Swimming in a pool of clouds'],
  ['balloon-anchor', 'A balloon tied to an anchor'],
  ['golden-cup', 'A cup mended with gold'],
  ['storm-jar', 'A storm in a jar'],
  ['cliff-swing', 'A swing on a cliff at sunset'],
  ['two-chairs', 'Two chairs on a frozen lake'],
  ['lit-window', 'A lit window in a snowstorm'],
  ['tightrope', 'A tightrope between two peaks'],
  ['attic-light', 'Light rising from a box in an attic'],
  ['leaf-bridge', 'A bridge made of leaves'],
  ['indoor-snow', 'Snow falling in a living room'],
  ['blossom-tide', 'A tide of blossom on a platform'],
  ['harvest-moon', 'Hay bales under a giant moon'],
  ['four-seasons', 'A tree in four seasons'],
  ['red-mittens', 'Red mittens on a snowy bench'],
  ['hanging-skates', 'Skates hanging from a branch'],
  ['cloud-train', 'A train above the clouds'],
  ['road-into-sea', 'A road running into the sea'],
  ['vanishing-tracks', 'Footprints that suddenly stop'],
  ['sprout-compass', 'A compass with a sprout needle'],
  ['roof-bicycle', 'A bicycle on a roof'],
  ['foggy-pier', 'A pier lost in fog'],
  ['dune-sailboat', 'A sailboat in the dunes'],
  ['sea-door', 'A locked door floating at sea'],
  ['underwater-candle', 'A candle burning underwater'],
  ['glowing-steps', 'Glowing footprints in a ballroom'],
  ['empty-tea', 'Tea for guests who are not there'],
  ['keyhole-feather', 'Light through a keyhole on a feather'],
  ['lonely-shadow', 'A shadow with nobody there'],
  ['moor-phone', 'A phone booth on a foggy moor'],
  ['forest-chess', 'A chess game in a forest'],
  ['lemon-planet', 'A lemon floating like a planet'],
  ['bread-ridge', 'Climbers on a loaf of bread'],
  ['honey-river', 'A river of honey'],
  ['soup-sea', 'A stormy sea in a bowl of soup'],
  ['egg-light', 'Light spilling from an egg'],
  ['beach-cake', 'A birthday cake on a beach'],
  ['pomegranate-lights', 'Pomegranate seeds glowing like lanterns'],
  ['moss-piano', 'A piano covered in moss'],
  ['rain-violin', 'A violin in the rain'],
  ['flower-gramophone', 'A gramophone blooming like a flower'],
  ['lake-drum', 'A drum rippling like water'],
  ['platform-accordion', 'An accordion on a night platform'],
  ['storm-conductor', 'Conducting a storm'],
  ['shell-wave', 'A wave curling out of a shell'],
  ['river-lanterns', 'Lanterns floating down a river'],
  ['barn-sunflower', 'A sunflower in a sunbeam'],
  ['tree-shadow', 'A tree shadow with no tree'],
  ['firefly-jar', 'A jar of fireflies'],
  ['eclipse-dunes', 'An eclipse over the dunes'],
  ['lace-light', 'Lace light and a sleeping cat'],
  ['toy-shadow', 'A toy with a monster shadow'],
  ['palm-cottage', 'A cottage in a stone hand'],
  ['teacup-lake', 'A teacup used as a lake'],
  ['snail-city', 'A city on a snail shell'],
  ['seedling-suit', 'Watering a seedling in a spacesuit'],
  ['match-forest', 'A forest of matchsticks'],
  ['puddle-ocean', 'A toy boat crossing a puddle'],
  ['crowned-ant', 'An ant and a tiny crown'],
  ['book-snowfield', 'Walking across a snowy book'],
];

function primes(count: number): number[] {
  const found: number[] = [];
  for (let candidate = 2; found.length < count; candidate++) {
    if (found.every((prime) => prime * prime > candidate || candidate % prime !== 0)) found.push(candidate);
  }
  return found;
}

export const DECK_SIZE = CARDS.length;
export const CARD_VALUES: readonly string[] = primes(DECK_SIZE).map((prime) => (prime * prime).toString(16));
const CARD_BY_VALUE = new Map(CARD_VALUES.map((value, index) => [value, index]));

export function cardOfValue(value: string): number | null {
  return CARD_BY_VALUE.get(value) ?? null;
}

export function cardAlt(card: number): string {
  return translate(CARDS[card]?.[1] ?? 'Picture card');
}

export function cardUrl(card: number): string {
  return `./piste/${CARDS[card]?.[0] ?? 'back'}.webp`;
}

export const BACK_URL = './piste/back.webp';
export const HERO_URL = './piste/hero.webp';

const decoded = new Map<string, Promise<boolean>>();

export function preload(url: string): Promise<boolean> {
  const known = decoded.get(url);
  if (known) return known;
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  const ready = image.decode().then(
    () => true,
    () => false,
  );
  decoded.set(url, ready);
  return ready;
}

export function isPreloaded(url: string): boolean {
  return decoded.has(url);
}
