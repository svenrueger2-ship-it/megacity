// Entry point: boot, main menu (with live 3D background), new game, continue, live updates.

import { buildShowcase, warmPark } from './game/showcase';
import { Game } from './game/game';
import { Hud, patchHtml, wishesHtml } from './ui/hud';
import { bindInput } from './ui/input';
import { MAP_PRESETS, MapPreset } from './world/terrain';
import { listSaves, loadGame, saveGame, loadSetting, saveSetting, SLOT_NAMES, SaveMeta } from './storage/save';
import { GAME_VERSION, PATCHNOTES } from './data/patchnotes';
import { icon } from './ui/icons';
import { platform } from './platform';
import { Quality } from './render/scene';
import { audio, AUDIO_DEFAULTS } from './audio';

const app = document.getElementById('app')!;
app.innerHTML = '<canvas id="c"></canvas>';
const canvas = document.getElementById('c') as HTMLCanvasElement;

let hud: Hud;
const game = new Game(canvas, {
  toast: (t, k) => hud?.toast(t, k),
  select: (s) => hud?.select(s),
  preview: (t, ok) => hud?.setHint(t, ok),
  tick: () => hud?.refresh(),
  openLines: (id?: number) => { if (!hud) return; if (id !== undefined) { hud.tu.sel = id; game.tv2.highlight = id; } hud.openPanel('lines'); },
});
hud = new Hud(game);
bindInput(game, canvas);
game.onAutosave = () => { saveGame(game, 'auto').catch(() => {}); };

function resize() { game.sc.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize); resize();

