// Desktop launcher (Windows): play button, live-update status, patch notes, fan wishes, settings.
// The launcher itself is live-updated together with the game (dist/launcher.html).

import { PATCHNOTES, FAN_WISHES, GAME_VERSION } from '../data/patchnotes';
import { icon } from '../ui/icons';
import { audio } from '../audio';
// @ts-ignore – bundled as data URL by esbuild
import hero from './hero.jpg';

interface Live { state: string; version?: string; percent?: number; title?: string; message?: string }
interface LauncherApi {
  launch(o: { fullscreen: boolean; slot?: string }): void; minimize(): void; close(): void; quit(): void;
  liveStatus(): Promise<Live>; liveCheck(): void; onLiveStatus(cb: (l: Live) => void): void; openUrl(u: string): void;
  info(): Promise<{ version: string; appVersion: string; portable: boolean }>; reloadLauncher(): void;
}
const api = (window as unknown as { MegacityLauncher?: LauncherApi }).MegacityLauncher;

const settings = (() => { try { return JSON.parse(localStorage.getItem('mc-launcher') || '{}'); } catch { return {}; } })() as { fullscreen?: boolean; mute?: boolean };
const save = () => { try { localStorage.setItem('mc-launcher', JSON.stringify(settings)); } catch { /* ignore */ } };

document.getElementById('app')!.innerHTML = `
<div class="lw">
  <div class="drag"><span class="ttl"><b>MEGA</b>CITY · Launcher</span><div class="wbtn"><button id="snd" title="Musik an/aus"></button><button id="min" title="Minimieren">–</button><button id="cls" title="Schließen">${icon('close', 16)}</button></div></div>
  <div class="hero" style="background-image:url(${hero})"><div class="shade"></div>
    <div class="logo"><span>PROJECT</span><b>MEGA<em>CITY</em></b><small>Bauen · Verwalten · Erleben</small></div>
  </div>
  <main>
    <section class="left">
      <button class="play" id="play">${icon('play', 26)}<span>SPIELEN</span></button>
      <div class="status" id="status"><div class="bar"><i id="bar"></i></div><span id="stxt">Suche nach Updates …</span></div>
      <label class="opt"><input type="checkbox" id="fs" ${settings.fullscreen ? 'checked' : ''}> Im Vollbild starten (F11 wechselt)</label>
      <div class="row"><button class="sbtn" id="chk">${icon('update', 16)} Nach Updates suchen</button><button class="sbtn" id="gh">${icon('star', 16)} Projektseite</button></div>
      <div class="ver" id="ver">Version ${GAME_VERSION}</div>
    </section>
    <section class="right">
      <div class="tabs"><button class="on" data-t="p">Patchnotes</button><button data-t="w">Fan-Wünsche</button><button data-t="h">Steuerung</button></div>
      <div class="tb" id="tb"></div>
    </section>
  </main>
</div>`;

const tb = document.getElementById('tb')!;
const tabs: Record<string, () => string> = {
  p: () => PATCHNOTES.map((p) => `<article><h3>v${p.version} – ${p.title}</h3><small>${p.date}</small><ul>${p.items.map((i) => `<li>${i}</li>`).join('')}</ul></article>`).join(''),
  w: () => FAN_WISHES.map((w) => `<div class="wish ${w.status}">${icon(w.status === 'drin' ? 'check' : 'star', 16)}<span>${w.wish}</span><em>${w.status === 'drin' ? 'im Spiel' : w.phase}</em></div>`).join(''),
  h: () => `<table class="keys">${[
    ['W A S D / Pfeile', 'Kamera bewegen'], ['Q / E', 'Kamera drehen'], ['R / F', 'Kamera neigen'], ['Mausrad', 'Zoomen'], ['Rechte Maustaste', 'Drehen & Neigen'],
    ['Mittlere Maustaste', 'Verschieben'], ['Leertaste', 'Pause'], ['1 / 2 / 3', 'Spieltempo'], ['B', 'Abriss'], ['Entf', 'Objekt unter der Maus entfernen'], ['R (beim Platzieren)', 'Gebäude drehen'], ['Esc', 'Werkzeug abbrechen'], ['F11', 'Vollbild'],
  ].map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table>`,
};
const showTab = (t: string) => { tb.innerHTML = tabs[t](); document.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.t === t)); };
document.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => b.onclick = () => showTab(b.dataset.t!));
showTab('p');

