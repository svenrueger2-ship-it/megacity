// Phase 6: weather with 3-day forecast and consequences (traffic speed, transit use, park & tourist
// visitors, wind/solar power, water demand), plus city events: thunderstorm fires, storm damage,
// power outages, heat waves, city festivals and flu waves.

import type { City } from './city';
import { SVC } from './defs';
import { N } from '../config';

export type WType = 'sonnig' | 'heiter' | 'bewoelkt' | 'regen' | 'gewitter' | 'schnee' | 'nebel' | 'sturm' | 'hitze';
export const WEATHER: Record<WType, { name: string; icon: string; svg: string; rain: number; snow: number; fog: number; cloud: number; wind: number }> = {
  sonnig: { name: 'Sonnig', icon: '☀️', svg: 'sun', rain: 0, snow: 0, fog: 0, cloud: 0, wind: 0.2 },
  heiter: { name: 'Heiter', icon: '🌤️', svg: 'cloudsun', rain: 0, snow: 0, fog: 0, cloud: 0.3, wind: 0.3 },
  bewoelkt: { name: 'Bewölkt', icon: '☁️', svg: 'cloud', rain: 0, snow: 0, fog: 0.1, cloud: 0.75, wind: 0.45 },
  regen: { name: 'Regen', icon: '🌧️', svg: 'rain', rain: 0.75, snow: 0, fog: 0.25, cloud: 0.9, wind: 0.5 },
  gewitter: { name: 'Gewitter', icon: '⛈️', svg: 'storm', rain: 1, snow: 0, fog: 0.3, cloud: 1, wind: 0.8 },
  schnee: { name: 'Schnee', icon: '🌨️', svg: 'snow', rain: 0, snow: 0.8, fog: 0.35, cloud: 0.85, wind: 0.4 },
  nebel: { name: 'Nebel', icon: '🌫️', svg: 'fog', rain: 0, snow: 0, fog: 1, cloud: 0.6, wind: 0.05 },
  sturm: { name: 'Sturm', icon: '🌪️', svg: 'wind', rain: 0.55, snow: 0, fog: 0.2, cloud: 0.95, wind: 1 },
  hitze: { name: 'Hitzewelle', icon: '🥵', svg: 'heat', rain: 0, snow: 0, fog: 0, cloud: 0, wind: 0.1 },
};
/** weights per season (winter, spring, summer, autumn) */
const P: Record<WType, number[]> = {
  sonnig: [2, 4, 6, 3], heiter: [3, 5, 5, 4], bewoelkt: [6, 4, 2, 6], regen: [2, 5, 2, 6], gewitter: [0, 1.5, 2.5, 0.5],
  schnee: [6, 0.5, 0, 0.6], nebel: [3, 1, 0.2, 3], sturm: [1, 0.6, 0.3, 1.6], hitze: [0, 0, 2, 0],
};
const BASE_T = [1, 12, 23, 11];
export interface Day { type: WType; temp: number; len: number }
export interface CityEvent { id: string; name: string; desc: string; days: number; kind: 'good' | 'bad' | 'info' }

export class Weather {
  cur: Day = { type: 'heiter', temp: 18, len: 3 };
  forecast: Day[] = [];
  events: CityEvent[] = [];
  /** snow lying on the ground 0..1 */
  snowCover = 0;
  /** remaining days of the current weather spell */
  left = 3;
  version = 0;
  private fire?: Float32Array;

  constructor(public c: City) {}
  /** simulation panel: fixed weather ('' = natural weather) */
  lock: WType | '' = '';
  toJSON() { return { cur: this.cur, forecast: this.forecast, events: this.events, snowCover: this.snowCover, left: this.left, lock: this.lock }; }
  /** fix the weather (or release it with '') – takes effect immediately */
  setLock(type: WType | '') {
    this.lock = type;
    if (!type) { this.left = 1; this.forecast = []; this.version++; return; }
    const base = [1, 12, 23, 11][this.c.season];
    const temp = type === 'hitze' ? 34 : type === 'schnee' ? Math.min(base, -3) : type === 'regen' || type === 'sturm' ? base - 3 : type === 'sonnig' ? base + 2 : base;
    this.cur = { type, temp, len: 99 }; this.left = 99; this.forecast = [];
    if (type === 'schnee') this.snowCover = Math.max(this.snowCover, 0.7); else if (temp > 2) this.snowCover = 0;
    this.version++; this.announce();
  }
  load(d?: ReturnType<Weather['toJSON']>) { if (!d) { this.forecast = []; this.events = []; this.snowCover = 0; return; } Object.assign(this, d); this.version++; }

