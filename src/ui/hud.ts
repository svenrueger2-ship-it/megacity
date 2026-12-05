// In-game user interface: top bar, build categories, tool tray, panels (inspector, budget, statistics,
// milestones, notices, menu), camera controls, photo mode, toasts.

import { SIGNAL_MODES } from '../city/signals';
import { DENS_NAMES } from '../city/life';
import type { Building } from '../city/city';
import { Game, Tool, Selection } from '../game/game';
import { icon } from './icons';
import { ROADS, ZONE_NAMES, ZONE_COLORS, N, CELL, Zone } from '../config';
import { SERVICES, SVC, PROPS, MILESTONES, LOANS, SEASONS, ZONE_CAP, UNLOCK_ZONE, UNLOCK_ROAD, POLICIES, EDU_NAMES, CLASS_NAMES, NEED_NAMES, seasonOfMonth } from '../city/defs';
import { businessName, businessCategory } from '../city/names';
import { INFO_VIEWS, InfoView } from '../render/overlay';
import { CAR_MODELS } from '../city/citizens';
import { SLOTS, SLOT_NAMES, saveGame, loadGame, listSaves, Slot, saveSetting } from '../storage/save';
import { FAN_WISHES, PATCHNOTES, GAME_VERSION } from '../data/patchnotes';
import { platform } from '../platform';
import { Quality } from '../render/scene';
import { audio } from '../audio';
import { ParkUi, PARK_ICON } from './parkUi';
import { TransitUi, TR_ICON } from './transitUi';
import { WEATHER } from '../city/weather';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const h = (html: string) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild as HTMLElement; };
const eur = (v: number) => Math.round(v).toLocaleString('de-DE') + ' €';
const num = (v: number) => Math.round(v).toLocaleString('de-DE');
const fmtH = (h: number) => `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

type Cat = 'roads' | 'zones' | 'supply' | 'services' | 'parks' | 'verkehr' | 'freizeitpark' | 'zoo' | 'terrain' | 'info';
const CATS: { id: Cat | 'bulldoze' | 'plots'; name: string; icon: string }[] = [
  { id: 'roads', name: 'Straßen', icon: 'road' }, { id: 'zones', name: 'Zonen', icon: 'zone' }, { id: 'supply', name: 'Versorgung', icon: 'power' },
  { id: 'services', name: 'Dienste', icon: 'service' }, { id: 'parks', name: 'Parks & Deko', icon: 'park' }, { id: 'verkehr', name: 'Verkehr', icon: 'bus' }, { id: 'freizeitpark', name: 'Freizeitpark', icon: 'coaster' }, { id: 'zoo', name: 'Zoo', icon: 'paw' }, { id: 'terrain', name: 'Landschaft', icon: 'terrain' },
  { id: 'bulldoze', name: 'Abriss', icon: 'bulldoze' }, { id: 'plots', name: 'Grundstücke', icon: 'plot' }, { id: 'info', name: 'Info-Ansichten', icon: 'layers' },
];
const SVC_ICON: Record<string, string> = { wind: 'wind', solar: 'sun', gas: 'factoryGas', pump: 'pump', tower: 'tower', police: 'service', fire: 'flame', clinic: 'cross', school: 'book', park: 'park', plaza: 'tree', sport: 'ball', coal: 'coal', waterworks: 'drop', sewage: 'sewage', landfill: 'trash', recycling: 'recycle', incinerator: 'flame', hospital: 'hospital', highschool: 'book', university: 'grad', pool: 'pool', island: 'roundabout' };
const PROP_ICON: Record<string, string> = { tree: 'tree', bench: 'bench', lamp: 'lamp', flowers: 'flower', fountain: 'fountain', statue: 'statue', hedge: 'hedge' };
const ZONE_ICON = ['erase', 'home', 'shop', 'factory', 'office', 'farm', 'ferris'];
const ROAD_ICON: Record<number, string> = { 1: 'road', 2: 'road', 3: 'road', 4: 'walk', 5: 'tunnel', 6: 'bike', 7: 'walk' };

export class Hud {
  root: HTMLElement;
  cat: Cat | '' = '';
  panel = '';
  private toastBox: HTMLElement;
  private lastNotice = 0;
  private brush = 3;
  private liveAcc = 0; private wxVer = '';
  onMainMenu: () => void = () => {};
  private leaving = false;

  pu: ParkUi; tu: TransitUi;
  constructor(public g: Game) {
    this.pu = new ParkUi(this, g); this.tu = new TransitUi(this, g);
    this.root = h(`<div id="hud">
      <div class="topbar">
        <div class="brand"><b>MEGA</b>CITY</div>
        <button class="stat" data-p="budget" title="Budget">${icon('money')}<div><span id="s-money">0 €</span><small id="s-flow">±0 €/Monat</small></div></button>
        <button class="stat" data-p="stats" title="Statistik">${icon('people')}<div><span id="s-pop">0</span><small>Einwohner</small></div></button>
        <button class="stat" data-p="stats" title="Zufriedenheit">${icon('smile')}<div><span id="s-happy">50 %</span><small>Zufriedenheit</small></div></button>
        <div class="demand" title="Nachfrage: Wohnen, Gewerbe, Industrie, Büro, Freizeit">
          ${[1, 2, 3, 4, 6].map((z) => `<div class="dbar"><i id="d${z}" style="--c:#${ZONE_COLORS[z].toString(16).padStart(6, '0')}"></i><em>${'RGIBLF'[z - 1]}</em></div>`).join('')}
        </div>
        <button class="supply" data-p="stats" title="Versorgung: Verbrauch / Leistung – tippen für Details">
          <span id="sp-p">${icon('power', 16)}<i><b></b></i></span><span id="sp-w">${icon('drop', 16)}<i><b></b></i></span>
        </button>
        <div class="date"><span id="s-date">1. Januar 2027</span><small id="s-time">08:00 · Winter</small></div>
        <button class="stat wchip" data-p="weather" title="Wetter"><em id="s-wx">☀️</em><div><span id="s-temp">18 °C</span><small id="s-wxn">Sonnig</small></div></button>
        <div class="speeds">
          <button data-sp="0">${icon('pause', 18)}</button><button data-sp="1">1×</button><button data-sp="2">2×</button><button data-sp="3">3×</button>
        </div>
        <div class="tright">
          <button class="ib" id="undo" title="Rückgängig (Strg+Z)">${icon('undo')}</button>
          <button class="ib aib" id="aibtn" data-p="ai" title="KI-Zentrale: KI-Baumeister und KI-Ampeln">${icon('bot')}<i class="aidot"></i></button>
          <button class="ib" data-p="simulate" title="Simulation: Jahreszeit, Wetter, Uhrzeit, Vorspulen">${icon('cloudsun')}</button>
          <button class="ib" data-p="policies" title="Verordnungen">${icon('policy')}</button>
          <button class="ib" data-p="notices" title="Meldungen">${icon('bell')}<i class="badge" id="nbadge"></i></button>
          <button class="ib" data-p="milestones" title="Meilensteine">${icon('trophy')}</button>
          <button class="ib" data-p="menu" title="Menü">${icon('menu')}</button>
        </div>
      </div>
      <div class="leftbar">${CATS.map((c) => `<button data-cat="${c.id}" title="${c.name}">${icon(c.icon, 22)}<span>${c.name}</span></button>`).join('')}</div>
      <div class="tray" id="tray"></div>
      <div class="hint" id="hint"></div>
      <div class="camctl">
        <button data-cam="vogel" title="Vogelperspektive">${icon('bird')}</button>
        <button data-cam="stadt" title="Stadtperspektive">${icon('city')}</button>
        <button data-cam="strasse" title="Straßenperspektive">${icon('street')}</button>
        <button data-cam="tiltup" title="Kamera steiler">${icon('up')}</button>
        <button data-cam="tiltdown" title="Kamera flacher">${icon('down')}</button>
        <button data-cam="rot" title="Drehen">${icon('rotate')}</button>
        <button data-cam="photo" title="Fotomodus">${icon('camera')}</button>
      </div>
      <aside class="panel" id="panel"></aside>
      <div class="toasts" id="toasts"></div>
      <div class="photo" id="photo">
        <label>Tageszeit <input type="range" id="ph-tod" min="0" max="24" step="0.1"></label>
        <label>Drehen <input type="range" id="ph-orbit" min="-0.3" max="0.3" step="0.01" value="0"></label>
        <button id="ph-shot">${icon('camera')} Bild speichern</button>
        <button id="ph-exit">${icon('close')} Beenden</button>
      </div>
    </div>`);
    document.getElementById('app')!.appendChild(this.root);
    this.toastBox = $('#toasts', this.root);
    this.bind();
  }

  private bind() {
    const r = this.root, g = this.g;
    r.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((b) => b.onclick = () => { g.setSpeed(+b.dataset.sp!); this.refresh(); });
    r.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => b.onclick = () => this.openPanel(this.panel === b.dataset.p ? '' : b.dataset.p!));
    r.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((b) => b.onclick = () => {
      const c = b.dataset.cat as Cat | 'bulldoze' | 'plots';
      if ((c === 'bulldoze' || c === 'plots') && this.panel && innerWidth <= 1100) { if (this.panel === 'inspect') g.select(null); else this.openPanel(''); }
      if (c === 'plots') { this.cat = ''; if (g.c.sandbox) { this.toast('Sandbox: alle Grundstücke gehören dir bereits', 'info'); return; } g.setTool(g.tool.kind === 'plots' ? { kind: 'inspect' } : { kind: 'plots' }); this.renderTray(); return; }
      if (c === 'bulldoze') { this.cat = ''; g.setTool(g.tool.kind === 'bulldoze' ? { kind: 'inspect' } : { kind: 'bulldoze' }); this.renderTray(); return; }
      this.cat = this.cat === c ? '' : c;
      // phones / small windows: the tray would be hidden behind an open panel
      if (this.cat && this.panel && innerWidth <= 1100) { if (this.panel === 'inspect') g.select(null); else this.openPanel(''); }
      if (!this.cat) { g.setTool({ kind: 'inspect' }); g.setInfo(''); }
      if (this.cat !== 'info' && g.info) g.setInfo('');
      this.renderTray();
    });
    r.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => b.onclick = () => {
      const k = b.dataset.cam!;
      if (k === 'tiltup') g.cam.tilt(0.18); else if (k === 'tiltdown') g.cam.tilt(-0.18);
      else if (k === 'rot') g.cam.rotate(Math.PI / 4);
      else if (k === 'photo') this.photo(true);
      else g.cam.preset(k as 'vogel');
    });
    $('#ph-exit', r).onclick = () => this.photo(false);
    $('#undo', r).onclick = () => { g.undo(); audio.sfx('click'); this.renderTray(); };
    $<HTMLInputElement>('#ph-tod', r).oninput = (e) => { g.c.tod = +(e.target as HTMLInputElement).value; };
    $<HTMLInputElement>('#ph-orbit', r).oninput = (e) => { g.cam.orbit = +(e.target as HTMLInputElement).value; };
    $('#ph-shot', r).onclick = () => {
      g.sc.render();
      const url = g.sc.renderer.domElement.toDataURL('image/png');
      if (platform.saveImage(url)) { this.toast('Bild gespeichert', 'good'); return; }
      const a = document.createElement('a'); a.href = url; a.download = `megacity-${g.c.name}-${Date.now()}.png`; a.click();
      this.toast('Bild gespeichert', 'good');
    };
    window.addEventListener('keydown', (e) => {
      if (g.menuMode || (e.target as HTMLElement).tagName === 'INPUT') return;
      // Caps Lock / Shift must not break the letter shortcuts (R, B)
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if ((e.ctrlKey || e.metaKey) && k === 'z') { g.undo(); e.preventDefault(); return; }
      if (e.key === ' ') { g.togglePause(); this.refresh(); e.preventDefault(); }
      else if (e.key === '1' || e.key === '2' || e.key === '3') { g.setSpeed(+e.key); this.refresh(); }
      else if (e.key === 'Escape' && g.pov >= 0) { g.setPov(-1); this.renderPanel(); }
      else if (e.key === 'Escape') { if (g.photo) this.photo(false); else if (this.panel) this.openPanel(''); else { this.cat = ''; g.setTool({ kind: 'inspect' }); g.setInfo(''); this.renderTray(); } }
      else if (k === 'r' && !e.ctrlKey && (g.tool.kind === 'svc' || g.tool.kind === 'prop' || g.tool.kind === 'coaster')) g.rotateTool();
      else if (e.key === 'Delete') { g.deleteAtCursor(); e.preventDefault(); }
      else if (e.key === 'Enter' && g.tool.kind === 'line') g.finishLine();
      else if (k === 'b' && !e.ctrlKey) { g.setTool({ kind: 'bulldoze' }); this.cat = ''; this.renderTray(); }
    });
  }

  // ------------------------------------------------------------------ tool tray
  renderTray() {
    const g = this.g, c = g.c, tray = $('#tray', this.root);
    this.root.querySelectorAll<HTMLElement>('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === this.cat || (b.dataset.cat === 'bulldoze' && g.tool.kind === 'bulldoze') || (b.dataset.cat === 'plots' && g.tool.kind === 'plots')));
    const card = (key: string, ic: string, name: string, sub: string, active: boolean, locked = '', color = '') =>
      `<button class="card ${active ? 'on' : ''} ${locked ? 'locked' : ''}" data-k="${key}" ${locked ? `data-lock="${locked}"` : ''} ${color ? `style="--zc:${color}"` : ''}>${locked ? icon('lock', 22) : icon(ic, 24)}<b>${name}</b><small>${locked || sub}</small></button>`;
    const t = g.tool;
    let html = '';
    if (g.tool.kind === 'bulldoze' && !this.cat) html = `<div class="trow"><div class="tinfo">${icon('bulldoze')} <b>Abriss</b> – tippe oder ziehe über Straßen, Gebäude, Deko und Bäume. 50 % der Baukosten zurück.</div></div>`;
    else if (g.tool.kind === 'plots' && !this.cat) {
      const next = c.nextPlotPrice();
      html = `<div class="trow"><div class="tinfo">${icon('plot')} <b>Grundstücke</b> – tippe auf ein schraffiertes Nachbar-Grundstück, um es für ${eur(next)} zu kaufen. Eigene Grundstücke (unbebaut) kannst du für 50 % zurückverkaufen. Du besitzt ${c.ownedCount()} von ${c.owned.length}.</div></div>`;
    }
    else if (this.cat === 'roads') html = `<div class="trow">${[1, 2, 3, 5, 4, 6, 7].map((r) => card('r' + r, ROAD_ICON[r], ROADS[r].name, `${c.price(ROADS[r].cost)} €/Feld`, t.kind === 'road' && t.road === r, c.roadUnlocked(r) ? '' : `ab ${UNLOCK_ROAD[r]} Einw.`)).join('')}
        <span class="sep"></span>${card('rr', 'roundabout', 'Kreisverkehr', 'auf Kreuzung tippen', t.kind === 'roundabout')}</div>`;
    else if (this.cat === 'zones') html = `<div class="trow">${[1, 2, 3, 4, 5, 6, 0].map((z) => card('z' + z, ZONE_ICON[z], z ? ZONE_NAMES[z] : 'Entfernen', z ? `Nachfrage ${c.st.demand[z]}` : 'Zonen löschen', t.kind === 'zone' && t.zone === z, z && !c.zoneUnlocked(z) ? `ab ${UNLOCK_ZONE[z]} Einw.` : '', z ? '#' + ZONE_COLORS[z].toString(16).padStart(6, '0') : '')).join('')}</div>`;
    else if (this.cat === 'supply' || this.cat === 'services') {
      const cat = this.cat === 'supply' ? 'versorgung' : 'dienste';
      html = `<div class="trow">${SERVICES.filter((s) => s.cat === cat).map((s) => card('s' + s.id, SVC_ICON[s.id] || 'info', s.name, eur(c.price(s.cost)), t.kind === 'svc' && t.id === s.id, c.svcUnlocked(s.id) ? '' : `ab ${s.unlock} Einw.`)).join('')}</div>`;
    } else if (this.cat === 'parks') {
      html = `<div class="trow">${SERVICES.filter((s) => s.cat === 'parks' || s.cat === 'freizeit').map((s) => card('s' + s.id, SVC_ICON[s.id] || PARK_ICON[s.id], s.name, eur(s.cost), t.kind === 'svc' && t.id === s.id, c.svcUnlocked(s.id) ? '' : `ab ${s.unlock} Einw.`)).join('')}
        <span class="sep"></span>${PROPS.map((p) => card('p' + p.id, PROP_ICON[p.id], p.name, eur(p.cost), t.kind === 'prop' && t.id === p.id)).join('')}</div>`;
    } else if (this.cat === 'verkehr') {
      html = this.tu.tray(card);
    } else if (this.cat === 'freizeitpark' || this.cat === 'zoo') {
      html = this.pu.tray(this.cat, card) + this.pu.toolHint();
    } else if (this.cat === 'terrain') {
      const tm: [string, string, string][] = [['raise', 'mountainUp', 'Anheben'], ['lower', 'mountainDown', 'Absenken'], ['smooth', 'smooth', 'Glätten'], ['flatten', 'flat', 'Ebnen'], ['water', 'wave', 'Gewässer']];
      html = `<div class="trow">${tm.map(([m, ic, n]) => card('t' + m, ic, n, m === 'water' ? 'See/Kanal graben' : 'Gedrückt halten', t.kind === 'terra' && t.mode === m)).join('')}
        <span class="sep"></span>${card('tree+', 'tree', 'Bäume pflanzen', '20 €/Baum', t.kind === 'trees' && t.add)}${card('tree-', 'erase', 'Bäume roden', 'kostenlos', t.kind === 'trees' && !t.add)}</div>
        <div class="trow small"><label>Pinselgröße <input type="range" id="brush" min="1" max="8" step="1" value="${this.brush}"></label><span id="brushv">${this.brush * CELL * 2} m</span></div>`;
    } else if (this.cat === 'info') {
      html = `<div class="trow">${INFO_VIEWS.map((v) => `<button class="chip ${g.info === v.id ? 'on' : ''}" data-info="${v.id}">${v.name}</button>`).join('')}</div>`;
    }
    if ((t.kind === 'svc' || t.kind === 'prop') && html && this.cat !== 'freizeitpark' && this.cat !== 'zoo' && this.cat !== 'verkehr') html += `<div class="trow small"><button class="chip" id="rotbtn">${icon('rotate', 16)} Drehen (R)</button><span class="muted">${t.kind === 'svc' ? SVC[t.id].desc : PROPS.find((p) => p.id === t.id)!.desc}</span></div>`;
    if (t.kind === 'road') html += `<div class="trow small"><span class="muted">${ROADS[t.road].desc}. ${t.road === 5 ? 'Gerade von Hang zu Hang ziehen (mind. 3 Felder).' : 'Ziehen: Start → Ende. Über Wasser entstehen Brücken.'}</span></div>`;
    if (t.kind === 'roundabout') html += `<div class="trow small"><span class="muted">Tippe auf eine Kreuzung: Es entsteht ein Kreisverkehr mit grüner Mittelinsel – weniger Stau an großen Kreuzungen.</span></div>`;
    if (t.kind === 'zone') html += `<div class="trow small"><span class="muted">${t.zone ? 'Rechteck aufziehen – Zonen bis 4 Felder neben Straßen. Gebäude wachsen bei Nachfrage.' : 'Rechteck aufziehen, um Zonen und ihre Gebäude zu entfernen.'}</span></div>`;
    tray.innerHTML = html;
    tray.classList.toggle('open', !!html);
    tray.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => b.onclick = () => {
      audio.sfx('click');
      if (b.dataset.lock) { this.toast(`Gesperrt – ${b.dataset.lock.replace('ab', 'wird ab')} freigeschaltet`, 'info'); return; }
      const k = b.dataset.k!;
      let tool: Tool = { kind: 'inspect' };
      if (k === 'rr') tool = { kind: 'roundabout', road: 1 };
      else if (k[0] === 'r') tool = { kind: 'road', road: +k.slice(1) };
      else if (k[0] === 'z') tool = { kind: 'zone', zone: +k.slice(1) };
      else if (k[0] === 's') tool = { kind: 'svc', id: k.slice(1), rot: 0, theme: SVC[k.slice(1)].pk ? this.pu.theme : undefined };
      else if (k[0] === 'C') tool = { kind: 'coaster', type: k.slice(1), rot: 1, theme: this.pu.theme };
      else if (k[0] === 'E') tool = { kind: 'encl', biome: k.slice(1) as 'grasland' };
      else if (k[0] === 'L') tool = { kind: 'line', mode: k.slice(1) as 'bus', stops: [] };
      else if (k[0] === 'p') tool = { kind: 'prop', id: k.slice(1), rot: 0 };
      else if (k === 'tree+' || k === 'tree-') tool = { kind: 'trees', add: k === 'tree+', size: this.brush };
      else if (k[0] === 't') tool = { kind: 'terra', mode: k.slice(1) as 'raise', size: this.brush };
      const cur = g.tool;
      if (JSON.stringify({ ...cur, rot: 0 }) === JSON.stringify({ ...tool, rot: 0 })) tool = { kind: 'inspect' };
      g.setTool(tool);
      this.renderTray();
    });
    tray.querySelectorAll<HTMLButtonElement>('[data-info]').forEach((b) => b.onclick = () => { g.setInfo(g.info === b.dataset.info ? '' : b.dataset.info as InfoView); this.renderTray(); });
    const br = $<HTMLInputElement>('#brush', tray);
    if (br) br.oninput = () => { this.brush = +br.value; $('#brushv', tray).textContent = `${this.brush * CELL * 2} m`; const tt = g.tool; if (tt.kind === 'terra' || tt.kind === 'trees') tt.size = this.brush; };
    const rb = $('#rotbtn', tray); if (rb) rb.onclick = () => g.rotateTool();
    this.pu.bindTray(tray); this.tu.bindTray(tray);
  }

  setHint(text: string, ok: boolean) {
    const e = $('#hint', this.root), tr = $('#tray', this.root);
    // always float just above the build tray (its height changes with the category and screen size)
    if (text && tr) { const r = tr.getBoundingClientRect(); e.style.bottom = r.height > 0 && getComputedStyle(tr).display !== 'none' ? `${Math.round(innerHeight - r.top + 8)}px` : ''; }
    e.textContent = text; e.className = 'hint' + (text ? ' show' : '') + (ok ? '' : ' bad'); }

  // ------------------------------------------------------------------ top bar refresh (every sim day)
  refresh() {
    const g = this.g, c = g.c, st = c.st;
    if (c.sandbox) $('#s-money', this.root).textContent = '∞ Sandbox'; else tween($('#s-money', this.root), c.money, eur);
    $('#s-money', this.root).classList.toggle('neg', !c.sandbox && c.money < 0);
    $('#aibtn', this.root).classList.toggle('on', c.ai.on);
    if (this.panel === 'ai') { const st = $('#ai-stat', this.root); if (st) st.textContent = this.aiStatus(); const w = $('#sig-w', this.root); if (w) w.textContent = this.sigWait(); const n = $('#sig-n', this.root); if (n) n.textContent = String(g.traffic.signals.list.length); }
    if (this.panel === 'simulate' && g.life && g.life.news.length && g.life.news[0] !== this.lifeSeen) { this.lifeSeen = g.life.news[0]; const l = $('#life-log', this.root); if (l) l.innerHTML = this.lifeLog(); }
    if (this.panel === 'ai' && c.ai.log.length && c.ai.log[0].day !== this.aiSeen) { this.aiSeen = c.ai.log[0].day; const l = $('#ai-log', this.root); if (l) l.innerHTML = this.aiLog(); }
    const flow = st.incomeM - st.expenseM;
    $('#s-flow', this.root).textContent = `${flow >= 0 ? '+' : ''}${eur(flow)}/Monat`;
    $('#s-flow', this.root).className = flow >= 0 ? 'pos' : 'neg';
    tween($('#s-pop', this.root), st.pop, num);
    $('#s-happy', this.root).textContent = st.happy + ' %';
    $('#s-date', this.root).textContent = c.dateString();
    let noP = 0, noW = 0;
    for (const b of c.buildings) if (b && b.kind === 'zone' && !b.abandoned) { if (!b.powered) noP++; if (!b.watered) noW++; }
    for (const [id, use, cap, unit, short] of [['#sp-p', st.powerUse, st.powerCap, 'MW', noP], ['#sp-w', st.waterUse, st.waterCap, 'm³', noW]] as [string, number, number, string, number][]) {
      const e = $(id, this.root), r = short ? 2 : cap > 0 ? use / cap : 0;
      (e.querySelector('b') as HTMLElement).style.width = Math.min(100, r * 100) + '%';
      e.className = r > 1 ? 'neg' : r > 0.85 ? 'warn' : '';
      e.title = `${id === '#sp-p' ? 'Strom' : 'Wasser'}: ${Math.round(use)} / ${Math.round(cap)} ${unit}${short ? ` – ${short} Gebäude ohne ${id === '#sp-p' ? 'Strom' : 'Wasser'}!` : ''}`;
    }
    for (const z of [1, 2, 3, 4, 6]) { const v = st.demand[z]; const e = $('#d' + z, this.root); e.style.height = Math.abs(v) / 2 + '%'; e.classList.toggle('neg', v < 0); }
    this.root.querySelectorAll<HTMLElement>('[data-sp]').forEach((b) => b.classList.toggle('on', +b.dataset.sp! === g.speed));
    // notices → toasts (stale ones from fast forward stay in the notices panel only)
    const fresh = c.notices.filter((n) => n.id > this.lastNotice);
    for (const n of fresh.filter((n) => c.day - n.day <= 3 || n.text.startsWith('Meilenstein')).slice(-3)) { this.toast(n.text, n.kind); if (n.text.startsWith('Meilenstein')) { audio.sfx('chime'); this.g.ov.fireworks(this.g.cam.target.x, this.g.cam.target.z, 8); } }
    if (c.notices.length) this.lastNotice = c.notices[c.notices.length - 1].id;
    const badge = $('#nbadge', this.root); badge.textContent = c.notices.filter((n) => c.day - n.day < 30).length ? '•' : '';
    if (this.panel && this.panel !== 'menu' && this.panel !== 'saves') this.renderPanel();
    if (this.cat === 'zones') for (const z of [1, 2, 3, 4, 5, 6]) { const e = $<HTMLElement>(`#tray [data-k="z${z}"]:not(.locked) small`, this.root); if (e) e.textContent = `Nachfrage ${st.demand[z]}`; }
  }
  /** called every frame (cheap) */
  tickClock() {
    const c = this.g.c;
    const hh = Math.floor(c.tod), mm = Math.floor((c.tod - hh) * 60);
    if (this.panel === 'inspect' && (this.g.selected?.kind === 'guest' || this.g.selected?.kind === 'animal') && (this.liveAcc += 1 / 60) > 1) { this.liveAcc = 0; this.renderPanel(); }
    { const wx = this.g.c.wx; const wk = `${wx.version}|${wx.cur.temp}|${wx.cur.type}`; if (this.wxVer !== wk) { this.wxVer = wk; $('#s-wx', this.root).innerHTML = icon(WEATHER[wx.cur.type].svg, 24); $('#s-temp', this.root).textContent = wx.cur.temp + ' °C'; $('#s-wxn', this.root).textContent = WEATHER[wx.cur.type].name; } }
    $('#s-time', this.root).textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${SEASONS[c.season]}`;
  }

  toast(text: string, kind: 'info' | 'good' | 'warn' | 'bad' = 'info') {
    if (!text) return;
    const same = [...this.toastBox.children].find((e) => (e as HTMLElement).dataset.t === text && !e.classList.contains('out')) as HTMLElement | undefined;
    if (same) { const n = (+(same.dataset.n || 1)) + 1; same.dataset.n = String(n); same.dataset.at = String(Date.now()); same.querySelector('em')!.textContent = '×' + n; same.classList.remove('bump'); void same.offsetWidth; same.classList.add('bump'); return; }
    const t = h(`<div class="toast ${kind}"><span>${text}</span><em></em></div>`);
    t.dataset.t = text; t.onclick = () => { t.classList.add('out'); setTimeout(() => t.remove(), 400); };
    this.toastBox.appendChild(t);
    const max = innerHeight < 560 ? 2 : 4;
    while (this.toastBox.children.length > max) this.toastBox.firstElementChild!.remove();
    t.dataset.at = String(Date.now());
    const fade = () => { const left = 4200 - (Date.now() - +t.dataset.at!); if (left > 50) { setTimeout(fade, left); return; } t.classList.add('out'); setTimeout(() => t.remove(), 400); };
    setTimeout(fade, 4200);
  }

  // ------------------------------------------------------------------ panels
  openPanel(p: string) {
    if (p !== this.panel) { const el = $('#panel', this.root); if (el) el.scrollTop = 0; }
    this.panel = p;
    if (p !== 'inspect' && this.g.selected) this.g.select(null);
    this.renderPanel();
  }
  select(s: Selection | null) {
    if (s) { if (this.panel !== 'inspect') { const el = $('#panel', this.root); if (el) el.scrollTop = 0; } this.panel = 'inspect'; this.renderPanel(); }
    else if (this.panel === 'inspect') { this.panel = ''; this.renderPanel(); }
  }
  renderPanel() {
    const el = $('#panel', this.root);
    const p = this.panel;
    el.classList.toggle('open', !!p);
    document.body.classList.toggle('panel-open', !!p);
    if (!p) { el.innerHTML = ''; return; }
    const head = (title: string, ic: string) => `<header>${icon(ic)}<h2>${title}</h2><button class="x" data-close>${icon('close')}</button></header>`;
    let body = '';
    if (p === 'inspect') body = this.inspectHtml();
    else if (p === 'budget') body = head('Wirtschaft & Budget', 'money') + this.budgetHtml();
    else if (p === 'stats') body = head('Statistik', 'chart') + this.statsHtml();
    else if (p === 'milestones') body = head('Meilensteine', 'trophy') + this.milestonesHtml();
    else if (p === 'notices') body = head('Meldungen', 'bell') + this.noticesHtml();
    else if (p === 'menu') body = head('Menü', 'menu') + this.menuHtml();
    else if (p === 'ai') body = head('KI-Zentrale', 'bot') + this.aiHtml();
    else if (p === 'policies') body = head('Verordnungen', 'policy') + this.policiesHtml();
    else if (p === 'saves') body = head('Speichern', 'save') + `<div id="slots">Lade …</div>`;
    else if (p === 'wishes') body = head('Fan-Wünsche & Roadmap', 'heart') + wishesHtml();
    else if (p === 'lines') body = head('Linien & Nahverkehr', 'route') + this.tu.linesHtml();
    else if (p === 'tourism') body = head('Tourismus', 'camera') + this.tu.tourismHtml();
    else if (p === 'simulate') body = head('Simulation', 'cloudsun') + this.simHtml();
    else if (p === 'weather') body = head('Wetter & Ereignisse', 'cloud') + this.tu.weatherHtml();
    // keep slider focus while dragging
    const active = document.activeElement as HTMLInputElement | null;
    if (active && el.contains(active) && active.type === 'range') return;
    el.innerHTML = body;
    el.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => b.onclick = () => { this.panel = ''; this.g.select(null); this.renderPanel(); });
    this.bindPanel(el);
    if (p === 'stats') this.drawChart(el);
    if (p === 'saves') this.renderSlots(el, 'save');
  }

  private inspectHtml(): string {
    const g = this.g, s = g.selected, c = g.c, f = g.sim.f;
    if (!s) return '';
    const close = `<button class="x" data-close>${icon('close')}</button>`;
    const pk = this.pu.inspect(close); if (pk !== null) return pk;
    if (s.kind === 'building') {
      const b = s.b, i = b.z * N + b.x;
      if (b.kind === 'svc') {
        const d = SVC[b.svc];
        const eff = d.effect === 'power' ? `Liefert ${d.amount} MW Strom` : d.effect === 'water' ? `Liefert ${d.amount} m³ Wasser/Tag` : d.effect === 'sewage' ? `Reinigt ${d.amount} m³ Abwasser/Tag` : d.effect === 'garbage' ? `${d.amount} t Müll/Tag${d.power ? ` · ${d.power} MW Strom` : ''}` : `Wirkt im Umkreis von ${d.radius * CELL} m`;
        return `<header>${icon(SVC_ICON[b.svc] || TR_ICON[b.svc] || 'info')}<h2>${businessName(b, c.name)}</h2>${close}</header>
          <p class="muted">${d.name !== businessName(b, c.name) ? `<b>${d.name}</b> · ` : ''}${d.desc}</p>
          ${b.svc === 'landfill' ? `<div class="meter"><span>Füllstand</span><div><i style="width:${Math.min(100, (b.fill || 0) / (d.storage || 1) * 100)}%"></i></div><b>${Math.round((b.fill || 0) / (d.storage || 1) * 100)} %</b></div>` : ''}
          ${d.tr ? '' : `<div class="kv"><span>Wirkung</span><b>${eff}</b></div>`}${this.tu.stopHtml(b)}
          <div class="kv"><span>Unterhalt</span><b>${eur(d.upkeep * c.serviceBudget / 100)}/Monat</b></div>
          <div class="kv"><span>Arbeitsplätze</span><b>${d.jobs}</b></div>
          <div class="kv"><span>Gebaut</span><b>Tag ${b.born}</b></div>
          <button class="btn danger" id="demolish">${icon('bulldoze', 16)} Abreißen (+${eur(d.cost * 0.4)})</button>`;
      }
      const cap = ZONE_CAP[b.type][b.level];
      const res = b.type === Zone.Res;
      const why = b.why.map(([k, v]) => `<div class="why"><span>${k}</span><i style="--w:${Math.min(100, Math.abs(v) * 2)}%" class="${v < 0 ? 'neg' : ''}"></i><b>${v > 0 ? '+' : ''}${v}</b></div>`).join('');
      const name = b.type === Zone.Farm ? (b.variant === 1 ? businessName(b, c.name) : 'Feld') : businessName(b, c.name);
      const hasSvc = (eff: string) => c.buildings.some((x) => x && x.kind === 'svc' && SVC[x.svc].effect === eff);
      const needs = res && b.needs ? `<h3>Bedürfnisse der Bewohner</h3>${b.needs.map((v, k) => `<div class="meter"><span>${NEED_NAMES[k]}</span><div><i style="width:${v}%" class="${v < 35 ? 'neg' : v < 60 ? 'warn' : ''}"></i></div><b>${v}</b></div>`).join('')}
        <div class="kv"><span>Bildung</span><b>${EDU_NAMES[Math.max(0, Math.min(EDU_NAMES.length - 1, Math.round(b.edu ?? 0)))]}</b></div><div class="kv"><span>Einkommen</span><b>${CLASS_NAMES[Math.max(0, Math.min(CLASS_NAMES.length - 1, Math.round(b.wealth ?? 0)))]}</b></div>` : '';
      return `<header>${icon(ZONE_ICON[b.type])}<h2>${name}</h2>${close}</header>
        <p class="muted small">${b.type === Zone.Res ? 'Wohngebäude' : businessCategory(b)} · ${ZONE_NAMES[b.type]} · Stufe ${b.level}</p>
        ${b.abandoned ? `<div class="alert bad">Verlassen – wird in ${Math.max(0, 40 - b.abandonDays)} Tagen abgerissen, falls sich nichts bessert</div>` : ''}
        <div class="kv"><span>${res ? 'Bewohner' : 'Arbeitsplätze'}</span><b>${b.occ} / ${cap}</b></div>
        <div class="kv"><span>Strom</span><b class="${b.powered ? 'pos' : 'neg'}">${b.powered ? 'versorgt' : 'fehlt'}</b></div>
        <div class="kv"><span>Wasser</span><b class="${b.watered ? 'pos' : 'neg'}">${b.watered ? 'versorgt' : 'fehlt'}</b></div>
        <div class="kv"><span>Grundstückswert</span><b>${Math.round(f.land[i])}</b></div>
        <div class="kv"><span>Zufriedenheit</span><b>${Math.round(b.happy)} %</b></div>
        ${this.towerKv(b, i)}
        <div class="kv"><span>Müll</span><b class="${(b.garbage || 0) > 60 ? 'neg' : 'pos'}">${(b.garbage || 0) > 60 ? 'wird nicht abgeholt' : hasSvc('garbage') ? 'wird abgeholt' : 'noch kein Bedarf'}</b></div>
        <div class="kv"><span>Abwasser</span><b class="${b.sewered === false ? 'neg' : 'pos'}">${b.sewered === false ? 'läuft über – Kläranlage fehlt' : hasSvc('sewage') ? 'wird geklärt' : 'noch kein Bedarf'}</b></div>
        ${needs}
        <h3>Warum? – alle Einflüsse</h3>${why || '<p class="muted">Wird am nächsten Tag berechnet.</p>'}
        ${b.level < 3 && b.type !== Zone.Farm ? `<p class="muted small">Nächste Stufe: Zufriedenheit ≥ ${[0, 55, 68][b.level]} %, Grundstückswert ≥ ${[0, 30, 52][b.level]}, Strom + Wasser${b.level === 2 ? ', Feuerwehr' + (res ? ' und Schule' : '') + ' in der Nähe' : ''}.</p>` : ''}
        <button class="btn danger" id="demolish">${icon('bulldoze', 16)} Abreißen</button>`;
    }
    if (s.kind === 'citizen') {
      const ci = g.citizens.list.get(s.id);
      if (!ci) return `<header>${icon('people')}<h2>Bürger</h2>${close}</header><p class="muted">Ist weggezogen.</p>`;
      const home = c.buildings[ci.home], work = ci.work >= 0 ? c.buildings[ci.work] : null;
      const bname = (b: typeof home) => !b ? '–' : businessName(b, c.name);
      const kinds = { worker: 'Berufstätig', student: 'Schüler:in / Student:in', senior: 'Rentner:in', kid: 'Kind' };
      const veh = ci.car >= 0 ? CAR_MODELS[ci.car] : 'kein Auto (zu Fuß)';
      const happy = home ? Math.round(home.happy) : 50;
      return `<header>${icon('people')}<h2>${ci.name}</h2>${close}</header>
        <div class="alert">${g.citizens.statusText(ci)}</div>
        <div class="kv"><span>Alter</span><b>${ci.age} Jahre</b></div>
        <div class="kv"><span>Lebensphase</span><b>${kinds[ci.kind]}</b></div>
        <div class="kv"><span>Beruf</span><b>${ci.job}</b></div>
        <div class="kv"><span>Wohnt in</span><b>${bname(home)}</b></div>
        <div class="kv"><span>Arbeitet bei</span><b>${work ? bname(work) : ci.kind === 'worker' ? 'sucht Arbeit' : '–'}</b></div>
        <div class="kv"><span>Fahrzeug</span><b>${veh}</b></div>
        ${ci.kind === 'worker' ? `<div class="kv"><span>Arbeitszeit</span><b>${fmtH(ci.leave)} – ${fmtH(ci.back)} Uhr</b></div>` : ''}
        <div class="kv"><span>Zufriedenheit</span><b>${happy} %</b></div>
        <h3>Tagebuch</h3>${ci.log.map((l) => `<div class="kv"><span>${l.slice(0, 5)}</span><b>${l.slice(6)}</b></div>`).join('') || '<p class="muted small">Noch nichts erlebt.</p>'}
        <div class="trow" style="margin-top:12px"><button class="btn" id="follow">${icon('camera', 16)} ${g.follow === ci.id ? 'Folgen beenden' : 'Kamera folgt'}</button>${home ? `<button class="btn" id="gohome">${icon('home', 16)} Zuhause</button>` : ''}</div>`;
    }
    if (s.kind === 'road') {
      const r = ROADS[c.road[s.z * N + s.x]];
      const load = g.traffic.load[s.z * N + s.x];
      return `<header>${icon('road')}<h2>${r.name}</h2>${close}</header><p class="muted">${r.desc}</p>
        <div class="kv"><span>Kapazität</span><b>${r.capacity || '–'} Fahrzeuge/Feld</b></div><div class="kv"><span>Tempo</span><b>${Math.round(r.speed * 3.6)} km/h</b></div>
        <div class="kv"><span>Verkehr aktuell</span><b>${load.toFixed(1)}</b></div><div class="kv"><span>Unterhalt</span><b>${eur(r.upkeep)}/Monat</b></div>
        <div class="kv"><span>Brücke</span><b>${c.t.isWater(s.x, s.z) ? 'ja' : 'nein'}</b></div>`;
    }
    if (s.kind !== 'cell') return '';
    const i = s.z * N + s.x, t = c.t;
    return `<header>${icon('terrain')}<h2>Gelände</h2>${close}</header>
      <div class="kv"><span>Höhe</span><b>${t.cellAvg(s.x, s.z).toFixed(1)} m</b></div>
      <div class="kv"><span>Steigung</span><b>${t.slope(s.x, s.z).toFixed(1)} m</b></div>
      <div class="kv"><span>Klima</span><b>${t.temp[i] < 0.3 ? 'alpin' : t.temp[i] < 0.55 ? 'gemäßigt' : 'warm'}, ${t.moist[i] < 0.4 ? 'trocken' : t.moist[i] > 0.65 ? 'feucht' : 'normal'}</b></div>
      <div class="kv"><span>Grundstückswert</span><b>${Math.round(f.land[i])}</b></div>
      <div class="kv"><span>Zone</span><b>${ZONE_NAMES[c.zone[i]] || '–'}</b></div>
      <div class="kv"><span>Bäume</span><b>${t.trees[i]}</b></div>
      <div class="kv"><span>Grundstück</span><b>${c.ownedCell(s.x, s.z) ? 'gehört der Stadt' : `nicht gekauft (${eur(c.nextPlotPrice())})`}</b></div>
      ${c.acc[i] > 4 && !t.isWater(s.x, s.z) ? '<p class="muted small">Zu weit von einer Straße entfernt, um Zonen auszuweisen.</p>' : ''}`;
  }

  private budgetHtml(): string {
    const c = this.g.c, st = c.st, ib = st.incomeBy, eb = st.expenseBy;
    const row = (k: string, v: number, neg = false) => `<div class="kv"><span>${k}</span><b class="${neg ? 'neg' : 'pos'}">${neg ? '−' : '+'}${eur(v)}</b></div>`;
    const taxes = [1, 2, 3, 4, 5, 6].map((z) => `<div class="slider"><span>${ZONE_NAMES[z]}</span><input type="range" min="1" max="29" value="${c.taxes[z]}" data-tax="${z}"><b>${c.taxes[z]} %</b></div>`).join('');
    const loans = c.loans.map((l, i) => `<div class="loan"><span>${eur(l.amount)} · ${(l.rate * 100).toFixed(0)} % · noch ${l.left} Monate · ${eur(l.payment)}/Monat</span><button class="chip" data-repay="${i}">Tilgen (${eur(this.g.sim.remaining(l))})</button></div>`).join('');
    return `${c.sandbox ? '<div class="alert">Sandbox: unbegrenztes Geld – die Zahlen zeigen, wie sich deine Stadt rechnen würde.</div>' : ''}
      <h3>Einnahmen pro Monat</h3>${row('Wohnen', ib.res)}${row('Gewerbe', ib.com)}${row('Industrie', ib.ind)}${row('Büro', ib.office)}${row('Landwirtschaft', ib.farm)}${row('Freizeit', st.incomeLeisure)}${row(`Tourismus (${num(st.tourists)} Gäste)`, st.tourismIncome)}
      <h3>Ausgaben pro Monat</h3>${row('Straßen', eb.roads, true)}${row('Dienste & Versorgung', eb.services - st.policyCost, true)}${st.policyCost ? row('Verordnungen', st.policyCost, true) : ''}${row('Kredite', eb.loans, true)}
      <div class="kv total"><span>Saldo</span><b class="${st.incomeM - st.expenseM >= 0 ? 'pos' : 'neg'}">${eur(st.incomeM - st.expenseM)}</b></div>
      <h3>Wirtschaftslage</h3>
      <div class="alert ${c.phase === 'crisis' ? 'bad' : c.phase === 'boom' ? 'good' : ''}">${c.phase === 'boom' ? 'Aufschwung! Mehr Nachfrage und Einnahmen.' : c.phase === 'crisis' ? 'Wirtschaftskrise – weniger Einnahmen und Touristen.' : 'Stabile Konjunktur.'}</div>
      <div class="grid2">
        <div class="tile"><small>Inflation</small><b>${(c.inflation * 100).toFixed(1)} %</b></div><div class="tile"><small>Preisindex</small><b>${(c.priceIndex * 100).toFixed(0)}</b></div>
        <div class="tile"><small>Lohnniveau</small><b>${eur(st.wage)}</b></div><div class="tile"><small>Bodenpreis</small><b>${eur(st.landPrice)}/m²</b></div>
        <div class="tile"><small>Immobilienmarkt</small><b>${Math.round(st.realEstate)}</b></div><div class="tile"><small>Touristen</small><b>${num(st.tourists)}</b></div>
      </div>
      <h3>Steuern</h3>${taxes}<p class="muted small">Über 9 % sinken Nachfrage und Zufriedenheit, darunter steigen sie.</p>
      <h3>Budget der Dienste</h3><div class="slider"><span>Finanzierung</span><input type="range" min="50" max="150" step="5" value="${c.serviceBudget}" id="svcbud"><b>${c.serviceBudget} %</b></div>
      <p class="muted small">Mehr Budget = größere Reichweite und mehr Leistung, aber höhere Kosten.</p>
      <h3>Kredite</h3>${loans || '<p class="muted small">Keine laufenden Kredite.</p>'}
      ${c.sandbox ? '' : `<div class="trow wrap">${LOANS.map((l, i) => `<button class="chip" data-loan="${i}" ${c.loans.length >= 3 ? 'disabled' : ''}>${eur(l.amount)} · ${(l.rate * 100).toFixed(0)} % · ${l.months / 12} J.</button>`).join('')}</div>`}`;
  }

  private simHtml(): string {
    const c = this.g.c, wx = c.wx, hh = Math.floor(c.tod), mm = Math.floor((c.tod - hh) * 60);
    const chip = (attr: string, v: string | number, label: string, on: boolean, ic = '') => `<button class="chip ${on ? 'on' : ''}" ${attr}="${v}">${ic ? icon(ic, 16) : ''}${label}</button>`;
    const seasons = ['Winter', 'Frühling', 'Sommer', 'Herbst'];
    const busy = this.ffLeft > 0;
    return `<p class="muted small">Teste deine Stadt unter bestimmten Bedingungen. Festgelegte Jahreszeit und festgelegtes Wetter wirken auch auf die Simulation – Heizen, Wasserverbrauch, Solar- und Windstrom, Besucher und Verkehr.</p>
      <h3>Jahreszeit</h3><div class="trow wrap">${chip('data-season', -1, 'Automatisch', c.seasonLock < 0)}${seasons.map((n, k) => chip('data-season', k, n, c.seasonLock === k, ['snow', 'flower', 'sun', 'tree'][k])).join('')}</div>
      <h3>Wetter</h3><div class="trow wrap">${chip('data-wx', '', 'Automatisch', !wx.lock)}${(Object.keys(WEATHER) as (keyof typeof WEATHER)[]).map((k) => chip('data-wx', k, WEATHER[k].name, wx.lock === k, WEATHER[k].svg)).join('')}</div>
      <h3>Tageszeit</h3>
      <div class="slider"><span>Uhrzeit</span><input type="range" id="sim-tod" min="0" max="23.99" step="0.05" value="${c.tod.toFixed(2)}"><b id="sim-todv">${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}</b></div>
      <div class="trow wrap">${[['Morgen', 7], ['Mittag', 12.5], ['Abend', 19], ['Nacht', 23]].map(([n, t]) => chip('data-tod', t, n as string, false)).join('')}${chip('data-clock', 1, c.todLock ? 'Uhr läuft wieder' : 'Uhr anhalten', c.todLock, c.todLock ? 'play' : 'pause')}</div>
      <h3>Vorspulen</h3>
      <p class="muted small">Die Stadt wird im Zeitraffer weitersimuliert – Wirtschaft, Wachstum, Wetter und Ereignisse laufen mit.</p>
      <div class="trow wrap">${chip('data-ff', 30, '1 Monat', false, 'update')}${chip('data-ff', 90, '3 Monate', false, 'update')}${chip('data-ff', 360, '1 Jahr', false, 'update')}</div>
      ${c.seasonLock < 0 ? `<div class="trow wrap" style="margin-top:6px">${seasons.map((n, k) => k === c.season ? '' : chip('data-ffs', k, 'Bis ' + n, false)).join('')}</div>` : '<p class="muted small">„Bis Jahreszeit“ geht nur mit automatischer Jahreszeit.</p>'}
      <div id="sim-ff" class="${busy ? '' : 'muted'} small" style="margin-top:8px">${busy ? `Simuliere … noch ${this.ffLeft} Tage <button class="chip" data-ffstop="1">Stopp</button>` : ''}</div>
      <h3>${icon('people', 16)} Stadtleben</h3>
      <p class="muted small">Rund um die Kamera sind Passanten, Jogger, Hundebesitzer, Kinder und mehr Autos unterwegs. Leute bleiben stehen und plaudern, Straßenmusiker spielen, und ab und zu passiert etwas: Unfälle mit Polizei, Rettungseinsätze, Kleinbrände mit Feuerwehr, Hochzeitskorsos, Eiswagen im Sommer, Schneeballschlachten im Winter.</p>
      <div class="trow wrap">${DENS_NAMES.map((n, k) => chip('data-dens', k, 'Passanten: ' + n, c.life.dens === k)).join('')}</div>
      <label class="toggle"><input type="checkbox" id="life-ev" ${c.life.events ? 'checked' : ''}> Zufällige Ereignisse (Unfälle, Einsätze, Feste)</label>
      <label class="toggle"><input type="checkbox" id="life-news" ${c.life.news ? 'checked' : ''}> Meldung, wenn etwas passiert</label>
      <h3>Was gerade passiert</h3><div id="life-log">${this.lifeLog()}</div>`;
  }
  lifeLog(): string {
    const L = this.g.life, c = this.g.c;
    if (!L || !L.news.length) return '<p class="muted small">Noch nichts Besonderes – schau dich in der Stadt um.</p>';
    return `<ul class="ailog">${L.news.map((n, k) => `<li><small>${c.day === n.day ? '' : c.day - n.day === 1 ? 'gestern ' : `vor ${c.day - n.day} Tagen `}${String(Math.floor(n.tod)).padStart(2, '0')}:${String(Math.floor((n.tod % 1) * 60)).padStart(2, '0')}</small>${n.text} <button class="chip" data-lifego="${k}">Ansehen</button></li>`).join('')}</ul>`;
  }
  private aiSeen = -1;
  private lifeSeen: unknown = null;
  private aiHtml(): string {
    const c = this.g.c, a = c.ai;
    const chip = (attr: string, v: string | number, label: string, on: boolean) => `<button class="chip ${on ? 'on' : ''}" ${attr}="${v}">${label}</button>`;
    return `<p class="muted small">Die KI baut deine Stadt selbstständig weiter – mit denselben Regeln und Kosten wie du: Straßenblöcke, Zonen nach Nachfrage, Strom, Wasser, Müll, Schulen, Kliniken, Polizei, Feuerwehr, Tankstellen und Parks – und wenn die Stadt wächst auch Bus-, Tram-, U-Bahn- und Fährlinien, Bahnhof mit Gleis, Hafen, Flughafen, Spielplätze, Minigolf, Kletterwald, Kartbahn, einen Freizeitpark mit Achterbahn und Zoo sowie passende Verordnungen.${c.sandbox ? '' : ' Sie hält eine Geldreserve, baut Extras nur bei Überschuss und spart bei Geldnot (Steuern, weniger Fahrzeuge, überzählige Kraftwerke).'} Deine eigenen Gebäude und Zonen rührt sie nicht an.</p>
      <h3>${icon('bot', 16)} KI-Baumeister</h3><button class="btn aitog ${a.on ? 'on' : ''}" data-ai="toggle">${icon(a.on ? 'pause' : 'play', 16)} ${a.on ? 'KI-Baumeister anhalten' : 'KI-Baumeister starten'}</button>
      <p class="small aistat" id="ai-stat">${this.aiStatus()}</p>
      <h3>Tempo</h3><div class="trow wrap">${chip('data-aisp', 0, 'Gemütlich', a.speed === 0)}${chip('data-aisp', 1, 'Normal', a.speed === 1)}${chip('data-aisp', 2, 'Schnell', a.speed === 2)}${chip('data-aisp', 3, 'Turbo', a.speed === 3)}</div>
      ${c.sandbox ? '' : `<label class="toggle"><input type="checkbox" id="ai-buy" ${a.buy ? 'checked' : ''}> Darf neue Grundstücke kaufen, wenn der Platz ausgeht</label>`}
      <h3>Zuletzt gebaut</h3><div id="ai-log">${this.aiLog()}</div>
      <h3>${icon('traffic', 16)} Ampeln</h3>
      <p class="muted small">Ampeln stehen an allen Kreuzungen und an Einmündungen von Alleen. <b>KI-Ampeln</b> zählen die wartenden und heranfahrenden Autos und geben der vollen Richtung Grün – an leeren Kreuzungen muss niemand warten.</p>
      <div class="trow wrap">${SIGNAL_MODES.map((n, k) => chip('data-sig', k, n, c.signalMode === k)).join('')}</div>
      <div class="grid2" style="margin-top:8px"><div class="tile"><small>Ampelkreuzungen</small><b id="sig-n">${this.g.traffic.signals.list.length}</b></div><div class="tile"><small>Ø Wartezeit an Rot</small><b id="sig-w">${this.sigWait()}</b></div></div>`;
  }
  private towerKv(b: Building, i: number): string {
    if (b.type !== Zone.Res && b.type !== Zone.Com && b.type !== Zone.Office) return '';
    const sim = this.g.sim, nt = sim.towers[i] - (b.level >= 3 ? 1 : 0), land = this.g.sim.f.land[i];
    if (b.level >= 3) return `<div class="kv"><span>Hochhaus</span><b class="pos">ja${nt > 0 ? ` · ${nt} weitere in der Nähe` : ''}</b></div>`;
    if (b.level < 2) return '';
    const txt = this.g.c.policy('height') ? 'Höhenbegrenzung aktiv' : sim.towerN >= sim.towerMax ? `Limit erreicht (${sim.towerN}/${sim.towerMax})` : land < (nt > 0 ? 55 : 68) ? `Lage zu schlecht (Wert ${Math.round(land)}/${nt > 0 ? 55 : 68})` : nt > 0 ? `gute Chance – ${nt} Hochhaus${nt > 1 ? 'häuser' : ''} nebenan` : 'möglich, aber selten (erstes im Viertel)';
    return `<div class="kv"><span>Hochhaus</span><b>${txt}</b></div>`;
  }
  private sigWait(): string { const w = this.g.traffic.signals.avgWait; return this.g.c.signalMode === 0 ? '–' : w > 0 ? `${w.toFixed(1)} s` : 'noch keine'; }
  private aiStatus(): string { const g = this.g, a = g.c.ai; return !a.on ? '' : g.ai.status ? `⏳ ${g.ai.status}` : '🔨 Baut gerade …'; }
  private aiLog(): string {
    const c = this.g.c, a = c.ai;
    if (!a.log.length) return `<p class="muted small">${a.on ? 'Die KI sieht sich die Stadt an …' : 'Noch nichts – starte den KI-Baumeister.'}</p>`;
    return `<ul class="ailog">${a.log.map((l) => `<li><small>${c.day - l.day === 0 ? 'heute' : c.day - l.day === 1 ? 'gestern' : `vor ${c.day - l.day} Tagen`}</small>${l.text}</li>`).join('')}</ul>`;
  }
  /** fast forward: simulate n days in small slices so the page stays responsive */
  private ffLeft = 0;
  private async fastForward(days: number) {
    if (this.ffLeft > 0 || days <= 0) return;
    const g = this.g, c = g.c, speed = g.speed;
    this.ffLeft = days; g.setSpeed(0); this.renderPanel();
    while (this.ffLeft > 0 && g.c === c) {
      const t0 = performance.now();
      while (this.ffLeft > 0 && performance.now() - t0 < 30) { g.simDay(); this.ffLeft--; }
      const e = $('#sim-ff', this.root); if (e && this.panel === 'simulate') e.firstChild!.textContent = `Simuliere … noch ${this.ffLeft} Tage `;
      this.refresh(); this.tickClock();
      await new Promise((r) => setTimeout(r, 0));
    }
    this.ffLeft = 0; g.setSpeed(speed || 1);
    this.toast(`Vorgespult bis ${c.dateString()}`, 'good');
    if (this.panel === 'simulate') this.renderPanel();
  }

  private policiesHtml(): string {
    const c = this.g.c, pop = c.st.pop;
    return `<p class="muted small">Verordnungen gelten für die ganze Stadt. Kosten werden monatlich abgebucht und wachsen mit der Einwohnerzahl.</p>` +
      POLICIES.map((p) => { const on = c.policy(p.id), cost = Math.round((p.costPerRes * pop + p.costFlat) * c.priceIndex);
        return `<button class="policy ${on ? 'on' : ''}" data-pol="${p.id}"><i>${on ? icon('check', 16) : ''}</i><div><b>${p.name}</b><small>${p.desc}</small></div><em>${cost ? eur(cost) + '/Monat' : 'kostenlos'}</em></button>`; }).join('');
  }
  private statsHtml(): string {
    const c = this.g.c, st = c.st;
    const bar = (label: string, use: number, cap: number, unit: string) => {
      const p = cap > 0 ? Math.min(100, (use / cap) * 100) : use > 0 ? 100 : 0;
      return `<div class="meter"><span>${label}</span><div><i style="width:${p}%" class="${p > 95 ? 'neg' : p > 80 ? 'warn' : ''}"></i></div><b>${use.toFixed(unit === 'MW' ? 1 : 0)} / ${cap.toFixed(0)} ${unit}</b></div>`;
    };
    const kids = Math.round(st.pop * 0.18), seniors = Math.round(st.pop * 0.14), students = Math.round(st.pop * 0.13);
    return `<div class="grid2">
        <div class="tile"><small>Einwohner</small><b>${num(st.pop)}</b></div><div class="tile"><small>Arbeitsplätze</small><b>${num(st.jobs)}</b></div>
        <div class="tile"><small>Arbeitslosigkeit</small><b>${(st.unemployment * 100).toFixed(1)} %</b></div><div class="tile"><small>Zufriedenheit</small><b>${st.happy} %</b></div>
        <div class="tile"><small>Verkehrsfluss</small><b>${st.trafficFlow} %</b></div><div class="tile"><small>Fahrzeuge</small><b>${st.cars}</b></div>
      </div>
      <h3>Versorgung</h3>${bar('Strom', st.powerUse, st.powerCap, 'MW')}${bar('Wasser', st.waterUse, st.waterCap, 'm³')}${bar('Abwasser', st.sewage, st.sewageCap, 'm³')}${bar('Müllabfuhr', st.garbageProd, st.garbageCap, 't')}${st.landfillCap ? bar('Deponie', st.landfillFill, st.landfillCap, 't') : ''}${bar('Krankenhaus', st.pop, st.healthCap, 'Pat.')}
      ${st.garbageUncollected > 0 ? `<div class="alert bad">${num(st.garbageUncollected)} t Müll liegen herum – baue Deponie, Recyclinghof oder Müllverbrennung.</div>` : ''}
      <h3>Bedürfnisse (Durchschnitt)</h3>${NEED_NAMES.map((n, k) => `<div class="meter"><span>${n}</span><div><i style="width:${st.needs[k]}%" class="${st.needs[k] < 35 ? 'neg' : st.needs[k] < 60 ? 'warn' : ''}"></i></div><b>${st.needs[k]}</b></div>`).join('')}
      <h3>Bildung</h3>${EDU_NAMES.map((n, k) => `<div class="kv"><span>${n}</span><b>${num(st.edu[k])}</b></div>`).join('')}
      <h3>Einkommensschichten</h3>${CLASS_NAMES.map((n, k) => `<div class="kv"><span>${n}</span><b>${num(st.classes[k])}</b></div>`).join('')}
      <h3>Altersgruppen</h3><div class="kv"><span>Kinder</span><b>${num(kids)}</b></div><div class="kv"><span>Schüler & Studierende</span><b>${num(students)}</b></div><div class="kv"><span>Erwerbstätige</span><b>${num(st.workers)}</b></div><div class="kv"><span>Senioren</span><b>${num(seniors)}</b></div>
      <h3>Verlauf</h3><canvas id="chart" width="560" height="220"></canvas><div class="legend"><i style="--c:#38bdf8"></i>Einwohner <i style="--c:#fbbf24"></i>Geld <i style="--c:#4ade80"></i>Zufriedenheit</div>`;
  }
  private drawChart(el: HTMLElement) {
    const cv = $<HTMLCanvasElement>('#chart', el); if (!cv) return;
    const ctx = cv.getContext('2d')!, hst = this.g.c.st.history, W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(0, H * k / 4); ctx.lineTo(W, H * k / 4); ctx.stroke(); }
    if (hst.length < 2) { ctx.fillStyle = '#94a3b8'; ctx.font = '14px system-ui'; ctx.fillText('Daten werden gesammelt …', 16, H / 2); return; }
    const line = (vals: number[], col: string) => {
      const mn = Math.min(0, ...vals), mx = Math.max(1, ...vals);
      ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath();
      vals.forEach((v, i) => { const x = (i / (vals.length - 1)) * W, y = H - 8 - ((v - mn) / (mx - mn)) * (H - 16); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
    };
    line(hst.map((x) => x.pop), '#38bdf8'); if (!this.g.c.sandbox) line(hst.map((x) => x.money), '#fbbf24'); line(hst.map((x) => x.happy), '#4ade80');
  }

  private milestonesHtml(): string {
    const c = this.g.c;
    return MILESTONES.map((m, i) => {
      const done = i < c.milestone, p = Math.min(100, (c.st.pop / m.pop) * 100);
      return `<div class="ms ${done ? 'done' : ''}">${icon(done ? 'check' : 'star')}<div><b>${m.name}</b><small>${num(m.pop)} Einwohner · +${eur(m.bonus)} · ${m.unlocks}</small>${done ? '' : `<div class="prog"><i style="width:${p}%"></i></div>`}</div></div>`;
    }).join('') + (c.sandbox ? '<p class="muted small">Sandbox: alles ist freigeschaltet.</p>' : '');
  }
  private noticesHtml(): string {
    const c = this.g.c;
    const list = c.notices.slice().reverse();
    return list.length ? list.map((n) => `<div class="notice ${n.kind}"><small>Tag ${n.day}</small>${n.text}</div>`).join('') : '<p class="muted">Noch keine Meldungen.</p>';
  }
  private menuHtml(): string {
    const q = this.g.sc.quality;
    const touch = document.body.classList.contains('touch');
    return `<div class="col">
      <div class="mquick">${([['simulate', 'cloudsun', 'Simulation'], ['ai', 'bot', 'KI-Zentrale'], ['policies', 'policy', 'Verordnungen'], ['milestones', 'trophy', 'Meilensteine'], ['stats', 'chart', 'Statistik'], ['budget', 'money', 'Budget']] as [string, string, string][]).map(([p, ic, n]) => `<button data-go="${p}">${icon(ic, 20)}<span>${n}</span></button>`).join('')}</div>
      <button class="btn" data-m="save">${icon('save', 16)} Speichern</button>
      <button class="btn" data-m="load">${icon('update', 16)} Laden</button>
      <button class="btn" data-m="main">${icon('home', 16)} Hauptmenü (speichert automatisch)</button>
      ${platform.desktop ? `<button class="btn" data-m="launcher">${icon('close', 16)} Zum Launcher (speichert automatisch)</button>` : ''}
      <h3>Grafik</h3><div class="trow wrap">${(['niedrig', 'mittel', 'hoch', 'ultra'] as Quality[]).map((k) => `<button class="chip ${q === k ? 'on' : ''}" data-q="${k}">${k}</button>`).join('')}</div>
      <p class="muted small">${({ niedrig: 'Ohne Schatten und Effekte – für schwache Geräte', mittel: 'Schatten, Leuchten bei Nacht, Farbgebung, Wolkenschatten', hoch: 'Weiche Schatten, starkes Leuchten, Tiefenunschärfe (Miniatur-Look)', ultra: 'Maximale Auflösung, Schattenqualität und Sichtweite' } as Record<Quality, string>)[q]}</p>
      <h3>Sound</h3>
      <div class="slider"><span>Musik</span><input type="range" min="0" max="100" value="${Math.round(audio.musicVol * 100)}" id="vmus"><b>${Math.round(audio.musicVol * 100)} %</b></div>
      <div class="slider"><span>Effekte</span><input type="range" min="0" max="100" value="${Math.round(audio.sfxVol * 100)}" id="vsfx"><b>${Math.round(audio.sfxVol * 100)} %</b></div>
      <div class="slider"><span>Umgebung</span><input type="range" min="0" max="100" value="${Math.round(audio.ambVol * 100)}" id="vamb"><b>${Math.round(audio.ambVol * 100)} %</b></div>
      <p class="muted small">Umgebung: Verkehr, Regen, Wind, Vögel und Grillen – je näher du heranzoomst, desto mehr hörst du.</p>
      ${touch ? `<label class="toggle"><input type="checkbox" id="haptic" ${audio.haptic ? 'checked' : ''}> Vibration beim Bauen</label>` : ''}
      <label class="toggle"><input type="checkbox" id="autores" ${this.g.sc.autoRes ? 'checked' : ''}> Automatische Auflösung (hält das Spiel flüssig)</label>
      <h3>Stadt</h3><div class="slider"><span>Name</span><input type="text" id="cityname" value="${this.g.c.name.replace(/"/g, '&quot;')}" maxlength="28"></div>
      <button class="btn" data-m="wishes">${icon('heart', 16)} Fan-Wünsche & Roadmap</button>
      ${platform.app ? `<button class="btn" data-m="update">${icon('update', 16)} Nach Updates suchen</button>` : ''}
      <p class="muted small">Version ${GAME_VERSION} · Steuerung: WASD/Pfeile bewegen, Q/E drehen, R/F neigen, Mausrad zoomen, Leertaste Pause, 1–3 Tempo, B Abriss, Entf entfernt das Objekt unter der Maus, Strg+Z rückgängig, Esc Abbrechen. F11 Vollbild. Touch: 1 Finger ziehen/bauen, 2 Finger schieben/zoomen/drehen, 3 Finger neigen.</p>
    </div>`;
  }

  private bindPanel(el: HTMLElement) {
    const g = this.g, c = g.c;
    this.pu.bind(el);
    if (this.panel === 'simulate') {
      el.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((b) => b.onclick = () => { c.seasonLock = +b.dataset.season!; audio.sfx('click'); g.sim.updateFields(true); this.renderPanel(); this.tickClock(); });
      el.querySelectorAll<HTMLButtonElement>('[data-wx]').forEach((b) => b.onclick = () => { c.wx.setLock(b.dataset.wx as never); audio.sfx('click'); this.refresh(); this.tickClock(); this.renderPanel(); });
      const tod = $<HTMLInputElement>('#sim-tod', el);
      const setTod = (v: number) => { c.tod = v; const hh = Math.floor(v), mm = Math.floor((v - hh) * 60); const o = $('#sim-todv', el); if (o) o.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; this.tickClock(); };
      if (tod) tod.oninput = () => setTod(+tod.value);
      el.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((b) => b.onclick = () => { setTod(+b.dataset.tod!); if (tod) tod.value = b.dataset.tod!; });
      el.querySelectorAll<HTMLButtonElement>('[data-clock]').forEach((b) => b.onclick = () => { c.todLock = !c.todLock; this.renderPanel(); });
      el.querySelectorAll<HTMLButtonElement>('[data-ff]').forEach((b) => b.onclick = () => this.fastForward(+b.dataset.ff!));
      el.querySelectorAll<HTMLButtonElement>('[data-ffs]').forEach((b) => b.onclick = () => { const want = +b.dataset.ffs!; let d = 0; while (d < 400 && seasonOfMonth(Math.floor((c.day + d) / 30) % 12) !== want) d++; this.fastForward(d); });
      el.querySelectorAll<HTMLButtonElement>('[data-ffstop]').forEach((b) => b.onclick = () => { this.ffLeft = 0; });
    }
    if (this.panel === 'ai') {
      el.querySelectorAll<HTMLButtonElement>('[data-ai]').forEach((b) => b.onclick = () => {
        c.ai.on = !c.ai.on; audio.sfx('click');
        if (c.ai.on) { c.ai.bad.length = 0; if (g.speed === 0) g.setSpeed(1); }
        this.toast(c.ai.on ? 'KI-Baumeister aktiv – die Stadt wächst jetzt von selbst' : 'KI-Baumeister angehalten', c.ai.on ? 'good' : 'info');
        this.refresh(); this.renderPanel();
      });
      el.querySelectorAll<HTMLButtonElement>('[data-aisp]').forEach((b) => b.onclick = () => { c.ai.speed = +b.dataset.aisp!; audio.sfx('click'); this.renderPanel(); });
      const ab = $<HTMLInputElement>('#ai-buy', el); if (ab) ab.onchange = () => { c.ai.buy = ab.checked; };
      el.querySelectorAll<HTMLButtonElement>('[data-sig]').forEach((b) => b.onclick = () => { c.signalMode = +b.dataset.sig!; audio.sfx('click'); this.toast(`Ampeln: ${SIGNAL_MODES[c.signalMode]}`, 'info'); this.renderPanel(); });
    }
    el.querySelectorAll<HTMLButtonElement>('[data-dens]').forEach((b) => b.onclick = () => { this.g.c.life.dens = +b.dataset.dens!; audio.sfx('click'); this.renderPanel(); });
    const ll = $('#life-log', el); if (ll) ll.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lifego]'); const n = b && this.g.life.news[+b.dataset.lifego!]; if (n) { this.g.cam.jump(n.x, n.z, 120); audio.sfx('click'); } };
    const lev = $<HTMLInputElement>('#life-ev', el); if (lev) lev.onchange = () => { this.g.c.life.events = lev.checked; };
    const lnw = $<HTMLInputElement>('#life-news', el); if (lnw) lnw.onchange = () => { this.g.c.life.news = lnw.checked; };
    el.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.onclick = () => { audio.sfx('click'); this.openPanel(b.dataset.go!); });
    const hp = $<HTMLInputElement>('#haptic', el); if (hp) hp.onchange = () => { audio.haptic = hp.checked; saveSetting('haptic', hp.checked); if (hp.checked) audio.sfx('build'); };
    const ar = $<HTMLInputElement>('#autores', el); if (ar) ar.onchange = () => { g.sc.autoRes = ar.checked; if (!ar.checked) g.sc.renderer.setPixelRatio(g.sc.prMax); saveSetting('autoRes', ar.checked); };
    if (this.panel === 'lines') this.tu.bindLines(el);
    this.tu.bindStop(el);
    el.querySelectorAll<HTMLInputElement>('[data-tax]').forEach((i) => i.oninput = () => { c.taxes[+i.dataset.tax!] = +i.value; i.nextElementSibling!.textContent = i.value + ' %'; });
    el.querySelectorAll<HTMLInputElement>('[data-tax]').forEach((i) => i.onchange = () => this.renderPanel());
    const sb = $<HTMLInputElement>('#svcbud', el); if (sb) { sb.oninput = () => { c.serviceBudget = +sb.value; sb.nextElementSibling!.textContent = sb.value + ' %'; }; sb.onchange = () => { g.sim.updateFields(true); this.renderPanel(); }; }
    el.querySelectorAll<HTMLButtonElement>('[data-pol]').forEach((b) => b.onclick = () => { const id = b.dataset.pol!; c.policies[id] = !c.policy(id); audio.sfx('click'); g.sim.updateFields(true); this.renderPanel(); this.toast(`${POLICIES.find((p) => p.id === id)!.name} ${c.policies[id] ? 'erlassen' : 'aufgehoben'}`, 'info'); });
    el.querySelectorAll<HTMLButtonElement>('[data-loan]').forEach((b) => b.onclick = () => { if (g.sim.takeLoan(+b.dataset.loan!)) { this.refresh(); this.renderPanel(); } });
    el.querySelectorAll<HTMLButtonElement>('[data-repay]').forEach((b) => b.onclick = () => { if (g.sim.repayLoan(+b.dataset.repay!)) { this.refresh(); this.renderPanel(); } else this.toast('Nicht genug Geld zum Tilgen', 'warn'); });
    const dm = $('#demolish', el);
    if (dm && g.selected?.kind === 'building') dm.onclick = () => {
      const b = (g.selected as { b: { x: number; z: number } }).b;
      c.bulldozeCell(b.x, b.z); g.traffic.roadsChanged(); g.sim.updateFields(true); g.select(null); this.refresh();
    };
    const fo = $('#follow', el);
    if (fo && g.selected?.kind === 'citizen') fo.onclick = () => { const id = (g.selected as { id: number }).id; g.follow = g.follow === id ? -1 : id; if (g.follow >= 0 && g.cam.dist > 140) g.cam.dist = 90; this.renderPanel(); };
    const gh = $('#gohome', el);
    if (gh && g.selected?.kind === 'citizen') gh.onclick = () => { const ci = g.citizens.list.get((g.selected as { id: number }).id); const b = ci && c.buildings[ci.home]; if (b) { g.follow = -1; g.cam.jump((b.x + 0.5) * CELL, (b.z + 0.5) * CELL, 90); } };
    el.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) => b.onclick = () => { g.sc.setQuality(b.dataset.q as Quality); saveSetting('quality', b.dataset.q); this.renderPanel(); });
    for (const [id, set, key] of [['#vmus', (v: number) => audio.setMusic(v), 'musicVol'], ['#vsfx', (v: number) => audio.setSfx(v), 'sfxVol'], ['#vamb', (v: number) => audio.setAmb(v), 'ambVol']] as [string, (v: number) => void, string][]) {
      const sl = $<HTMLInputElement>(id, el); if (!sl) continue;
      sl.oninput = () => { set(+sl.value / 100); sl.nextElementSibling!.textContent = sl.value + ' %'; };
      sl.onchange = () => { saveSetting(key, +sl.value / 100); audio.sfx('click'); };
    }
    const cn = $<HTMLInputElement>('#cityname', el); if (cn) cn.onchange = () => { c.name = cn.value.trim() || c.name; };
    el.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => b.onclick = async () => {
      const m = b.dataset.m;
      if (m === 'save') { this.panel = 'saves'; this.renderPanel(); }
      else if (m === 'load') { this.panel = 'saves'; this.renderPanel(); this.renderSlots($('#panel', this.root), 'load'); }
      else if (m === 'wishes') { this.panel = 'wishes'; this.renderPanel(); }
      else if (m === 'update') { platform.checkUpdate(); this.toast('Suche nach Updates …'); }
      else if (m === 'launcher' || m === 'main') {
        if (this.leaving) return;
        this.leaving = true; g.setSpeed(0);
        el.querySelectorAll<HTMLButtonElement>('button').forEach((x) => x.disabled = true);
        b.innerHTML = `${icon('save', 16)} Spiel wird gespeichert …`;
        try { await saveGame(g, 'auto'); } catch (e) { console.warn('autosave', e); this.toast('Speichern fehlgeschlagen', 'bad'); }
        this.leaving = false;
        if (m === 'launcher') { platform.quitToLauncher(); return; }
        this.panel = ''; this.renderPanel(); this.onMainMenu();
      }
    });
  }

  async renderSlots(el: HTMLElement, mode: 'save' | 'load') {
    const box = $('#slots', el); if (!box) return;
    const metas = await listSaves();
    const g = this.g;
    el.querySelector('h2')!.textContent = mode === 'save' ? 'Speichern' : 'Laden';
    box.innerHTML = SLOTS.filter((s) => mode === 'load' || s !== 'auto').map((s) => {
      const m = metas.find((x) => x.slot === s);
      return `<button class="slot" data-slot="${s}" ${mode === 'load' && !m ? 'disabled' : ''}><b>${SLOT_NAMES[s]}</b><small>${m ? `${m.name} · ${num(m.pop)} Einw. · ${m.date} · ${new Date(m.saved).toLocaleString('de-DE')}` : 'leer'}</small></button>`;
    }).join('');
    box.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) => b.onclick = async () => {
      const s = b.dataset.slot as Slot;
      if (mode === 'save') { await saveGame(g, s); this.toast(`${SLOT_NAMES[s]} gespeichert`, 'good'); this.renderSlots(el, 'save'); }
      else { if (await loadGame(g, s)) { this.toast(`${SLOT_NAMES[s]} geladen`, 'good'); this.lastNotice = g.c.noticeId; this.panel = ''; this.renderPanel(); this.refresh(); this.renderTray(); } }
    });
  }

  photo(on: boolean) {
    const g = this.g;
    g.photo = on;
    this.root.classList.toggle('photomode', on);
    if (on) { g.setTool({ kind: 'inspect' }); g.setInfo(''); this.cat = ''; this.renderTray(); this.panel = ''; this.renderPanel(); g.setSpeed(0); $<HTMLInputElement>('#ph-tod', this.root).value = String(g.c.tod); }
    else { g.cam.orbit = 0; $<HTMLInputElement>('#ph-orbit', this.root).value = '0'; g.setSpeed(g.lastSpeed || 1); }
    this.refresh();
  }
}

export function wishesHtml(): string {
  return `<p class="muted small">Gesammelt aus Foren, Steam und Reddit zu Cities: Skylines 1 & 2, Planet Coaster 1 & 2, Planet Zoo und Co.</p>` +
    FAN_WISHES.map((w) => `<div class="wish ${w.status}">${icon(w.status === 'drin' ? 'check' : 'star', 16)}<span>${w.wish}</span><em>${w.status === 'drin' ? 'im Spiel' : w.phase}</em></div>`).join('');
}
export function patchHtml(): string {
  return PATCHNOTES.map((p) => `<article><h3>v${p.version} – ${p.title}</h3><small>${p.date}</small><ul>${p.items.map((i) => `<li>${i}</li>`).join('')}</ul></article>`).join('');
}

/** animated number counter: counts smoothly to the new value and pops on bigger jumps */
function tween(el: HTMLElement, to: number, fmt: (n: number) => string) {
  const e = el as HTMLElement & { _v?: number; _to?: number; _raf?: number };
  if (e._to === to) return;
  const from = e._v ?? to; e._to = to;
  if (Math.abs(to - from) > Math.max(50, Math.abs(from) * 0.02)) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  if (e._raf) cancelAnimationFrame(e._raf);
  const t0 = performance.now();
  const step = () => {
    const t = Math.min(1, (performance.now() - t0) / 600), k = 1 - (1 - t) ** 3;
    e._v = from + (to - from) * k; el.textContent = fmt(Math.round(e._v));
    e._raf = t < 1 ? requestAnimationFrame(step) : 0;
  };
  step();
}
