// Generated names for every business (shops, factories, offices, leisure) – deterministic per building.
// All names are invented; no real brands.

import { Zone } from '../config';
import { Building } from './city';
import { SVC } from './defs';
import { hash01 } from '../core/rng';
import { LEISURE_KINDS } from '../render/archetypes';

const LAST = ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Braun', 'Zimmermann', 'Krüger', 'Hartmann', 'Lange', 'Werner', 'Krause', 'Lehmann', 'Köhler', 'Maier', 'Huber', 'Kaya', 'Yilmaz', 'Berger', 'Vogel', 'Brandt', 'Lorenz', 'Sommer', 'Lindner', 'Haas', 'Engel', 'Peters', 'Seidel', 'Frank'];
const NICE = ['Sonnenschein', 'Morgenrot', 'Lindenhof', 'Seeblick', 'Rosengarten', 'Abendstern', 'Kastanie', 'Bergblick', 'Goldener Löwe', 'Zur Post', 'Am Markt', 'Parkblick', 'Silbermond', 'Weitblick', 'Kleeblatt', 'Sternschnuppe'];
const BRAND = ['Nordlicht', 'Blauwal', 'Kranich', 'Silberpfeil', 'Weitblick', 'Quantum', 'Polaris', 'Horizont', 'Rheinblick', 'Fuchsbau', 'Lichtwerk', 'Feldberg', 'Wolkenkratz', 'Ahornblatt', 'Sturmvogel', 'Kompass', 'Brückenschlag', 'Taktwerk', 'Funkenflug', 'Elbstrom'];

/** design category per zone, level and variant – same order as the model lists in render/archetypes.ts */
const CAT: Record<number, string[][]> = {
  [Zone.Com]: [
    ['Laden', 'Laden', 'Café', 'Kiosk', 'Tankstelle', 'Supermarkt', 'Bäckerei', 'Apotheke'],
    ['Geschäftshaus', 'Geschäftshaus', 'Hotel', 'Kino', 'Kaufhaus', 'Schnellrestaurant', 'Restaurant', 'Fitnessstudio'],
    ['Einkaufszentrum', 'Einkaufszentrum', 'Grandhotel', 'Passage', 'Shoppingcenter', 'Entertainment', 'Kaufhaus', 'Kongresszentrum'],
  ],
  [Zone.Ind]: [
    ['Werkhalle', 'Werkhalle', 'Logistik', 'Sägewerk', 'Gärtnerei', 'Recycling', 'Werkstatt', 'Tanklager'],
    ['Fabrik', 'Fabrik', 'Brauerei', 'Autowerk', 'Lebensmittelwerk', 'Metallwerk', 'Druckerei', 'Chemiewerk'],
    ['Werk', 'Werk', 'Raffinerie', 'Stahlwerk', 'Containerterminal', 'Rechenzentrum', 'Industriekomplex'],
  ],
  [Zone.Leisure]: LEISURE_KINDS,
};

export function businessCategory(b: Building): string {
  if (b.kind === 'svc') return SVC[b.svc].name;
  if (b.type === Zone.Office) return 'Büro';
  if (b.type === Zone.Res) return 'Wohnhaus';
  if (b.type === Zone.Farm) return 'Bauernhof';
  const l = CAT[b.type]?.[b.level - 1];
  return l ? l[b.variant % l.length] : 'Betrieb';
}

