// Global constants shared by simulation, rendering and UI.

export const N = 256;            // map size in cells (N x N)
export const CELL = 8;           // metres per cell
export const WORLD = N * CELL;   // world size in metres
export const WATER_LEVEL = 0;    // sea level (metres)
export const VN = N + 1;         // height vertices per side

export const GAME_TITLE = 'PROJECT MEGACITY';

// time: one calendar day passes every DAY_SECONDS real seconds at 1x,
// the visible day/night cycle lasts CYCLE_SECONDS (like Cities: Skylines, both run independently)
export const DAY_SECONDS = 4;
export const CYCLE_SECONDS = 240;
export const START_YEAR = 2027;

export const SPEEDS = [0, 1, 2, 4];

export const enum Zone { None = 0, Res = 1, Com = 2, Ind = 3, Office = 4, Farm = 5, Leisure = 6 }
export const ZONE_NAMES = ['', 'Wohngebiet', 'Gewerbe', 'Industrie', 'Büro', 'Landwirtschaft', 'Freizeit & Tourismus'];
export const ZONE_COLORS = [0x000000, 0x4ade80, 0x60a5fa, 0xfbbf24, 0xc084fc, 0xa3e635, 0xf472b6];
export const ZONES = 6; // highest zone id

export const enum Road { None = 0, Street = 1, Avenue = 2, Highway = 3, Path = 4, Tunnel = 5, Bike = 6, Pedestrian = 7, Rail = 8, Crossing = 9 }

export interface RoadDef { id: Road; name: string; cost: number; upkeep: number; capacity: number; speed: number; width: number; cars: boolean; desc: string; walk: boolean; zoneable: boolean }
export const ROADS: Record<number, RoadDef> = {
  1: { id: 1, name: 'Straße', cost: 120, upkeep: 2, capacity: 3, speed: 13, width: 7, cars: true, walk: true, zoneable: true, desc: 'Zweispurige Stadtstraße' },
  2: { id: 2, name: 'Allee', cost: 260, upkeep: 4, capacity: 6, speed: 16, width: 8, cars: true, walk: true, zoneable: true, desc: 'Vierspurig mit Mittelstreifen und Bäumen – doppelte Kapazität' },
  3: { id: 3, name: 'Schnellstraße', cost: 420, upkeep: 7, capacity: 9, speed: 26, width: 8, cars: true, walk: false, zoneable: false, desc: 'Sechsspurig, hohe Geschwindigkeit – keine Zonen, keine Fußgänger' },
  4: { id: 4, name: 'Fußweg', cost: 40, upkeep: 0.5, capacity: 0, speed: 0, width: 3, cars: false, walk: true, zoneable: false, desc: 'Gehweg ohne Autos – erschließt Parks, keine Zonen' },
  5: { id: 5, name: 'Tunnel', cost: 900, upkeep: 9, capacity: 4, speed: 18, width: 8, cars: true, walk: false, zoneable: false, desc: 'Straße durch den Berg – gerade Linie, Gelände bleibt unverändert' },
  6: { id: 6, name: 'Radweg', cost: 60, upkeep: 0.8, capacity: 0, speed: 0, width: 4, cars: false, walk: true, zoneable: false, desc: 'Für Radfahrer und Fußgänger – Bürger ohne Auto radeln schneller ans Ziel' },
  8: { id: 8, name: 'Bahngleis', cost: 320, upkeep: 3, capacity: 0, speed: 0, width: 5, cars: false, walk: false, zoneable: false, desc: 'Schotterbett mit Schienen für Züge – kreuzt Straßen als Bahnübergang, führt über Wasser als Brücke' },
  9: { id: 9, name: 'Bahnübergang', cost: 120, upkeep: 3, capacity: 2, speed: 9, width: 7, cars: true, walk: true, zoneable: false, desc: 'Straße kreuzt Gleise – Autos warten, wenn ein Zug kommt' },
  7: { id: 7, name: 'Fußgängerzone', cost: 180, upkeep: 2, capacity: 0, speed: 0, width: 8, cars: false, walk: true, zoneable: true, desc: 'Autofrei, Zonen erlaubt – Gewerbe und Freizeit profitieren (+Grundstückswert)' },
};

/** land plots: the map is divided into PLOTS×PLOTS tiles that can be bought */
export const PLOTS = 8;
export const PLOT_CELLS = N / PLOTS;
