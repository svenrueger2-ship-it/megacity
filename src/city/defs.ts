// Static definitions: zone capacities, service buildings, decorations, milestones.

import { Zone } from '../config';
import type { ParkDef } from '../park/defs';

/** residents (Res) or jobs (others) per growth level 1..3 */
export const ZONE_CAP: Record<number, number[]> = {
  [Zone.Res]: [0, 4, 14, 48],
  [Zone.Com]: [0, 5, 12, 30],
  [Zone.Ind]: [0, 10, 22, 45],
  [Zone.Office]: [0, 12, 35, 90],
  [Zone.Farm]: [0, 2, 2, 2],
  [Zone.Leisure]: [0, 6, 16, 40],
};
export const ZONE_COST = 10;            // € per zoned cell
export const ZONE_POLLUTION = [0, 0, 0, 3, 0, 0, 0];

export type SvcEffect = 'power' | 'water' | 'police' | 'fire' | 'health' | 'school' | 'park' | 'garbage' | 'sewage' | 'highschool' | 'university' | 'island' | 'none';
export interface SvcDef {
  id: string; name: string; cat: 'versorgung' | 'dienste' | 'parks' | 'none' | 'freizeitpark' | 'zoo' | 'freizeit' | 'verkehr'; w: number; d: number;
  cost: number; upkeep: number; jobs: number; effect: SvcEffect; amount: number; radius: number;
  pollution?: number; needsRoad: boolean; needsWater?: boolean; unlock: number; desc: string;
  /** extra power output (waste incinerator), patients/students capacity, landfill storage, tourism attraction */
  power?: number; capacity?: number; storage?: number; tourism?: number;
  /** theme park / zoo attraction (phase 4/5): needs a park path, variant = theme */
  pk?: ParkDef; needsPath?: boolean;
  /** phase 6: public transport stop / depot / hub, rail access */
  tr?: { mode: 'bus' | 'tram' | 'metro' | 'train' | 'ferry' | 'air' | 'snow'; role: 'stop' | 'depot' | 'hub' }; needsRail?: boolean;
}
export const SERVICES: SvcDef[] = [
  { id: 'wind', name: 'Windrad', cat: 'versorgung', w: 1, d: 1, cost: 6000, upkeep: 280, jobs: 1, effect: 'power', amount: 6, radius: 0, needsRoad: false, unlock: 0, desc: '6 MW Strom, sauber. Liefert auf Hügeln 30 % mehr.' },
  { id: 'solar', name: 'Solarpark', cat: 'versorgung', w: 3, d: 3, cost: 19000, upkeep: 650, jobs: 3, effect: 'power', amount: 18, radius: 0, needsRoad: true, unlock: 0, desc: '18 MW Strom – im Winter nur halbe Leistung.' },
  { id: 'gas', name: 'Gaskraftwerk', cat: 'versorgung', w: 3, d: 3, cost: 48000, upkeep: 2600, jobs: 30, effect: 'power', amount: 70, radius: 0, pollution: 6, needsRoad: true, unlock: 1500, desc: '70 MW Strom, verschmutzt die Umgebung.' },
  { id: 'pump', name: 'Wasserpumpe', cat: 'versorgung', w: 1, d: 1, cost: 5000, upkeep: 260, jobs: 2, effect: 'water', amount: 450, radius: 0, needsRoad: false, needsWater: true, unlock: 0, desc: '450 m³ Wasser pro Tag. Muss direkt am Wasser stehen.' },
  { id: 'tower', name: 'Wasserturm', cat: 'versorgung', w: 1, d: 1, cost: 4500, upkeep: 320, jobs: 1, effect: 'water', amount: 140, radius: 0, needsRoad: false, unlock: 0, desc: '140 m³ Wasser pro Tag (Grundwasser), überall baubar.' },
  { id: 'police', name: 'Polizeiwache', cat: 'dienste', w: 2, d: 2, cost: 14000, upkeep: 900, jobs: 20, effect: 'police', amount: 1, radius: 15, needsRoad: true, unlock: 100, desc: 'Sicherheit im Umkreis: +Zufriedenheit, +Grundstückswert.' },
  { id: 'fire', name: 'Feuerwache', cat: 'dienste', w: 2, d: 2, cost: 14000, upkeep: 900, jobs: 18, effect: 'fire', amount: 1, radius: 15, needsRoad: true, unlock: 100, desc: 'Brandschutz im Umkreis: +Zufriedenheit, nötig für Hochhäuser.' },
  { id: 'clinic', name: 'Klinik', cat: 'dienste', w: 2, d: 2, cost: 16000, upkeep: 1100, jobs: 25, effect: 'health', amount: 1, radius: 14, needsRoad: true, unlock: 250, desc: 'Gesundheit im Umkreis: +Zufriedenheit.' },
  { id: 'school', name: 'Grundschule', cat: 'dienste', w: 2, d: 2, cost: 15000, upkeep: 1000, jobs: 22, effect: 'school', amount: 1, radius: 13, needsRoad: true, unlock: 250, desc: 'Bildung: Wohngebiete brauchen sie für Stufe 3, Büros brauchen Gebildete.' },
  { id: 'park', name: 'Park', cat: 'parks', w: 1, d: 1, cost: 900, upkeep: 30, jobs: 0, effect: 'park', amount: 1, radius: 5, needsRoad: false, unlock: 0, desc: 'Kleiner Park: +Grundstückswert, +Zufriedenheit.' },
  { id: 'plaza', name: 'Stadtpark mit Teich', cat: 'parks', w: 2, d: 2, cost: 3800, upkeep: 120, jobs: 1, effect: 'park', amount: 2, radius: 9, needsRoad: false, unlock: 0, desc: 'Großer Park: starker Wert-Bonus im weiten Umkreis.' },
  { id: 'coal', name: 'Kohlekraftwerk', cat: 'versorgung', w: 3, d: 3, cost: 36000, upkeep: 2100, jobs: 40, effect: 'power', amount: 95, radius: 0, pollution: 10, needsRoad: true, unlock: 600, desc: '95 MW billiger Strom – aber starke Luftverschmutzung.' },
  { id: 'waterworks', name: 'Wasserwerk', cat: 'versorgung', w: 2, d: 2, cost: 22000, upkeep: 1200, jobs: 12, effect: 'water', amount: 1800, radius: 0, needsRoad: true, needsWater: true, unlock: 600, desc: '1.800 m³ Trinkwasser pro Tag – muss am Ufer stehen.' },
  { id: 'sewage', name: 'Kläranlage', cat: 'versorgung', w: 3, d: 2, cost: 24000, upkeep: 1300, jobs: 15, effect: 'sewage', amount: 1600, radius: 0, pollution: 2, needsRoad: true, needsWater: true, unlock: 250, desc: 'Reinigt 1.600 m³ Abwasser pro Tag. Ohne Kläranlage leiden Gesundheit und Zufriedenheit.' },
  { id: 'landfill', name: 'Mülldeponie', cat: 'versorgung', w: 3, d: 3, cost: 9000, upkeep: 600, jobs: 10, effect: 'garbage', amount: 900, radius: 45, storage: 120000, pollution: 3, needsRoad: true, unlock: 0, desc: 'Sammelt 900 t Müll pro Tag im großen Umkreis – füllt sich mit der Zeit.' },
  { id: 'recycling', name: 'Recyclinghof', cat: 'versorgung', w: 2, d: 2, cost: 26000, upkeep: 1400, jobs: 18, effect: 'garbage', amount: 700, radius: 40, needsRoad: true, unlock: 1500, desc: 'Verwertet 700 t Müll pro Tag ohne Deponie-Platz zu verbrauchen.' },
  { id: 'incinerator', name: 'Müllverbrennung', cat: 'versorgung', w: 2, d: 2, cost: 42000, upkeep: 2200, jobs: 20, effect: 'garbage', amount: 1100, radius: 50, power: 25, pollution: 5, needsRoad: true, unlock: 5000, desc: 'Verbrennt 1.100 t Müll pro Tag und erzeugt dabei 25 MW Strom.' },
  { id: 'hospital', name: 'Krankenhaus', cat: 'dienste', w: 3, d: 3, cost: 52000, upkeep: 3200, jobs: 120, effect: 'health', amount: 1.6, radius: 32, capacity: 6000, needsRoad: true, unlock: 1500, desc: 'Großer Umkreis, versorgt bis zu 6.000 Einwohner.' },
  { id: 'highschool', name: 'Gymnasium', cat: 'dienste', w: 3, d: 2, cost: 30000, upkeep: 1900, jobs: 45, effect: 'highschool', amount: 1, radius: 22, needsRoad: true, unlock: 600, desc: 'Abitur für die Stadt – nötig für Büros und wohlhabende Haushalte.' },
  { id: 'university', name: 'Universität', cat: 'dienste', w: 4, d: 3, cost: 90000, upkeep: 5200, jobs: 160, effect: 'university', amount: 1, radius: 70, tourism: 2, needsRoad: true, unlock: 5000, desc: 'Studium im weiten Umkreis: höchste Löhne, Hightech-Büros, mehr Steuern.' },
  { id: 'pool', name: 'Freibad', cat: 'parks', w: 3, d: 3, cost: 16000, upkeep: 700, jobs: 8, effect: 'park', amount: 3, radius: 12, tourism: 3, needsRoad: true, unlock: 600, desc: 'Becken, Rutsche und Liegewiese: Freizeit und Tourismus.' },
  { id: 'island', name: 'Kreisverkehr-Insel', cat: 'none', w: 1, d: 1, cost: 400, upkeep: 20, jobs: 0, effect: 'island', amount: 0.3, radius: 2, needsRoad: false, unlock: 0, desc: 'Grüne Mittelinsel eines Kreisverkehrs.' },
  { id: 'sport', name: 'Sportplatz', cat: 'parks', w: 3, d: 2, cost: 7500, upkeep: 300, jobs: 3, effect: 'park', amount: 2, radius: 10, needsRoad: true, unlock: 250, desc: 'Fußballplatz mit Laufbahn: Freizeit für alle.' },
  // ---------------------------------------------------------------- phase 4: theme park
  { id: 'parkgate', name: 'Freizeitpark-Eingang', cat: 'freizeitpark', w: 3, d: 2, cost: 15000, upkeep: 400, jobs: 6, effect: 'park', amount: 0.5, radius: 6, tourism: 1, needsRoad: true, unlock: 0, pk: { kind: 'gate', venue: 'park', price: 20 }, desc: 'Kasse und Tor – von hier führen Parkwege zu den Attraktionen. Ohne Eingang kommen keine Besucher.' },
  { id: 'carousel', name: 'Karussell', cat: 'freizeitpark', w: 2, d: 2, cost: 9000, upkeep: 220, jobs: 2, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'ride', venue: 'both', excitement: 3.2, intensity: 1.2, nausea: 0.8, seats: 16, cycle: 7, price: 3 }, desc: 'Pferdchen-Karussell – Liebling der Familien' },
  { id: 'teacups', name: 'Teetassen', cat: 'freizeitpark', w: 2, d: 2, cost: 11000, upkeep: 260, jobs: 2, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'ride', venue: 'park', excitement: 3.8, intensity: 3.4, nausea: 5.2, seats: 16, cycle: 7, price: 3 }, desc: 'Drehende Tassen – lustig, aber nicht für empfindliche Mägen' },
  { id: 'bumper', name: 'Autoscooter', cat: 'freizeitpark', w: 3, d: 2, cost: 16000, upkeep: 350, jobs: 2, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 250, pk: { kind: 'ride', venue: 'park', excitement: 4.8, intensity: 3.0, nausea: 1.2, seats: 12, cycle: 7, price: 3 }, desc: 'Rempeln erlaubt!' },
  { id: 'chairswing', name: 'Kettenkarussell', cat: 'freizeitpark', w: 2, d: 2, cost: 18000, upkeep: 380, jobs: 2, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 250, pk: { kind: 'ride', venue: 'park', excitement: 5.0, intensity: 4.4, nausea: 3.4, seats: 24, cycle: 8, price: 4 }, desc: 'Fliegen im Kreis über den Park' },
  { id: 'ferris', name: 'Riesenrad', cat: 'freizeitpark', w: 3, d: 2, cost: 24000, upkeep: 480, jobs: 2, effect: 'park', amount: 0.6, radius: 6, tourism: 1, needsRoad: false, needsPath: true, unlock: 250, pk: { kind: 'ride', venue: 'park', excitement: 4.6, intensity: 1.4, nausea: 0.6, seats: 48, cycle: 12, price: 4 }, desc: 'Aussicht über die ganze Stadt' },
  { id: 'pirate', name: 'Piratenschiff', cat: 'freizeitpark', w: 3, d: 2, cost: 21000, upkeep: 420, jobs: 2, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 600, pk: { kind: 'ride', venue: 'park', excitement: 5.4, intensity: 5.6, nausea: 4.2, seats: 30, cycle: 8, price: 4 }, desc: 'Schaukelndes Schiff – Bauchkribbeln garantiert' },
  { id: 'droptower', name: 'Freifallturm', cat: 'freizeitpark', w: 2, d: 2, cost: 32000, upkeep: 600, jobs: 2, effect: 'park', amount: 0.4, radius: 5, tourism: 1, needsRoad: false, needsPath: true, unlock: 1500, pk: { kind: 'ride', venue: 'park', excitement: 6.6, intensity: 7.6, nausea: 3.0, seats: 12, cycle: 7, price: 5 }, desc: '50 Meter freier Fall' },
  { id: 'foodstall', name: 'Imbissstand', cat: 'freizeitpark', w: 1, d: 1, cost: 2500, upkeep: 120, jobs: 1, effect: 'park', amount: 0.1, radius: 2, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'food', venue: 'both', price: 6, hunger: 60, thirst: -5 }, desc: 'Burger, Pommes, Bratwurst' },
  { id: 'drinkstall', name: 'Getränkestand', cat: 'freizeitpark', w: 1, d: 1, cost: 2000, upkeep: 100, jobs: 1, effect: 'park', amount: 0.1, radius: 2, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'drink', venue: 'both', price: 3, thirst: 65 }, desc: 'Limo, Wasser, Saft' },
  { id: 'icecream', name: 'Eisstand', cat: 'freizeitpark', w: 1, d: 1, cost: 2200, upkeep: 100, jobs: 1, effect: 'park', amount: 0.1, radius: 2, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'food', venue: 'both', price: 3, hunger: 20, thirst: 25 }, desc: 'Eis in der Waffel' },
  { id: 'souvenir', name: 'Souvenirladen', cat: 'freizeitpark', w: 1, d: 1, cost: 3500, upkeep: 140, jobs: 1, effect: 'park', amount: 0.1, radius: 2, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'shop', venue: 'both', price: 12 }, desc: 'Plüschtiere, Mützen, Ballons' },
  { id: 'toilets', name: 'Toiletten', cat: 'freizeitpark', w: 1, d: 1, cost: 1800, upkeep: 90, jobs: 0, effect: 'park', amount: 0, radius: 1, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'toilet', venue: 'both', price: 0 }, desc: 'Unverzichtbar!' },
  { id: 'restaurant', name: 'Parkrestaurant', cat: 'freizeitpark', w: 2, d: 2, cost: 12000, upkeep: 420, jobs: 6, effect: 'park', amount: 0.3, radius: 4, needsRoad: false, needsPath: true, unlock: 250, pk: { kind: 'food', venue: 'both', price: 16, hunger: 95, thirst: 50 }, desc: 'Sitzplätze, warmes Essen – Besucher ruhen sich aus' },
  { id: 'stage', name: 'Showbühne', cat: 'freizeitpark', w: 3, d: 2, cost: 14000, upkeep: 500, jobs: 4, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 250, pk: { kind: 'show', venue: 'both', excitement: 4.2, intensity: 0.5, nausea: 0, seats: 60, cycle: 12, price: 0 }, desc: 'Shows mit Musik und Licht – im Eintritt enthalten' },
  // ---------------------------------------------------------------- phase 5: zoo & more leisure
  { id: 'zoogate', name: 'Zoo-Eingang', cat: 'zoo', w: 3, d: 2, cost: 14000, upkeep: 380, jobs: 6, effect: 'park', amount: 0.5, radius: 6, tourism: 1, needsRoad: true, unlock: 0, pk: { kind: 'gate', venue: 'zoo', price: 14 }, desc: 'Kasse und Tor des Zoos – Besucherwege und Gehege schließen hier an' },
  { id: 'vetclinic', name: 'Tierklinik', cat: 'zoo', w: 2, d: 2, cost: 16000, upkeep: 600, jobs: 4, effect: 'park', amount: 0, radius: 1, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'vet', venue: 'zoo', price: 0 }, desc: 'Ermöglicht Tierärzt:innen – kranke Tiere werden behandelt' },
  { id: 'petting', name: 'Streichelzoo', cat: 'zoo', w: 3, d: 2, cost: 9000, upkeep: 260, jobs: 2, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 0, pk: { kind: 'zoohouse', venue: 'zoo', excitement: 3.0, intensity: 0.3, nausea: 0, seats: 20, cycle: 9, price: 2, animals: 5 }, desc: 'Ziegen und Kaninchen zum Streicheln' },
  { id: 'reptile', name: 'Reptilienhaus', cat: 'zoo', w: 2, d: 2, cost: 22000, upkeep: 520, jobs: 3, effect: 'park', amount: 0.4, radius: 5, needsRoad: false, needsPath: true, unlock: 250, pk: { kind: 'zoohouse', venue: 'zoo', excitement: 4.4, intensity: 0.8, nausea: 0, seats: 30, cycle: 9, price: 0, animals: 7 }, desc: 'Schlangen, Echsen und Schildkröten im Terrarium' },
  { id: 'aquarium', name: 'Aquarium', cat: 'zoo', w: 3, d: 3, cost: 42000, upkeep: 900, jobs: 6, effect: 'park', amount: 0.6, radius: 6, tourism: 2, needsRoad: false, needsPath: true, unlock: 1500, pk: { kind: 'zoohouse', venue: 'zoo', excitement: 6.0, intensity: 0.6, nausea: 0, seats: 50, cycle: 11, price: 4, animals: 9 }, desc: 'Haie, Rochen und Korallenriff im Tunnelbecken' },
  { id: 'minigolf', name: 'Minigolf', cat: 'freizeit', w: 3, d: 2, cost: 8000, upkeep: 200, jobs: 1, effect: 'park', amount: 1.2, radius: 7, needsRoad: false, needsPath: false, unlock: 0, pk: { kind: 'extra', venue: 'both', excitement: 3.0, intensity: 0.4, nausea: 0, seats: 12, cycle: 12, price: 5 }, desc: '18 Bahnen mit Hindernissen – in der Stadt oder im Park' },
  { id: 'playground', name: 'Abenteuerspielplatz', cat: 'freizeit', w: 2, d: 2, cost: 5000, upkeep: 120, jobs: 0, effect: 'park', amount: 1.0, radius: 6, needsRoad: false, needsPath: false, unlock: 0, pk: { kind: 'extra', venue: 'both', excitement: 2.6, intensity: 0.8, nausea: 0, seats: 20, cycle: 10, price: 0 }, desc: 'Rutschen, Schaukeln, Kletterburg' },
  { id: 'climbing', name: 'Kletterwald', cat: 'freizeit', w: 3, d: 3, cost: 14000, upkeep: 320, jobs: 3, effect: 'park', amount: 1.4, radius: 8, tourism: 1, needsRoad: false, needsPath: false, unlock: 250, pk: { kind: 'extra', venue: 'both', excitement: 5.0, intensity: 3.2, nausea: 0.4, seats: 16, cycle: 12, price: 8 }, desc: 'Hochseilgarten zwischen Baumstämmen und Plattformen' },
  { id: 'gokart', name: 'Kartbahn', cat: 'freizeit', w: 4, d: 3, cost: 26000, upkeep: 520, jobs: 3, effect: 'park', amount: 0.8, radius: 6, tourism: 1, needsRoad: false, needsPath: false, unlock: 600, pk: { kind: 'extra', venue: 'both', excitement: 5.6, intensity: 3.6, nausea: 1.0, seats: 8, cycle: 9, price: 7 }, desc: 'Rennstrecke mit Boxengasse' },
  // ---------------------------------------------------------------- phase 6: transport
  { id: 'busstop', name: 'Bushaltestelle', cat: 'verkehr', w: 1, d: 1, cost: 600, upkeep: 20, jobs: 0, effect: 'none', amount: 0, radius: 7, needsRoad: true, unlock: 0, tr: { mode: 'bus', role: 'stop' }, desc: 'Haltestelle für Buslinien – Bürger im Umkreis von 7 Feldern steigen hier ein' },
  { id: 'busdepot', name: 'Busbahnhof', cat: 'verkehr', w: 3, d: 2, cost: 12000, upkeep: 450, jobs: 20, effect: 'none', amount: 0, radius: 7, needsRoad: true, unlock: 0, tr: { mode: 'bus', role: 'depot' }, desc: 'Depot und Umsteigeknoten – nötig, damit Buslinien fahren' },
  { id: 'tramstop', name: 'Tramhaltestelle', cat: 'verkehr', w: 1, d: 1, cost: 1800, upkeep: 40, jobs: 0, effect: 'none', amount: 0, radius: 7, needsRoad: true, unlock: 600, tr: { mode: 'tram', role: 'stop' }, desc: 'Bahnsteig für Straßenbahnen' },
  { id: 'tramdepot', name: 'Straßenbahndepot', cat: 'verkehr', w: 3, d: 2, cost: 22000, upkeep: 750, jobs: 25, effect: 'none', amount: 0, radius: 7, needsRoad: true, unlock: 600, tr: { mode: 'tram', role: 'depot' }, desc: 'Betriebshof – nötig, damit Straßenbahnen fahren' },
  { id: 'metro', name: 'U-Bahn-Station', cat: 'verkehr', w: 2, d: 2, cost: 26000, upkeep: 900, jobs: 8, effect: 'none', amount: 0, radius: 9, needsRoad: true, unlock: 1500, tr: { mode: 'metro', role: 'stop' }, desc: 'Unterirdischer Bahnhof – Linien verbinden Stationen direkt' },
  { id: 'trainstation', name: 'Bahnhof', cat: 'verkehr', w: 4, d: 2, cost: 45000, upkeep: 1300, jobs: 30, effect: 'none', amount: 0, radius: 9, tourism: 1, needsRoad: true, needsRail: true, unlock: 600, tr: { mode: 'train', role: 'stop' }, desc: 'Muss an Gleisen liegen. Gleise bis zum Kartenrand bringen Fernzüge mit Touristen' },
  { id: 'harbor', name: 'Hafen', cat: 'verkehr', w: 3, d: 3, cost: 32000, upkeep: 950, jobs: 35, effect: 'none', amount: 0, radius: 8, tourism: 1, needsRoad: true, needsWater: true, unlock: 600, tr: { mode: 'ferry', role: 'stop' }, desc: 'Am Ufer: Fähren und – mit Wasserweg zum Kartenrand – Kreuzfahrtschiffe' },
  { id: 'airport', name: 'Flughafen', cat: 'verkehr', w: 8, d: 4, cost: 280000, upkeep: 6500, jobs: 160, effect: 'none', amount: 0, radius: 10, pollution: 2, tourism: 4, needsRoad: true, unlock: 5000, tr: { mode: 'air', role: 'hub' }, desc: 'Start- und Landebahn, Terminal, Tower – Flugzeuge bringen viele Touristen' },
  { id: 'fuel', name: 'Tankstelle', cat: 'verkehr', w: 2, d: 2, cost: 7000, upkeep: 150, jobs: 4, effect: 'none', amount: 0, radius: 24, needsRoad: true, unlock: 100, desc: 'Autos mit fast leerem Tank fahren hier an die Zapfsäule. Jeder Tankvorgang bringt Steuern, Wohnhäuser im Umkreis (24 Felder) sind zufriedener' },
  { id: 'parking', name: 'Parkhaus', cat: 'verkehr', w: 2, d: 2, cost: 16000, upkeep: 380, jobs: 2, effect: 'none', amount: 0, radius: 7, capacity: 60, needsRoad: true, unlock: 600, desc: 'Wer im Umkreis von 7 Feldern arbeitet oder einkauft, parkt hier statt am Straßenrand: weniger Parksuchverkehr, Geschäfte und Büros sind zufriedener. 60 Stellplätze' },
  { id: 'snowplow', name: 'Winterdienst', cat: 'verkehr', w: 2, d: 2, cost: 9000, upkeep: 520, jobs: 12, effect: 'none', amount: 0, radius: 40, needsRoad: true, unlock: 250, tr: { mode: 'snow', role: 'depot' }, desc: 'Räumfahrzeuge halten bei Schnee die Straßen frei (Umkreis 40 Felder)' },
];
export const SVC: Record<string, SvcDef> = Object.fromEntries(SERVICES.map((s) => [s.id, s]));