export function businessName(b: Building, city = 'Neustadt'): string {
  const h = (k: number) => hash01(b.seed, k, b.level);
  const pick = <T>(arr: T[], k: number) => arr[Math.floor(h(k) * arr.length)];
  const name = pick(LAST, 1), nice = pick(NICE, 2), brand = pick(BRAND, 3);
  if (b.kind === 'svc') {
    const s = SVC[b.svc];
    if (['police', 'fire', 'hospital', 'clinic'].includes(s.id)) return `${s.name} ${city}`;
    if (s.id === 'school') return `Grundschule ${pick(['am Park', 'an der Linde', 'Sonnenhügel', 'am Bach', 'Regenbogen'], 4)}`;
    if (s.id === 'highschool') return `${pick(['Goethe', 'Schiller', 'Humboldt', 'Kepler', 'Curie', 'Lessing'], 4)}-Gymnasium`;
    if (s.id === 'university') return `Universität ${city}`;
    if (s.id === 'fuel') return `${['Nordtank', 'Fluxa', 'PetroMax'][b.variant % 3]} ${pick(['Ringstraße', 'am Kreisel', 'Ortsmitte', 'Nord', 'Süd'], 4)}`;
    if (s.id === 'parking') return `Parkhaus ${pick(['Zentrum', 'am Markt', 'Altstadt', 'City', 'Rathaus'], 4)}`;
    return s.name;
  }
  if (b.type === Zone.Res) return b.level === 1 ? `Wohnhaus Familie ${name}` : b.level === 2 ? `Wohnhaus ${nice}` : `Wohnturm ${brand}`;
  if (b.type === Zone.Farm) return `Hof ${name}`;
  if (b.type === Zone.Office) {
    const kind = pick(['Consulting GmbH', 'Software AG', 'Versicherung AG', 'Bank', '& Partner Rechtsanwälte', 'Architekten', 'Media GmbH', 'Labs', 'Immobilien', 'Logistik Holding', 'Games Studio', 'Steuerberatung'], 5);
    return b.level === 3 ? `${brand}-Tower · ${brand} ${kind}` : `${brand} ${kind}`;
  }
  switch (businessCategory(b)) {
    case 'Laden': return `${pick(['Mode', 'Schuhe', 'Spielwaren', 'Elektro', 'Blumen', 'Bücher', 'Feinkost', 'Sport', 'Optik', 'Tierbedarf'], 4)} ${name}`;
    case 'Café': return pick([`Café ${nice}`, `Kaffeehaus ${name}`, `Café & Kuchen ${name}`], 4);
    case 'Kiosk': return pick([`Kiosk ${nice}`, `${name}s Kiosk`, 'Kiosk am Eck'], 4);
    case 'Tankstelle': return `${pick(['Nordtank', 'Fluxa', 'PetroMax', 'Tankfix', 'Grünstrom-Ladepark'], 4)} ${city}`;
    case 'Supermarkt': return `${pick(['Grünkorb', 'Tagesfrisch', 'MarktPlus', 'Korbfrisch', 'Frischeck'], 4)} Markt`;
    case 'Bäckerei': return `Bäckerei ${name}`;
    case 'Apotheke': return `${pick(['Löwen', 'Stadt', 'Linden', 'Rosen', 'Sonnen', 'Markt'], 4)}-Apotheke`;
    case 'Geschäftshaus': return `${pick(['Mode', 'Elektronik', 'Möbel', 'Sport', 'Haushalt'], 4)}haus ${name}`;
    case 'Hotel': return `Hotel ${nice}`;
    case 'Grandhotel': return `Grand Hotel ${pick(['Royal', 'Panorama', 'Belvedere', 'Imperial', 'Skyline'], 4)}`;
    case 'Kino': return pick([`Filmpalast ${city}`, `Lichtspiele ${nice}`, `Kino ${pick(['Capitol', 'Apollo', 'Odeon', 'Metropol'], 5)}`], 4);
    case 'Kaufhaus': return `Kaufhaus ${name}`;
    case 'Schnellrestaurant': return pick(['Burger Blitz', 'Wurst-Wiesel', 'Pizza Turbo', 'Döner Deluxe', 'Nudel Express'], 4);
    case 'Restaurant': return pick([`Ristorante ${pick(['Bella Vista', 'Da Luigi', 'La Piazza', 'Il Porto'], 5)}`, `Gasthaus ${nice}`, `Sushi ${pick(['Kai', 'Hana', 'Momo'], 5)}`, `Steakhaus ${name}`], 4);
    case 'Fitnessstudio': return pick(['FitWerk', 'Muskelkater Gym', 'PowerHaus', 'Kraftraum', 'Pulsschlag Fitness'], 4);
    case 'Einkaufszentrum': return pick([`${city}-Center`, `Galerie ${name}`, `Einkaufswelt ${nice}`], 4);
    case 'Passage': return `${pick(['Königs', 'Glas', 'Kristall', 'Kaiser'], 4)}passage`;
    case 'Shoppingcenter': return `${brand} Shopping`;
    case 'Entertainment': return pick(['Neonland', 'Funhouse', 'Lichtermeer Arena', 'PlayCity'], 4);
    case 'Kongresszentrum': return `Kongresszentrum ${city}`;
    case 'Werkhalle': return `${name} ${pick(['Maschinenbau', 'Kunststofftechnik', 'Verpackung', 'Möbelbau', 'Elektrotechnik'], 4)} GmbH`;
    case 'Logistik': return `${name} Logistik`;
    case 'Sägewerk': return `Sägewerk ${name}`;
    case 'Gärtnerei': return `Gärtnerei ${name}`;
    case 'Recycling': return `${city} Recycling`;
    case 'Werkstatt': return `Kfz-Werkstatt ${name}`;
    case 'Tanklager': return `${brand} Energie – Tanklager`;
    case 'Fabrik': return `${name} Werke AG`;
    case 'Brauerei': return `Brauerei ${name}`;
    case 'Autowerk': return `${brand} Motoren AG`;
    case 'Lebensmittelwerk': return `${name} Feinkost GmbH`;
    case 'Metallwerk': return `${name} Metallbau`;
    case 'Druckerei': return `Druckerei ${name}`;
    case 'Chemiewerk': return `${brand} Chemie AG`;
    case 'Werk': return `${brand} Industrie AG – Werk ${city}`;
    case 'Raffinerie': return `Raffinerie ${city}`;
    case 'Stahlwerk': return `${name} Stahl AG`;
    case 'Containerterminal': return `${city} Container Terminal`;
    case 'Biergarten': return `Biergarten ${pick(['Zum Kastanienbaum', 'Seeterrasse', 'Am Turm', 'Lindenwirt'], 4)}`;
    case 'Minigolf': return `Minigolf ${nice}`;
    case 'Eisdiele': return `Eiscafé ${pick(['Venezia', 'Dolomiti', 'Cortina', 'Tutti Frutti', 'Gelato Mio'], 4)}`;
    case 'Spielplatz': return `Abenteuerspielplatz ${nice}`;
    case 'Bowlingcenter': return pick(['Strike Bowling', 'Kegelwelt', 'Bowl-o-Rama', 'Pin Point Bowling'], 4);
    case 'Karussell': return `Karussell ${pick(['Nostalgie', 'Wirbelwind', 'Sternenreise'], 4)}`;
    case 'Kletterhalle': return pick(['Boulderwerk', 'Gipfelstürmer Kletterhalle', 'Griffreich'], 4);
    case 'Spielhalle': return pick(['Pixelpalast', 'Neon Arcade', 'Joystick Lounge'], 4);
    case 'Riesenrad': return `Riesenrad ${pick(['Himmelsblick', 'Panorama', 'Sternenrad'], 4)}`;
    case 'Arena': return `${brand}-Arena ${city}`;
    case 'Rutschenturm': return pick(['Splash Tower', 'Wasserwelt Wirbel', 'Aqua Loop'], 4);
    case 'Casino': return `Casino ${pick(['Royal', 'Fortuna', 'Goldener Würfel', 'Lucky Star'], 4)}`;
    case 'Rechenzentrum': return `${brand} Datacenter`;
    case 'Industriekomplex': return `${brand} Industries`;
  }
  return `${name} GmbH`;
}