  private roll(season: number): Day {
    const r = this.c.rng;
    let tot = 0; for (const k in P) tot += P[k as WType][season];
    let x = r.next() * tot, type: WType = 'heiter';
    for (const k in P) { x -= P[k as WType][season]; if (x <= 0) { type = k as WType; break; } }
    let temp = BASE_T[season] + (r.next() - 0.5) * 10;
    if (type === 'hitze') temp = 31 + r.next() * 6; if (type === 'schnee') temp = Math.min(temp, -1 - r.next() * 6);
    if (type === 'regen' || type === 'sturm') temp -= 3; if (type === 'sonnig') temp += 2;
    if (temp > 1 && type === 'schnee') type = 'regen';
    if (temp < 0 && type === 'regen') type = 'schnee';
    return { type, temp: Math.round(temp), len: 2 + Math.floor(r.next() * (type === 'hitze' || type === 'gewitter' || type === 'sturm' ? 3 : 6)) };
  }
  get w() { return WEATHER[this.cur.type]; }

  /** daily update: weather change + consequences + events */
  day(fire?: Float32Array) {
    const c = this.c, season = c.season; this.fire = fire;
    if (!this.lock) while (this.forecast.length < 3) this.forecast.push(this.roll(season));
    if (this.lock) { this.cur.type = this.lock; this.left = 99; }
    else if (--this.left <= 0) { this.cur = this.forecast.shift()!; this.left = this.cur.len; this.forecast.push(this.roll(season)); this.version++; this.announce(); }
    // snow lies when it is cold
    const w = this.w;
    this.snowCover = Math.max(0, Math.min(1, this.snowCover + w.snow * 0.25 - (this.cur.temp > 2 ? 0.18 : 0.02) - w.rain * 0.1));
    this.eventsDay();
  }
  private announce() {
    const c = this.c, t = this.cur.type;
    if (t === 'sturm') c.notify('Sturmwarnung! Windräder liefern mehr Strom, aber es drohen Schäden.', 'warn');
    else if (t === 'gewitter') c.notify('Gewitter ziehen auf – Blitzschlag kann Brände auslösen.', 'warn');
    else if (t === 'hitze') c.notify(`Hitzewelle mit ${this.cur.temp} °C – mehr Wasserverbrauch, Freibäder und Parks sind voll.`, 'info');
    else if (t === 'schnee') c.notify(this.plowCoverage() > 0.6 ? 'Schneefall – der Winterdienst räumt die Straßen.' : 'Schneefall! Ohne Winterdienst wird der Verkehr sehr langsam.', 'warn');
    else if (t === 'nebel') c.notify('Dichter Nebel – Verkehr langsamer, Flugverkehr eingeschränkt.', 'info');
  }

  // ------------------------------------------------------------------ effects (multipliers)
  /** share of road cells covered by snow plough depots */
  plowCoverage(): number {
    const c = this.c; let cov = 0, tot = 0;
    const plows = c.buildings.filter((b) => b && b.kind === 'svc' && b.svc === 'snowplow');
    if (!plows.length) return 0;
    for (let i = 0; i < N * N; i += 7) { if (!c.road[i]) continue; tot++; const x = i % N, z = (i / N) | 0; if (plows.some((b) => Math.abs(b!.x - x) + Math.abs(b!.z - z) < SVC.snowplow.radius)) cov++; }
    return tot ? cov / tot : 0;
  }
  private plowCache = { day: -1, v: 0 };
  plow() { if (this.plowCache.day !== this.c.day) this.plowCache = { day: this.c.day, v: this.plowCoverage() }; return this.plowCache.v; }
  trafficSpeed(): number {
    const w = this.w;
    let f = 1 - w.rain * 0.15 - w.fog * 0.2 - (this.cur.type === 'sturm' ? 0.15 : 0);
    if (this.snowCover > 0.05) f -= this.snowCover * 0.45 * (1 - this.plow() * 0.8);
    return Math.max(0.4, f);
  }
  /** extra share of trips taken by public transport */
  transitBonus(): number { return this.w.rain * 0.18 + this.w.snow * 0.2 + (this.cur.type === 'sturm' ? 0.15 : 0) + (this.cur.type === 'hitze' ? 0.05 : 0); }
  /** outdoor visitors (parks, zoos, tourists) */
  outdoor(): number { return ({ sonnig: 1.15, heiter: 1.1, bewoelkt: 0.95, regen: 0.55, gewitter: 0.35, schnee: 0.6, nebel: 0.85, sturm: 0.25, hitze: 1.05 } as Record<WType, number>)[this.cur.type]; }
  windPower(): number { return 0.75 + this.w.wind * 0.85; }
  solarPower(): number { return 1.15 - this.w.cloud * 0.6; }
  waterUse(): number { return this.cur.type === 'hitze' ? 1.3 : this.cur.temp > 25 ? 1.12 : 1; }
  happiness(): number { return this.cur.type === 'hitze' ? -4 : this.cur.type === 'sonnig' ? 2 : this.cur.type === 'sturm' ? -2 : 0; }
  hasEvent(id: string) { return this.events.some((e) => e.id === id); }

