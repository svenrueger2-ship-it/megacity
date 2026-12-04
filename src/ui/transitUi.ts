// UI for phase 6: transport tray (stations, rails, line tools), line manager, stop inspector,
// tourism panel and weather panel with forecast, effects and city events.

import type { Game } from '../game/game';
import type { Hud } from './hud';
import { icon } from './icons';
import { SERVICES, SVC } from '../city/defs';
import { ROADS } from '../config';
import type { Building } from '../city/city';
import { MODES, MODE, TMode, LINE_COLORS } from '../transit/defs';
import { WEATHER } from '../city/weather';
import { audio } from '../audio';

const eur = (v: number) => Math.round(v).toLocaleString('de-DE') + ' €';
const num = (v: number) => Math.round(v).toLocaleString('de-DE');
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector(sel) as T;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
export const TR_ICON: Record<string, string> = { busstop: 'bus', busdepot: 'bus', tramstop: 'tram', tramdepot: 'tram', metro: 'metro', trainstation: 'train', harbor: 'ship', airport: 'plane', snowplow: 'snow', fuel: 'fuel', parking: 'parking' };
const MODE_ICON: Record<TMode, string> = { bus: 'bus', tram: 'tram', metro: 'metro', train: 'train', ferry: 'ship' };

export class TransitUi {
  sel = -1;
  constructor(public hud: Hud, public g: Game) {}

  tray(card: (key: string, ic: string, name: string, sub: string, active: boolean, locked?: string, color?: string) => string): string {
    const g = this.g, c = g.c, t = g.tool;
    const svcCard = (id: string) => { const s = SVC[id]; return card('s' + id, TR_ICON[id], s.name, eur(c.price(s.cost)), t.kind === 'svc' && t.id === id, c.svcUnlocked(id) ? '' : `ab ${s.unlock} Einw.`); };
    const stations = SERVICES.filter((s) => s.cat === 'verkehr').map((s) => svcCard(s.id)).join('');
    const rail = card('r8', 'train', ROADS[8].name, `${c.price(ROADS[8].cost)} €/Feld`, t.kind === 'road' && t.road === 8, c.roadUnlocked(8) ? '' : 'ab 250 Einw.');
    const lines = MODES.map((m) => card('L' + m.id, MODE_ICON[m.id], `${m.line} anlegen`, `${eur(c.price(m.upkeep))}/Fahrz./Mon.`, t.kind === 'line' && t.mode === m.id, c.sandbox || c.peakPop >= m.unlock ? '' : `ab ${m.unlock} Einw.`, hex(m.color))).join('');
    let html = `<div class="trow">${stations}<span class="sep"></span>${rail}<span class="sep"></span>${lines}</div>
      <div class="trow small"><button class="chip" data-tp="lines">${icon('route', 16)} Linien verwalten (${c.tr.lines.length})</button><button class="chip" data-tp="tourism">${icon('camera', 16)} Tourismus</button><button class="chip" data-tp="weather">${icon('cloud', 16)} Wetter</button><button class="chip" data-tinfo>${icon('layers', 16)} ÖPNV-Abdeckung</button></div>`;
    if (t.kind === 'line') {
      const M = MODE[t.mode];
      html += `<div class="trow small"><span class="muted">${M.line}: ${SVC[M.stop].name}en der Reihe nach anklicken – ${t.stops.length} gewählt. Die Linie fährt als Ring zurück zum ersten Halt. ${M.desc}.</span><button class="chip on" id="lfinish" ${t.stops.length < 2 ? 'disabled' : ''}>Fertig (Enter)</button><button class="chip" id="lundo" ${t.stops.length ? '' : 'disabled'}>Letzten Halt entfernen</button></div>`;
    } else if (t.kind === 'road' && t.road === 8) html += `<div class="trow small"><span class="muted">${ROADS[8].desc}. Gleise bis zum Kartenrand = Fernzüge mit Touristen.</span></div>`;
    else if (t.kind === 'svc' && SVC[t.id]?.cat === 'verkehr') html += `<div class="trow small"><button class="chip" id="rotbtn">${icon('rotate', 16)} Drehen (R)</button><span class="muted">${SVC[t.id].desc}</span></div>`;
    return html;
  }
  bindTray(el: HTMLElement) {
    const g = this.g;
    el.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((b) => b.onclick = () => this.hud.openPanel(b.dataset.tp!));
    const ti = $('[data-tinfo]', el); if (ti) ti.onclick = () => { g.setInfo(g.info === 'transit' ? '' : 'transit'); audio.sfx('click'); };
    const lf = $('#lfinish', el); if (lf) lf.onclick = () => g.finishLine();
    const lu = $('#lundo', el); if (lu) lu.onclick = () => { const t = g.tool; if (t.kind === 'line') { t.stops.pop(); this.hud.renderTray(); } };
  }

