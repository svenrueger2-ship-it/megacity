// Phase 4 & 5 definitions: themes, flat rides, stalls, zoo buildings, coaster types, track pieces, animal species.

export interface Theme { id: number; name: string; main: number; second: number; accent: number; roof: number }
export const THEMES: Theme[] = [
  { id: 0, name: 'Ohne Thema', main: 0xf8fafc, second: 0x38bdf8, accent: 0xfacc15, roof: 0xef4444 },
  { id: 1, name: 'Western', main: 0xb07a46, second: 0x7c4a26, accent: 0xe9c46a, roof: 0x6b3d1f },
  { id: 2, name: 'Fantasy', main: 0xf0e6ff, second: 0xa855f7, accent: 0xf9a8d4, roof: 0x7c3aed },
  { id: 3, name: 'Science-Fiction', main: 0xd8e3ee, second: 0x0ea5e9, accent: 0x22d3ee, roof: 0x334155 },
  { id: 4, name: 'Mittelalter', main: 0xc8bba4, second: 0x7f6f5b, accent: 0xb91c1c, roof: 0x44403c },
  { id: 5, name: 'Piraten', main: 0x8b5e34, second: 0x1f2937, accent: 0xdc2626, roof: 0x111827 },
  { id: 6, name: 'Dschungel', main: 0x9c7a4c, second: 0x3f7d3a, accent: 0xf59e0b, roof: 0x2f5d2a },
  { id: 7, name: 'Zukunftsstadt', main: 0xffffff, second: 0x6366f1, accent: 0x10b981, roof: 0xe2e8f0 },
];

/** park attraction (flat ride, stall, zoo house …) – stored on the service building definition */
export interface ParkDef {
  kind: 'gate' | 'ride' | 'food' | 'drink' | 'shop' | 'toilet' | 'show' | 'zoohouse' | 'vet' | 'extra';
  venue: 'park' | 'zoo' | 'both';
  /** ratings 0–10 */
  excitement?: number; intensity?: number; nausea?: number;
  /** guests per cycle and cycle length (s of game time at 1×) */
  seats?: number; cycle?: number;
  price: number;
  /** what guests get from it */
  hunger?: number; thirst?: number; animals?: number;
}

export interface CoasterType { id: string; name: string; desc: string; friction: number; inversions: boolean; maxSlope: number; boosters: boolean;
  cars: number; seats: number; railCol: number; spineCol: number; supportCol: number; carCol: number; wood: boolean; pieceCost: number; stationCost: number; unlock: number }
export const COASTER_TYPES: CoasterType[] = [
  { id: 'family', name: 'Familien-Minenbahn', desc: 'Sanfte Achterbahn für alle – keine Loopings, flache Gefälle', friction: 0.024, inversions: false, maxSlope: 2, boosters: false, cars: 5, seats: 4, railCol: 0x8a8f98, spineCol: 0x6b4a2b, supportCol: 0x7a5534, carCol: 0xb45309, wood: false, pieceCost: 450, stationCost: 6000, unlock: 0 },
  { id: 'wood', name: 'Holzachterbahn', desc: 'Klassiker mit Holzgerüst – steile Abfahrten, Airtime, keine Loopings', friction: 0.03, inversions: false, maxSlope: 3, boosters: false, cars: 6, seats: 4, railCol: 0x9ca3af, spineCol: 0x8b6a45, supportCol: 0xb08a5b, carCol: 0xdc2626, wood: true, pieceCost: 700, stationCost: 9000, unlock: 600 },
  { id: 'steel', name: 'Looping-Achterbahn', desc: 'Stahl-Achterbahn mit Loopings, Schrauben und Steilkurven', friction: 0.018, inversions: true, maxSlope: 3, boosters: true, cars: 6, seats: 4, railCol: 0xe5e7eb, spineCol: 0x2563eb, supportCol: 0xf1f5f9, carCol: 0xfacc15, wood: false, pieceCost: 950, stationCost: 12000, unlock: 1500 },
  { id: 'launch', name: 'Katapult-Achterbahn', desc: 'Beschleunigt per Linearmotor auf über 100 km/h – alle Elemente erlaubt', friction: 0.016, inversions: true, maxSlope: 3, boosters: true, cars: 5, seats: 4, railCol: 0xf8fafc, spineCol: 0xdc2626, supportCol: 0x1f2937, carCol: 0x111827, wood: false, pieceCost: 1300, stationCost: 18000, unlock: 5000 },
];
export const COASTER: Record<string, CoasterType> = Object.fromEntries(COASTER_TYPES.map((t) => [t.id, t]));

