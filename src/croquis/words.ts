import { themedWords, type Theme } from './themes';

export type Lang = 'fr' | 'en';
export type Category = 'object' | 'action' | 'place' | 'person';
export type Level = 0 | 1 | 2 | 3;

export const CATEGORIES: readonly Category[] = ['object', 'action', 'place', 'person'];
export const LEVELS: readonly Level[] = [0, 1, 2, 3];

type Lists = Record<Category, readonly [string, string, string]>;

const EN: Lists = {
  object: [
    'apple|ball|banana|bed|book|boot|bottle|bread|cake|candle|car|chair|clock|cloud|cookie|cup|door|egg|flower|fork|glasses|hat|house|key|kite|lamp|leaf|pizza|sock|spoon|star|sun|table|tree|umbrella|carrot|shoe|heart',
    'anchor|backpack|balloon|battery|bicycle|broom|bucket|camera|candy cane|crown|diamond|drum|envelope|feather|guitar|hammer|helmet|ice cream|ladder|magnet|mailbox|microphone|mushroom|necklace|paintbrush|parachute|pineapple|rainbow|rocket|scissors|snowman|sunglasses|telescope|toothbrush|lollipop|headphones|toaster|watermelon',
    'accordion|avocado|binoculars|blender|boomerang|cactus|chandelier|compass|corkscrew|dreamcatcher|fire extinguisher|hourglass|harmonica|hot air balloon|lawn mower|metronome|microscope|padlock|periscope|piggy bank|pinwheel|quill|satellite|saxophone|scarecrow|skateboard|stethoscope|submarine|trampoline|treasure chest|typewriter|wheelbarrow|windmill|xylophone|zipper|snow globe|traffic light|sewing machine',
  ],
  action: [
    'run|jump|swim|sleep|eat|drink|read|write|sing|dance|cry|laugh|smile|walk|fly|cook|clap|kick|throw|push|pull|climb|dig|pray|wave|sneeze|yawn|kiss|hug|sit|fall|paint|wash|shout|knock|think',
    'juggle|skate|ski|surf|bake|brush teeth|comb hair|knit|iron|sweep|whistle|shiver|snore|wink|bow|salute|row|hike|sew|mop|vacuum|tickle|kneel|crawl|dive|hop|stretch|lift weights|take a photo|blow bubbles|play guitar|ride a horse|tie a shoe|build a snowman|water the plants|sneak',
    'meditate|hitchhike|sunbathe|sleepwalk|propose|daydream|bungee jump|skydive|arm wrestle|high five|moonwalk|play hide and seek|walk a tightrope|do a cartwheel|do a handstand|change a tire|set the table|make a wish|pitch a tent|roast marshmallows|blow out candles|carve a pumpkin|play tug of war|paddle a canoe|walk the dog|take a selfie|hail a taxi|mow the lawn|shuffle cards|sharpen a pencil|rock a baby|ring a bell|feed the ducks|shovel snow|wrap a present|fly a kite',
  ],
  place: [
    'beach|park|school|farm|zoo|island|forest|desert|mountain|river|lake|garden|kitchen|bathroom|bedroom|city|village|street|bridge|cave|jungle|ocean|church|hospital|library|bakery|airport|playground|swimming pool|supermarket|restaurant|cinema|museum|castle|tent|prison',
    'harbor|stadium|circus|theater|volcano|waterfall|lighthouse|garage|attic|basement|elevator|gym|post office|fire station|train station|bus stop|campfire|ski slope|treehouse|aquarium|bowling alley|car wash|haunted house|laundromat|greenhouse|farmers market|amusement park|parking lot|space station|subway|vineyard|dentist’s office|living room|classroom|ice rink|barbershop',
    'oasis|igloo|pyramid|observatory|skyscraper|construction site|operating room|recording studio|art gallery|courtroom|control tower|launch pad|oil rig|coral reef|glacier|canyon|swamp|marina|drive-in|escape room|bamboo forest|rice field|catacombs|submarine base|ghost town|toll booth|hot spring|planetarium|log cabin|wind farm|golf course|train tunnel|abandoned mine|mountain hut|night market|rooftop terrace',
  ],
  person: [
    'cat|dog|fish|bird|cow|pig|horse|sheep|duck|rabbit|mouse|lion|tiger|bear|elephant|monkey|snake|frog|owl|bee|spider|snail|baby|king|queen|clown|pirate|robot|ghost|cowboy|doctor|teacher|chef|farmer|police officer|firefighter',
    'astronaut|mermaid|wizard|witch|vampire|ninja|knight|princess|superhero|magician|mummy|alien|zombie|giraffe|penguin|kangaroo|octopus|dolphin|shark|crocodile|turtle|butterfly|ladybug|unicorn|dragon|dinosaur|flamingo|hedgehog|parrot|panda|lifeguard|waiter|painter|dentist|mechanic|pilot',
    'lumberjack|beekeeper|conductor|referee|ventriloquist|scuba diver|tightrope walker|sumo wrestler|Santa Claus|tooth fairy|Easter bunny|Robin Hood|Cinderella|Pinocchio|Frankenstein|Dracula|cyclops|centaur|yeti|jellyfish|chameleon|platypus|porcupine|peacock|seahorse|sloth|koala|hippopotamus|rhinoceros|camel|walrus|bat|scorpion|lobster|ostrich|snowboarder',
  ],
};