const play = document.getElementById('play') as HTMLButtonElement, bar = document.getElementById('bar')!, stxt = document.getElementById('stxt')!;
let ready = false;
function render(l: Live) {
  const st = document.getElementById('status')!;
  st.className = 'status ' + l.state;
  ready = l.state !== 'checking' && l.state !== 'downloading';
  play.disabled = !ready;
  if (l.state === 'checking') { stxt.textContent = 'Suche nach Updates …'; bar.style.width = '35%'; }
  else if (l.state === 'downloading') { stxt.textContent = `Update ${l.version} wird geladen · ${l.percent || 0} %`; bar.style.width = (l.percent || 0) + '%'; }
  else if (l.state === 'installed') { stxt.textContent = `✓ Auf Version ${l.version} aktualisiert${l.title ? ' – ' + l.title : ''}`; bar.style.width = '100%'; if (l.version !== GAME_VERSION) api?.reloadLauncher(); }
  else if (l.state === 'latest') { stxt.textContent = `✓ Aktuell – Version ${l.version}`; bar.style.width = '100%'; }
  else if (l.state === 'needs-app') { stxt.textContent = `Neue App-Version ${l.version} nötig – bitte neu installieren`; bar.style.width = '100%'; }
  else if (l.state === 'error') { stxt.textContent = 'Update-Server nicht erreichbar – Spielen trotzdem möglich'; bar.style.width = '100%'; }
}

if (api) {
  api.onLiveStatus(render);
  api.liveStatus().then(render);
  api.info().then((i) => { document.getElementById('ver')!.textContent = `Spiel ${i.version} · App ${i.appVersion}${i.portable ? ' · portabel' : ''}`; });
} else render({ state: 'latest', version: GAME_VERSION });

// calm menu music + a quiet city in the distance (the launcher is an app window – no gesture needed;
// in a browser preview the first click starts it)
const snd = document.getElementById('snd') as HTMLButtonElement;
const sndIcon = () => { snd.innerHTML = icon(settings.mute ? 'mute' : 'sound', 17); snd.classList.toggle('off', !!settings.mute); };
audio.calm = true; audio.setMusic(0.32); audio.setSfx(0.45); audio.setAmb(0.4);
audio.ambience({ traffic: 0.35, near: 0.1, rain: 0, snow: 0, wind: 0.2, night: 0, season: 1 });
const startAudio = () => { if (settings.mute) return; audio.start(); audio.ambience({ traffic: 0.35, near: 0.1, rain: 0, snow: 0, wind: 0.2, night: 0, season: 1 }); };
startAudio();
window.addEventListener('pointerdown', startAudio);
snd.onclick = () => { settings.mute = !settings.mute; save(); sndIcon(); if (settings.mute) audio.fadeTo(0, 0.4); else { startAudio(); audio.fadeTo(1, 0.6); } };
sndIcon();
document.addEventListener('visibilitychange', () => { if (document.hidden) audio.suspend(); else if (!settings.mute) audio.resume(); });
document.querySelectorAll<HTMLElement>('button, .opt').forEach((b) => b.addEventListener('mouseenter', () => audio.sfx('hover')));
document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button:not(#play)')) audio.sfx('click'); });

play.onclick = () => {
  if (!ready) return; play.classList.add('go'); audio.sfx('chime');
  // fade out, then stop – the launcher window is only hidden while the game runs
  audio.fadeTo(0, 1.2); setTimeout(() => audio.suspend(), 1400);
  api?.launch({ fullscreen: !!settings.fullscreen });
};
(document.getElementById('fs') as HTMLInputElement).onchange = (e) => { settings.fullscreen = (e.target as HTMLInputElement).checked; save(); };
document.getElementById('chk')!.onclick = () => api?.liveCheck();
document.getElementById('gh')!.onclick = () => api?.openUrl('https://github.com/svenrueger2-ship-it/megacity');
document.getElementById('min')!.onclick = () => api?.minimize();
document.getElementById('cls')!.onclick = () => api?.quit();
window.addEventListener('keydown', (e) => { if (e.key === 'Enter' && ready) play.click(); });