export type PieceId = 'straight' | 'up' | 'down' | 'left' | 'right' | 'left3' | 'right3' | 'bleft' | 'bright' | 'loop' | 'cork' | 'booster' | 'brake' | 'station';
export interface PieceDef { id: PieceId; name: string; costMul: number; desc: string }
export const PIECES: PieceDef[] = [
  { id: 'straight', name: 'Gerade', costMul: 1, desc: 'Ein Feld geradeaus (behält die Neigung)' },
  { id: 'up', name: 'Steiler', costMul: 1.1, desc: 'Neigung eine Stufe nach oben' },
  { id: 'down', name: 'Flacher', costMul: 1.1, desc: 'Neigung eine Stufe nach unten' },
  { id: 'left', name: 'Kurve links', costMul: 2, desc: 'Enge Kurve (2×2 Felder)' },
  { id: 'right', name: 'Kurve rechts', costMul: 2, desc: 'Enge Kurve (2×2 Felder)' },
  { id: 'left3', name: 'Weite Kurve links', costMul: 3, desc: 'Weite Kurve (3×3 Felder)' },
  { id: 'right3', name: 'Weite Kurve rechts', costMul: 3, desc: 'Weite Kurve (3×3 Felder)' },
  { id: 'bleft', name: 'Steilkurve links', costMul: 3.4, desc: 'Weite Kurve mit 60° Neigung – weniger Seitenkräfte' },
  { id: 'bright', name: 'Steilkurve rechts', costMul: 3.4, desc: 'Weite Kurve mit 60° Neigung – weniger Seitenkräfte' },
  { id: 'loop', name: 'Looping', costMul: 6, desc: 'Senkrechter Looping (2 Felder) – braucht Tempo' },
  { id: 'cork', name: 'Schraube', costMul: 5, desc: '360°-Rolle um die Fahrtrichtung (3 Felder)' },
  { id: 'booster', name: 'Beschleuniger', costMul: 3, desc: 'Linearmotor: beschleunigt auf das eingestellte Tempo' },
  { id: 'brake', name: 'Bremse', costMul: 1.6, desc: 'Bremst auf 30 km/h ab' },
  { id: 'station', name: 'Station', costMul: 0, desc: '' },
];
export const PIECE: Record<string, PieceDef> = Object.fromEntries(PIECES.map((p) => [p.id, p]));

// ------------------------------------------------------------------ zoo
export type Biome = 'savanne' | 'wald' | 'grasland' | 'arktis' | 'dschungel' | 'wueste';
export const BIOMES: { id: Biome; name: string; ground: number; ground2: number }[] = [
  { id: 'grasland', name: 'Grasland', ground: 0x7fb24a, ground2: 0x9cc45c },
  { id: 'savanne', name: 'Savanne', ground: 0xc9a55a, ground2: 0xdcbf72 },
  { id: 'wald', name: 'Wald', ground: 0x4f7a37, ground2: 0x6b5236 },
  { id: 'dschungel', name: 'Dschungel', ground: 0x2f6b2c, ground2: 0x4c8a35 },
  { id: 'wueste', name: 'Wüste', ground: 0xe2c27d, ground2: 0xcfa968 },
  { id: 'arktis', name: 'Arktis', ground: 0xeef4f8, ground2: 0xc8dbe8 },
];
export const BIOME: Record<string, typeof BIOMES[number]> = Object.fromEntries(BIOMES.map((b) => [b.id, b]));

export type Food = 'fleisch' | 'pflanzen' | 'fisch' | 'insekten';
export const FOOD_NAMES: Record<Food, string> = { fleisch: 'Fleisch', pflanzen: 'Heu & Obst', fisch: 'Fisch', insekten: 'Insekten' };
export type Model = 'cat' | 'elephant' | 'giraffe' | 'horse' | 'rhino' | 'hippo' | 'bear' | 'penguin' | 'ape' | 'flamingo' | 'kangaroo' | 'wolf' | 'meerkat' | 'croc' | 'goat';

