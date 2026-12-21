import type { Category, Lang, Level } from './words';

export const themes = ['Classic', 'Marseille', 'Sports', 'Space'] as const;
export type Theme = (typeof themes)[number];
export function readTheme(value: unknown): Theme {
  return themes.find((theme) => theme === value) ?? 'Classic';
}

type Pack = Record<Category, readonly [string, string, string, string]>;
const packs: Record<Exclude<Theme, 'Classic'>, Pack> = {
  Marseille: {
    object: [
      'bateau|soleil|savon|ballon de foot|olive|parasol/boat|sun|soap|soccer ball|olive|beach umbrella',
      'sardine|boule de pétanque|filet de pêche|voilier|maillot de foot|bouée/sardine|pétanque ball|fishing net|sailboat|soccer jersey|buoy',
      'bouillabaisse|pastis|navette marseillaise|cochonnet|pointu|aïoli/bouillabaisse|pastis|orange blossom biscuit|pétanque jack|fishing skiff|aioli',
      'savon de Marseille|santon de Provence|tapenade|panisse|oursin|pissaladière/Marseille soap|Provençal figurine|tapenade|chickpea fritter|sea urchin|onion and anchovy tart',
    ],
    action: [
      'nager|pêcher|bronzer|plonger|ramer|courir/swim|go fishing|sunbathe|dive|row|run',
      'jouer à la pétanque|marquer un but|hisser la voile|faire du kayak|vendre du poisson|prendre le ferry/play pétanque|score a goal|raise the sail|go kayaking|sell fish|take the ferry',
      'tirer un penalty|jeter l’ancre|escalader une falaise|lancer un filet|ouvrir une huître|cueillir des olives/take a penalty kick|drop anchor|climb a cliff|cast a net|shuck an oyster|pick olives',
      'tirer au fer|faire un carreau|affronter le mistral|amarrer un bateau|déployer un tifo|vider une sardine/hit a boule directly|replace an opponent’s boule|brave the mistral|moor a boat|unfurl a stadium banner|gut a sardine',
    ],
    place: [
      'port|plage|stade|mer|île|marché/port|beach|stadium|sea|island|market',
      'Vieux-Port|Vélodrome|calanque|poissonnerie|phare|Méditerranée/Old Port|Vélodrome|rocky inlet|fish market|lighthouse|Mediterranean Sea',
      'La Canebière|Le Panier|château d’If|La Corniche|Notre-Dame de la Garde|MuCEM/La Canebière|Le Panier|Château d’If|La Corniche|Notre-Dame de la Garde|MuCEM',
      'vallon des Auffes|palais Longchamp|îles du Frioul|fort Saint-Jean|plage des Catalans|calanque de Sormiou/Vallon des Auffes|Palais Longchamp|Frioul Islands|Fort Saint-Jean|Plage des Catalans|Calanque de Sormiou',
    ],
    person: [
      'marin|poisson|mouette|footballeur|nageur|crabe/sailor|fish|seagull|soccer player|swimmer|crab',
      'pêcheur|gardien de but|supporter|capitaine|poulpe|plongeur/fisherman|goalkeeper|fan|captain|octopus|diver',
      'Zinédine Zidane|Marcel Pagnol|poissonnier|docker|goéland|joueur de pétanque/Zinédine Zidane|Marcel Pagnol|fishmonger|dockworker|herring gull|pétanque player',
      'Edmond Dantès|Fernandel|Jul|Soprano|Basile Boli|la Bonne Mère/Edmond Dantès|Fernandel|Jul|Soprano|Basile Boli|La Bonne Mère',
    ],
  },
  Sports: {
    object: [
      'ballon|paire de skis|raquette|vélo|médaille|filet/ball|pair of skis|racket|bicycle|medal|net',
      'sifflet|gant de boxe|trophée|patin à glace|haltère|maillot/whistle|boxing glove|trophy|ice skate|dumbbell|jersey',
      'chronomètre|volant de badminton|plongeoir|crosse de hockey|témoin de relais|javelot/stopwatch|shuttlecock|diving board|hockey stick|relay baton|javelin',
      'protège-tibia|perche de saut|flamme olympique|pistolet de départ|poutre d’équilibre|starting-block/shin guard|vaulting pole|Olympic flame|starting pistol|balance beam|starting block',
    ],
    action: [
      'sauter|courir|nager|lancer|skier|boxer/jump|run|swim|throw|ski|box',
      'dribbler|sprinter|patiner|surfer|escalader|viser/dribble|sprint|skate|surf|climb|aim',
      'faire une passe|tirer un corner|sauter à la corde|franchir une haie|servir au tennis|faire un salto/pass the ball|take a corner kick|jump rope|clear a hurdle|serve in tennis|do a flip',
      'battre un record|passer le relais|faire un retourné acrobatique|déclarer forfait|faire un faux départ|remporter le marathon/break a record|pass the baton|do a bicycle kick|forfeit a match|make a false start|win the marathon',
    ],
    place: [
      'piscine|stade|plage|parc|montagne|lac/pool|stadium|beach|park|mountain|lake',
      'patinoire|ring de boxe|gymnase|court de tennis|piste de ski|vestiaire/ice rink|boxing ring|gym|tennis court|ski slope|locker room',
      'vélodrome|hippodrome|dojo|podium|terrain de golf|mur d’escalade/velodrome|racetrack|dojo|podium|golf course|climbing wall',
      'village olympique|surface de réparation|couloir de nage|banc de touche|tribune présidentielle|ligne de mêlée/Olympic village|penalty area|swimming lane|substitutes’ bench|VIP stand|line of scrimmage',
    ],
    person: [
      'boxeur|nageur|coureur|cycliste|skieur|danseur/boxer|swimmer|runner|cyclist|skier|dancer',
      'arbitre|gardien de but|gymnaste|surfeur|cavalier|entraîneur/referee|goalkeeper|gymnast|surfer|horse rider|coach',
      'haltérophile|escrimeur|marathonien|judoka|lutteur|archer/weightlifter|fencer|marathon runner|judo fighter|wrestler|archer',
      'perchiste|décathlonien|juge de ligne|porteur de la flamme|ramasseur de balles|champion du monde/pole vaulter|decathlete|line judge|torchbearer|ball kid|world champion',
    ],
  },
  Space: {
    object: [
      'fusée|étoile|lune|soleil|planète|casque/rocket|star|moon|sun|planet|helmet',
      'satellite|télescope|comète|soucoupe volante|météorite|étoile filante/satellite|telescope|comet|flying saucer|meteorite|shooting star',
      'sonde spatiale|panneau solaire|scaphandre spatial|module lunaire|astéroïde|navette spatiale/space probe|solar panel|spacesuit|lunar module|asteroid|space shuttle',
      'pulsar|naine blanche|géante rouge|voile solaire|débris spatial|supernova/pulsar|white dwarf|red giant|solar sail|space debris|supernova',
    ],
    action: [
      'voler|flotter|tourner|briller|tomber|exploser/fly|float|spin|shine|fall|explode',
      'décoller|atterrir|observer les étoiles|piloter|compter à rebours|planter un drapeau/blast off|land|watch the stars|pilot a ship|count down|plant a flag',
      'marcher sur la Lune|lancer un satellite|traverser la galaxie|réparer une antenne|explorer Mars|envoyer un signal/walk on the moon|launch a satellite|cross the galaxy|repair an antenna|explore Mars|send a signal',
      'entrer en orbite|arrimer deux capsules|coloniser une planète|dévier un astéroïde|voyager dans le temps|traverser un trou de ver/enter orbit|dock two capsules|colonize a planet|deflect an asteroid|travel through time|cross a wormhole',
    ],
    place: [
      'Terre|Mars|ciel|espace|cratère|désert/Earth|Mars|sky|space|crater|desert',
      'Saturne|Jupiter|galaxie|station spatiale|observatoire|base lunaire/Saturn|Jupiter|galaxy|space station|observatory|moon base',
      'Voie lactée|système solaire|trou noir|planétarium|pas de tir|Grande Ourse/Milky Way|solar system|black hole|planetarium|launch pad|Ursa Major',
      'ceinture d’astéroïdes|face cachée de la Lune|nébuleuse d’Orion|centre de contrôle|mer de la Tranquillité|galaxie d’Andromède/asteroid belt|far side of the moon|Orion Nebula|mission control|Sea of Tranquility|Andromeda Galaxy',
    ],
    person: [
      'astronaute|extraterrestre|robot|pilote|monstre|chien/astronaut|alien|robot|pilot|monster|dog',
      'Martien|scientifique|capitaine|astronome|singe de l’espace|chasseur de primes/Martian|scientist|captain|astronomer|space monkey|bounty hunter',
      'Neil Armstrong|Thomas Pesquet|Laïka|cosmonaute|pirate de l’espace|envahisseur/Neil Armstrong|Thomas Pesquet|Laika|cosmonaut|space pirate|invader',
      'Youri Gagarine|Valentina Terechkova|Galilée|Copernic|astrophysicien|touriste spatial/Yuri Gagarin|Valentina Tereshkova|Galileo|Copernicus|astrophysicist|space tourist',
    ],
  },
};

export function themedWords(theme: Theme, lang: Lang, category: Category, level: Level): string[] {
  const selected = theme === 'Classic' ? Object.values(packs) : [packs[theme]];
  return selected.flatMap((pack) => pack[category][level].split('/')[lang === 'fr' ? 0 : 1]!.split('|'));
}