  // ------------------------------------------------------------------ events
  private eventsDay() {
    const c = this.c, r = c.rng, st = c.st;
    for (const e of this.events) e.days--;
    const ended = this.events.filter((e) => e.days <= 0);
    for (const e of ended) c.notify(`${e.name} ist vorbei.`, 'info');
    this.events = this.events.filter((e) => e.days > 0);
    const blds = c.buildings.filter((b) => b && b.kind === 'zone' && !b.abandoned);
    // lightning → fire (fire stations put it out)
    if (this.cur.type === 'gewitter' && blds.length && r.chance(0.25)) {
      const b = r.pick(blds)!;
      if ((this.fire?.[b.z * N + b.x] || 0) > 0.25) c.notify('Blitzeinschlag – die Feuerwehr hat den Brand schnell gelöscht.', 'info');
      else { b.abandoned = true; b.why = [['Abgebrannt nach Blitzeinschlag', -100]]; c.buildVersion++; c.notify('Blitzeinschlag! Ein Gebäude ist abgebrannt – baue Feuerwachen in der Nähe.', 'bad'); }
    }
    // storm → fallen trees, power outage
    if (this.cur.type === 'sturm') {
      if (r.chance(0.5)) { let n = 0; for (let k = 0; k < 400; k++) { const i = Math.floor(r.next() * N * N); if (c.t.trees[i]) { c.t.trees[i] = 0; n++; } } if (n) { c.t.treesDirty = true; c.notify(`Sturm hat ${n} Bäume umgeworfen.`, 'warn'); } }
      if (!this.hasEvent('blackout') && r.chance(0.12)) this.events.push({ id: 'blackout', name: 'Stromausfall', desc: 'Sturmschäden an Leitungen: 30 % weniger Strom', days: 2, kind: 'bad' }), c.notify('Stromausfall durch Sturmschäden!', 'bad');
    }
    // flu wave in winter
    if (c.season === 0 && st.pop > 800 && !this.hasEvent('flu') && r.chance(0.01)) { this.events.push({ id: 'flu', name: 'Grippewelle', desc: 'Mehr Kranke: Gesundheitsversorgung wird knapp', days: 8, kind: 'bad' }); c.notify('Grippewelle – Kliniken und Krankenhäuser sind stark gefragt.', 'warn'); }
    // city festival in summer
    if ((c.season === 2 || c.season === 1) && st.pop > 1500 && !this.hasEvent('fest') && r.chance(0.012) && (this.cur.type === 'sonnig' || this.cur.type === 'heiter')) { this.events.push({ id: 'fest', name: 'Stadtfest', desc: 'Musik, Stände, Feuerwerk: +40 % Touristen, +5 Zufriedenheit', days: 4, kind: 'good' }); c.notify(`Stadtfest in ${c.name}! Touristen strömen in die Stadt.`, 'good'); }
    // marathon on sunny spring/autumn day
    if ((c.season === 1 || c.season === 3) && st.pop > 3000 && !this.hasEvent('marathon') && r.chance(0.006)) { this.events.push({ id: 'marathon', name: 'Stadtmarathon', desc: 'Tausende Läufer: +20 % Touristen, Straßen etwas voller', days: 1, kind: 'good' }); c.notify('Heute ist Stadtmarathon!', 'good'); }
  }
  /** tourist multiplier from weather & events */
  tourism(): number { return this.outdoor() * (this.hasEvent('fest') ? 1.4 : 1) * (this.hasEvent('marathon') ? 1.2 : 1); }
}