export interface Species {
  id: string; name: string; plural: string; biome: Biome; model: Model;
  /** cells per animal, group size */
  space: number; group: [number, number];
  food: Food; foodCost: number; price: number; appeal: number;
  /** years */
  life: number; adult: number; breed: number;
  size: number; speed: number; col: number; col2: number; col3?: number; unlock: number; desc: string;
}
export const SPECIES: Species[] = [
  { id: 'lion', name: 'Löwe', plural: 'Löwen', biome: 'savanne', model: 'cat', space: 6, group: [2, 6], food: 'fleisch', foodCost: 22, price: 18000, appeal: 9, life: 16, adult: 3, breed: 0.12, size: 1.1, speed: 3.2, col: 0xc9953f, col2: 0x8a5a24, col3: 0x6b3f1a, unlock: 0, desc: 'Rudeltiere – fühlen sich erst ab zwei Tieren wohl' },
  { id: 'elephant', name: 'Elefant', plural: 'Elefanten', biome: 'savanne', model: 'elephant', space: 14, group: [2, 6], food: 'pflanzen', foodCost: 40, price: 45000, appeal: 10, life: 60, adult: 12, breed: 0.04, size: 2.3, speed: 1.8, col: 0x8d8a86, col2: 0x6f6c69, unlock: 1500, desc: 'Publikumsmagnet – braucht viel Platz und Gesellschaft' },
  { id: 'giraffe', name: 'Giraffe', plural: 'Giraffen', biome: 'savanne', model: 'giraffe', space: 9, group: [2, 8], food: 'pflanzen', foodCost: 18, price: 24000, appeal: 8, life: 25, adult: 4, breed: 0.08, size: 1.3, speed: 2.6, col: 0xe2b55a, col2: 0x8a4f22, unlock: 600, desc: 'Mag Gesellschaft von Zebras und anderen Giraffen' },
  { id: 'zebra', name: 'Zebra', plural: 'Zebras', biome: 'savanne', model: 'horse', space: 5, group: [3, 12], food: 'pflanzen', foodCost: 9, price: 7000, appeal: 6, life: 25, adult: 3, breed: 0.14, size: 1.0, speed: 3.6, col: 0xf5f5f4, col2: 0x1c1917, unlock: 0, desc: 'Herdentier – braucht eine Gruppe' },
  { id: 'rhino', name: 'Nashorn', plural: 'Nashörner', biome: 'savanne', model: 'rhino', space: 12, group: [1, 3], food: 'pflanzen', foodCost: 30, price: 38000, appeal: 8, life: 40, adult: 7, breed: 0.04, size: 1.6, speed: 2.0, col: 0x9a948c, col2: 0x7d776f, unlock: 1500, desc: 'Einzelgänger, mögen Schlammsuhlen' },
  { id: 'hippo', name: 'Flusspferd', plural: 'Flusspferde', biome: 'dschungel', model: 'hippo', space: 10, group: [2, 6], food: 'pflanzen', foodCost: 26, price: 30000, appeal: 8, life: 40, adult: 6, breed: 0.05, size: 1.5, speed: 1.6, col: 0x8a7380, col2: 0xc49aa6, unlock: 600, desc: 'Braucht einen Teich im Gehege' },
  { id: 'gorilla', name: 'Gorilla', plural: 'Gorillas', biome: 'dschungel', model: 'ape', space: 6, group: [3, 8], food: 'pflanzen', foodCost: 16, price: 32000, appeal: 9, life: 35, adult: 10, breed: 0.04, size: 1.0, speed: 2.4, col: 0x2a2a2e, col2: 0x4b4b52, unlock: 1500, desc: 'Intelligent – Spielzeug macht sie glücklich' },
  { id: 'tiger', name: 'Tiger', plural: 'Tiger', biome: 'dschungel', model: 'cat', space: 8, group: [1, 2], food: 'fleisch', foodCost: 24, price: 26000, appeal: 9, life: 18, adult: 3, breed: 0.08, size: 1.15, speed: 3.4, col: 0xe07a24, col2: 0x1c1917, col3: 0xf5efe6, unlock: 600, desc: 'Einzelgänger – höchstens zu zweit' },
  { id: 'flamingo', name: 'Flamingo', plural: 'Flamingos', biome: 'grasland', model: 'flamingo', space: 1.5, group: [6, 30], food: 'insekten', foodCost: 3, price: 2500, appeal: 5, life: 30, adult: 3, breed: 0.12, size: 0.8, speed: 1.6, col: 0xf6a6b2, col2: 0x222222, unlock: 0, desc: 'Große Schwärme, brauchen Wasser' },
  { id: 'kangaroo', name: 'Känguru', plural: 'Kängurus', biome: 'grasland', model: 'kangaroo', space: 3, group: [3, 10], food: 'pflanzen', foodCost: 6, price: 6000, appeal: 6, life: 20, adult: 2, breed: 0.16, size: 0.9, speed: 4, col: 0xb07c4f, col2: 0xd9b48c, unlock: 0, desc: 'Hüpfend, gesellig und günstig' },
  { id: 'goat', name: 'Zwergziege', plural: 'Zwergziegen', biome: 'grasland', model: 'goat', space: 1.2, group: [3, 14], food: 'pflanzen', foodCost: 2, price: 600, appeal: 3, life: 14, adult: 1, breed: 0.25, size: 0.55, speed: 2.4, col: 0xf1ede4, col2: 0x6b5b4b, unlock: 0, desc: 'Ideal für den Streichelzoo-Start' },
  { id: 'wolf', name: 'Wolf', plural: 'Wölfe', biome: 'wald', model: 'wolf', space: 5, group: [3, 8], food: 'fleisch', foodCost: 12, price: 9000, appeal: 7, life: 13, adult: 2, breed: 0.12, size: 0.85, speed: 3.6, col: 0x8b8680, col2: 0xd6d3d1, unlock: 250, desc: 'Leben im Rudel, brauchen Wald' },
  { id: 'bear', name: 'Braunbär', plural: 'Braunbären', biome: 'wald', model: 'bear', space: 9, group: [1, 3], food: 'fleisch', foodCost: 18, price: 20000, appeal: 8, life: 30, adult: 5, breed: 0.06, size: 1.3, speed: 2.4, col: 0x6b4426, col2: 0x4a2f1b, unlock: 600, desc: 'Lieben Teiche zum Fischen' },
  { id: 'meerkat', name: 'Erdmännchen', plural: 'Erdmännchen', biome: 'wueste', model: 'meerkat', space: 0.8, group: [5, 25], food: 'insekten', foodCost: 1.5, price: 900, appeal: 6, life: 12, adult: 1, breed: 0.22, size: 0.45, speed: 2.8, col: 0xc8a06a, col2: 0x5a4330, unlock: 0, desc: 'Wachsame Großfamilien – Besucherlieblinge' },
  { id: 'camel', name: 'Kamel', plural: 'Kamele', biome: 'wueste', model: 'horse', space: 8, group: [2, 8], food: 'pflanzen', foodCost: 12, price: 12000, appeal: 6, life: 40, adult: 5, breed: 0.07, size: 1.25, speed: 2.4, col: 0xc59b62, col2: 0x9b7444, unlock: 250, desc: 'Genügsam in heißen, trockenen Gehegen' },
  { id: 'polar', name: 'Eisbär', plural: 'Eisbären', biome: 'arktis', model: 'bear', space: 12, group: [1, 3], food: 'fisch', foodCost: 26, price: 40000, appeal: 9, life: 25, adult: 5, breed: 0.05, size: 1.45, speed: 2.4, col: 0xf4f1ea, col2: 0xd9d3c4, unlock: 1500, desc: 'Braucht Kälte und einen Teich' },
  { id: 'penguin', name: 'Pinguin', plural: 'Pinguine', biome: 'arktis', model: 'penguin', space: 1, group: [6, 30], food: 'fisch', foodCost: 3, price: 3000, appeal: 7, life: 20, adult: 3, breed: 0.14, size: 0.6, speed: 1.4, col: 0x1f2937, col2: 0xf8fafc, col3: 0xf59e0b, unlock: 250, desc: 'Kolonien, brauchen Teich und Kälte' },
  { id: 'croc', name: 'Krokodil', plural: 'Krokodile', biome: 'dschungel', model: 'croc', space: 6, group: [1, 4], food: 'fleisch', foodCost: 14, price: 15000, appeal: 7, life: 60, adult: 10, breed: 0.04, size: 1.1, speed: 1.2, col: 0x4d5d36, col2: 0x6b7d48, unlock: 600, desc: 'Braucht einen Teich, bewegt sich kaum' },
];
export const SPEC: Record<string, Species> = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

