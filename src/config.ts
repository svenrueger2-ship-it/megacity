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

export const enum Zone { None = 0, Res = 1, Com = 2, Ind = 3, Office = 4, Farm = 5 }
export const ZONE_NAMES = ['', 'Wohngebiet', 'Gewerbe', 'Industrie', 'Büro', 'Landwirtschaft'];
export const ZONE_COLORS = [0x000000, 0x4ade80, 0x60a5fa, 0xfbbf24, 0xc084fc, 0xa3e635];

export const enum Road { None = 0, Street = 1, Avenue = 2, Highway = 3, Path = 4 }

export interface RoadDef { id: Road; name: string; cost: number; upkeep: number; capacity: number; speed: number; width: number; cars: boolean; desc: string }
export const ROADS: Record<number, RoadDef> = {
  1: { id: 1, name: 'Straße', cost: 120, upkeep: 2, capacity: 3, speed: 13, width: 7, cars: true, desc: 'Zweispurige Stadtstraße' },
  2: { id: 2, name: 'Allee', cost: 260, upkeep: 4, capacity: 6, speed: 16, width: 8, cars: true, desc: 'Vierspurig mit Mittelstreifen und Bäumen – doppelte Kapazität' },
  3: { id: 3, name: 'Schnellstraße', cost: 420, upkeep: 7, capacity: 9, speed: 26, width: 8, cars: true, desc: 'Sechsspurig, hohe Geschwindigkeit – keine Zonen an der Seite' },
  4: { id: 4, name: 'Fußweg', cost: 40, upkeep: 0.5, capacity: 0, speed: 0, width: 3, cars: false, desc: 'Gehweg ohne Autos – erschließt Parks, keine Zonen' },
};