export interface PropDef { id: string; name: string; cost: number; value: number; desc: string }
export const PROPS: PropDef[] = [
  { id: 'tree', name: 'Laubbaum', cost: 40, value: 0.15, desc: 'Einzelner Baum, frei platzierbar' },
  { id: 'bench', name: 'Parkbank', cost: 60, value: 0.2, desc: 'Sitzbank' },
  { id: 'lamp', name: 'Laterne', cost: 80, value: 0.15, desc: 'Leuchtet nachts' },
  { id: 'flowers', name: 'Blumenbeet', cost: 70, value: 0.3, desc: 'Bunte Blumen' },
  { id: 'fountain', name: 'Brunnen', cost: 600, value: 1.2, desc: 'Springbrunnen' },
  { id: 'statue', name: 'Statue', cost: 900, value: 1.5, desc: 'Denkmal auf Sockel' },
  { id: 'hedge', name: 'Hecke', cost: 50, value: 0.1, desc: 'Grüne Hecke' },
];
export const PROP: Record<string, PropDef> = Object.fromEntries(PROPS.map((p) => [p.id, p]));

export interface Milestone { pop: number; name: string; bonus: number; unlocks: string }
export const MILESTONES: Milestone[] = [
  { pop: 100, name: 'Dorf', bonus: 10000, unlocks: 'Polizei, Feuerwehr' },
  { pop: 250, name: 'Gemeinde', bonus: 15000, unlocks: 'Klinik, Schule, Sportplatz, Kläranlage, Freizeit-Zonen, Fußgängerzone, Autoscooter, Riesenrad, Kettenkarussell, Showbühne, Reptilienhaus, Kletterwald, Wölfe, Kamele, Pinguine' },
  { pop: 600, name: 'Kleinstadt', bonus: 25000, unlocks: 'Bürogebiete, Allee, Gymnasium, Wasserwerk, Kohlekraftwerk, Freibad, Holzachterbahn, Piratenschiff, Kartbahn, Giraffen, Tiger, Bären, Flusspferde, Krokodile' },
  { pop: 1500, name: 'Stadt', bonus: 40000, unlocks: 'Schnellstraße, Tunnel, Gaskraftwerk, Krankenhaus, Recyclinghof, Looping-Achterbahn, Freifallturm, Aquarium, Elefanten, Nashörner, Gorillas, Eisbären' },
  { pop: 5000, name: 'Großstadt', bonus: 80000, unlocks: 'Universität, Müllverbrennung, Katapult-Achterbahn' },
  { pop: 15000, name: 'Metropole', bonus: 150000, unlocks: '–' },
  { pop: 50000, name: 'Megacity', bonus: 400000, unlocks: '–' },
];
/** population needed for zones/roads (career mode) */
export const UNLOCK_ZONE: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 600, 5: 0, 6: 250 };
export const UNLOCK_ROAD: Record<number, number> = { 1: 0, 2: 600, 3: 1500, 4: 0, 5: 1500, 6: 0, 7: 250, 8: 250, 9: 0 };

