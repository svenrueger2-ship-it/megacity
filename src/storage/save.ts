// Save games in IndexedDB: 3 slots + autosave. Typed arrays are stored natively (structured clone).

import { Game } from '../game/game';
import { City, newAi } from '../city/city';
import { MapPreset } from '../world/terrain';
import { GAME_VERSION } from '../data/patchnotes';

export const SLOTS = ['auto', 'slot1', 'slot2', 'slot3'] as const;
export type Slot = typeof SLOTS[number];
export const SLOT_NAMES: Record<Slot, string> = { auto: 'Autosave', slot1: 'Spielstand 1', slot2: 'Spielstand 2', slot3: 'Spielstand 3' };

export interface SaveMeta { slot: Slot; name: string; mode: string; pop: number; money: number; date: string; saved: number; version: string }
interface SaveData extends SaveMeta {
  seed: number; preset: MapPreset;
  h: Float32Array; trees: Uint8Array; temp: Float32Array; moist: Float32Array;
  road: Uint8Array; zone: Uint8Array; owned?: Uint8Array; tunnelH?: Float32Array; realEstate?: number;
  buildings: unknown[]; props: unknown[]; nextProp: number;
  lz?: ReturnType<City['lz']['toJSON']>;
  wx?: ReturnType<City['wx']['toJSON']>; tr?: ReturnType<City['tr']['toJSON']>;
  city: Record<string, unknown>;
  cam: { x: number; z: number; dist: number; yaw: number; pitch: number };
}

let dbP: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbP) dbP = openDb().catch((e) => { dbP = null; throw e; });
  return dbP;
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('megacity', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('saves'); r.result.createObjectStore('meta'); r.result.createObjectStore('settings'); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { dbP = null; }; d.onversionchange = () => { d.close(); dbP = null; }; res(d); }; r.onerror = () => rej(r.error);
  });
}
async function put(store: string, key: string, v: unknown) {
  const d = await db();
  await new Promise<void>((res, rej) => { const tx = d.transaction(store, 'readwrite'); tx.objectStore(store).put(v, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}
async function get<T>(store: string, key: string): Promise<T | undefined> {
  const d = await db();
  return new Promise((res, rej) => { const tx = d.transaction(store, 'readonly'); const r = tx.objectStore(store).get(key); r.onsuccess = () => res(r.result as T); r.onerror = () => rej(r.error); });
}

const CITY_KEYS = ['name', 'mode', 'money', 'taxes', 'serviceBudget', 'loans', 'day', 'tod', 'milestone', 'notices', 'noticeId', 'peakPop', 'policies', 'priceIndex', 'wageIndex', 'inflation', 'phase', 'phaseMonths', 'seasonLock', 'todLock', 'ai', 'signalMode', 'life'] as const;

export async function saveGame(g: Game, slot: Slot): Promise<void> {
  const c = g.c, t = g.t;
  const city: Record<string, unknown> = {};
  for (const k of CITY_KEYS) city[k] = JSON.parse(JSON.stringify((c as unknown as Record<string, unknown>)[k]));
  city.history = c.st.history.slice(); city.rng = c.rng.state;
  const meta: SaveMeta = { slot, name: c.name, mode: c.mode, pop: c.st.pop, money: Math.round(c.money), date: c.dateString(), saved: Date.now(), version: GAME_VERSION };
  const data: SaveData = {
    ...meta, seed: t.seed, preset: t.preset, h: t.h.slice(), trees: t.trees.slice(), temp: t.temp.slice(), moist: t.moist.slice(),
    road: c.road.slice(), zone: c.zone.slice(), owned: c.owned.slice(), tunnelH: c.tunnelH.slice(), realEstate: c.st.realEstate,
    buildings: c.buildings.filter(Boolean).map((b) => ({ ...b!, why: [] })), props: c.props.slice(), nextProp: c.nextProp,
    lz: JSON.parse(JSON.stringify(c.lz.toJSON())), wx: JSON.parse(JSON.stringify(c.wx.toJSON())), tr: JSON.parse(JSON.stringify(c.tr.toJSON())),
    city, cam: { x: g.cam.target.x, z: g.cam.target.z, dist: g.cam.dist, yaw: g.cam.yaw, pitch: g.cam.pitch },
  };
  await put('saves', slot, data);
  await put('meta', slot, meta);
}

export async function listSaves(): Promise<SaveMeta[]> {
  const out: SaveMeta[] = [];
  for (const s of SLOTS) { try { const m = await get<SaveMeta>('meta', s); if (m) out.push(m); } catch { /* ignore */ } }
  return out;
}

export async function loadGame(g: Game, slot: Slot): Promise<boolean> {
  const d = await get<SaveData>('saves', slot);
  if (!d) return false;
  const t = g.t;
  t.seed = d.seed; t.preset = d.preset; t.h.set(d.h); t.trees.set(d.trees); t.temp.set(d.temp); t.moist.set(d.moist);
  t.dirty = []; t.markDirty(0, 0, 255, 255); t.treesDirty = true;
  const c = new City(t);
  c.road.set(d.road); c.zone.set(d.zone);
  if (d.owned) c.owned.set(d.owned); else c.owned.fill(1); // older saves: everything owned
  if (d.tunnelH) c.tunnelH.set(d.tunnelH);
  if (d.realEstate) c.st.realEstate = d.realEstate;
  const cc = c as unknown as Record<string, unknown>;
  for (const k of CITY_KEYS) if (d.city[k] !== undefined) cc[k] = d.city[k];
  while (c.taxes.length < 7) c.taxes.push(9);
  c.ai = { ...newAi(), ...(c.ai || {}) };
  c.life = Object.assign({ dens: 1, events: true, news: true }, c.life || {});
  c.st.history = (d.city.history as City['st']['history']) || [];
  c.rng.state = (d.city.rng as number) || 1;
  for (const raw of d.buildings as City['buildings']) {
    const b = raw!;
    while (c.buildings.length <= b.id) c.buildings.push(null);
    c.buildings[b.id] = { ...b, why: [] };
    for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) c.bld[z * 256 + x] = b.id;
  }
  c.props = d.props as City['props']; c.nextProp = d.nextProp || c.props.length + 1;
  c.lz.load(d.lz); c.wx.load(d.wx); c.tr.load(d.tr);
  c.computeAccess();
  g.c = c;
  g.attach();
  g.sim.recount(); // statistics immediately (without advancing time)
  g.cam.jump(d.cam.x, d.cam.z, d.cam.dist); g.cam.yaw = d.cam.yaw; g.cam.pitch = d.cam.pitch; g.cam.snap();
  return true;
}

export async function saveSetting(k: string, v: unknown) { try { await put('settings', k, v); } catch { /* private mode */ } }
export async function loadSetting<T>(k: string): Promise<T | undefined> { try { return await get<T>('settings', k); } catch { return undefined; } }
