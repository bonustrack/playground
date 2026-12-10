import { CATEGORIES, normalizeWord, type Category, type Lang, type Level } from './rules';

interface Group {
  easy: string;
  tricky: string;
}

const WORDS: Record<Lang, Record<Category, Group>> = {
  en: {
    food: {
      easy: 'Coffee/Tea, Pizza/Burger, Apple/Pear, Pancake/Waffle, Chocolate/Caramel, Sushi/Ramen, Ketchup/Mustard, Orange/Lemon, Strawberry/Raspberry, Carrot/Potato, Cheese/Butter, Soup/Salad, Popcorn/Chips, Honey/Jam, Rice/Pasta, Hot dog/Sandwich, Cake/Pie, Banana/Mango, Taco/Burrito, Salt/Pepper, Cookie/Brownie, Lemonade/Milkshake, Watermelon/Pineapple',
      tricky:
        'Muffin/Cupcake, Cappuccino/Latte, Peach/Apricot, Mandarin/Clementine, Croissant/Brioche, Juice/Smoothie, Cucumber/Zucchini, Donut/Bagel, Ice cream/Sorbet, Noodles/Spaghetti',
    },
    animals: {
      easy: 'Cat/Dog, Shark/Dolphin, Eagle/Owl, Rabbit/Hamster, Snake/Lizard, Cow/Sheep, Monkey/Gorilla, Elephant/Rhino, Giraffe/Zebra, Bear/Panda, Spider/Ant, Parrot/Toucan, Turtle/Snail, Camel/Llama, Kangaroo/Koala, Chicken/Turkey, Jellyfish/Starfish, Deer/Moose, Penguin/Polar bear, Fox/Raccoon',
      tricky:
        'Dog/Wolf, Lion/Tiger, Horse/Donkey, Bee/Wasp, Frog/Toad, Crocodile/Alligator, Mouse/Rat, Butterfly/Moth, Duck/Goose, Octopus/Squid, Squirrel/Chipmunk, Hedgehog/Porcupine, Leopard/Cheetah, Seal/Sea lion',
    },
    places: {
      easy: 'Beach/Pool, School/University, Hospital/Pharmacy, Airport/Train station, Restaurant/Cafe, Desert/Jungle, Supermarket/Market, Zoo/Aquarium, Hotel/Campsite, Stadium/Gym, Lighthouse/Windmill, Office/Factory, Bank/Post office, Attic/Basement, Igloo/Tent, Bakery/Butcher shop, Playground/Amusement park, Kitchen/Bathroom',
      tricky:
        'Museum/Gallery, Cinema/Theater, Castle/Palace, Farm/Ranch, Library/Bookstore, Village/Town, Hut/Cabin, Bakery/Pastry shop, Hotel/Inn',
    },
    objects: {
      easy: 'Fork/Spoon, Scissors/Knife, Umbrella/Raincoat, Phone/Tablet, Lamp/Candle, Key/Lock, Pillow/Blanket, Mirror/Window, Bed/Hammock, Backpack/Suitcase, Camera/Binoculars, Hammer/Screwdriver, Toothbrush/Comb, Book/Magazine, Balloon/Kite, Television/Radio, Shower/Bathtub, Map/Compass, Broom/Vacuum cleaner, Ladder/Stairs, Dice/Playing cards, Bottle/Can',
      tricky:
        'Pen/Pencil, Clock/Watch, Chair/Stool, Sofa/Armchair, Wallet/Purse, Fridge/Freezer, Cup/Mug, Laptop/Computer, Flashlight/Lantern',
    },
    jobs: {
      easy: 'Pilot/Astronaut, Firefighter/Police officer, Farmer/Gardener, Singer/Dancer, Painter/Sculptor, Plumber/Electrician, Lawyer/Judge, Journalist/Writer, Mechanic/Engineer, Vet/Zookeeper, Builder/Architect, Scientist/Inventor, Clown/Juggler, Waiter/Cashier, Actor/Magician, Sailor/Fisherman',
      tricky:
        'Doctor/Nurse, Teacher/Professor, Chef/Baker, Hairdresser/Barber, Mail carrier/Delivery driver, Detective/Spy, Dentist/Surgeon, Photographer/Filmmaker, Babysitter/Nanny',
    },
    sports: {
      easy: 'Football/Rugby, Basketball/Volleyball, Swimming/Diving, Cycling/Running, Surfing/Skateboarding, Bowling/Billiards, Hockey/Curling, Archery/Darts, Climbing/Hiking, Sailing/Rowing, Hide and seek/Tag, Gymnastics/Ballet, Fishing/Kayaking, Trampoline/Bouncy castle, Jigsaw puzzle/Crossword',
      tricky:
        'Tennis/Badminton, Ski/Snowboard, Boxing/Wrestling, Golf/Mini golf, Chess/Checkers, Karate/Judo, Baseball/Cricket, Yoga/Pilates, Ice skating/Rollerblading, Windsurfing/Kitesurfing, Ping pong/Squash',
    },
    culture: {
      easy: 'Guitar/Violin, Drum/Tambourine, Movie/Series, Pirate/Viking, Vampire/Werewolf, Dragon/Dinosaur, Robot/Alien, Ghost/Zombie, Mermaid/Fairy, Christmas/New Year, Birthday/Wedding, Halloween/Carnival, Painting/Photograph, Poem/Song, Karaoke/Concert, Video game/Board game, Superhero/Knight, Circus/Magic show',
      tricky:
        'Piano/Organ, Trumpet/Saxophone, Comic/Cartoon, Opera/Musical, Wizard/Witch, Princess/Queen, Fairy tale/Legend, Emoji/Sticker, Flute/Clarinet, Podcast/Radio show',
    },
    nature: {
      easy: 'Sun/Moon, Rain/Snow, River/Waterfall, Star/Planet, Leaf/Flower, Cactus/Palm tree, Sand/Mud, Cave/Tunnel, Shell/Pearl, Island/Volcano, Winter/Autumn, Ocean/Lake, Sunflower/Daisy, Rainbow/Northern lights',
      tricky:
        'Rose/Tulip, Cloud/Fog, Thunder/Lightning, Forest/Jungle, Mountain/Hill, Lake/Pond, Comet/Meteor, Pine/Oak, Rock/Pebble, Sunset/Sunrise, Wind/Storm, Spring/Summer',
    },
    transport: {
      easy: 'Car/Bus, Plane/Helicopter, Boat/Submarine, Taxi/Limousine, Skateboard/Roller skates, Hot air balloon/Parachute, Subway/Cable car, Tractor/Bulldozer, Ambulance/Fire truck, Sled/Snowmobile, Rocket/Satellite, Gondola/Pedal boat',
      tricky:
        'Bike/Scooter, Train/Tram, Motorcycle/Moped, Truck/Van, Ship/Ferry, Canoe/Kayak, Cruise ship/Yacht, Elevator/Escalator, Jet ski/Speedboat, Bus/Coach',
    },
    clothes: {
      easy: 'Jeans/Shorts, Scarf/Tie, Boots/Sneakers, Pajamas/Bathrobe, Socks/Slippers, Necklace/Bracelet, Ring/Earring, Belt/Suspenders, Swimsuit/Wetsuit, Mustache/Beard, Wig/Hat, Apron/Overalls, Helmet/Hood',
      tricky:
        'Shirt/T-shirt, Hat/Cap, Gloves/Mittens, Sandals/Flip-flops, Dress/Skirt, Jacket/Coat, Sweater/Hoodie, Glasses/Sunglasses, Crown/Tiara, Beanie/Beret',
    },
  },
  fr: {
    food: {
      easy: 'Café/Thé, Pizza/Hamburger, Pomme/Poire, Crêpe/Gaufre, Chocolat/Caramel, Sushi/Ramen, Ketchup/Moutarde, Orange/Citron, Fraise/Framboise, Carotte/Pomme de terre, Fromage/Beurre, Soupe/Salade, Pop-corn/Chips, Miel/Confiture, Riz/Pâtes, Croque-monsieur/Sandwich, Gâteau/Tarte, Banane/Mangue, Tacos/Burrito, Sel/Poivre, Cookie/Brownie, Limonade/Milk-shake, Pastèque/Ananas, Steak/Saucisse',
      tricky:
        'Croissant/Pain au chocolat, Muffin/Cupcake, Cappuccino/Café au lait, Pêche/Abricot, Mandarine/Clémentine, Jus/Smoothie, Concombre/Courgette, Donut/Beignet, Glace/Sorbet, Raclette/Fondue, Macaron/Meringue, Baguette/Pain de mie, Éclair/Religieuse',
    },
    animals: {
      easy: 'Chat/Chien, Requin/Dauphin, Aigle/Hibou, Lapin/Hamster, Serpent/Lézard, Vache/Mouton, Singe/Gorille, Éléphant/Rhinocéros, Girafe/Zèbre, Ours/Panda, Araignée/Fourmi, Perroquet/Toucan, Tortue/Escargot, Chameau/Lama, Kangourou/Koala, Poule/Dinde, Méduse/Étoile de mer, Cerf/Élan, Pingouin/Ours polaire, Renard/Raton laveur',
      tricky:
        'Chien/Loup, Lion/Tigre, Cheval/Âne, Abeille/Guêpe, Grenouille/Crapaud, Crocodile/Alligator, Souris/Rat, Canard/Oie, Pieuvre/Calamar, Écureuil/Marmotte, Hérisson/Porc-épic, Léopard/Guépard, Phoque/Otarie, Corbeau/Pie',
    },
    places: {
      easy: 'Plage/Piscine, École/Université, Hôpital/Pharmacie, Aéroport/Gare, Restaurant/Café, Désert/Jungle, Supermarché/Marché, Zoo/Aquarium, Hôtel/Camping, Stade/Salle de sport, Phare/Moulin, Bureau/Usine, Banque/Poste, Grenier/Cave, Igloo/Tente, Boulangerie/Boucherie, Parc d’attractions/Aire de jeux, Cuisine/Salle de bain',
      tricky:
        'Musée/Galerie, Cinéma/Théâtre, Château/Palais, Ferme/Ranch, Bibliothèque/Librairie, Village/Ville, Cabane/Chalet, Boulangerie/Pâtisserie, Hôtel/Auberge',
    },
    objects: {
      easy: 'Fourchette/Cuillère, Ciseaux/Couteau, Parapluie/Imperméable, Téléphone/Tablette, Lampe/Bougie, Clé/Cadenas, Oreiller/Couverture, Miroir/Fenêtre, Lit/Hamac, Sac à dos/Valise, Appareil photo/Jumelles, Marteau/Tournevis, Brosse à dents/Peigne, Livre/Magazine, Ballon/Cerf-volant, Télévision/Radio, Douche/Baignoire, Carte/Boussole, Balai/Aspirateur, Échelle/Escalier, Dés/Cartes à jouer, Bouteille/Canette',
      tricky:
        'Stylo/Crayon, Horloge/Montre, Chaise/Tabouret, Canapé/Fauteuil, Portefeuille/Porte-monnaie, Frigo/Congélateur, Tasse/Bol, Gomme/Taille-crayon, Lampe de poche/Lanterne',
    },
    jobs: {
      easy: 'Pilote/Astronaute, Pompier/Policier, Agriculteur/Jardinier, Chanteur/Danseur, Peintre/Sculpteur, Plombier/Électricien, Avocat/Juge, Journaliste/Écrivain, Mécanicien/Ingénieur, Vétérinaire/Soigneur, Maçon/Architecte, Scientifique/Inventeur, Clown/Jongleur, Serveur/Caissier, Acteur/Magicien, Marin/Pêcheur',
      tricky:
        'Médecin/Infirmier, Professeur/Instituteur, Cuisinier/Pâtissier, Coiffeur/Barbier, Facteur/Livreur, Détective/Espion, Dentiste/Chirurgien, Photographe/Cinéaste, Baby-sitter/Nounou',
    },
    sports: {
      easy: 'Football/Rugby, Basket/Volley, Natation/Plongée, Vélo/Course à pied, Surf/Skateboard, Bowling/Billard, Hockey/Curling, Tir à l’arc/Fléchettes, Escalade/Randonnée, Voile/Aviron, Cache-cache/Chat perché, Gymnastique/Danse classique, Pêche/Kayak, Trampoline/Château gonflable, Pétanque/Mölkky, Puzzle/Mots croisés',
      tricky:
        'Tennis/Badminton, Ski/Snowboard, Boxe/Lutte, Golf/Minigolf, Échecs/Dames, Karaté/Judo, Baseball/Cricket, Yoga/Pilates, Patin à glace/Roller, Planche à voile/Kitesurf, Ping-pong/Squash',
    },
    culture: {
      easy: 'Guitare/Violon, Batterie/Tambourin, Film/Série, Pirate/Viking, Vampire/Loup-garou, Dragon/Dinosaure, Robot/Extraterrestre, Fantôme/Zombie, Sirène/Fée, Noël/Nouvel An, Anniversaire/Mariage, Halloween/Carnaval, Peinture/Photo, Poème/Chanson, Karaoké/Concert, Jeu vidéo/Jeu de société, Super-héros/Chevalier, Cirque/Spectacle de magie',
      tricky:
        'Piano/Orgue, Trompette/Saxophone, Bande dessinée/Dessin animé, Opéra/Comédie musicale, Magicien/Sorcier, Princesse/Reine, Conte/Légende, Emoji/Autocollant, Flûte/Clarinette, Podcast/Émission de radio',
    },
    nature: {
      easy: 'Soleil/Lune, Pluie/Neige, Rivière/Cascade, Étoile/Planète, Feuille/Fleur, Cactus/Palmier, Sable/Boue, Grotte/Tunnel, Coquillage/Perle, Île/Volcan, Hiver/Automne, Océan/Lac, Tournesol/Marguerite, Arc-en-ciel/Aurore boréale',
      tricky:
        'Rose/Tulipe, Nuage/Brouillard, Tonnerre/Éclair, Forêt/Jungle, Montagne/Colline, Lac/Étang, Comète/Météorite, Sapin/Chêne, Rocher/Caillou, Coucher de soleil/Lever de soleil, Vent/Tempête, Printemps/Été',
    },
    transport: {
      easy: 'Voiture/Bus, Avion/Hélicoptère, Bateau/Sous-marin, Taxi/Limousine, Skateboard/Rollers, Montgolfière/Parachute, Métro/Téléphérique, Tracteur/Bulldozer, Ambulance/Camion de pompiers, Luge/Motoneige, Fusée/Satellite, Gondole/Pédalo',
      tricky:
        'Vélo/Trottinette, Train/Tramway, Moto/Scooter, Camion/Camionnette, Paquebot/Ferry, Canoë/Kayak, Bateau de croisière/Yacht, Ascenseur/Escalator, Jet-ski/Hors-bord, Bus/Car',
    },
    clothes: {
      easy: 'Jean/Short, Écharpe/Cravate, Bottes/Baskets, Pyjama/Peignoir, Chaussettes/Chaussons, Collier/Bracelet, Bague/Boucle d’oreille, Ceinture/Bretelles, Maillot de bain/Combinaison de plongée, Moustache/Barbe, Perruque/Chapeau, Tablier/Salopette, Casque/Capuche',
      tricky:
        'Chemise/T-shirt, Chapeau/Casquette, Gants/Moufles, Sandales/Tongs, Robe/Jupe, Veste/Manteau, Pull/Sweat à capuche, Lunettes/Lunettes de soleil, Couronne/Diadème, Béret/Bonnet',
    },
  },
};