/** job titles fitting a workplace */
export function jobFor(b: Building, r: number): string {
  const cat = businessCategory(b);
  const J: Record<string, string[]> = {
    Café: ['Barista', 'Konditor:in', 'Servicekraft'], Bäckerei: ['Bäcker:in', 'Verkäufer:in'], Apotheke: ['Apotheker:in', 'PTA'],
    Kiosk: ['Verkäufer:in'], Tankstelle: ['Kassierer:in', 'Mechatroniker:in'], Supermarkt: ['Kassierer:in', 'Filialleiter:in', 'Lagerist:in'],
    Hotel: ['Rezeptionist:in', 'Koch/Köchin', 'Zimmerservice'], Grandhotel: ['Concierge', 'Küchenchef:in', 'Rezeptionist:in'],
    Kino: ['Filmvorführer:in', 'Servicekraft'], Restaurant: ['Koch/Köchin', 'Kellner:in'], Schnellrestaurant: ['Servicekraft', 'Schichtleiter:in'],
    Fitnessstudio: ['Trainer:in'], Brauerei: ['Brauer:in', 'Fahrer:in'], Autowerk: ['Mechatroniker:in', 'Ingenieur:in', 'Lackierer:in'],
    Sägewerk: ['Holzmechaniker:in'], Gärtnerei: ['Gärtner:in'], Druckerei: ['Drucker:in', 'Mediengestalter:in'], Rechenzentrum: ['IT-Admin', 'Techniker:in'],
    Chemiewerk: ['Chemiker:in', 'Laborant:in'], Stahlwerk: ['Hüttenarbeiter:in', 'Ingenieur:in'], Containerterminal: ['Kranführer:in', 'Disponent:in'],
    Biergarten: ['Kellner:in', 'Koch/Köchin'], Minigolf: ['Platzwart:in'], Eisdiele: ['Eisverkäufer:in'], Spielplatz: ['Betreuer:in'], Bowlingcenter: ['Servicekraft', 'Techniker:in'],
    Karussell: ['Schausteller:in'], Kletterhalle: ['Trainer:in'], Spielhalle: ['Aufsicht'], Riesenrad: ['Schausteller:in', 'Techniker:in'], Arena: ['Eventmanager:in', 'Ordner:in', 'Platzwart:in'], Rutschenturm: ['Bademeister:in'], Casino: ['Croupier', 'Barkeeper:in'],
    Büro: ['Programmierer:in', 'Buchhalter:in', 'Designer:in', 'Projektleiter:in', 'Jurist:in', 'Berater:in'], Bauernhof: ['Landwirt:in', 'Erntehelfer:in'],
  };
  if (b.kind === 'svc') {
    const S: Record<string, string[]> = { police: ['Polizist:in'], fire: ['Feuerwehrmann/-frau'], clinic: ['Ärztin/Arzt', 'Pfleger:in'], hospital: ['Ärztin/Arzt', 'Pfleger:in', 'Chirurg:in'], school: ['Lehrer:in'], highschool: ['Lehrer:in'], university: ['Professor:in', 'Forscher:in'] };
    const l = S[b.svc] || ['Techniker:in', 'Mitarbeiter:in'];
    return l[Math.floor(r * l.length)];
  }
  const l = J[cat] || (b.type === Zone.Ind ? ['Facharbeiter:in', 'Schichtleiter:in', 'Lagerist:in'] : ['Verkäufer:in', 'Kaufmann/-frau']);
  return l[Math.floor(r * l.length)];
}
