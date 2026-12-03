// Phase 6: public transport modes.

export type TMode = 'bus' | 'tram' | 'metro' | 'train' | 'ferry';
export interface ModeDef {
  id: TMode; name: string; line: string; cap: number; speed: number; upkeep: number; fare: number;
  stop: string; depot: string | null; maxVeh: number; desc: string; unlock: number; color: number;
}
export const MODES: ModeDef[] = [
  { id: 'bus', name: 'Bus', line: 'Buslinie', cap: 40, speed: 10, upkeep: 900, fare: 1.6, stop: 'busstop', depot: 'busdepot', maxVeh: 20, unlock: 0, color: 0x2563eb, desc: 'Fährt im normalen Straßenverkehr – steht auch im Stau' },
  { id: 'tram', name: 'Straßenbahn', line: 'Tramlinie', cap: 110, speed: 11, upkeep: 2200, fare: 1.8, stop: 'tramstop', depot: 'tramdepot', maxVeh: 16, unlock: 600, color: 0xdc2626, desc: 'Eigene Schienen auf der Straße – fährt am Stau vorbei' },
  { id: 'metro', name: 'U-Bahn', line: 'U-Bahn-Linie', cap: 240, speed: 21, upkeep: 4000, fare: 2.2, stop: 'metro', depot: null, maxVeh: 14, unlock: 1500, color: 0x16a34a, desc: 'Unterirdisch und schnell – Stationen werden direkt verbunden' },
  { id: 'train', name: 'Zug', line: 'Bahnlinie', cap: 320, speed: 26, upkeep: 5500, fare: 3.0, stop: 'trainstation', depot: null, maxVeh: 10, unlock: 600, color: 0x7c3aed, desc: 'Fährt auf Gleisen zwischen Bahnhöfen' },
  { id: 'ferry', name: 'Fähre', line: 'Fährlinie', cap: 150, speed: 8, upkeep: 3200, fare: 2.5, stop: 'harbor', depot: null, maxVeh: 8, unlock: 600, color: 0x0891b2, desc: 'Verbindet Häfen über das Wasser' },
];
export const MODE: Record<TMode, ModeDef> = Object.fromEntries(MODES.map((m) => [m.id, m])) as Record<TMode, ModeDef>;
export const LINE_COLORS = [0x2563eb, 0xdc2626, 0x16a34a, 0xf59e0b, 0x7c3aed, 0x0891b2, 0xdb2777, 0x65a30d, 0xea580c, 0x0f766e, 0x9333ea, 0x475569];
/** walking catchment of a stop (cells) */
export const CATCH = 7;
