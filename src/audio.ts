// Music, city soundscape and sound effects – everything is generated live with the Web Audio API
// (own compositions, no audio files).
//  - music: soft, sparse ambient piano + warm pads (no drums, no buzzy saw/square waves)
//  - soundscape: distant traffic rumble, tyre hiss and passing cars when zoomed in, rain, gusty wind,
//    birds by day, crickets on summer nights, the odd far-away horn – driven by ambience() every frame
//  - effects: short, quiet and rounded UI / build sounds

type Sfx = 'build' | 'road' | 'zone' | 'bulldoze' | 'click' | 'chime' | 'error' | 'place' | 'thunder' | 'horn' | 'hover';

export interface Ambience {
  /** 0..1 how much traffic the city has */
  traffic: number;
  /** 0..1 how close the camera is to the ground (1 = street level) */
  near: number;
  rain: number; wind: number; snow: number;
  /** 0..1 */
  night: number;
  /** 0 winter, 1 spring, 2 summer, 3 autumn */
  season: number;
  /** 0..1 how green the area is (more birds) */
  green?: number;
}

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
// chord progressions (MIDI roots + chord tones) – one chord per two bars
const DAY = [[48, [0, 4, 7, 11, 14]], [45, [0, 3, 7, 10, 14]], [41, [0, 4, 7, 11, 16]], [43, [0, 2, 7, 10, 14]]] as [number, number[]][];
const NIGHT = [[45, [0, 3, 7, 10, 14]], [41, [0, 4, 7, 11, 14]], [48, [0, 4, 7, 14, 16]], [40, [0, 3, 7, 10, 15]]] as [number, number[]][];
const PENTA = [0, 2, 4, 7, 9, 12, 14];