let last = performance.now();
function loop(now: number) {
  // displays above 60 Hz (90/120 Hz phones): render at most ~60 fps – evenly paced, cooler device, steadier frame rate
  if (now - last < 13) { requestAnimationFrame(loop); return; }
  const dt = (now - last) / 1000; last = now;
  game.frame(dt);
  if (!game.menuMode) hud.tickClock();
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------ main menu
const menu = document.createElement('div');
menu.id = 'menu';
document.getElementById('app')!.appendChild(menu);

function startGame() {
  game.menuMode = false; game.cam.orbit = 0;
  menu.classList.remove('open'); hud.root.classList.remove('hidden');
  game.setSpeed(1); hud.renderTray(); hud.refresh();
  // cinematic fly-in from high above down to the city
  const d = Math.min(game.cam.dist, 520), p = game.cam.pitch;
  game.cam.dist = d * 3.4; game.cam.pitch = 1.15; game.cam.yaw -= 0.9; game.cam.snap();
  game.cam.dist = d; game.cam.pitch = p; game.cam.yaw += 0.9;
  hud.root.classList.remove('enter'); void hud.root.offsetWidth; hud.root.classList.add('enter');
  // drop the fly-in class afterwards, so window resizes / layout switches never replay it
  clearTimeout(enterT); enterT = window.setTimeout(() => hud.root.classList.remove('enter'), 2600);
}
let enterT = 0;

async function showMenu() {
  game.menuMode = true; game.cam.orbit = 0.035;
  const savesP = listSaves(); // ask for the save list first: building the demo town keeps the main thread busy for seconds
  const fresh = !game.tv;
  if (fresh) {
    game.newWorld(Math.floor(Math.random() * 1e6), MAP_PRESETS[Math.floor(Math.random() * 4)].id, { name: SHOW_NAMES[Math.floor(Math.random() * SHOW_NAMES.length)], mode: 'sandbox' });
    game.c.tod = 16.5;
  }
  game.setTool({ kind: 'inspect' }); game.setInfo('');
  hud.root.classList.add('hidden'); hud.panel = ''; hud.renderPanel();
  game.menuDist = 430;
  const saves = await savesP.catch(() => [] as SaveMeta[]);
  if (!game.menuMode) return; // the player already started a game meanwhile
  // the town is built in the background once the menu is on screen
  if (fresh) setTimeout(() => buildShowcase(game).then((sc) => { if (sc && game.menuMode) { game.cam.jump(sc.cx, sc.cz, 420); warmPark(game).then(() => { game.sc.fps = 60; if (game.sc.autoRes) game.sc.renderer.setPixelRatio(game.sc.prMax); }); } }), 60);
  const auto = saves.find((s) => s.slot === 'auto');
  menu.innerHTML = `
    <div class="mleft">
      <div class="logo"><span>PROJECT</span><b>MEGA<em>CITY</em></b><small>Bauen · Verwalten · Erleben</small></div>
      <div class="mbtns">
        ${auto ? `<button class="mbtn primary" id="m-cont">${icon('play')}<div><b>Weiterspielen</b><small>${esc(auto.name)} · ${auto.pop.toLocaleString('de-DE')} Einw. · ${auto.date}</small></div></button>` : ''}
        <button class="mbtn ${auto ? '' : 'primary'}" id="m-new">${icon('star')}<div><b>Neues Spiel</b><small>Karriere oder Sandbox</small></div></button>
        <button class="mbtn" id="m-load" ${saves.length ? '' : 'disabled'}>${icon('save')}<div><b>Laden</b><small>${saves.length} Spielstände</small></div></button>
        <button class="mbtn" id="m-set">${icon('gear')}<div><b>Grafik</b><small id="m-q">${game.sc.quality}</small></div></button>
        ${platform.app ? `<button class="mbtn" id="m-quit">${icon('close')}<div><b>${platform.desktop ? 'Zum Launcher' : 'Beenden'}</b><small>${platform.desktop ? 'Spiel schließen, Launcher öffnen' : 'App schließen'}</small></div></button>` : ''}
      </div>
      <div class="mfoot">v${GAME_VERSION}${platform.app ? ' · ' + platform.name + '-App' : ''} · Live-Updates aktiv</div>
    </div>
    <div class="mcenter" id="mcenter">${showcaseHtml()}</div>
    <div class="mright">
      <div class="tabs"><button class="on" data-tab="p">Patchnotes</button><button data-tab="w">Fan-Wünsche</button></div>
      <div class="tabbody" id="tabbody">${patchHtml()}</div>
    </div>`;
  menu.classList.add('open'); menu.classList.remove('card-open');
  menu.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.onclick = () => {
    menu.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
    document.getElementById('tabbody')!.innerHTML = b.dataset.tab === 'p' ? patchHtml() : wishesHtml();
  });
  const center = document.getElementById('mcenter')!;
  const cont = document.getElementById('m-cont');
  if (cont) cont.onclick = async () => { if (await loadGame(game, 'auto')) { hud.toast(`Willkommen zurück in ${game.c.name}!`, 'good'); startGame(); } };
  const openCard = (fill: () => void) => {
    fill(); menu.classList.add('card-open');
    const card = center.querySelector('.mcard');
    if (card) {
      const x = document.createElement('button'); x.className = 'mclose'; x.title = 'Schließen'; x.innerHTML = icon('close', 18);
      x.onclick = () => { menu.classList.remove('card-open'); center.innerHTML = showcaseHtml(); };
      card.prepend(x);
    }
  };
  document.getElementById('m-new')!.onclick = () => openCard(() => newGameForm(center));
  document.getElementById('m-load')!.onclick = () => openCard(() => loadForm(center, saves));
  const quit = document.getElementById('m-quit'); if (quit) quit.onclick = () => platform.quit();
  document.getElementById('m-set')!.onclick = () => {
    const qs: Quality[] = ['niedrig', 'mittel', 'hoch', 'ultra'];
    const q = qs[(qs.indexOf(game.sc.quality) + 1) % qs.length];
    game.sc.setQuality(q); document.getElementById('m-q')!.textContent = q;
    import('./storage/save').then((m) => m.saveSetting('quality', q));
  };
}

const SHOW_NAMES = ['Lindenfeld', 'Neuhafen', 'Sonnenberg', 'Rheinau', 'Kranichstadt', 'Weißensee', 'Altmühl', 'Bergheim'];
const FEATURES: [string, string, string][] = [
  ['home', 'Stadt bauen', '7 Zonenarten, über 160 Gebäudemodelle, Tunnel, Kreisverkehre, Firmen mit Namen'],
  ['coaster', 'Freizeitpark', 'Achterbahnen Stück für Stück bauen – mit echter Physik, G-Kräften und Mitfahrkamera'],
  ['paw', 'Zoo', '18 Tierarten mit Gehegen, Pflege, Nachwuchs und eigenem Verhalten'],
  ['bus', 'Verkehr & Wetter', 'Bus, Tram, U-Bahn, Züge, Fähren und Flughafen – dazu Regen, Schnee, Gewitter und Stadtfeste'],
];
function showcaseHtml() {
  return `<div class="mshow">
    <div class="mlive"><i></i><span>Live-Vorschau</span><b id="ml-city">${esc(game.c?.name || '')}</b><small id="ml-stats"></small></div>
    <div class="mfeat">${FEATURES.map(([ic, t, d], i) => `<div class="feat" style="animation-delay:${0.25 + i * 0.12}s">${icon(ic, 22)}<b>${t}</b><small>${d}</small></div>`).join('')}</div>
  </div>`;
}
setInterval(() => {
  const el = document.getElementById('ml-stats'); if (!el || !game.menuMode || !game.c?.st) return;
  const h = Math.floor(game.c.tod), m = Math.floor((game.c.tod % 1) * 60);
  el.textContent = `${game.c.st.pop.toLocaleString('de-DE')} Einwohner · ${game.c.buildings.filter(Boolean).length} Gebäude · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} Uhr`;
}, 500);

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

