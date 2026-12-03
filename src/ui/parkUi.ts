// UI for phase 4/5: theme park & zoo build trays, coaster builder, venue management (tickets, staff,
// ratings, guest thoughts), ride/shop settings, enclosures, animals and guest profiles.

import type { Game } from '../game/game';
import type { Hud } from './hud';
import { icon } from './icons';
import { SERVICES, SVC } from '../city/defs';
import { hasEntrance } from '../city/city';
import type { Building } from '../city/city';
import { THEMES, COASTER_TYPES, COASTER, PIECES, PieceId, BIOMES, BIOME, SPECIES, SPEC, ITEMS, ItemId, STAFF, FOOD_NAMES, POND_SPECIES } from '../park/defs';
import { pieceRule, pieceCost, CoasterStats } from '../park/coaster';
import { ANIMAL_NEEDS, defaultPk, isPath } from '../park/leisure';
import { venueGraph } from '../park/venues';
import { audio } from '../audio';

const eur = (v: number) => Math.round(v).toLocaleString('de-DE') + ' €';
const num = (v: number) => Math.round(v).toLocaleString('de-DE');
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector(sel) as T;
export const PARK_ICON: Record<string, string> = {
  parkgate: 'ticket', zoogate: 'paw', carousel: 'ferris', teacups: 'cups', bumper: 'car2', chairswing: 'swing', ferris: 'ferris', pirate: 'ship', droptower: 'droptower',
  foodstall: 'burger', drinkstall: 'cup', icecream: 'icecream', souvenir: 'gift', toilets: 'wc', restaurant: 'burger', stage: 'stage',
  vetclinic: 'medic', petting: 'goat', reptile: 'lizard', aquarium: 'fish', minigolf: 'golf', playground: 'slide', climbing: 'rope', gokart: 'car2',
};
const PIECE_ICON: Record<string, string> = { straight: '↑', up: '⤴', down: '⤵', left: '↰', right: '↱', left3: '⟲', right3: '⟳', bleft: '◣', bright: '◢', loop: '⭮', cork: '🌀', booster: '⚡', brake: '⏸' };
const bar = (label: string, v: number, max = 10, bad = false) => `<div class="meter"><span>${label}</span><div><i style="width:${Math.min(100, v / max * 100)}%" class="${bad ? (v / max > 0.7 ? 'neg' : v / max > 0.45 ? 'warn' : '') : v / max < 0.35 ? 'neg' : v / max < 0.6 ? 'warn' : ''}"></i></div><b>${max === 10 ? v.toFixed(1) : Math.round(v)}</b></div>`;

export class ParkUi {
  theme = 0;
  coasterType = 'family';
  biome: typeof BIOMES[number]['id'] = 'grasland';
  chain = false;
  buySp = '';
  /** touch: piece shown as preview, next tap builds it */
  armed = '';
  constructor(public hud: Hud, public g: Game) {}

