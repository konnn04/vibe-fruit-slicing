import { clamp, pick, rand } from '../core/math';
import type { SliceSound } from '../fruit/catalog';

/** Thang ngũ cung (điệu Bắc): Rê Mi Sol La Si. */
const SCALE = [0, 2, 5, 7, 9];
const note = (deg: number, base = 62) => 440 * Math.pow(2, (base + 12 * Math.floor(deg / 5) + SCALE[((deg % 5) + 5) % 5]! - 69) / 12);

/** Mọi âm thanh đều được tổng hợp tại chỗ, không có file nào. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private fx!: GainNode; private mus!: GainNode; private rev!: GainNode; private mrev!: GainNode; private lp!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private strings = new Map<number, AudioBuffer>();
  private timer = 0; private step = 0; private next = 0;
  private fuse: { g: GainNode } | null = null;
  muted = false;
  private vol = { master: 1, music: 1, fx: 1 };
  /** 0 nhẹ nhàng (menu) → 3 dồn dập. */
  intensity = 0;
  private phrase: number[] = [];

  async unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {}); return; }
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000;
    this.master = c.createGain(); this.master.gain.value = this.level;
    this.fx = c.createGain(); this.mus = c.createGain(); this.mus.gain.value = 0.42 * this.vol.music; this.fx.gain.value = this.vol.fx;
    this.fx.connect(this.lp); this.mus.connect(this.lp); this.lp.connect(comp); comp.connect(this.master); this.master.connect(c.destination);
    // Vang: xung nhiễu tắt dần
    const ir = c.createBuffer(2, c.sampleRate * 1.7, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    const conv = c.createConvolver(); conv.buffer = ir;
    this.rev = c.createGain(); this.rev.gain.value = 0.3; this.rev.connect(conv); this.mrev = c.createGain(); this.mrev.gain.value = 0.3 * this.vol.music; this.rev.gain.value = 0.3 * this.vol.fx; this.mrev.connect(conv); conv.connect(this.lp);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = c.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 30);
    await c.resume().catch(() => {});
  }

  setMuted(m: boolean) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.03); }
  private get level() { return this.muted ? 0 : 0.9 * this.vol.master; }
  /** Mỗi mức từ 0 đến 1; bình phương để tai nghe thấy tăng giảm đều. */
  setVolume(k: 'master' | 'music' | 'fx', v: number) {
    this.vol[k] = v * v;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.level, t, 0.03);
    this.mus.gain.setTargetAtTime(0.42 * this.vol.music, t, 0.03); this.mrev.gain.setTargetAtTime(0.3 * this.vol.music, t, 0.03); this.rev.gain.setTargetAtTime(0.3 * this.vol.fx, t, 0.03);
    this.fx.gain.setTargetAtTime(this.vol.fx, t, 0.03);
  }
  suspend() { void this.ctx?.suspend(); }
  resume() { void this.ctx?.resume(); }
  /** Bóp tiếng như ở dưới nước khi slow-motion hoặc sau vụ nổ. */
  muffle(hz: number, back = 0.6, hold = 0) {
    if (!this.ctx) return;
    const f = this.lp.frequency, t = this.ctx.currentTime;
    f.cancelScheduledValues(t); f.setTargetAtTime(hz, t, 0.02); f.setTargetAtTime(20000, t + 0.05 + hold, back);
  }

  /* ---------------------------------------------------------- khối dựng tiếng */
  private out(pan: number, vol: number, wet = 0.15, bus = this.fx) {
    const c = this.ctx!, g = c.createGain(), p = c.createStereoPanner();
    g.gain.value = vol; p.pan.value = clamp(pan, -0.85, 0.85); g.connect(p); p.connect(bus);
    if (wet > 0) { const w = c.createGain(); w.gain.value = wet; p.connect(w); w.connect(this.rev); }
    return g;
  }
  private nz(dst: AudioNode, t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, vol: number, atk = 0.002) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(dst); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  private tone(dst: AudioNode, t: number, dur: number, type: OscillatorType, f0: number, f1: number, vol: number, atk = 0.002) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + dur + 0.02);
  }
  /** Dây đàn tranh (Karplus–Strong), tạo một lần cho mỗi nốt. */
  private pluck(dst: AudioNode, t: number, deg: number, vol: number, bend = 0) {
    const c = this.ctx!; let b = this.strings.get(deg);
    if (!b) {
      const sr = c.sampleRate, f = note(deg), N = Math.max(2, Math.round(sr / f)), len = Math.round(sr * 1.8);
      b = c.createBuffer(1, len, sr); const d = b.getChannelData(0), ring = new Float32Array(N);
      for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
      const pos = Math.floor(N * 0.13); for (let i = N - 1; i >= pos; i--) ring[i] = ring[i]! - ring[i - pos]! * 0.8;
      let p = 0; const k = 0.4985 - Math.min(0.006, f / 300000);
      for (let i = 0; i < len; i++) { const n = (p + 1) % N; d[i] = ring[p]!; ring[p] = (ring[p]! + ring[n]!) * k; p = n; }
      const fade = 800; for (let i = 0; i < fade; i++) d[len - 1 - i]! *= i / fade;
      this.strings.set(deg, b);
    }
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = vol;
    if (bend) { s.playbackRate.setValueAtTime(Math.pow(2, -bend / 12), t); s.playbackRate.exponentialRampToValueAtTime(1, t + 0.13); }
    s.connect(g); g.connect(dst); s.start(t);
  }
  private drum(dst: AudioNode, t: number, f: number, vol: number, dur = 0.34) {
    this.tone(dst, t, dur, 'sine', f * 1.9, f, vol, 0.001);
    this.nz(dst, t, 0.05, 'bandpass', f * 9, f * 5, 0.8, vol * 0.5);
  }
  private get t() { return this.ctx!.currentTime; }
  private get ok() { return !!this.ctx && this.ctx.state === 'running' && !this.muted; }

  /* ---------------------------------------------------------- hiệu ứng */
  whoosh(speed: number, pan: number) {
    if (!this.ok) return;
    const k = clamp(speed / 70, 0.25, 1), o = this.out(pan, 0.34 * k, 0.1), t = this.t;
    this.nz(o, t, 0.2, 'bandpass', 700 + 900 * k, 2600 + 2200 * k, 1.6, 0.9, 0.05);
    this.nz(o, t + 0.03, 0.12, 'highpass', 5000, 8000, 0.5, 0.2, 0.04);
  }
  throwUp(pan: number, size: number) {
    if (!this.ok) return;
    const o = this.out(pan, 0.2, 0.2), t = this.t, f = 210 / size;
    this.tone(o, t, 0.22, 'triangle', f, f * 2.3, 0.5, 0.02);
    this.nz(o, t, 0.24, 'bandpass', 380, 1100, 1.2, 0.5, 0.06);
  }
  slice(kind: SliceSound, size: number, pan: number, chain: number) {
    if (!this.ok) return;
    const o = this.out(pan, 0.95, 0.14), t = this.t, p = rand(0.92, 1.08) / Math.sqrt(size);
    this.nz(o, t, 0.05, 'highpass', 6500, 2500, 0.7, 0.55, 0.001);            // lưỡi thép chạm vỏ
    this.tone(o, t, 0.09, 'sine', 3400 * p, 2700 * p, 0.05, 0.001);
    this.tone(o, t, 0.16, 'sine', 210 * p, 55, 0.75, 0.001);                    // lực dội
    if (kind === 'hard') {
      this.nz(o, t, 0.06, 'bandpass', 1500, 700, 2.5, 1.5, 0.001); this.nz(o, t + 0.022, 0.07, 'bandpass', 950, 500, 3, 1.1, 0.001);
      this.tone(o, t, 0.09, 'square', 330, 120, 0.22, 0.001); this.nz(o, t + 0.05, 0.3, 'bandpass', 900, 320, 1.2, 0.35, 0.02);
    } else if (kind === 'crisp') {
      for (let i = 0; i < 5; i++) this.nz(o, t + i * rand(0.008, 0.02), 0.035, 'bandpass', rand(2200, 4200), 1500, 3, 0.8, 0.001);
      this.nz(o, t + 0.03, 0.2, 'bandpass', 1500 * p, 420, 1.4, 0.55, 0.01);
    } else if (kind === 'ice') {
      for (let i = 0; i < 9; i++) this.tone(o, t + rand(0, 0.16), rand(0.15, 0.5), 'sine', rand(2400, 6500), rand(2300, 6300), 0.09, 0.001);
      this.nz(o, t, 0.25, 'highpass', 7000, 4000, 1, 0.5, 0.001);
    } else {                                                                     // nước ép nhoẹt nhoẹt
      const n = kind === 'juicy' ? 4 : 3;
      for (let i = 0; i < n; i++) this.nz(o, t + 0.012 + i * rand(0.018, 0.034), rand(0.08, 0.17), 'bandpass', rand(700, 1700) * p, rand(240, 460) * p, rand(3, 6), 0.95, 0.006);
      this.nz(o, t + 0.02, 0.26, 'lowpass', 2600 * p, 380, 1, 0.45, 0.012);
    }
    if (chain > 0) this.pluck(this.out(pan, 0.5, 0.5), t, 4 + Math.min(chain, 12), 0.75); // mỗi quả trong chuỗi lên một nốt
  }
  splat(pan: number) {
    if (!this.ok) return;
    const o = this.out(pan, 0.3, 0.2), t = this.t + rand(0.04, 0.1);
    this.nz(o, t, 0.12, 'lowpass', 1300, 260, 2, 0.9, 0.004); this.tone(o, t, 0.07, 'sine', 170, 70, 0.4);
  }
  combo(n: number) {
    if (!this.ok) return;
    const o = this.out(0, 0.75, 0.6), t = this.t;
    const k = Math.min(n, 8);
    for (let i = 0; i < k + 2; i++) this.pluck(o, t + i * 0.045, 5 + i, 0.55);          // vuốt dây đàn tranh
    this.drum(o, t, 95, 0.9); if (n >= 5) { this.drum(o, t + 0.11, 95, 0.8); this.gong(0.5); }
  }
  gong(vol = 0.8) {
    if (!this.ok) return;
    const o = this.out(0, vol, 0.7), t = this.t;
    for (const [r, a, d] of [[1, 0.5, 2.6], [1.51, 0.26, 2], [2.27, 0.2, 1.5], [2.93, 0.13, 1.1], [4.16, 0.09, 0.7]] as const) this.tone(o, t, d, 'sine', 128 * r * 1.02, 128 * r, a, 0.004);
    this.nz(o, t, 0.3, 'bandpass', 2600, 900, 0.8, 0.22);
  }
  bomb() {
    if (!this.ok) return;
    const o = this.out(0, 1.25, 0.5), t = this.t;
    this.tone(o, t, 0.9, 'sine', 150, 26, 1.4, 0.001); this.tone(o, t, 0.25, 'square', 90, 30, 0.35, 0.001);
    this.nz(o, t, 0.09, 'highpass', 3000, 900, 0.5, 1.3, 0.001); this.nz(o, t, 1.3, 'lowpass', 3800, 90, 0.8, 1.3, 0.003);
    for (let i = 0; i < 9; i++) this.nz(o, t + rand(0.12, 0.8), 0.06, 'bandpass', rand(500, 2200), 300, 2, rand(0.1, 0.4));
    this.tone(this.out(0, 0.05, 0), t + 0.1, 1.6, 'sine', 5200, 5200, 0.8, 0.05);          // ù tai
    this.muffle(420, 0.7, 0.35);
  }
  miss() {
    if (!this.ok) return;
    const o = this.out(0, 0.7, 0.3), t = this.t;
    this.drum(o, t, 62, 1, 0.5); this.pluck(o, t + 0.02, -3, 0.7); this.pluck(o, t + 0.12, -5, 0.7);
  }
  power(kind: 'star' | 'chili' | 'ice') {
    if (!this.ok) return;
    const t = this.t, o = this.out(0, 0.8, 0.7);
    if (kind === 'star') { this.gong(0.5); for (let i = 0; i < 14; i++) this.tone(o, t + i * 0.035, 0.4, 'sine', note(10 + (i % 7), 74), note(10 + (i % 7), 74), 0.12); }
    if (kind === 'chili') { this.nz(o, t, 0.9, 'bandpass', 300, 3800, 1, 1, 0.3); for (let i = 0; i < 8; i++) this.drum(o, t + i * 0.07, 90 + i * 6, 0.6, 0.15); }
    if (kind === 'ice') { this.nz(o, t, 1.2, 'highpass', 9000, 2500, 1, 0.4, 0.02); for (let i = 0; i < 10; i++) this.pluck(o, t + i * 0.06, 14 - i, 0.5); this.muffle(900, 1.2, 1.2); }
  }
  tick(last: boolean) { if (this.ok) { const o = this.out(0, 0.5, 0.2); this.tone(o, this.t, 0.07, 'square', last ? 1300 : 900, last ? 1200 : 820, 0.35); this.drum(o, this.t, 120, 0.6, 0.14); } }
  start() { if (this.ok) { this.gong(0.9); const o = this.out(0, 0.9, 0.4), t = this.t; for (let i = 0; i < 6; i++) this.drum(o, t + 0.3 + i * (0.13 - i * 0.012), 85, 0.5 + i * 0.09); } }
  pinch(on: boolean, pan: number) {
    if (!this.ok) return;
    const o = this.out(pan, 0.16, 0.2), t = this.t;
    if (on) { this.tone(o, t, 0.22, 'sine', 2300, 3900, 0.5, 0.004); this.nz(o, t, 0.12, 'highpass', 6000, 9000, 1, 0.3, 0.01); } // rút dao
  }
  /** Tiếng ngòi nổ xì xì, đặt mức 0..1. */
  setFuse(v: number) {
    if (!this.ctx) return;
    if (!this.fuse) {
      if (v <= 0) return;
      const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
      s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 1.2; g.gain.value = 0;
      l.type = 'sawtooth'; l.frequency.value = 23; lg.gain.value = 1800; l.connect(lg); lg.connect(f.frequency); l.start();
      s.connect(f); f.connect(g); g.connect(this.fx); s.start(); this.fuse = { g };
    }
    this.fuse.g.gain.setTargetAtTime(v * 0.12, this.ctx.currentTime, 0.05);
  }

  /* ---------------------------------------------------------- nhạc nền thích ứng */
  private schedule() {
    const c = this.ctx!;
    if (c.state !== 'running') return;
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    const bpm = 92 + this.intensity * 14, s16 = 60 / bpm / 4;
    while (this.next < c.currentTime + 0.14) { this.beat(this.step++, this.next, s16); this.next += s16; }
  }
  private beat(n: number, t: number, s16: number) {
    const I = this.intensity, s = n % 16, bar = Math.floor(n / 16);
    const o = this.mus, r = this.mrev;
    if (s === 0 && bar % 2 === 0) { // câu nhạc mới, đi bước ngắn quanh nốt trụ
      let d = pick([5, 7, 9]); this.phrase = Array.from({ length: 16 }, () => { d = clamp(d + pick([-2, -1, -1, 0, 1, 1, 2]), 2, 13); return d; });
    }
    const hits = [[0, 6, 10], [0, 3, 6, 8, 11, 14], [0, 2, 3, 6, 8, 10, 11, 14], [0, 1, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15]][Math.round(clamp(I, 0, 3))]!;
    if (hits.includes(s) && Math.random() < 0.88) {
      const v = (s % 4 === 0 ? 0.42 : 0.27) * rand(0.8, 1.1), deg = this.phrase[(s + (bar % 2) * 5) % 16]!;
      this.pluck(o, t, deg, v, Math.random() < 0.22 ? 2 : 0); this.pluck(r, t, deg, v * 0.35);
      if (s === 0) this.pluck(o, t + 0.018, deg - 5, v * 0.7);
    }
    if (s === 0 || (I >= 1 && s === 10)) { const root = [-5, -5, -2, -3][Math.floor(bar / 2) % 4]!; this.tone(o, t, s16 * 7, 'triangle', note(root), note(root), 0.36, 0.01); }
    if (I >= 0.8) {
      if (s === 0 || s === 8 || (I > 1.6 && (s === 6 || s === 14))) this.drum(o, t, 72, 0.75);
      if (s === 4 || s === 12) { this.drum(o, t, 190, 0.3, 0.12); this.nz(o, t, 0.08, 'bandpass', 2600, 1800, 1, 0.3); }
      if (s % 2 === 0) this.tone(o, t, 0.035, 'square', s % 4 ? 1250 : 940, 800, 0.06);                 // phách tre
    }
    if (I >= 1.7 && s % 2 === 1) this.nz(o, t, 0.035, 'highpass', 8000, 8000, 1, 0.12);
    if (I >= 2.5) this.drum(o, t, s % 3 === 0 ? 130 : 105, 0.3, 0.1);
    this.onBeat?.(s);
  }
  onBeat: ((s: number) => void) | null = null;
  dispose() { clearInterval(this.timer); void this.ctx?.close(); }
}
export const PAN = (x: number, w: number) => (x / (w / 2)) * 0.7;