export interface LoanDef { amount: number; rate: number; months: number }
export const LOANS: LoanDef[] = [
  { amount: 25000, rate: 0.03, months: 24 },
  { amount: 75000, rate: 0.05, months: 60 },
  { amount: 200000, rate: 0.07, months: 120 },
];
export function annuity(l: LoanDef): number { const r = l.rate / 12; return l.amount * r / (1 - Math.pow(1 + r, -l.months)); }

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const SEASONS = ['Winter', 'Frühling', 'Sommer', 'Herbst'];
export function seasonOfMonth(m: number): number { return m === 11 || m <= 1 ? 0 : m <= 4 ? 1 : m <= 7 ? 2 : 3; }

// ------------------------------------------------------------------ city ordinances (Bauvorschriften / Verordnungen)
export interface PolicyDef { id: string; name: string; desc: string; costPerRes: number; costFlat: number }
export const POLICIES: PolicyDef[] = [
  { id: 'energy', name: 'Energiesparpflicht', desc: '−20 % Stromverbrauch (Dämmung, LED).', costPerRes: 0.4, costFlat: 0 },
  { id: 'water', name: 'Wassersparen', desc: '−20 % Wasser und Abwasser.', costPerRes: 0.3, costFlat: 0 },
  { id: 'recycle', name: 'Recyclingpflicht', desc: '−30 % Müll.', costPerRes: 0.5, costFlat: 0 },
  { id: 'height', name: 'Höhenbegrenzung', desc: 'Keine Hochhäuser (Stufe 3) – dafür +Zufriedenheit und +Grundstückswert in Wohngebieten.', costPerRes: 0, costFlat: 0 },
  { id: 'greenind', name: 'Grüne Industrie', desc: '−50 % Industrie-Verschmutzung, −15 % Industrie-Steuern.', costPerRes: 0, costFlat: 0 },
  { id: 'tourism', name: 'Tourismuswerbung', desc: '+40 % Touristen.', costPerRes: 0, costFlat: 1800 },
  { id: 'smallbiz', name: 'Mittelstandsförderung', desc: '+15 Nachfrage Gewerbe, −10 % Gewerbe-Steuern.', costPerRes: 0, costFlat: 0 },
  { id: 'health', name: 'Gesundheitsvorsorge', desc: '+Gesundheit und Zufriedenheit für alle.', costPerRes: 0.6, costFlat: 0 },
];
export const POLICY: Record<string, PolicyDef> = Object.fromEntries(POLICIES.map((p) => [p.id, p]));

/** price of a land plot (8×8 grid); rises with every plot already owned */
export function plotPrice(owned: number, priceIndex: number): number { return Math.round((12000 + owned * 7000) * priceIndex / 500) * 500; }

export const EDU_NAMES = ['ohne Abschluss', 'Grundschule', 'Abitur', 'Studium'];
export const CLASS_NAMES = ['Geringverdiener', 'Mittelschicht', 'Wohlhabend'];
export const NEED_NAMES = ['Wohnraum', 'Arbeit', 'Lebensmittel', 'Freizeit', 'Gesundheit', 'Bildung', 'Sicherheit', 'Mobilität'];