  // ------------------------------------------------------------------ build trays
  tray(cat: 'freizeitpark' | 'zoo', card: (key: string, ic: string, name: string, sub: string, active: boolean, locked?: string, color?: string) => string): string {
    const g = this.g, c = g.c, t = g.tool;
    const svcCard = (id: string) => { const s = SVC[id]; return card('s' + id, PARK_ICON[id] || 'ferris', s.name, eur(c.price(s.cost)), t.kind === 'svc' && t.id === id, c.svcUnlocked(id) ? '' : `ab ${s.unlock} Einw.`); };
    const themes = `<div class="trow small themes"><span class="muted">Thema:</span>${THEMES.map((th) => `<button class="chip ${this.theme === th.id ? 'on' : ''}" data-theme="${th.id}"><i class="sw" style="background:#${th.second.toString(16).padStart(6, '0')}"></i>${th.name}</button>`).join('')}</div>`;
    const path = card('r4', 'walk', 'Parkweg', `${c.price(40)} €/Feld`, t.kind === 'road' && t.road === 4);
    if (cat === 'freizeitpark') {
      const rides = SERVICES.filter((s) => s.cat === 'freizeitpark' && s.pk!.kind === 'ride').map((s) => svcCard(s.id)).join('');
      const shops = SERVICES.filter((s) => s.cat === 'freizeitpark' && s.pk!.kind !== 'ride' && s.pk!.kind !== 'gate').map((s) => svcCard(s.id)).join('');
      const coasters = COASTER_TYPES.map((ct) => card('C' + ct.id, 'coaster', ct.name, eur(c.price(ct.stationCost)) + ' + Strecke', t.kind === 'coaster' && t.type === ct.id, c.sandbox || c.peakPop >= ct.unlock ? '' : `ab ${ct.unlock} Einw.`)).join('');
      return `<div class="trow">${svcCard('parkgate')}${path}<span class="sep"></span>${coasters}<span class="sep"></span>${rides}<span class="sep"></span>${shops}</div>${themes}`;
    }
    const encl = BIOMES.map((b) => card('E' + b.id, 'fence', `Gehege ${b.name}`, 'aufziehen', t.kind === 'encl' && t.biome === b.id, '', '#' + b.ground.toString(16).padStart(6, '0'))).join('');
    const zoo = SERVICES.filter((s) => s.cat === 'zoo' && s.id !== 'zoogate').map((s) => svcCard(s.id)).join('');
    const extra = SERVICES.filter((s) => s.cat === 'freizeit').map((s) => svcCard(s.id)).join('');
    const shops = ['foodstall', 'drinkstall', 'icecream', 'souvenir', 'toilets', 'restaurant'].map(svcCard).join('');
    return `<div class="trow">${svcCard('zoogate')}${path}<span class="sep"></span>${encl}<span class="sep"></span>${zoo}<span class="sep"></span>${extra}<span class="sep"></span>${shops}</div>${themes}`;
  }
  /** hint row under the tray for park tools */
  toolHint(): string {
    const t = this.g.tool;
    if (t.kind === 'coaster') { const T = COASTER[t.type]; return `<div class="trow small"><button class="chip" id="rotbtn">${icon('rotate', 16)} Fahrtrichtung (R)</button><span class="muted">${T.desc}. Station (3 Felder) an einen Parkweg setzen, danach Stück für Stück bauen und zur Station zurückführen.</span></div>`; }
    if (t.kind === 'encl') return `<div class="trow small"><span class="muted">${BIOME[t.biome].name}: Rechteck aufziehen (3×3 bis 16×16 Felder). Ein Besucherweg muss am Zaun entlangführen.</span></div>`;
    return '';
  }
  bindTray(el: HTMLElement) {
    el.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => b.onclick = () => {
      this.theme = +b.dataset.theme!; audio.sfx('click');
      const t = this.g.tool; if (t.kind === 'svc' || t.kind === 'coaster') { t.theme = this.theme; }
      this.hud.renderTray();
    });
  }

  // ------------------------------------------------------------------ inspectors
  /** returns html for park related selections (or null) */
  inspect(close: string): string | null {
    const g = this.g, s = g.selected, c = g.c;
    if (!s) return null;
    if (s.kind === 'building' && s.b.kind === 'svc' && SVC[s.b.svc]?.pk) return SVC[s.b.svc].pk!.kind === 'gate' ? this.venueHtml(s.b, close) : this.attractionHtml(s.b, close);
    if (s.kind === 'coaster') { const co = c.lz.coasters.find((k) => k.id === s.id); return co ? this.coasterHtml(co, close) : `<header>${icon('coaster')}<h2>Achterbahn</h2>${close}</header><p class="muted">Abgerissen.</p>`; }
    if (s.kind === 'encl') { const e = c.lz.enclosures.find((k) => k.id === s.id); return e ? this.enclHtml(e, close) : `<header>${icon('fence')}<h2>Gehege</h2>${close}</header><p class="muted">Abgerissen.</p>`; }
    if (s.kind === 'animal') return this.animalHtml(s.id, close);
    if (s.kind === 'guest') return this.guestHtml(s.id, close);
    return null;
  }

  private venueHtml(b: Building, close: string) {
    const g = this.g, c = g.c, v = c.lz.venueFor(b);
    const vg = venueGraph(c).list.find((x) => x.gate.id === b.id);
    const here = g.live.guests.filter((x) => vg && x.venue === vg.idx).length;
    const d = v.days, last7 = d.slice(-7), avgG = last7.length ? last7.reduce((s, x) => s + x.g, 0) / last7.length : 0;
    const inc = d.reduce((s, x) => s + x.i, 0), exp = d.reduce((s, x) => s + x.e, 0);
    const ct = vg?.contents;
    const nAnimals = ct ? c.lz.animals.filter((a) => ct.encl.some((e) => e.id === a.encl)).length : 0;
    const rides = ct ? ct.rides.length + ct.coasters.length : 0;
    const staffRec: Record<string, number> = { mechanic: Math.ceil(rides / 6), janitor: Math.ceil(avgG / 40), keeper: Math.ceil(nAnimals / 10), vet: nAnimals ? Math.max(1, Math.ceil(nAnimals / 25)) : 0 };
    const staffRows = STAFF.filter((st) => v.kind === 'zoo' || nAnimals ? true : st.id === 'mechanic' || st.id === 'janitor').map((st) => `<div class="staff"><div><b>${st.name}</b><small>${eur(st.wage * c.priceIndex)}/Monat · empfohlen ${staffRec[st.id]}${st.id === 'vet' && !ct?.vets ? ' · braucht Tierklinik' : ''}</small></div><button class="ib" data-staff="${st.id}" data-d="-1">−</button><b class="cnt ${v.staff[st.id] < staffRec[st.id] ? 'neg' : ''}">${v.staff[st.id]}</b><button class="ib" data-staff="${st.id}" data-d="1">+</button></div>`).join('');
    const TH: Record<string, string> = { great: 'Begeistert von Fahrten', ok: 'Fahrten okay', intense: 'Zu wilde Fahrten', sick: 'Übelkeit', hungry: 'Hunger – zu wenig Essen', thirsty: 'Durst – zu wenig Getränke', toilet: 'Keine Toiletten', expensive: 'Zu teuer', queue: 'Lange Schlangen', animals: 'Begeistert von den Tieren', sadAnimals: 'Traurige Tiere', dirty: 'Park schmutzig', theme: 'Tolle Gestaltung', tired: 'Müde', broke: 'Geld alle', nothing: 'Langweilig', 'Eintritt zu teuer': 'Eintritt zu teuer (nicht reingegangen)' };
    const th = Object.entries(v.thoughts).filter(([k]) => k[0] !== '_').sort((a, b2) => b2[1] - a[1]).slice(0, 6);
    const pop = (t: { co?: { riders: number }; b?: Building; e?: { id: number } }) => t.co ? t.co.riders : t.b ? (t.b.pk?.riders || 0) : c.lz.animals.filter((a) => a.encl === t.e!.id).length * 50;
    const attractions = vg ? vg.targets.filter((t) => t.b || t.co || t.e).sort((a, b2) => pop(b2) - pop(a)).map((t, rank) => {
      const stat = t.co ? `${num(t.co.riders)} Fahrgäste · ${eur(t.co.income)}` : t.b ? `${num(t.b.pk?.riders || 0)} · ${eur(t.b.pk?.income || 0)}` : `${c.lz.animals.filter((a) => a.encl === t.e!.id).length} Tiere`;
      const bad = t.co ? (!t.co.open ? ' · geschlossen' : t.co.down ? ' · Panne' : '') : t.b ? (t.b.pk?.closed ? ' · geschlossen' : t.b.pk?.down ? ' · Panne' : '') : '';
      return `<button class="slot" data-sel="${t.co ? 'c' + t.co.id : t.e ? 'e' + t.e.id : 'b' + t.b!.id}"><b>${rank + 1}. ${t.name}${bad}</b><small>${stat}</small></button>`;
    }).join('') : '';
    return `<header>${icon(v.kind === 'zoo' ? 'paw' : 'ticket')}<h2>${v.name}</h2>${close}</header>
      ${!vg || vg.entry < 0 ? '<div class="alert bad">Kein Parkweg am Eingang – Besucher können nicht hinein. Baue einen Fußweg vom Tor aus.</div>' : !vg.targets.length ? '<div class="alert">Noch keine Attraktionen an den Wegen. Baue Fahrgeschäfte, Stände, Gehege oder Achterbahnen direkt an die Parkwege.</div>' : ''}
      <div class="grid2">
        <div class="tile"><small>Besucher jetzt</small><b>${num(here)}</b></div><div class="tile"><small>Besucher pro Tag</small><b>${num(avgG)}</b></div>
        <div class="tile"><small>Bewertung</small><b>${Math.round(v.rating)} / 100</b></div><div class="tile"><small>Sauberkeit</small><b>${Math.round(v.clean)} %</b></div>
        <div class="tile"><small>Einnahmen 30 Tage</small><b class="pos">${eur(inc)}</b></div><div class="tile"><small>Kosten 30 Tage</small><b class="neg">${eur(exp)}</b></div>
      </div>
      <div class="kv"><span>Gewinn 30 Tage</span><b class="${inc - exp >= 0 ? 'pos' : 'neg'}">${eur(inc - exp)}</b></div>
      <div class="kv"><span>Möglicher Andrang</span><b>${num(v.potential)} Gäste/Tag</b></div>
      <div class="slider"><span>Eintritt</span><input type="range" min="0" max="80" step="1" value="${v.ticket}" id="ticket"><b>${eur(v.ticket)}</b></div>
      <p class="muted small">Faire Preise bringen mehr Besucher. Bewertung steigt mit spannenden Attraktionen, Tieren, Themenbereichen, genug Essen/Toiletten und Sauberkeit.</p>
      <h3>Personal</h3>${staffRows}
      <h3>Was Besucher denken</h3>${th.length ? th.map(([k, n]) => `<div class="kv"><span>${TH[k] || k}</span><b>${n}</b></div>`).join('') : '<p class="muted small">Noch keine Besucher.</p>'}
      <h3>Beliebtheit der Attraktionen (${vg?.targets.length || 0})</h3><div class="col">${attractions || '<p class="muted small">Keine.</p>'}</div>
      <div class="slider" style="margin-top:10px"><span>Name</span><input type="text" id="vname" value="${v.name.replace(/"/g, '&quot;')}" maxlength="32"></div>
      <button class="btn danger" id="demolish">${icon('bulldoze', 16)} Eingang abreißen</button>`;
  }

  private attractionHtml(b: Building, close: string) {
    const c = this.g.c, s = SVC[b.svc], pk = s.pk!, st = b.pk ||= defaultPk(b);
    const isRide = pk.kind === 'ride' || pk.kind === 'show' || pk.kind === 'zoohouse' || pk.kind === 'extra';
    const venue = venueGraph(c).list.find((v) => v.targets.some((t) => t.b === b));
    const themes = `<div class="trow wrap">${THEMES.map((th) => `<button class="chip ${b.variant === th.id ? 'on' : ''}" data-rtheme="${th.id}">${th.name}</button>`).join('')}</div>`;
    return `<header>${icon(PARK_ICON[b.svc] || 'ferris')}<h2>${s.name}</h2>${close}</header>
      <p class="muted">${s.desc}</p>
      ${!venue && s.pk!.kind !== 'extra' ? '<div class="alert">Nicht mit einem Park- oder Zoo-Eingang verbunden – Parkweg zum Eingang bauen.</div>' : ''}
      ${!venue && s.pk!.kind === 'extra' ? '<p class="muted small">Steht frei in der Stadt: wirkt als Freizeitangebot für die Anwohner. An einem Parkweg mit Eingang wird es auch von Parkbesuchern genutzt.</p>' : ''}
      ${st.down ? '<div class="alert bad">Panne – Mechaniker reparieren …</div>' : ''}
      ${hasEntrance(b.svc) ? (c.entranceConnected(b) ? `<div class="kv"><span>Eingang</span><b class="pos">mit Weg verbunden · ${this.g.live.waiting('b' + b.id)} in der Schlange</b></div>` : '<div class="alert bad">Eingang nicht angeschlossen – baue einen Parkweg bis zum roten Eingangstor (oder versetze den Eingang).</div>') + `<button class="btn" id="rentr">${icon('route', 16)} Eingang versetzen</button>` : ''}
      ${isRide && pk.excitement !== undefined ? bar('Spannung', pk.excitement + (b.variant ? 0.5 : 0)) + bar('Intensität', pk.intensity || 0, 10, true) + bar('Übelkeit', pk.nausea || 0, 10, true) : ''}
      ${isRide ? `<div class="kv"><span>Kapazität</span><b>${pk.seats} Gäste je Runde · ${pk.cycle} s</b></div>` : ''}
      ${pk.hunger ? `<div class="kv"><span>Sättigung</span><b>${pk.hunger}</b></div>` : ''}${pk.thirst ? `<div class="kv"><span>Durstlöscher</span><b>${pk.thirst}</b></div>` : ''}
      ${pk.kind !== 'toilet' && pk.kind !== 'vet' ? `<div class="slider"><span>Preis</span><input type="range" min="0" max="${isRide ? 20 : 30}" step="0.5" value="${st.price}" id="rprice"><b>${st.price.toFixed(2).replace('.', ',')} €</b></div>` : ''}
      <div class="kv"><span>${isRide ? 'Fahrten / Besuche' : 'Verkäufe'}</span><b>${num(st.riders)}</b></div>
      <div class="kv"><span>Einnahmen gesamt</span><b>${eur(st.income)}</b></div>
      ${isRide ? `<div class="kv"><span>Zuverlässigkeit</span><b>${Math.round(st.rel)} %</b></div>` : ''}
      <div class="kv"><span>Unterhalt</span><b>${eur(s.upkeep * c.priceIndex)}/Monat</b></div>
      <button class="btn" id="ropen">${icon(st.closed ? 'play' : 'pause', 16)} ${st.closed ? 'Öffnen' : 'Schließen'}</button>
      <h3>Thema</h3>${themes}
      <button class="btn danger" id="demolish">${icon('bulldoze', 16)} Abreißen (+${eur(s.cost * 0.4)})</button>`;
  }

  private statsHtml(st: CoasterStats) {
    return `${bar('Spannung', st.excitement)}${bar('Intensität', st.intensity, 10, true)}${bar('Übelkeit', st.nausea, 10, true)}
      <div class="grid2">
        <div class="tile"><small>Höchstgeschw.</small><b>${Math.round(st.maxSpeed)} km/h</b></div><div class="tile"><small>Fahrzeit</small><b>${Math.round(st.duration)} s</b></div>
        <div class="tile"><small>Max. G-Kraft</small><b class="${st.maxG > 5 ? 'neg' : ''}">${st.maxG.toFixed(2)} g</b></div><div class="tile"><small>Min. G (Airtime)</small><b class="${st.minG < -1.5 ? 'neg' : ''}">${st.minG.toFixed(2)} g</b></div>
        <div class="tile"><small>Seitenkräfte</small><b class="${st.maxLat > 2.2 ? 'neg' : ''}">${st.maxLat.toFixed(2)} g</b></div><div class="tile"><small>Airtime</small><b>${st.airtime.toFixed(1)} s</b></div>
        <div class="tile"><small>Länge</small><b>${Math.round(st.length)} m</b></div><div class="tile"><small>Höhe</small><b>${Math.round(st.maxHeight)} m</b></div>
        <div class="tile"><small>Überschläge</small><b>${st.inversions}</b></div><div class="tile"><small>Abfahrten</small><b>${st.drops} (max. ${Math.round(st.maxDrop)} m)</b></div>
      </div>
      <div class="kv"><span>Kapazität</span><b>${num(st.capacity)} Gäste/Stunde</b></div>`;
  }
  private coasterHtml(co: import('../park/coaster').Coaster, close: string) {
    const c = this.g.c, T = COASTER[co.type], lz = c.lz;
    const end = lz.endOf(co), stc = co.start;
    const head = `<header>${icon('coaster')}<h2>${co.name}</h2>${close}</header><p class="muted small">${T.name} · Thema ${THEMES[co.theme].name}</p>`;
    const st = co.stats;
    if (!co.closed) {
      const dx = Math.round((stc.x - end.x) / 8), dz = Math.round((stc.z - end.z) / 8), dh = Math.round(stc.y - end.y);
      const btns = PIECES.filter((p) => p.id !== 'station').map((p) => {
        const rule = pieceRule(co.type, p.id, end);
        return `<button class="piece ${rule ? 'off' : ''}" data-piece="${p.id}" title="${rule || p.desc}"><i>${PIECE_ICON[p.id]}</i><b>${p.name}</b><small>${eur(c.price(pieceCost(co.type, p.id) * (this.chain ? 1.4 : 1)))}</small></button>`;
      }).join('');
      return `${head}
        <div class="alert">Baumodus: Teile anhängen, bis die Strecke wieder an der Station ankommt. Gelber Strich = Vorschau, Pfeil = offenes Ende.</div>
        <div class="kv"><span>Teile</span><b>${co.pieces.length}</b></div>
        <div class="kv"><span>Neigung jetzt</span><b>${['steil bergab', 'bergab', 'leicht bergab', 'flach', 'leicht bergauf', 'bergauf', 'steil bergauf'][end.slope + 3]}</b></div>
        <div class="kv"><span>Höhe über Station</span><b>${Math.round(end.y - stc.y)} m</b></div>
        <div class="kv"><span>Abstand zur Station</span><b>${Math.round(Math.hypot(dx, dz))} Felder · Höhe ${dh >= 0 ? '+' : ''}${dh} m${end.dir === stc.dir ? ' · gleiche Richtung' : ''}</b></div>
        ${st ? `<div class="kv"><span>Tempo am Ende (Testrechnung)</span><b class="${st.fail && st.fail.includes('rollt') ? 'neg' : ''}">${st.fail && st.fail.includes('rollt') ? 'Zug bleibt stehen!' : Math.round(st.maxSpeed) + ' km/h max'}</b></div>` : ''}
        <label class="toggle"><input type="checkbox" id="chain" ${this.chain ? 'checked' : ''}> Kettenlift (zieht den Zug bergauf, +40 % Kosten)</label>
        <div class="pieces">${btns}</div>
        <div class="trow"><button class="btn" id="undopiece">${icon('undo', 16)} Letztes Teil entfernen</button></div>
        <button class="btn danger" id="delcoaster">${icon('bulldoze', 16)} Achterbahn abreißen</button>`;
    }
    return `${head}
      ${st && !st.ok ? `<div class="alert bad">Testfahrt fehlgeschlagen: ${st.fail}. Entferne Teile und baue mit mehr Schwung (Kettenlift, Beschleuniger, niedrigere Hügel).</div>` : ''}
      ${co.down ? '<div class="alert bad">Panne – Mechaniker reparieren …</div>' : ''}
      ${isPath(c.road[c.lz.stationEntrance(co).cell]) ? `<div class="kv"><span>Stationseingang</span><b class="pos">mit Weg verbunden · ${this.g.live.waiting('c' + co.id)} in der Schlange</b></div>` : '<div class="alert bad">Stationseingang nicht angeschlossen – baue einen Parkweg bis zum roten Tor neben der Station.</div>'}
      ${st ? this.statsHtml(st) : ''}
      ${st && (st.maxG > 5.5 || st.maxLat > 2.4 || st.minG < -1.8) ? '<div class="alert bad">Gefährliche G-Kräfte – Besucher finden die Fahrt unangenehm (weniger Spannung). Steilkurven und flachere Übergänge helfen.</div>' : ''}
      <div class="slider"><span>Preis</span><input type="range" min="0" max="25" step="0.5" value="${co.price}" id="cprice"><b>${co.price.toFixed(2).replace('.', ',')} €</b></div>
      ${T.boosters ? `<div class="slider"><span>Beschleuniger</span><input type="range" min="40" max="160" step="5" value="${co.boost}" id="cboost"><b>${co.boost} km/h</b></div>` : ''}
      <div class="kv"><span>Fahrgäste gesamt</span><b>${num(co.riders)}</b></div><div class="kv"><span>Einnahmen gesamt</span><b>${eur(co.income)}</b></div>
      <div class="kv"><span>Zuverlässigkeit</span><b>${Math.round(co.rel)} %</b></div>
      <div class="trow"><button class="btn" id="copen" ${st?.ok ? '' : 'disabled'}>${icon(co.open ? 'pause' : 'play', 16)} ${co.open ? 'Schließen' : 'Eröffnen'}</button><button class="btn" id="ctest">${icon('play', 16)} Testfahrt</button></div>
      <button class="btn" id="cpov">${icon('camera', 16)} ${this.g.pov === co.id ? 'Mitfahrt beenden' : 'Mitfahren (Fahrerkamera)'}</button>
      <div class="trow"><button class="btn" id="undopiece">${icon('undo', 16)} Strecke öffnen (letztes Teil entfernen)</button></div>
      <h3>Thema</h3><div class="trow wrap">${THEMES.map((th) => `<button class="chip ${co.theme === th.id ? 'on' : ''}" data-ctheme="${th.id}">${th.name}</button>`).join('')}</div>
      <div class="slider" style="margin-top:10px"><span>Name</span><input type="text" id="cname" value="${co.name.replace(/"/g, '&quot;')}" maxlength="32"></div>
      <button class="btn danger" id="delcoaster">${icon('bulldoze', 16)} Achterbahn abreißen</button>`;
  }

  private enclHtml(e: import('../park/leisure').Enclosure, close: string) {
    const c = this.g.c, lz = c.lz, list = lz.animals.filter((a) => a.encl === e.id);
    const area = (e.x1 - e.x0 + 1) * (e.z1 - e.z0 + 1), need = list.reduce((s, a) => s + SPEC[a.sp].space, 0);
    const items = ITEMS.map((it) => `<div class="staff"><div><b>${it.name}</b><small>${it.desc}</small></div><b class="cnt">${e.items[it.id]}</b><button class="ib" data-item="${it.id}" title="${eur(c.price(it.cost))}">+</button></div>`).join('');
    const sp = this.buySp && SPEC[this.buySp] ? SPEC[this.buySp] : null;
    const spList = SPECIES.map((s) => { const ok = c.sandbox || c.peakPop >= s.unlock; return `<button class="chip ${this.buySp === s.id ? 'on' : ''} ${s.biome === e.biome ? 'fit' : ''}" data-sp="${s.id}" ${ok ? '' : 'disabled'}>${s.name}${s.biome === e.biome ? ' ★' : ''}</button>`; }).join('');
    const animals = list.map((a) => `<button class="slot" data-animal="${a.id}"><b>${a.name} (${SPEC[a.sp].name}, ${a.female ? '♀' : '♂'})</b><small>Glück ${Math.round(a.happy)} % · ${Math.floor(a.age / 360)} Jahre${a.sick ? ' · krank' : ''}${a.preg ? ' · trächtig' : ''}</small></button>`).join('');
    return `<header>${icon('fence')}<h2>${e.name}</h2>${close}</header>
      <p class="muted small">${BIOME[e.biome].name} · ${e.x1 - e.x0 + 1} × ${e.z1 - e.z0 + 1} Felder · Platzbedarf ${need.toFixed(0)} / ${area}</p>
      ${!e.items.feeder && list.length ? '<div class="alert bad">Keine Futterstelle – die Tiere hungern!</div>' : ''}
      ${!e.items.water && !e.items.pond && list.length ? '<div class="alert bad">Kein Wasser im Gehege!</div>' : ''}
      ${bar('Futtervorrat', e.food, 100)}${bar('Sauberkeit', e.clean, 100)}
      <h3>Ausstattung</h3>${items}
      <h3>Tiere (${list.length})</h3><div class="col">${animals || '<p class="muted small">Noch keine Tiere.</p>'}</div>
      <h3>Tier kaufen</h3><p class="muted small">★ = passender Lebensraum</p><div class="trow wrap">${spList}</div>
      ${sp ? `<div class="spcard"><b>${sp.name}</b> · ${eur(c.price(sp.price))}<small>${sp.desc}. Lebensraum ${BIOME[sp.biome].name}, Gruppe ${sp.group[0]}–${sp.group[1]}, ${sp.space} Felder pro Tier, Futter: ${FOOD_NAMES[sp.food]} (${eur(sp.foodCost * 30)}/Monat)${POND_SPECIES.includes(sp.id) ? ', braucht einen Teich' : ''}. Beliebtheit ${sp.appeal}/10.</small>
        <div class="trow"><button class="btn" data-buy="f">Weibchen kaufen</button><button class="btn" data-buy="m">Männchen kaufen</button></div></div>` : ''}
      <div class="slider" style="margin-top:10px"><span>Name</span><input type="text" id="ename" value="${e.name.replace(/"/g, '&quot;')}" maxlength="28"></div>
      <button class="btn danger" id="delencl">${icon('bulldoze', 16)} Gehege abreißen${list.length ? ' (erst Tiere abgeben)' : ''}</button>`;
  }

  private animalHtml(id: number, close: string) {
    const lz = this.g.c.lz, a = lz.animals.find((x) => x.id === id);
    if (!a) return `<header>${icon('paw')}<h2>Tier</h2>${close}</header><p class="muted">Nicht mehr da.</p>`;
    const s = SPEC[a.sp], e = lz.enclosures.find((x) => x.id === a.encl);
    const yrs = Math.floor(a.age / 360), adult = a.age >= s.adult * 360;
    return `<header>${icon('paw')}<h2>${a.name}</h2>${close}</header>
      <p class="muted small">${s.name} · ${a.female ? 'weiblich' : 'männlich'} · ${yrs ? yrs + ' Jahre' : Math.floor(a.age / 30) + ' Monate'} ${adult ? '' : '(Jungtier)'} · ${e?.name || ''}</p>
      <div class="alert">${this.g.live.animalStatus(a.id)}${a.sick ? ' · krank' : ''}${a.preg ? ` · trächtig (noch ${a.preg} Tage)` : ''}</div>
      ${bar('Glück', a.happy, 100)}${bar('Gesundheit', a.health, 100)}
      <h3>Bedürfnisse</h3>${a.needs.map((v, k) => bar(ANIMAL_NEEDS[k], v, 100)).join('')}
      <p class="muted small">Futter: ${FOOD_NAMES[s.food]} · Lebenserwartung ${s.life} Jahre · Gruppe ${s.group[0]}–${s.group[1]} Tiere</p>
      <div class="trow"><button class="btn" id="aencl">${icon('fence', 16)} Zum Gehege</button><button class="btn danger" id="asell">Abgeben (+${eur(s.price * 0.5 * a.health / 100)})</button></div>`;
  }

  private guestHtml(id: number, close: string) {
    const g = this.g, gu = g.live.guests.find((x) => x.id === id);
    if (!gu) return `<header>${icon('people')}<h2>Besucher</h2>${close}</header><p class="muted">Ist nach Hause gegangen.</p>`;
    const interests = [['Nervenkitzel', gu.thrill], ['Familienspaß', gu.family], ['Essen', gu.foodie], ['Shoppen', gu.shopper], ['Tiere', gu.animals]].sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 2).map((x) => x[0]).join(', ');
    return `<header>${icon('people')}<h2>${gu.name}</h2>${close}</header>
      <p class="muted small">${gu.age} Jahre · interessiert sich für ${interests}</p>
      <div class="alert">${gu.act}</div>
      ${bar('Laune', gu.happy, 100)}
      ${bar('Hunger', gu.hunger, 100, true)}${bar('Durst', gu.thirst, 100, true)}${bar('Müdigkeit', gu.tired, 100, true)}${bar('Übelkeit', gu.nausea, 100, true)}${bar('Toilette', gu.toilet, 100, true)}
      <div class="kv"><span>Geld</span><b>${eur(gu.money)} von ${eur(gu.budget)}</b></div>
      <div class="kv"><span>Ausgegeben</span><b>${eur(gu.spent)}</b></div>
      <div class="kv"><span>Fahrten</span><b>${gu.rides}</b></div>
      <div class="kv"><span>Liebling</span><b>${gu.fav || '–'}</b></div>
      <h3>Gedanken</h3>${gu.thoughts.map((t) => `<div class="notice info">„${t}“</div>`).join('') || '<p class="muted small">Schaut sich erst einmal um.</p>'}
      <div class="trow"><button class="btn" id="gfollow">${icon('camera', 16)} ${g.followGuest === gu.id ? 'Folgen beenden' : 'Kamera folgt'}</button></div>`;
  }

  // ------------------------------------------------------------------ bindings
  bind(el: HTMLElement) {
    const g = this.g, c = g.c, lz = c.lz, s = g.selected;
    const rerender = () => this.hud.renderPanel();
    if (!s) return;
    if (s.kind === 'building' && s.b.pk !== undefined || (s.kind === 'building' && SVC[s.b.svc]?.pk)) {
      const b = (s as { b: Building }).b;
      const tk = $<HTMLInputElement>('#ticket', el);
      if (tk) { const v = lz.venueFor(b); tk.oninput = () => { v.ticket = +tk.value; tk.nextElementSibling!.textContent = eur(v.ticket); }; }
      el.querySelectorAll<HTMLButtonElement>('[data-staff]').forEach((bt) => bt.onclick = () => { const v = lz.venueFor(b), k = bt.dataset.staff as keyof typeof v.staff; v.staff[k] = Math.max(0, Math.min(99, v.staff[k] + +bt.dataset.d!)); audio.sfx('click'); rerender(); });
      const vn = $<HTMLInputElement>('#vname', el); if (vn) vn.onchange = () => { lz.venueFor(b).name = vn.value.trim() || lz.venueFor(b).name; rerender(); };
      el.querySelectorAll<HTMLButtonElement>('[data-sel]').forEach((bt) => bt.onclick = () => {
        const k = bt.dataset.sel!, id = +k.slice(1);
        if (k[0] === 'c') g.select({ kind: 'coaster', id }); else if (k[0] === 'e') g.select({ kind: 'encl', id }); else { const bb = c.buildings[id]; if (bb) g.select({ kind: 'building', b: bb }); }
      });
      const rp = $<HTMLInputElement>('#rprice', el);
      if (rp) rp.oninput = () => { const pk = (b.pk ||= defaultPk(b)); pk.price = +rp.value; rp.nextElementSibling!.textContent = pk.price.toFixed(2).replace('.', ',') + ' €'; };
      const re = $('#rentr', el); if (re) re.onclick = () => { c.cycleEntrance(b); audio.sfx('place'); rerender(); };
      const ro = $('#ropen', el); if (ro) ro.onclick = () => { const pk = (b.pk ||= defaultPk(b)); pk.closed = !pk.closed; audio.sfx('click'); rerender(); };
      el.querySelectorAll<HTMLButtonElement>('[data-rtheme]').forEach((bt) => bt.onclick = () => { b.variant = +bt.dataset.rtheme!; c.buildVersion++; audio.sfx('place'); rerender(); });
    }
    if (s.kind === 'coaster') {
      const co = lz.coasters.find((k) => k.id === s.id); if (!co) return;
      el.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach((bt) => {
        const id = bt.dataset.piece as PieceId;
        bt.onmouseenter = () => g.previewPiece(id, this.chain);
        bt.onmouseleave = () => g.previewPiece(null, false);
        bt.onclick = () => {
          if (document.body.classList.contains('touch') && this.armed !== id) { this.armed = id; g.previewPiece(id, this.chain); el.querySelectorAll('.piece').forEach((p) => p.classList.toggle('armed', p === bt)); this.hud.toast('Vorschau – nochmal tippen zum Bauen', 'info'); return; }
          this.armed = ''; const err = g.addPiece(id, this.chain); if (err) this.hud.toast(err, 'warn'); rerender();
        };
      });
      const ch = $<HTMLInputElement>('#chain', el); if (ch) ch.onchange = () => { this.chain = ch.checked; rerender(); };
      const up = $('#undopiece', el); if (up) up.onclick = () => { lz.removeLast(co); audio.sfx('bulldoze'); g.previewPiece(null, false); rerender(); };
      const del = $('#delcoaster', el); if (del) del.onclick = () => { g.pushUndo('Achterbahn'); lz.deleteCoaster(co); audio.sfx('bulldoze'); g.select(null); this.hud.toast(`${co.name} abgerissen`, 'info'); };
      const cp = $<HTMLInputElement>('#cprice', el); if (cp) cp.oninput = () => { co.price = +cp.value; cp.nextElementSibling!.textContent = co.price.toFixed(2).replace('.', ',') + ' €'; };
      const cb = $<HTMLInputElement>('#cboost', el); if (cb) { cb.oninput = () => { co.boost = +cb.value; cb.nextElementSibling!.textContent = co.boost + ' km/h'; }; cb.onchange = () => { co.stats = lz.test(co); lz.version++; rerender(); }; }
      const op = $('#copen', el); if (op) op.onclick = () => { co.open = !co.open; audio.sfx(co.open ? 'chime' : 'click'); if (co.open) this.hud.toast(`${co.name} ist eröffnet!`, 'good'); rerender(); };
      const pv = $('#cpov', el); if (pv) pv.onclick = () => { if (g.pov === co.id) g.setPov(-1); else { g.setPov(co.id); if (!co.open) g.live.testRun(co); this.hud.toast('Mitfahrt – Esc beendet die Fahrerkamera', 'info'); } rerender(); };
      const te = $('#ctest', el); if (te) te.onclick = () => { co.stats = lz.test(co); g.live.testRun(co); audio.sfx('click'); rerender(); };
      el.querySelectorAll<HTMLButtonElement>('[data-ctheme]').forEach((bt) => bt.onclick = () => { co.theme = +bt.dataset.ctheme!; co.stats = lz.test(co); lz.version++; audio.sfx('place'); rerender(); });
      const cn = $<HTMLInputElement>('#cname', el); if (cn) cn.onchange = () => { co.name = cn.value.trim() || co.name; rerender(); };
    }
    if (s.kind === 'encl') {
      const e = lz.enclosures.find((k) => k.id === s.id); if (!e) return;
      el.querySelectorAll<HTMLButtonElement>('[data-item]').forEach((bt) => bt.onclick = () => { const err = lz.addItem(e, bt.dataset.item as ItemId); if (err) this.hud.toast(err, 'warn'); else audio.sfx('place'); rerender(); });
      el.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((bt) => bt.onclick = () => { this.buySp = this.buySp === bt.dataset.sp ? '' : bt.dataset.sp!; rerender(); });
      el.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((bt) => bt.onclick = () => { const err = lz.buyAnimal(e, this.buySp, bt.dataset.buy === 'f'); if (err) { this.hud.toast(err, 'warn'); audio.sfx('error'); } else { audio.sfx('chime'); this.hud.toast(`${SPEC[this.buySp].name} zieht in ${e.name} ein`, 'good'); } rerender(); });
      el.querySelectorAll<HTMLButtonElement>('[data-animal]').forEach((bt) => bt.onclick = () => g.select({ kind: 'animal', id: +bt.dataset.animal! }));
      const en = $<HTMLInputElement>('#ename', el); if (en) en.onchange = () => { e.name = en.value.trim() || e.name; rerender(); };
      const de = $('#delencl', el); if (de) de.onclick = () => { const err = lz.deleteEnclosure(e); if (err) this.hud.toast(err, 'warn'); else { audio.sfx('bulldoze'); g.select(null); } };
    }
    if (s.kind === 'animal') {
      const a = lz.animals.find((x) => x.id === s.id); if (!a) return;
      const ae = $('#aencl', el); if (ae) ae.onclick = () => g.select({ kind: 'encl', id: a.encl });
      const as = $('#asell', el); if (as) as.onclick = () => { lz.sellAnimal(a); audio.sfx('click'); this.hud.toast(`${a.name} hat ein neues Zuhause gefunden`, 'info'); g.select({ kind: 'encl', id: a.encl }); };
      const ag = g.live.agents.get(a.id); if (ag && g.cam.dist > 200) { /* keep camera */ }
    }
    if (s.kind === 'guest') {
      const fo = $('#gfollow', el); if (fo) fo.onclick = () => { g.followGuest = g.followGuest === s.id ? -1 : s.id; if (g.followGuest >= 0 && g.cam.dist > 120) g.cam.dist = 70; rerender(); };
    }
  }
}
