// Music and sound effects – everything is generated live with the Web Audio API (own compositions,
// no audio files). Relaxed city-builder music with a day and a night mood, plus UI/build sounds.

type Sfx = 'build' | 'road' | 'zone' | 'bulldoze' | 'click' | 'chime' | 'error' | 'place' | 'thunder' | 'horn';

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
// chord progressions (MIDI roots + chord tones)
const DAY = [[48, [0, 4, 7, 11]], [45, [0, 3, 7, 10]], [41, [0, 4, 7, 11]], [43, [0, 4, 7, 10]], [41, [0, 4, 7, 14]], [43, [0, 4, 7, 9]], [40, [0, 3, 7, 10]], [45, [0, 3, 7, 14]]] as [number, number[]][];
const NIGHT = [[45, [0, 3, 7, 10]], [41, [0, 4, 7, 11]], [48, [0, 4, 7, 14]], [43, [0, 4, 7, 10]], [38, [0, 3, 7, 10]], [41, [0, 4, 7, 11]], [43, [0, 2, 7, 10]], [45, [0, 3, 7, 14]]] as [number, number[]][];
const PENTA = [0, 2, 4, 7, 9];

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode; private musicBus!: GainNode; private sfxBus!: GainNode; private verb!: ConvolverNode; private verbSend!: GainNode;
  musicVol = 0.55; sfxVol = 0.7; night = 0; calm = false;
  private nextT = 0; private step = 0; private bar = 0; private timer = 0;
  private motif: number[] = []; private noise!: AudioBuffer;

  /** call from a user gesture (browsers block audio before) */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol * 0.5; this.musicBus.connect(comp);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.sfxVol * 0.6; this.sfxBus.connect(comp);
    // small hall reverb from a generated impulse
    this.verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
    this.verb.buffer = ir;
    this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.35; this.verbSend.connect(this.verb); this.verb.connect(this.musicBus);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.newMotif();
    this.nextT = ctx.currentTime + 0.2;
    this.timer = window.setInterval(() => this.schedule(), 40);
  }
  setMusic(v: number) { this.musicVol = v; if (this.ctx) this.musicBus.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.2); }
  setSfx(v: number) { this.sfxVol = v; if (this.ctx) this.sfxBus.gain.setTargetAtTime(v * 0.6, this.ctx.currentTime, 0.05); }

  private newMotif() { this.motif = Array.from({ length: 8 }, () => (Math.random() < 0.3 ? -1 : Math.floor(Math.random() * 7))); }

  // ------------------------------------------------------------------ music
  private schedule() {
    const ctx = this.ctx!; if (ctx.state !== 'running') return;
    const night = this.night > 0.5;
    const bpm = night ? 74 : this.calm ? 80 : 90;
    const s16 = 60 / bpm / 4;
    while (this.nextT < ctx.currentTime + 0.25) {
      this.playStep(this.nextT, s16, night);
      this.nextT += s16;
      if (++this.step >= 16) { this.step = 0; this.bar++; if (this.bar % 8 === 0 && Math.random() < 0.5) this.newMotif(); }
    }
  }
  private playStep(t: number, s16: number, night: boolean) {
    if (this.musicVol <= 0.001) return;
    const prog = night ? NIGHT : DAY;
    const [root, chord] = prog[Math.floor(this.bar / 1) % prog.length];
    const st = this.step;
    // pad on every bar
    if (st === 0) for (const iv of chord) this.pad(t, NOTE(root + 12 + iv), s16 * 16, night ? 0.05 : 0.04);
    // bass
    if (st === 0 || st === 8 || (!night && st === 11)) this.bass(t, NOTE(root - 12 + (st === 11 ? 7 : 0)), s16 * (st === 11 ? 2 : 6));
    // e-piano arpeggio
    if (!night ? st % 2 === 0 : st % 4 === 0) {
      const iv = chord[(st / 2 + this.bar) % chord.length];
      this.keys(t, NOTE(root + 24 + iv), s16 * 3, night ? 0.05 : 0.045);
    }
    // melody from the motif (pentatonic over the root)
    if (st % 2 === 0 && this.bar % 4 >= (night ? 2 : 1)) {
      const m = this.motif[(st / 2) % 8];
      if (m >= 0 && Math.random() < 0.85) { const deg = PENTA[m % 5] + (m >= 5 ? 12 : 0); this.bell(t, NOTE(60 + 12 + deg + ((root - 48) % 12 + 12) % 12 - (night ? 3 : 0)), s16 * 3); }
    }
    // light percussion (day only, not in menu)
    if (!night && !this.calm) {
      if (st === 0 || st === 10) this.kick(t);
      if (st === 4 || st === 12) this.snap(t);
      if (st % 2 === 1) this.hat(t, st % 4 === 3 ? 0.035 : 0.02);
    } else if (st % 4 === 2) this.hat(t, 0.012);
  }

  private env(g: GainNode, t: number, a: number, peak: number, dur: number) {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private pad(t: number, f: number, dur: number, vol: number) {
    const ctx = this.ctx!, g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = this.night > 0.5 ? 900 : 1400;
    for (const det of [-7, 7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + 0.1); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    lp.connect(g); g.connect(this.musicBus); g.connect(this.verbSend);
  }
  private bass(t: number, f: number, dur: number) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(this.musicBus);
    this.env(g, t, 0.01, 0.16, dur); o.start(t); o.stop(t + dur + 0.05);
  }
  private keys(t: number, f: number, dur: number, vol: number) {
    const ctx = this.ctx!, g = ctx.createGain();
    for (const [type, mul, v] of [['sine', 1, 1], ['triangle', 2, 0.25]] as [OscillatorType, number, number][]) {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.value = f * mul; og.gain.value = v; o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 0.6);
    }
    this.env(g, t, 0.005, vol, dur + 0.5); g.connect(this.musicBus); g.connect(this.verbSend);
  }
  private bell(t: number, f: number, dur: number) {
    const ctx = this.ctx!, g = ctx.createGain();
    for (const [mul, v] of [[1, 1], [2.76, 0.18], [5.4, 0.06]]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * mul; og.gain.value = v; o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 1.2); }
    this.env(g, t, 0.004, 0.05, dur + 1.0); g.connect(this.musicBus); g.connect(this.verbSend);
  }
  private kick(t: number) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    this.env(g, t, 0.002, 0.22, 0.25); o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.3);
  }
  private noiseHit(t: number, type: BiquadFilterType, freq: number, vol: number, dur: number, bus: GainNode) {
    const ctx = this.ctx!, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; f.type = type; f.frequency.value = freq;
    src.connect(f); f.connect(g); g.connect(bus); this.env(g, t, 0.001, vol, dur);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  private hat(t: number, vol: number) { this.noiseHit(t, 'highpass', 7000, vol, 0.05, this.musicBus); }
  private snap(t: number) { this.noiseHit(t, 'bandpass', 1800, 0.06, 0.12, this.musicBus); }

  // ------------------------------------------------------------------ effects
  /** short vibration on phones when building (can be switched off in the menu) */
  haptic = true;
  private buzz(kind: Sfx) {
    if (!this.haptic || !document.body.classList.contains('touch')) return;
    const v = ({ place: 10, build: 18, road: 12, zone: 8, bulldoze: 25, error: [25, 50, 25], chime: [10, 40, 10] } as Partial<Record<Sfx, number | number[]>>)[kind];
    if (v !== undefined) try { navigator.vibrate?.(v); } catch { /* not supported */ }
  }
  sfx(kind: Sfx) {
    this.buzz(kind);
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || this.sfxVol <= 0.001) return;
    const t = ctx.currentTime + 0.01;
    const tone = (f: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.25, slide = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, at);
      if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, at + dur);
      o.connect(g); g.connect(this.sfxBus); this.env(g, at, 0.004, vol, dur); o.start(at); o.stop(at + dur + 0.05);
    };
    switch (kind) {
      case 'click': tone(1200, t, 0.04, 'triangle', 0.12); break;
      case 'place': tone(660, t, 0.08, 'triangle', 0.2); tone(990, t + 0.05, 0.12, 'sine', 0.15); break;
      case 'build': tone(392, t, 0.1, 'triangle', 0.22); tone(587, t + 0.07, 0.1, 'triangle', 0.2); tone(784, t + 0.14, 0.22, 'sine', 0.18); this.noiseHit(t, 'lowpass', 600, 0.15, 0.15, this.sfxBus); break;
      case 'road': this.noiseHit(t, 'lowpass', 900, 0.25, 0.18, this.sfxBus); tone(180, t, 0.15, 'sine', 0.2, 0.6); break;
      case 'zone': tone(520, t, 0.06, 'sine', 0.15); tone(780, t + 0.05, 0.1, 'sine', 0.12); break;
      case 'bulldoze': this.noiseHit(t, 'lowpass', 400, 0.45, 0.45, this.sfxBus); tone(110, t, 0.3, 'square', 0.06, 0.5); break;
      case 'chime': [0, 4, 7, 12].forEach((n, i) => tone(NOTE(72 + n), t + i * 0.09, 0.5, 'sine', 0.16)); break;
      case 'error': tone(220, t, 0.12, 'square', 0.06); tone(180, t + 0.1, 0.16, 'square', 0.06); break;
      case 'thunder': this.noiseHit(t, 'lowpass', 160, 0.9, 2.6, this.sfxBus); this.noiseHit(t + 0.15, 'lowpass', 90, 0.7, 3.2, this.sfxBus); break;
      case 'horn': tone(330, t, 0.5, 'sawtooth', 0.05); tone(415, t, 0.5, 'sawtooth', 0.04); break;
    }
  }
}

export const audio = new Audio();