/** volume reference: everything is mixed well below 0 dBFS so it sits behind other audio */
const MASTER = 0.72, MUSIC = 0.32, SFX = 0.42, AMB = 0.55;
export const AUDIO_DEFAULTS = { music: 0.35, sfx: 0.5, amb: 0.6 };

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode; private musicBus!: GainNode; private sfxBus!: GainNode; private ambBus!: GainNode;
  private verb!: ConvolverNode; private verbSend!: GainNode; private fade!: GainNode;
  musicVol = AUDIO_DEFAULTS.music; sfxVol = AUDIO_DEFAULTS.sfx; ambVol = AUDIO_DEFAULTS.amb;
  night = 0; calm = false;
  private nextT = 0; private step = 0; private bar = 0; private timer = 0;
  private phrase: number[] = []; private white!: AudioBuffer; private brown!: AudioBuffer; private pink!: AudioBuffer;
  // soundscape layers
  private amb: Ambience = { traffic: 0.2, near: 0.2, rain: 0, wind: 0.1, snow: 0, night: 0, season: 1, green: 0.4 };
  private L: Record<string, { g: GainNode; f?: BiquadFilterNode }> = {};
  private lastAmb = 0; private birdT = 0; private crickT = 0; private passT = 0; private hornT = 0; private dropT = 0; private gustT = 0;

  /** creates the audio graph – in browsers call from a user gesture (it stays suspended until one happens) */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try { ctx = this.ctx = new AC({ latencyHint: 'playback' }); } catch { return; }
    this.master = ctx.createGain(); this.master.gain.value = MASTER; this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.02; comp.release.value = 0.4; comp.connect(this.master);
    this.fade = ctx.createGain(); this.fade.gain.value = 1; this.fade.connect(comp);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol * MUSIC; this.musicBus.connect(this.fade);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.sfxVol * SFX; this.sfxBus.connect(this.fade);
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = this.ambVol * AMB; this.ambBus.connect(this.fade);
    // soft room reverb from a generated impulse (darker towards the tail)
    this.verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 3), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const k = i / len; lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.42 * k); d[i] = lp * Math.pow(1 - k, 3); } }
    this.verb.buffer = ir;
    this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.5; this.verbSend.connect(this.verb);
    const vOut = ctx.createGain(); vOut.gain.value = 0.6; this.verb.connect(vOut); vOut.connect(this.musicBus);
    this.makeNoise(ctx);
    this.buildSoundscape(ctx);
    this.newPhrase();
    this.nextT = ctx.currentTime + 0.3;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }
  setMusic(v: number) { this.musicVol = v; if (this.ctx) this.musicBus.gain.setTargetAtTime(v * MUSIC, this.ctx.currentTime, 0.2); }
  setSfx(v: number) { this.sfxVol = v; if (this.ctx) this.sfxBus.gain.setTargetAtTime(v * SFX, this.ctx.currentTime, 0.05); }
  setAmb(v: number) { this.ambVol = v; if (this.ctx) this.ambBus.gain.setTargetAtTime(v * AMB, this.ctx.currentTime, 0.2); }
  /** fade everything in or out (launcher → game, pause …) */
  fadeTo(v: number, sec = 1) { if (this.ctx) { const t = this.ctx.currentTime; this.fade.gain.cancelScheduledValues(t); this.fade.gain.setValueAtTime(this.fade.gain.value, t); this.fade.gain.linearRampToValueAtTime(v, t + sec); } }
  suspend() { this.ctx?.suspend().catch(() => {}); }
  resume() { this.ctx?.resume().catch(() => {}); }

  private makeNoise(ctx: AudioContext) {
    const n = ctx.sampleRate * 4;
    this.white = ctx.createBuffer(1, n, ctx.sampleRate);
    this.brown = ctx.createBuffer(2, n, ctx.sampleRate);
    this.pink = ctx.createBuffer(2, n, ctx.sampleRate);
    const w = this.white.getChannelData(0); for (let i = 0; i < n; i++) w[i] = Math.random() * 2 - 1;
    for (let ch = 0; ch < 2; ch++) {
      const b = this.brown.getChannelData(ch), p = this.pink.getChannelData(ch);
      let last = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const x = Math.random() * 2 - 1;
        last = (last + 0.02 * x) / 1.02; b[i] = last * 3.5;
        b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852; b3 = 0.8665 * b3 + x * 0.3104856;
        b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898; p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11; b6 = x * 0.115926;
      }
      // crossfade the loop seam
      const fadeN = 2000; for (let i = 0; i < fadeN; i++) { const k = i / fadeN; b[i] = b[i] * k + b[n - fadeN + i] * (1 - k); p[i] = p[i] * k + p[n - fadeN + i] * (1 - k); }
    }
  }
  /** looping noise layer: buffer → filter(s) → gain → ambience bus */
  private layer(ctx: AudioContext, name: string, buf: AudioBuffer, type: BiquadFilterType, freq: number, q = 0.7, extra?: [BiquadFilterType, number]) {
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    let tail: AudioNode = f; src.connect(f);
    if (extra) { const f2 = ctx.createBiquadFilter(); f2.type = extra[0]; f2.frequency.value = extra[1]; f.connect(f2); tail = f2; }
    tail.connect(g); g.connect(this.ambBus);
    src.start(ctx.currentTime, Math.random() * buf.duration);
    this.L[name] = { g, f };
  }
  private buildSoundscape(ctx: AudioContext) {
    this.layer(ctx, 'rumble', this.brown, 'lowpass', 220, 0.5);            // distant city / traffic rumble
    this.layer(ctx, 'hiss', this.pink, 'bandpass', 900, 0.45, ['lowpass', 3500]); // tyres on asphalt, nearer
    this.layer(ctx, 'rain', this.pink, 'highpass', 900, 0.5, ['lowpass', 7000]);
    this.layer(ctx, 'rainLow', this.brown, 'lowpass', 500, 0.5);           // rain on roofs
    this.layer(ctx, 'wind', this.brown, 'bandpass', 380, 0.9);
    this.layer(ctx, 'air', this.pink, 'lowpass', 1200, 0.5);              // quiet room tone so it never goes dead silent
  }
  private set(name: string, v: number, tc = 1.2) { const l = this.L[name]; if (l && this.ctx) l.g.gain.setTargetAtTime(Math.max(0, v), this.ctx.currentTime, tc); }

  /** update the city soundscape (throttled internally – call every frame) */
  ambience(a: Ambience) {
    this.amb = a;
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime; if (now - this.lastAmb < 0.25) return; this.lastAmb = now;
    const tr = Math.min(1, a.traffic) * (1 - a.night * 0.45), near = a.near;
    this.set('rumble', 0.05 + tr * (0.22 + (1 - near) * 0.12));
    this.set('hiss', tr * near * 0.09);
    const rf = this.L.rumble.f!; rf.frequency.setTargetAtTime(160 + near * 160, now, 1.5);
    const rain = Math.min(1, a.rain);
    this.set('rain', rain * (0.1 + near * 0.06) * (1 - a.snow * 0.8), 2);
    this.set('rainLow', rain * 0.12, 2);
    // gusty wind: level follows the weather, filter and level wander for gusts
    const gust = 0.6 + 0.4 * Math.sin(now * 0.31 + Math.sin(now * 0.13) * 2.3);
    this.set('wind', (0.02 + Math.min(1, a.wind) * 0.2 + a.snow * 0.05) * gust, 1.5);
    this.L.wind.f!.frequency.setTargetAtTime(260 + gust * 260 + a.wind * 120, now, 1.2);
    this.set('air', 0.012 + (1 - tr) * 0.01);
  }

  // ---------------------------------------------------------------- scheduler (music + soundscape events)
  private schedule() {
    const ctx = this.ctx!; if (ctx.state !== 'running') return;
    // after a hitch (tab in background, long frame) don't replay all the missed notes at once
    if (this.nextT < ctx.currentTime - 0.1) this.nextT = ctx.currentTime + 0.05;
    const night = this.night > 0.5;
    const s8 = 60 / (night ? 62 : 70) / 2;
    while (this.nextT < ctx.currentTime + 0.3) {
      this.playStep(this.nextT, s8, night);
      this.nextT += s8;
      if (++this.step >= 8) { this.step = 0; this.bar++; if (this.bar % 4 === 0) this.newPhrase(); }
    }
    this.events(ctx.currentTime);
  }
  private newPhrase() {
    // a slow, singable phrase over 4 bars: mostly steps, lots of rests
    let deg = 2 + Math.floor(Math.random() * 3);
    this.phrase = Array.from({ length: 16 }, (_, i) => {
      if (i % 4 === 3 || Math.random() < 0.45) return -1;
      deg = Math.max(0, Math.min(PENTA.length - 1, deg + Math.floor(Math.random() * 3) - 1)); return deg;
    });
  }
  private playStep(t: number, s8: number, night: boolean) {
    if (this.musicVol <= 0.001) return;
    const prog = night ? NIGHT : DAY;
    const [root, chord] = prog[Math.floor(this.bar / 2) % prog.length];
    const st = this.step, first = this.bar % 2 === 0;
    // warm pad every two bars
    if (st === 0 && first) for (const iv of chord.slice(0, 4)) this.pad(t, NOTE(root + 12 + iv), s8 * 16, 0.018);
    // soft low note
    if (st === 0) this.piano(t, NOTE(root - 12 + (first ? 0 : 7)), 0.05, 4);
    // gentle broken chord, sparser at night
    if ((st === 2 || st === 5) && Math.random() < (night ? 0.4 : 0.7)) this.piano(t, NOTE(root + 12 + chord[(st + this.bar) % chord.length]), 0.026, 2.5);
    // melody: every other half-bar of the 4-bar cycle
    if (!this.calm || this.bar % 4 >= 2) {
      const m = this.phrase[(this.bar % 2) * 8 + st] ?? -1;
      if (st % 2 === 0 && m >= 0 && this.bar % 4 !== 3) this.piano(t + (Math.random() - 0.5) * 0.02, NOTE(root + 24 + PENTA[m]), 0.032, 3);
    }
  }

  private env(g: GainNode, t: number, a: number, peak: number, dur: number) {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private pad(t: number, f: number, dur: number, vol: number) {
    const ctx = this.ctx!, g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = this.night > 0.5 ? 600 : 850; lp.Q.value = 0.3;
    for (const [det, type] of [[-5, 'triangle'], [5, 'sine']] as [number, OscillatorType][]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + 0.2); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur);
    lp.connect(g); g.connect(this.musicBus); g.connect(this.verbSend);
  }
  /** soft felt-piano-like tone: sine + quiet upper partials that die out fast, rounded attack */
  private piano(t: number, f: number, vol: number, dur: number) {
    const ctx = this.ctx!, g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(5000, f * 6), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.5), t + 0.8);
    for (const [mul, v, d] of [[1, 1, dur], [2, 0.22, dur * 0.4], [3, 0.06, dur * 0.2]]) {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * mul; o.detune.value = (Math.random() - 0.5) * 4;
      og.gain.setValueAtTime(v, t); og.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(og); og.connect(lp); o.start(t); o.stop(t + d + 0.05);
    }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g); g.connect(this.musicBus); g.connect(this.verbSend);
  }
  private noiseHit(t: number, type: BiquadFilterType, freq: number, vol: number, dur: number, bus: GainNode, attack = 0.004) {
    const ctx = this.ctx!, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.white; f.type = type; f.frequency.value = freq;
    src.connect(f); f.connect(g); g.connect(bus); this.env(g, t, attack, vol, dur);
    src.start(t, Math.random() * 3); src.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------------- soundscape one-shots
  private pan(p: number) { const ctx = this.ctx!; if (!ctx.createStereoPanner) return null; const n = ctx.createStereoPanner(); n.pan.value = p; return n; }
  private out(node: AudioNode, p: number, verb = 0) {
    const pn = this.pan(p); if (pn) { node.connect(pn); pn.connect(this.ambBus); } else node.connect(this.ambBus);
    if (verb > 0) { const s = this.ctx!.createGain(); s.gain.value = verb; node.connect(s); s.connect(this.verbSend); }
  }
  private events(now: number) {
    const a = this.amb; if (this.ambVol <= 0.001) return;
    const day = a.night < 0.5, tr = Math.min(1, a.traffic), clear = a.rain < 0.3 && a.snow < 0.3;
    // birds: by day, not in winter or heavy rain, more when close to the ground and in green areas
    const birds = day && a.season !== 0 && clear ? (0.25 + a.near * 0.75) * (0.4 + (a.green ?? 0.4)) * (1 - tr * 0.4) : 0;
    if (birds > 0.05 && now > this.birdT) { this.bird(now + 0.05, birds); this.birdT = now + (1.2 + Math.random() * 5) / birds; }
    // crickets: warm nights
    const crick = !day && (a.season === 2 || a.season === 1) && clear ? 0.5 + a.near * 0.5 : 0;
    if (crick > 0 && now > this.crickT) { this.cricket(now + 0.05, crick); this.crickT = now + 0.6 + Math.random() * 1.6; }
    // a car passing close by when zoomed in
    if (tr > 0.05 && a.near > 0.35 && now > this.passT) { this.passBy(now + 0.05, a.near, a.rain > 0.3); this.passT = now + (2 + Math.random() * 7) / (0.3 + tr) / a.near; }
    // the odd far-away horn in busy cities
    if (tr > 0.3 && day && now > this.hornT) { if (this.hornT > 0) this.farHorn(now + 0.05, a.near); this.hornT = now + 25 + Math.random() * 60 / tr; }
    // heavy raindrops on something close
    if (a.rain > 0.2 && a.near > 0.4 && now > this.dropT) { this.drip(now + 0.02); this.dropT = now + 0.05 + Math.random() * 0.4 / a.rain; }
    // gust whoosh in strong wind
    if (a.wind > 0.5 && now > this.gustT) { this.gust(now + 0.05, a.wind); this.gustT = now + 6 + Math.random() * 12; }
  }
  private bird(t: number, lvl: number) {
    const ctx = this.ctx!, kind = Math.floor(Math.random() * 4), base = 2600 + Math.random() * 1800, p = Math.random() * 1.6 - 0.8;
    const g = ctx.createGain(), o = ctx.createOscillator(); o.type = 'sine';
    const vol = 0.018 * lvl;
    g.gain.setValueAtTime(0, t);
    const notes = kind === 0 ? 2 + Math.floor(Math.random() * 3) : kind === 1 ? 5 + Math.floor(Math.random() * 5) : kind === 2 ? 1 : 3;
    let tt = t;
    for (let i = 0; i < notes; i++) {
      const d = kind === 1 ? 0.045 : kind === 2 ? 0.35 : 0.09 + Math.random() * 0.06;
      const f0 = kind === 2 ? base * 0.75 : base * (0.9 + Math.random() * 0.25);
      const f1 = kind === 0 ? f0 * 1.35 : kind === 1 ? f0 * 0.8 : kind === 2 ? f0 * 1.15 : f0 * (Math.random() < 0.5 ? 0.7 : 1.4);
      o.frequency.setValueAtTime(f0, tt); o.frequency.exponentialRampToValueAtTime(f1, tt + d * 0.9);
      g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(vol, tt + d * 0.2); g.gain.linearRampToValueAtTime(0, tt + d);
      tt += d + (kind === 1 ? 0.025 : 0.05 + Math.random() * 0.08);
    }
    // vibrato makes it less like a test tone
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 28 + Math.random() * 20; lg.gain.value = base * 0.02; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(tt + 0.05);
    o.connect(g); this.out(g, p, 0.4); o.start(t); o.stop(tt + 0.05);
  }
  private cricket(t: number, lvl: number) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain(), f = 4200 + Math.random() * 600;
    o.type = 'sine'; o.frequency.value = f;
    const pulses = 3 + Math.floor(Math.random() * 3), vol = 0.006 * lvl;
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < pulses; i++) { const s = t + i * 0.045; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol, s + 0.008); g.gain.linearRampToValueAtTime(0, s + 0.03); }
    o.connect(g); this.out(g, Math.random() * 1.6 - 0.8, 0.2); o.start(t); o.stop(t + pulses * 0.045 + 0.05);
  }
  /** a car driving past: tyre noise + low engine, swept across the stereo field with a little doppler */
  private passBy(t: number, near: number, wet: boolean) {
    const ctx = this.ctx!, dur = 2.2 + Math.random() * 1.6, dir = Math.random() < 0.5 ? -1 : 1, vol = (0.05 + near * 0.06) * (0.6 + Math.random() * 0.5);
    const src = ctx.createBufferSource(); src.buffer = this.pink; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.6;
    bp.frequency.setValueAtTime(wet ? 1400 : 600, t); bp.frequency.linearRampToValueAtTime(wet ? 2600 : 1100, t + dur * 0.5); bp.frequency.linearRampToValueAtTime(wet ? 1200 : 500, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.5); g.gain.linearRampToValueAtTime(0, t + dur);
    // engine: low triangle through a lowpass, pitch drops as it passes
    const eng = ctx.createOscillator(), el = ctx.createBiquadFilter(), eg = ctx.createGain(); eng.type = 'triangle';
    const ef = 55 + Math.random() * 35; eng.frequency.setValueAtTime(ef * 1.06, t); eng.frequency.setValueAtTime(ef * 1.06, t + dur * 0.45); eng.frequency.linearRampToValueAtTime(ef * 0.94, t + dur * 0.6);
    el.type = 'lowpass'; el.frequency.value = 180; eg.gain.value = 0.5;
    eng.connect(el); el.connect(eg); eg.connect(g);
    src.connect(bp); bp.connect(g);
    const pn = this.pan(-dir * 0.8);
    if (pn) { pn.pan.setValueAtTime(-dir * 0.8, t); pn.pan.linearRampToValueAtTime(dir * 0.8, t + dur); g.connect(pn); pn.connect(this.ambBus); } else g.connect(this.ambBus);
    src.start(t, Math.random() * 3); src.stop(t + dur + 0.05); eng.start(t); eng.stop(t + dur + 0.05);
  }
  private farHorn(t: number, near: number) {
    const ctx = this.ctx!, lp = ctx.createBiquadFilter(), g = ctx.createGain(), dur = 0.25 + Math.random() * 0.35, base = 380 + Math.random() * 80;
    lp.type = 'lowpass'; lp.frequency.value = 900;
    for (const m of [1, 1.26]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = base * m; o.connect(lp); o.start(t); o.stop(t + dur + 0.1); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012 + near * 0.012, t + 0.03); g.gain.setValueAtTime(0.012 + near * 0.012, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.06);
    lp.connect(g); this.out(g, Math.random() * 1.4 - 0.7, 0.8);
  }
  private drip(t: number) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain(), f = 1800 + Math.random() * 2200;
    o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.03);
    this.env(g, t, 0.001, 0.006 + Math.random() * 0.006, 0.05); o.connect(g); this.out(g, Math.random() * 1.8 - 0.9); o.start(t); o.stop(t + 0.07);
  }
  private gust(t: number, w: number) {
    const ctx = this.ctx!, src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), dur = 2.5 + Math.random() * 2;
    src.buffer = this.pink; src.loop = true; bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, t); bp.frequency.linearRampToValueAtTime(700 + w * 400, t + dur * 0.4); bp.frequency.linearRampToValueAtTime(350, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06 * w, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(bp); bp.connect(g); this.out(g, Math.random() * 1.2 - 0.6); src.start(t, Math.random() * 3); src.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------ effects
  /** short vibration on phones when building (can be switched off in the menu) */
  haptic = true;
  private buzz(kind: Sfx) {
    if (!this.haptic || typeof document === 'undefined' || !document.body.classList.contains('touch')) return;
    const v = ({ place: 10, build: 18, road: 12, zone: 8, bulldoze: 25, error: [25, 50, 25], chime: [10, 40, 10] } as Partial<Record<Sfx, number | number[]>>)[kind];
    if (v !== undefined) try { navigator.vibrate?.(v); } catch { /* not supported */ }
  }
  sfx(kind: Sfx) {
    this.buzz(kind);
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || this.sfxVol <= 0.001) return;
    const t = ctx.currentTime + 0.01;
    // rounded tone: sine with a soft attack, optional lowpassed triangle body
    const tone = (f: number, at: number, dur: number, vol = 0.1, slide = 0, body = 0) => {
      const g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(6000, f * 3);
      for (const [type, v] of [['sine', 1], ['triangle', body]] as [OscillatorType, number][]) {
        if (!v) continue;
        const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); og.gain.value = v;
        if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, at + dur);
        o.connect(og); og.connect(lp); o.start(at); o.stop(at + dur + 0.05);
      }
      lp.connect(g); g.connect(this.sfxBus); this.env(g, at, 0.008, vol, dur);
    };
    switch (kind) {
      case 'hover': tone(1400, t, 0.03, 0.025); break;
      case 'click': tone(900, t, 0.05, 0.06); this.noiseHit(t, 'bandpass', 3000, 0.02, 0.02, this.sfxBus, 0.001); break;
      case 'place': tone(520, t, 0.1, 0.09, 0, 0.3); this.noiseHit(t, 'lowpass', 1200, 0.05, 0.08, this.sfxBus, 0.002); break;
      // building: a soft thud + a muted "settle" tone, no fanfare
      case 'build': this.noiseHit(t, 'lowpass', 300, 0.16, 0.22, this.sfxBus, 0.003); tone(196, t, 0.25, 0.1, 0.85, 0.4); tone(392, t + 0.08, 0.3, 0.05); break;
      case 'road': this.noiseHit(t, 'lowpass', 700, 0.12, 0.25, this.sfxBus, 0.01); this.noiseHit(t + 0.05, 'bandpass', 1600, 0.03, 0.15, this.sfxBus, 0.01); break;
      case 'zone': tone(660, t, 0.08, 0.05); tone(880, t + 0.05, 0.12, 0.04); break;
      case 'bulldoze': this.noiseHit(t, 'lowpass', 260, 0.22, 0.5, this.sfxBus, 0.01); this.noiseHit(t + 0.05, 'lowpass', 900, 0.06, 0.35, this.sfxBus, 0.02); break;
      case 'chime': [0, 4, 7, 12].forEach((n, i) => tone(NOTE(76 + n), t + i * 0.11, 0.7, 0.045)); break;
      case 'error': tone(330, t, 0.1, 0.07, 0, 0.3); tone(262, t + 0.11, 0.16, 0.07, 0, 0.3); break;
      case 'thunder': this.noiseHit(t, 'lowpass', 140, 0.5, 3, this.ambBus, 0.08); this.noiseHit(t + 0.25, 'lowpass', 80, 0.45, 4, this.ambBus, 0.3); break;
      case 'horn': this.farHorn(t, 0.6); break;
    }
  }
}

export const audio = new Audio();
