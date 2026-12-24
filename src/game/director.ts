import { clamp, lerp, pick, rand, sign } from '../core/math';
import { COMMON, type FruitId } from '../fruit/catalog';

export type Mode = 'classic' | 'rush' | 'zen';
export interface Launch { id: FruitId; x: number; apexX: number; apexY: number }

/** Đạo diễn: quyết định lúc nào tung quả gì, theo đội hình nào. */
export class Director {
  private queue: { t: number; l: Launch }[] = [];
  private wait = 0.6;
  private clock = 0;
  private powerIn = 9;
  private bag: FruitId[] = [];
  frenzy = 0;
  attract = false;

  constructor(private mode: Mode, private launch: (l: Launch) => void, private half: () => number) {}

  get level() { return clamp(this.clock / (this.mode === 'classic' ? 95 : 55)); }
  clear() { this.queue.length = 0; }

  private fruit(): FruitId {
    if (!this.bag.length) this.bag = [...COMMON, 'watermelon', 'orange'].sort(() => Math.random() - 0.5) as FruitId[];
    return this.bag.pop()!;
  }
  private at(t: number, id: FruitId, x: number, apexX: number, apexY: number) {
    this.queue.push({ t, l: { id, x, apexX, apexY } });
  }

  update(dt: number, alive: number) {
    this.clock += dt;
    for (const q of this.queue) q.t -= dt;
    for (const q of this.queue.filter((k) => k.t <= 0)) this.launch(q.l);
    this.queue = this.queue.filter((k) => k.t > 0);

    if (this.frenzy > 0) {
      const before = Math.floor(this.frenzy / 0.17);
      this.frenzy -= dt;
      if (Math.floor(this.frenzy / 0.17) !== before) {
        const H = this.half(), s = sign();
        this.launch({ id: this.fruit(), x: s * H * rand(0.75, 1), apexX: s * rand(-0.35, 0.3) * H, apexY: rand(0.8, 3.6) });
      }
      return;
    }
    if (this.queue.length) return;
    this.wait -= dt;
    // Màn hình đã trống thì khỏi bắt người chơi chờ
    if (alive === 0) this.wait = Math.min(this.wait, 0.35);
    if (this.wait > 0) return;
    this.wave();
  }

  private wave() {
    const L = this.attract ? 0.15 : this.level, H = this.half() * 0.8, rush = this.mode === 'rush';
    const maxN = Math.min(3 + Math.floor(H / 2.6), Math.round((rush ? 3 : 1.6) + L * (rush ? 4.2 : 4.6)));
    const n = Math.max(1, Math.round(lerp(1, maxN, Math.pow(Math.random(), 0.7))));
    const apex = () => rand(1.0, 3.7);
    let dur = 0;
    const kind = n < 3 ? 'loose' : pick(['fan', 'fan', 'ripple', 'cross', 'tower', 'loose'] as const);
    if (kind === 'fan') { // toả quạt, đỉnh thẳng hàng: mời combo
      const y = rand(1.6, 3.2), tilt = rand(-0.9, 0.9);
      for (let i = 0; i < n; i++) { const k = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; this.at(0.01 + Math.abs(k) * 0.05, this.fruit(), k * H * 0.45, k * H * 0.72, y + k * tilt); }
    } else if (kind === 'ripple') {
      const s = sign();
      for (let i = 0; i < n; i++) { const k = ((i / (n - 1)) * 2 - 1) * s; this.at(0.01 + i * 0.13, this.fruit(), k * H * 0.8, k * H * 0.62, rand(1.8, 3.2)); }
      dur = n * 0.13;
    } else if (kind === 'cross') {
      for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; this.at(0.01 + Math.floor(i / 2) * 0.16, this.fruit(), s * H * rand(0.75, 0.95), -s * H * rand(0.05, 0.4), rand(1.4, 3.4)); }
      dur = n * 0.08;
    } else if (kind === 'tower') {
      const x = rand(-0.5, 0.5) * H;
      for (let i = 0; i < n; i++) this.at(0.01 + i * 0.09, this.fruit(), x + rand(-0.3, 0.3), x + rand(-0.6, 0.6), 3.7 - i * (4.4 / n));
      dur = n * 0.09;
    } else {
      for (let i = 0; i < n; i++) { const x = rand(-0.9, 0.9) * H; this.at(0.01 + i * rand(0.12, 0.3), this.fruit(), x, x * rand(-0.1, 0.8), apex()); }
      dur = n * 0.2;
    }
    if (this.mode !== 'zen' && !this.attract && this.clock > 10) {
      const p = rush ? 0.32 : 0.16 + L * 0.34;
      let b = Math.random() < p ? 1 : 0; if (b && L > 0.65 && Math.random() < 0.35) b = 2;
      for (let i = 0; i < b; i++) { const x = rand(-0.9, 0.9) * H; this.at(rand(0.05, 0.6), 'bomb', x, x * rand(-0.2, 0.7), apex()); }
    }
    this.powerIn -= 1;
    if (rush && this.clock > 5 && this.powerIn <= 5) {
      this.powerIn = 9;
      const s = sign(); this.at(0.3, pick(['star', 'chili', 'ice'] as const), s * H, -s * H * rand(0.1, 0.5), rand(1.8, 3));
    }
    this.wait = dur + (this.attract ? 1.5 : lerp(rush ? 1.35 : 1.9, rush ? 0.85 : 1.05, L)) * rand(0.85, 1.15);
  }
}