function newGameForm(el: HTMLElement) {
  let preset: MapPreset = 'tal', mode: 'karriere' | 'sandbox' = 'karriere';
  let seed = Math.floor(Math.random() * 999999);
  el.innerHTML = `<div class="mcard">
    <h2>Neues Spiel</h2>
    <label class="field"><span>Name der Stadt</span><input id="ng-name" value="Neustadt" maxlength="28"></label>
    <div class="field"><span>Spielmodus</span><div class="seg">
      <button data-mode="karriere" class="on"><b>Karriere</b><small>70.000 € Startkapital, Meilensteine schalten Gebäude frei</small></button>
      <button data-mode="sandbox"><b>Sandbox</b><small>Unbegrenztes Geld, alles freigeschaltet</small></button></div></div>
    <div class="field"><span>Landschaft</span><div class="presets">${MAP_PRESETS.map((p) => `<button data-preset="${p.id}" class="${p.id === preset ? 'on' : ''}"><b>${p.name}</b><small>${p.desc}</small></button>`).join('')}</div></div>
    <div class="field row"><span>Karten-Seed</span><input id="ng-seed" value="${seed}" inputmode="numeric"><button class="chip" id="ng-dice">${icon('dice', 16)} Zufall</button><button class="chip" id="ng-prev">${icon('camera', 16)} Vorschau</button></div>
    <button class="btn big" id="ng-go">${icon('play', 18)} Stadt gründen</button>
  </div>`;
  const pick = (sel: string, attr: string, cb: (v: string) => void) => el.querySelectorAll<HTMLButtonElement>(sel).forEach((b) => b.onclick = () => { el.querySelectorAll(sel).forEach((x) => x.classList.toggle('on', x === b)); cb(b.getAttribute(attr)!); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); preview(); });
  const preview = () => { seed = parseInt((document.getElementById('ng-seed') as HTMLInputElement).value) || 1; game.newWorld(seed, preset, { name: 'Vorschau', mode: 'sandbox' }); game.c.day = 150; game.cam.pitch = 0.5; game.cam.dist = 1300; game.cam.snap(); };
  pick('[data-mode]', 'data-mode', (v) => { mode = v as 'karriere'; });
  pick('[data-preset]', 'data-preset', (v) => { preset = v as MapPreset; });
  document.getElementById('ng-dice')!.onclick = () => { (document.getElementById('ng-seed') as HTMLInputElement).value = String(Math.floor(Math.random() * 999999)); preview(); };
  document.getElementById('ng-prev')!.onclick = preview;
  document.getElementById('ng-go')!.onclick = () => {
    seed = parseInt((document.getElementById('ng-seed') as HTMLInputElement).value) || 1;
    const name = (document.getElementById('ng-name') as HTMLInputElement).value.trim() || 'Neustadt';
    game.newWorld(seed, preset, { name, mode });
    hud.toast(mode === 'sandbox' ? 'Sandbox: baue, was du willst!' : 'Tipp: Straße ziehen, Wohn- und Gewerbezonen ausweisen, dann Strom (Windrad) und Wasser (Pumpe am Ufer) bauen.', 'info');
    startGame();
    saveGame(game, 'auto').catch(() => {});
  };
  preview();
}

function loadForm(el: HTMLElement, saves: SaveMeta[]) {
  el.innerHTML = `<div class="mcard"><h2>Spielstand laden</h2>${saves.map((m) => `<button class="slot" data-slot="${m.slot}"><b>${SLOT_NAMES[m.slot]} – ${esc(m.name)}</b><small>${m.mode === 'sandbox' ? 'Sandbox' : 'Karriere'} · ${m.pop.toLocaleString('de-DE')} Einw. · ${m.date} · gespeichert ${new Date(m.saved).toLocaleString('de-DE')}</small></button>`).join('')}</div>`;
  el.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) => b.onclick = async () => { if (await loadGame(game, b.dataset.slot as SaveMeta['slot'])) startGame(); });
}

hud.onMainMenu = () => { showMenu(); };
(window as unknown as { __mc: unknown }).__mc = { game, hud }; // debugging / automated tests