/** enclosure furniture (bought per enclosure, placed automatically) */
export const ITEMS = [
  { id: 'feeder', name: 'Futterstelle', cost: 900, desc: 'Ohne Futterstelle kein Futter' },
  { id: 'water', name: 'Wassertränke', cost: 600, desc: 'Trinkwasser für die Tiere' },
  { id: 'shelter', name: 'Tierhaus', cost: 4500, desc: 'Schutz, Schlafplatz und Rückzug' },
  { id: 'toy', name: 'Beschäftigung', cost: 1200, desc: 'Spielzeug, Kletterbaum – gegen Langeweile' },
  { id: 'pond', name: 'Teich', cost: 2500, desc: 'Baden, Abkühlen – Pflicht für Flusspferde, Eisbären, Pinguine, Krokodile, Flamingos' },
] as const;
export type ItemId = typeof ITEMS[number]['id'];
export const POND_SPECIES = ['hippo', 'polar', 'penguin', 'croc', 'flamingo'];

export const STAFF = [
  { id: 'mechanic', name: 'Mechaniker:in', wage: 2600, desc: 'Wartet Fahrgeschäfte – je 6 Attraktionen eine Person, sonst häufige Pannen' },
  { id: 'janitor', name: 'Reinigungskraft', wage: 2000, desc: 'Hält den Park sauber – je 40 Besucher am Tag eine Person' },
  { id: 'keeper', name: 'Tierpfleger:in', wage: 2400, desc: 'Füttert und pflegt – je 10 Tiere eine Person' },
  { id: 'vet', name: 'Tierärzt:in', wage: 4200, desc: 'Behandelt kranke Tiere – braucht eine Tierklinik' },
] as const;
export type StaffId = typeof STAFF[number]['id'];