const FR: Lists = {
  object: [
    'pomme|ballon|banane|lit|livre|botte|bouteille|pain|gâteau|bougie|voiture|chaise|horloge|nuage|cookie|tasse|porte|œuf|fleur|fourchette|lunettes|chapeau|maison|clé|cerf-volant|lampe|feuille|pizza|chaussette|cuillère|étoile|soleil|table|arbre|parapluie|carotte|chaussure|cœur',
    'ancre|sac à dos|montgolfière|pile|vélo|balai|seau|appareil photo|sucre d’orge|couronne|diamant|tambour|enveloppe|plume|guitare|marteau|casque|glace|échelle|aimant|boîte aux lettres|micro|champignon|collier|pinceau|parachute|ananas|arc-en-ciel|fusée|ciseaux|bonhomme de neige|télescope|brosse à dents|sucette|grille-pain|pastèque|trottinette|cadenas',
    'accordéon|avocat|jumelles|mixeur|boomerang|cactus|lustre|boussole|tire-bouchon|attrape-rêves|extincteur|sablier|harmonica|tondeuse|métronome|microscope|périscope|tirelire|moulin à vent|satellite|saxophone|épouvantail|skateboard|stéthoscope|sous-marin|trampoline|coffre au trésor|machine à écrire|brouette|xylophone|fermeture éclair|boule à neige|feu rouge|machine à coudre|rouleau à pâtisserie|casse-noisette',
  ],
  action: [
    'courir|sauter|nager|dormir|manger|boire|lire|écrire|chanter|danser|pleurer|rire|sourire|marcher|voler|cuisiner|applaudir|frapper|lancer|pousser|tirer|grimper|creuser|pêcher|saluer|éternuer|bâiller|embrasser|câliner|s’asseoir|tomber|peindre|laver|crier|réfléchir|chuchoter',
    'jongler|patiner|skier|surfer|pâtisser|se brosser les dents|se coiffer|tricoter|repasser|balayer|siffler|grelotter|ronfler|cligner de l’œil|ramer|randonner|coudre|passer la serpillière|chatouiller|ramper|plonger|s’étirer|soulever des haltères|prendre une photo|faire des bulles|jouer de la guitare|monter à cheval|lacer ses chaussures|faire un bonhomme de neige|arroser les plantes|se cacher|bronzer|faire la vaisselle|se maquiller|faire du vélo|souffler',
    'méditer|faire du stop|marcher en dormant|demander en mariage|rêvasser|sauter à l’élastique|sauter en parachute|faire un bras de fer|taper dans la main|faire le moonwalk|jouer à cache-cache|marcher sur un fil|faire la roue|faire le poirier|changer une roue|mettre la table|faire un vœu|planter une tente|griller des guimauves|souffler les bougies|creuser une citrouille|tirer à la corde|pagayer|promener le chien|faire un selfie|héler un taxi|tondre la pelouse|battre les cartes|tailler un crayon|bercer un bébé|sonner la cloche|nourrir les canards|déneiger|emballer un cadeau|faire du cerf-volant|traire une vache',
  ],
  place: [
    'plage|parc|école|ferme|zoo|île|forêt|désert|montagne|rivière|lac|jardin|cuisine|salle de bain|chambre|ville|village|rue|pont|grotte|jungle|océan|église|hôpital|bibliothèque|boulangerie|aéroport|aire de jeux|piscine|supermarché|restaurant|cinéma|musée|château|tente|prison',
    'port|stade|cirque|théâtre|volcan|cascade|phare|garage|grenier|cave|ascenseur|salle de sport|bureau de poste|caserne de pompiers|gare|arrêt de bus|feu de camp|piste de ski|cabane dans les arbres|aquarium|bowling|station de lavage|maison hantée|laverie|serre|marché|parc d’attractions|parking|station spatiale|métro|vignoble|salon|salle de classe|patinoire|salon de coiffure|camping',
    'oasis|igloo|pyramide|observatoire|gratte-ciel|chantier|bloc opératoire|studio d’enregistrement|galerie d’art|tribunal|tour de contrôle|pas de tir|plateforme pétrolière|récif de corail|glacier|canyon|marais|marina|escape game|forêt de bambous|rizière|catacombes|ville fantôme|péage|source chaude|planétarium|chalet|parc éolien|terrain de golf|tunnel|mine abandonnée|refuge de montagne|marché de nuit|toit-terrasse|tour Eiffel|Mont-Saint-Michel',
  ],
  person: [
    'chat|chien|poisson|oiseau|vache|cochon|cheval|mouton|canard|lapin|souris|lion|tigre|ours|éléphant|singe|serpent|grenouille|hibou|abeille|araignée|escargot|bébé|roi|reine|clown|pirate|robot|fantôme|cow-boy|médecin|maîtresse|cuisinier|fermier|policier|pompier',
    'astronaute|sirène|magicien|sorcière|vampire|ninja|chevalier|princesse|super-héros|momie|extraterrestre|zombie|girafe|pingouin|kangourou|pieuvre|dauphin|requin|crocodile|tortue|papillon|coccinelle|licorne|dragon|dinosaure|flamant rose|hérisson|perroquet|panda|maître-nageur|serveur|peintre|dentiste|garagiste|pilote|facteur',
    'bûcheron|apiculteur|chef d’orchestre|arbitre|ventriloque|plongeur|funambule|sumo|père Noël|petite souris|Robin des Bois|Cendrillon|Pinocchio|Frankenstein|Dracula|cyclope|centaure|yéti|méduse|caméléon|ornithorynque|porc-épic|paon|hippocampe|paresseux|koala|hippopotame|rhinocéros|chameau|morse|chauve-souris|scorpion|homard|autruche|snowboardeur|Joconde',
  ],
};

const LISTS: Record<Lang, Lists> = { en: EN, fr: FR };
const originals = (lang: Lang): Set<string> => new Set(Object.values(LISTS[lang]).flat().join('|').split('|'));
const existing = { en: originals('en'), fr: originals('fr') };
const cache = new Map<string, readonly string[]>();

export function wordsFor(lang: Lang, category: Category, level: Level, theme: Theme = 'Classic'): readonly string[] {
  const key = `${theme}:${lang}:${category}:${level}`;
  const known = cache.get(key);
  if (known) return known;
  const base = theme === 'Classic' && level !== 3 ? LISTS[lang][category][level].split('|') : [];
  const additions = themedWords(theme, lang, category, level).filter((word) => theme !== 'Classic' || !existing[lang].has(word));
  const words = [...new Set([...base, ...additions])];
  cache.set(key, words);
  return words;
}

export function allWords(lang: Lang): readonly string[] {
  return CATEGORIES.flatMap((category) => LEVELS.flatMap((level) => wordsFor(lang, category, level)));
}