interface WordPair {
  first: string;
  second: string;
  key: string;
}

function pairsOf(list: string): WordPair[] {
  return list.split(', ').flatMap((entry) => {
    const [first, second] = entry.split('/');
    if (!first || !second) return [];
    return [{ first, second, key: [normalizeWord(first), normalizeWord(second)].sort().join('|') }];
  });
}

function wordPool(lang: Lang, categories: readonly Category[], level: Level): WordPair[] {
  const chosen = categories.length > 0 ? categories : CATEGORIES;
  return chosen.flatMap((category) => {
    const group = WORDS[lang][category];
    return [...(level === 'tricky' ? [] : pairsOf(group.easy)), ...(level === 'easy' ? [] : pairsOf(group.tricky))];
  });
}

export function drawPair(
  lang: Lang,
  categories: readonly Category[],
  level: Level,
  used: readonly string[],
  random: () => number,
): { civ: string; uc: string; key: string } {
  const pool = wordPool(lang, categories, level);
  const fresh = pool.filter((pair) => !used.includes(pair.key));
  const candidates = fresh.length > 0 ? fresh : pool.length > 0 ? pool : wordPool(lang, [], 'all');
  const pick = candidates[Math.floor(random() * candidates.length)] ?? { first: 'Coffee', second: 'Tea', key: 'coffee|tea' };
  const swap = random() < 0.5;
  return { civ: swap ? pick.second : pick.first, uc: swap ? pick.first : pick.second, key: pick.key };
}