const FIRST = ['Mia', 'Ben', 'Emma', 'Paul', 'Hannah', 'Leon', 'Sofia', 'Finn', 'Lina', 'Elias', 'Ella', 'Noah', 'Clara', 'Luis', 'Lea', 'Jonas', 'Marie', 'Felix', 'Emilia', 'Max', 'Ida', 'Theo', 'Nele', 'Anton', 'Greta', 'Karl', 'Frieda', 'Oskar', 'Yusuf', 'Aylin', 'Mateo', 'Zoe', 'Liam', 'Mila', 'Ole', 'Jana'];
const LASTN = ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Neumann', 'Braun', 'Krüger', 'Hartmann', 'Lange', 'Kaya', 'Yilmaz', 'Berger', 'Vogel', 'Sommer', 'Engel'];
export function personName(r: () => number) { return `${FIRST[Math.floor(r() * FIRST.length)]} ${LASTN[Math.floor(r() * LASTN.length)]}`; }
const ANIMAL_NAMES = ['Kimba', 'Nala', 'Bruno', 'Lotte', 'Momo', 'Fritz', 'Greta', 'Bobo', 'Luna', 'Kasimir', 'Wilma', 'Otto', 'Polly', 'Rocky', 'Sheila', 'Juno', 'Balu', 'Tilda', 'Zora', 'Pepe', 'Fiete', 'Mara', 'Kalle', 'Ronja', 'Benno', 'Hedwig', 'Igor', 'Asra', 'Tonga', 'Suri'];
export function animalName(r: () => number) { return ANIMAL_NAMES[Math.floor(r() * ANIMAL_NAMES.length)]; }

export const GUEST_THOUGHTS = {
  great: ['Die %s war der Wahnsinn!', 'Nochmal %s! Bitte!', 'Was für eine Fahrt mit der %s!'],
  ok: ['%s war nett.', '%s hat Spaß gemacht.'],
  intense: ['%s ist mir viel zu wild.', 'Bei der %s trau ich mich nicht.'],
  sick: ['Mir ist übel …', 'Ich brauche eine Pause.'],
  hungry: ['Ich habe Hunger.', 'Wo gibt es hier was zu essen?'],
  thirsty: ['Ich habe Durst.', 'Ein Getränk wäre toll.'],
  toilet: ['Wo sind hier die Toiletten?!'],
  expensive: ['%s ist mir zu teuer.', 'Diese Preise sind frech!'],
  queue: ['Die Schlange bei %s ist ewig lang.'],
  animals: ['Die %s sind so süß!', 'Schau mal, die %s!', 'Ich liebe die %s!'],
  sadAnimals: ['Die %s sehen traurig aus.', 'Das Gehege der %s ist zu klein.'],
  dirty: ['Der Park ist ganz schön dreckig.'],
  theme: ['Toll gestaltet hier!', 'Wie in einer anderen Welt!'],
  tired: ['Ich bin müde, ich gehe nach Hause.'],
  broke: ['Mein Geld ist alle.'],
  nothing: ['Hier gibt es nicht viel zu tun.'],
};