  // ------------------------------------------------------------------ panels
  linesHtml(): string {
    const c = this.g.c, T = c.tr;
    if (!T.lines.length) return `<p class="muted">Noch keine Linien. Baue Haltestellen (und für Bus/Tram ein Depot) und lege im Bereich „Verkehr“ eine Linie an.</p>${this.modalHtml()}`;
    const rows = T.lines.map((l) => {
      const st = T.lineState(l), r30 = l.days.reduce((s, d) => s + d.r, 0), i30 = l.days.reduce((s, d) => s + d.i, 0), e30 = l.days.reduce((s, d) => s + d.e, 0);
      const open = this.sel === l.id;
      return `<div class="line ${open ? 'open' : ''}">
        <button class="lhead" data-line="${l.id}"><i style="background:${hex(l.color)}"></i><b>${l.name}</b><small>${st ? `<span class="neg">${st}</span>` : `${l.stops.length} Halte · ${l.veh} Fahrzeug${l.veh === 1 ? '' : 'e'}`}</small><em>${num(r30)} Fahrgäste</em></button>
        ${open ? `<div class="lbody">
          <div class="grid2"><div class="tile"><small>Fahrgäste 30 Tage</small><b>${num(r30)}</b></div><div class="tile"><small>Gewinn 30 Tage</small><b class="${i30 - e30 >= 0 ? 'pos' : 'neg'}">${eur(i30 - e30)}</b></div>
          <div class="tile"><small>Einnahmen</small><b class="pos">${eur(i30)}</b></div><div class="tile"><small>Kosten</small><b class="neg">${eur(e30)}</b></div></div>
          <div class="kv"><span>Wartende jetzt</span><b>${(T.waiting.get(l.id) || []).reduce((s, w) => s + w.length, 0)}</b></div>
          <div class="kv"><span>Streckenlänge</span><b>${T.route(l).ok ? (T.route(l).total / 1000).toFixed(1).replace('.', ',') + ' km' : '–'}</b></div>
          <div class="staff"><div><b>Fahrzeuge</b><small>${eur(MODE[l.mode].upkeep * c.priceIndex)} pro Fahrzeug und Monat · Kapazität ${MODE[l.mode].cap}</small></div><button class="ib" data-veh="-1">−</button><b class="cnt">${l.veh}</b><button class="ib" data-veh="1">+</button></div>
          <div class="slider"><span>Fahrpreis</span><input type="range" min="0" max="6" step="0.1" value="${l.fare}" id="lfare"><b>${l.fare.toFixed(2).replace('.', ',')} €</b></div>
          <div class="trow wrap">${LINE_COLORS.map((col) => `<button class="sw ${col === l.color ? 'on' : ''}" data-col="${col}" style="background:${hex(col)}"></button>`).join('')}</div>
          <div class="slider"><span>Name</span><input type="text" id="lname" value="${l.name.replace(/"/g, '&quot;')}" maxlength="28"></div>
          <div class="trow"><button class="btn" id="lpause">${icon(l.active ? 'pause' : 'play', 16)} ${l.active ? 'Pausieren' : 'Fortsetzen'}</button><button class="btn danger" id="ldel">${icon('bulldoze', 16)} Linie löschen</button></div>
        </div>` : ''}
      </div>`;
    }).join('');
    return `${this.modalHtml()}<div class="lines">${rows}</div>`;
  }
  private modalHtml() {
    const st = this.g.c.st;
    return `<div class="grid2"><div class="tile"><small>ÖPNV-Anteil an Fahrten</small><b>${st.transitShare} %</b></div><div class="tile"><small>Fahrgäste 30 Tage</small><b>${num(st.transitRiders)}</b></div>
      <div class="tile"><small>Verkehrsfluss</small><b class="${st.trafficFlow < 60 ? 'neg' : ''}">${st.trafficFlow} %</b></div><div class="tile"><small>Autos unterwegs</small><b>${num(st.cars)}</b></div></div>
      <p class="muted small">Bürger nehmen Bus & Bahn, wenn Haltestellen an Wohnung und Ziel auf derselben Linie liegen – bei Stau und schlechtem Wetter noch lieber. Jede Fahrt weniger mit dem Auto entlastet die Straßen.</p>`;
  }
  bindLines(el: HTMLElement) {
    const c = this.g.c, T = c.tr, rr = () => this.hud.renderPanel();
    el.querySelectorAll<HTMLButtonElement>('[data-line]').forEach((b) => b.onclick = () => { this.sel = this.sel === +b.dataset.line! ? -1 : +b.dataset.line!; this.g.tv2.highlight = this.sel; rr(); });
    const l = T.lines.find((x) => x.id === this.sel); if (!l) return;
    el.querySelectorAll<HTMLButtonElement>('[data-veh]').forEach((b) => b.onclick = () => { l.veh = Math.max(0, Math.min(MODE[l.mode].maxVeh, l.veh + +b.dataset.veh!)); audio.sfx('click'); rr(); });
    const f = $<HTMLInputElement>('#lfare', el); if (f) f.oninput = () => { l.fare = +f.value; f.nextElementSibling!.textContent = l.fare.toFixed(2).replace('.', ',') + ' €'; };
    el.querySelectorAll<HTMLButtonElement>('[data-col]').forEach((b) => b.onclick = () => { l.color = +b.dataset.col!; T.version++; rr(); });
    const n = $<HTMLInputElement>('#lname', el); if (n) n.onchange = () => { l.name = n.value.trim() || l.name; rr(); };
    const p = $('#lpause', el); if (p) p.onclick = () => { l.active = !l.active; audio.sfx('click'); rr(); };
    const d = $('#ldel', el); if (d) d.onclick = () => { this.g.pushUndo('Linie'); T.deleteLine(l); this.sel = -1; this.g.tv2.highlight = -1; audio.sfx('bulldoze'); rr(); };
  }

  /** extra info for a selected stop / station building */
  stopHtml(b: Building): string {
    if (b.svc === 'fuel') {
      const cars = this.g.traffic.cars.filter((x) => x.alive && x.fuel && x.fuel.b === b.id && !x.fuel.done).length;
      return `<h3>Tankstelle</h3><div class="kv"><span>An den Zapfsäulen</span><b>${cars} von 3</b></div><div class="kv"><span>Tankvorgänge bisher</span><b>${num(b.uses || 0)}</b></div><p class="muted small">Autos mit fast leerem Tank fahren auf dem Weg hierher – ohne Tankstelle tanken die Bürger außerhalb und die Steuer geht der Stadt verloren.</p>`;
    }
    if (b.svc === 'parking') {
      const used = Math.min(60, Math.round((b.uses || 0) * this.g.citizens.scale));
      return `<h3>Parkhaus</h3><div class="meter"><span>Belegt</span><div><i style="width:${used / 60 * 100}%"></i></div><b>${used} / 60</b></div><p class="muted small">Pendler und Kunden im Umkreis von 7 Feldern parken hier und gehen zu Fuß weiter.</p>`;
    }
    const T = this.g.c.tr, s = SVC[b.svc]; if (!s.tr) return '';
    if (s.tr.mode === 'air') { const L = T.links(); return `<h3>Flughafen</h3><div class="kv"><span>Flüge</span><b>alle ${this.g.c.wx.cur.type === 'nebel' ? '90' : '38'} s (Nebel bremst)</b></div><div class="kv"><span>Touristen per Flug</span><b>${num(this.g.c.st.touristsBy[3])}</b></div>${L.air ? '' : ''}`; }
    if (s.tr.mode === 'snow') return `<h3>Winterdienst</h3><div class="kv"><span>Abdeckung Straßennetz</span><b>${Math.round(this.g.c.wx.plowCoverage() * 100)} %</b></div><div class="kv"><span>Schnee liegt</span><b>${Math.round(this.g.c.wx.snowCover * 100)} %</b></div>`;
    if (s.tr.role === 'depot') return `<h3>Depot</h3><p class="muted small">Ermöglicht ${MODE[s.tr.mode as TMode].line}n. ${T.lines.filter((l) => l.mode === s.tr!.mode).length} Linien aktiv.</p>`;
    const lines = T.linesAt(b);
    const L = T.links();
    const extra = b.svc === 'trainstation' ? `<div class="kv"><span>Fernverkehr</span><b>${L.railStation === b ? 'angeschlossen ✓' : 'Gleis zum Kartenrand fehlt'}</b></div>` : b.svc === 'harbor' ? `<div class="kv"><span>Kreuzfahrtschiffe</span><b>${L.harbor === b ? 'Wasserweg frei ✓' : 'kein Weg zum offenen Meer'}</b></div>` : '';
    return `<h3>Linien an dieser Haltestelle</h3>${lines.length ? lines.map((l) => `<button class="slot" data-oline="${l.id}"><b><i class="dot" style="background:${hex(l.color)}"></i> ${l.name}</b><small>${T.lineState(l) || 'fährt'}</small></button>`).join('') : `<p class="muted small">Noch keine Linie. Wähle im Bereich Verkehr „${MODE[s.tr.mode as TMode].line} anlegen“.</p>`}
      <div class="kv"><span>Wartende Fahrgäste</span><b>${T.waitingAt(b)}</b></div>${extra}`;
  }
  bindStop(el: HTMLElement) { el.querySelectorAll<HTMLButtonElement>('[data-oline]').forEach((b) => b.onclick = () => { this.sel = +b.dataset.oline!; this.g.tv2.highlight = this.sel; this.hud.openPanel('lines'); }); }

  tourismHtml(): string {
    const c = this.g.c, st = c.st, L = c.tr.links(), wx = c.wx;
    const beds = st.capBy?.[6] ? Math.round(st.capBy[6] * 2.5) : 0;
    const by = st.touristsBy, names = ['Auto/Bus', 'Bahn', 'Schiff', 'Flugzeug'];
    return `<div class="grid2"><div class="tile"><small>Touristen pro Monat</small><b>${num(st.tourists)}</b></div><div class="tile"><small>Einnahmen Tourismus</small><b class="pos">${eur(st.tourismIncome)}</b></div>
      <div class="tile"><small>Anziehungskraft</small><b>${st.attraction}</b></div><div class="tile"><small>Hotelbetten</small><b>${num(beds)}</b></div></div>
      <h3>Anreise</h3>${by.map((n, k) => `<div class="meter"><span>${names[k]}</span><div><i style="width:${st.tourists ? n / st.tourists * 100 : 0}%"></i></div><b>${num(n)}</b></div>`).join('')}
      <h3>Verbindungen zur Außenwelt</h3>
      <div class="kv"><span>Straße zum Kartenrand</span><b class="${L.road ? 'pos' : 'neg'}">${L.road ? 'ja' : 'nein'}</b></div>
      <div class="kv"><span>Bahn (Bahnhof + Gleis zum Rand)</span><b class="${L.rail ? 'pos' : 'neg'}">${L.rail ? 'ja' : 'nein'}</b></div>
      <div class="kv"><span>Seeweg (Hafen am offenen Wasser)</span><b class="${L.sea ? 'pos' : 'neg'}">${L.sea ? 'ja' : 'nein'}</b></div>
      <div class="kv"><span>Flughafen</span><b class="${L.air ? 'pos' : 'neg'}">${L.air ? 'ja' : 'nein'}</b></div>
      <div class="kv"><span>Faktor Anbindung</span><b>× ${c.tr.connectionFactor().toFixed(2).replace('.', ',')}</b></div>
      <div class="kv"><span>Faktor Wetter & Events</span><b>× ${wx.tourism().toFixed(2).replace('.', ',')}</b></div>
      <p class="muted small">Mehr Touristen durch: Sehenswürdigkeiten (Stadion, Riesenrad, Freibad, Aquarium …), Freizeitparks und Zoos mit guter Bewertung, Parks und Deko, Freizeit-Zonen mit Hotels, gute Anbindung und schönes Wetter. Die Verordnung „Tourismuswerbung“ bringt +40 %.</p>`;
  }

  weatherHtml(): string {
    const wx = this.g.c.wx, w = wx.w, st = this.g.c.st;
    const pct = (v: number) => `${v >= 1 ? '+' : ''}${Math.round((v - 1) * 100)} %`;
    const fc = wx.forecast.slice(0, 3).map((d, k) => `<div class="fday"><small>${k === 0 ? 'Danach' : k === 1 ? 'Später' : 'Ausblick'}</small><span>${icon(WEATHER[d.type].svg, 26)}</span><b>${WEATHER[d.type].name}</b><small>${d.temp} °C</small></div>`).join('');
    return `<div class="wnow"><span>${icon(w.svg, 44)}</span><div><b>${w.name}</b><small>${wx.cur.temp} °C · noch ${wx.left} Tag${wx.left === 1 ? '' : 'e'}</small></div></div>
      <div class="fcast">${fc}</div>
      <h3>Auswirkungen</h3>
      <div class="kv"><span>Verkehrstempo</span><b class="${wx.trafficSpeed() < 0.9 ? 'neg' : ''}">${pct(wx.trafficSpeed())}</b></div>
      <div class="kv"><span>Bus & Bahn beliebter</span><b>${wx.transitBonus() ? '+' + Math.round(wx.transitBonus() * 100) + ' %' : '–'}</b></div>
      <div class="kv"><span>Besucher Parks, Zoos, Touristen</span><b class="${wx.outdoor() < 1 ? 'neg' : 'pos'}">${pct(wx.outdoor())}</b></div>
      <div class="kv"><span>Windkraft</span><b>${pct(wx.windPower())}</b></div><div class="kv"><span>Solarstrom</span><b>${pct(wx.solarPower())}</b></div>
      <div class="kv"><span>Wasserverbrauch</span><b>${pct(wx.waterUse())}</b></div>
      <div class="kv"><span>Schneedecke</span><b>${Math.round(wx.snowCover * 100)} %${wx.snowCover > 0.05 ? ` · geräumt ${Math.round(wx.plow() * 100)} %` : ''}</b></div>
      <h3>Ereignisse</h3>${wx.events.length ? wx.events.map((e) => `<div class="notice ${e.kind}"><b>${e.name}</b> – ${e.desc} (noch ${e.days} Tage)</div>`).join('') : '<p class="muted small">Gerade keine. Möglich sind Stadtfeste, Marathon, Grippewelle, Stromausfall nach Sturm und Brände durch Blitze.</p>'}
      <p class="muted small">Winterdienst-Depots räumen Schnee, Feuerwachen löschen Blitzbrände, Kliniken helfen bei Grippewellen. Verkehrsfluss heute: ${st.trafficFlow} %.</p>`;
  }
}