// save when the app goes to the background (Android)
document.addEventListener('visibilitychange', () => { if (document.hidden && !game.menuMode) saveGame(game, 'auto').catch(() => {}); });

// Windows: closing the window (X, Alt+F4) saves first – the shell waits for this
platform.onBeforeClose(() => (game.menuMode ? undefined : saveGame(game, 'auto')));
platform.onToast((t) => hud.toast(t, 'info'));
// live update from the Android/Windows shell: save, then reload into the same game
platform.onLive((e) => {
  if (e.state !== 'installed') return;
  // announce with a countdown, then save and reload at the same spot
  document.getElementById('upd')?.remove();
  const bar = document.createElement('div');
  bar.id = 'upd'; bar.className = 'updbar';
  let left = 15;
  const go = async () => {
    clearInterval(timer); bar.querySelector('span')!.textContent = 'Spiel wird gespeichert …';
    if (!game.menuMode) await saveGame(game, 'auto').catch(() => {});
    platform.reload(game.menuMode ? '' : 'auto');
  };
  bar.innerHTML = `${icon('update', 18)}<span></span><button>Jetzt aktualisieren</button>`;
  const txt = () => { bar.querySelector('span')!.textContent = `Update ${e.version}${e.title ? ' „' + e.title + '“' : ''} ist da – dein Spiel wird gespeichert und in ${left} s neu geladen.`; };
  txt(); document.getElementById('app')!.appendChild(bar);
  bar.querySelector('button')!.onclick = go;
  const timer = setInterval(() => { left--; if (left <= 0) go(); else txt(); }, 1000);
});

/** "Was ist neu?" after an update */
async function whatsNew() {
  const seen = await loadSetting<string>('seenVersion');
  saveSetting('seenVersion', GAME_VERSION);
  if (!seen || seen === GAME_VERSION) return;
  const news = PATCHNOTES.filter((p) => cmpVer(p.version, seen) > 0);
  if (!news.length) return;
  const d = document.createElement('div');
  d.className = 'whatsnew';
  d.innerHTML = `<div class="wncard"><h2>${icon('star', 22)} Was ist neu?</h2><div class="wnbody">${news.map((p) => `<h3>v${p.version} – ${p.title}</h3><ul>${p.items.map((i) => `<li>${i}</li>`).join('')}</ul>`).join('')}</div><button class="btn big">Weiter</button></div>`;
  document.getElementById('app')!.appendChild(d);
  d.querySelector('button')!.onclick = () => d.remove();
}
function cmpVer(a: string, b: string) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; return 0; }

// audio: the apps (Windows / Android) may start it right away, browsers only after a user gesture –
// start() is safe to call repeatedly and resumes a suspended context
const unlock = () => audio.start();
window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock); window.addEventListener('touchend', unlock);
document.addEventListener('visibilitychange', () => { if (document.hidden) audio.suspend(); else audio.resume(); });

(async () => {
  // v0.7.8 remixed all audio much quieter – old saved volumes (made for the loud mix) are reset once
  if ((await loadSetting<number>('audioV')) !== 2) { saveSetting('audioV', 2); saveSetting('musicVol', AUDIO_DEFAULTS.music); saveSetting('sfxVol', AUDIO_DEFAULTS.sfx); }
  else {
    const mv = await loadSetting<number>('musicVol'), sv = await loadSetting<number>('sfxVol');
    if (mv !== undefined) audio.setMusic(mv); if (sv !== undefined) audio.setSfx(sv);
  }
  const av = await loadSetting<number>('ambVol'); if (av !== undefined) audio.setAmb(av);
  if (platform.app) audio.start();
  const hp = await loadSetting<boolean>('haptic'); if (hp !== undefined) audio.haptic = hp;
  const q = await loadSetting<Quality>('quality');
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (q) game.sc.setQuality(q);
  else if (mobile) game.sc.setQuality(mem <= 3 ? 'niedrig' : 'mittel');
  const ar = await loadSetting<boolean>('autoRes'); if (ar !== undefined) game.sc.autoRes = ar;
  document.body.classList.toggle('touch', mobile);
  requestAnimationFrame(loop);
  const m = location.hash.match(/continue=(\w+)/);
  if (m && await loadGame(game, m[1] as SaveMeta['slot'])) { history.replaceState(null, '', location.pathname); startGame(); hud.toast(`Aktualisiert auf Version ${GAME_VERSION}`, 'good'); }
  else showMenu();
  document.getElementById('boot')?.remove();
  platform.ready();
  whatsNew();
})();
