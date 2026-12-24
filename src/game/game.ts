import * as THREE from 'three';
import { PAN, type Sound } from '../audio/sound';
import { clamp, damp, rand, sign } from '../core/math';
import { bombPulse, getFruit, magicPulse, type FruitAsset, type FruitId } from '../fruit/catalog';
import { slice } from '../fruit/slicer';
import { toGeometry, type Soup } from '../fruit/soup';
import { Blade } from '../input/blade';
import type { HandTracker } from '../input/handTracker';
import { MAX_SHADOW } from '../render/backdrop';
import { P } from '../render/particles';
import { CAM_Z, type StageBase } from '../render/stageBase';
import type { Ui } from '../ui/ui';
import { t } from '../i18n';
import { Director, type Launch, type Mode } from './director';

export type State = 'intro' | 'menu' | 'play' | 'finale' | 'over';
type Choice = Mode | 'again' | 'menu';

interface Fruit {
  a: FruitAsset; mesh: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3;
  r: number; scale: number; hp: number; choice?: Choice; bob: number; dead: boolean; hitT: number; age: number;
  /** Sầu riêng: số giây còn lơ lửng; -1 là chưa tới nơi. */
  hover: number;
}
interface Piece { a: FruitAsset; soup: Soup; mesh: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; gen: number; age: number; r: number; dead: boolean }

export interface RunStats { mode: Mode; score: number; best: number; record: boolean; fruits: number; maxCombo: number; perfect: number; photo: HTMLCanvasElement | null }

const GRAV = 8.6;
export const MODES: Record<Mode, { time: number; lives: number; fruit: FruitId }> = {
  classic: { time: 0, lives: 3, fruit: 'watermelon' },
  rush: { time: 60, lives: 0, fruit: 'dragon' },
  zen: { time: 90, lives: 0, fruit: 'coconut' },
};
const praise = (n: number) => t(`praise.${Math.min(Math.max(n, 3), 7) as 3 | 4 | 5 | 6 | 7}`);

const Z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _d = new THREE.Vector2();
const wholeGeo = new Map<FruitId, THREE.BufferGeometry>();

export class Game {
  state: State = 'intro';
  paused = false;
  mode: Mode = 'classic';
  score = 0; lives = 3; time = 0;
  private fruits: Fruit[] = [];
  private pieces: Piece[] = [];
  private blades = new Map<string, Blade>();
  private dir: Director;
  private hitStop = 0; private slow = 1; private slowT = 0; private scale = 1;
  private freezeT = 0; private goldT = 0; private noHand = 0;
  private fruitsCut = 0; private maxCombo = 0; private perfect = 0;
  private photo: HTMLCanvasElement | null = null; private photoRank = 0;
  private shot: { t: number; rank: number } | null = null;
  private finaleT = 0; private overT = 0; private lastTick = 0; private nextDurian = 500;
  private bot = { t: 0, cool: 1, x0: 0, y0: 0, x1: 0, y1: 0 };
  private now = 0;
  botPlays = false;
  tracker: HandTracker | null = null;
  best: Record<Mode, number> = { classic: 0, rush: 0, zen: 0 };

  constructor(private stage: StageBase, private sound: Sound, private ui: Ui) {
    try { Object.assign(this.best, JSON.parse(localStorage.getItem('chem.best') ?? '{}')); } catch { /* bộ nhớ bị chặn thì thôi */ }
    this.dir = this.newDirector('zen'); this.dir.attract = true;
  }

  private newDirector(m: Mode) { return new Director(m, (l) => this.launch(l), () => Math.max(1.2, this.stage.playW / 2 - 0.6)); }

  /* ================================================================ LƯỠI DAO */
  blade(id: string, color = 0xffb43a): Blade {
    let b = this.blades.get(id);
    if (!b) { b = new Blade(id, color, this.stage.particles.uLight); this.blades.set(id, b); this.stage.scene.add(b.trail.mesh); }
    return b;
  }

  private updateHands(dt: number) {
    if (!this.tracker) return;
    const hands = this.tracker.hands(this.now), seen = new Set<string>(), W = this.stage.worldW;
    for (const h of hands) {
      const id = 'hand' + h.id; seen.add(id);
      const b = this.blade(id, h.id ? 0x35e0a0 : 0xffb43a); b.camera = true;
      // Bù trễ camera; nếu tay nhoè mất dấu giữa cú vung thì dao vẫn lướt tiếp thêm một đoạn
      const lead = 0.085 * (1 - Math.exp(-(this.now - h.seen + 0.02) / 0.07));
      const x = h.x + h.vx * lead, y = h.y + h.vy * lead;
      const on = h.closed && this.now - h.seen < 0.2;
      if (on && (!b.active || b.epoch !== h.epoch)) { b.begin(x, y); b.epoch = h.epoch; this.sound.pinch(true, PAN(x, W)); this.pinchFx(x, y, b.color); }
      else if (!on && b.active) b.end();
      if (b.active) { const k = 1 - Math.exp(-42 * dt); b.move(b.x + (x - b.x) * k, b.y + (y - b.y) * k, dt, this.now); }
      this.drawHand(h, b);
    }
    for (const [id, b] of this.blades) if (id.startsWith('hand') && !seen.has(id) && b.active) b.end();
    this.noHand = hands.length ? 0 : this.noHand + dt;
    this.ui.handLost(this.noHand > 1.1 && !this.paused);
  }
  private pinchFx(x: number, y: number, c: THREE.Color) {
    this.stage.particles.add(P.Ring, x, y, 2, 0, 0, 0, 0.55, 0.28, c.r * 1.6, c.g * 1.6, c.b * 1.6);
  }
  /** Hai đốm ở đầu ngón và sợi chỉ nối: chụm càng gần, chỉ càng sáng. */
  /** Kiểu chừa ngón trỏ: một đốm ở đầu ngón, vòng chấm khép lại dần khi sắp đúng cử chỉ. */
  private drawPointer(x: number, y: number, amount: number, c: THREE.Color) {
    const G = this.stage.particles, r = 0.42 - 0.26 * amount, k = 0.5 + amount;
    G.glow(x, y, 1.9, 0.2, c.r * 1.8, c.g * 1.8, c.b * 1.8);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + this.now * 1.5; G.glow(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.9, 0.06, c.r * k, c.g * k, c.b * k); }
  }
  private drawHand(h: { tx: number; ty: number; ix: number; iy: number; amount: number }, b: Blade) {
    const G = this.stage.particles, c = b.color;
    if (b.active) { G.glow(b.x, b.y, 1.9, 0.36, c.r * 1.3, c.g * 1.3, c.b * 1.3); G.glow(b.x, b.y, 1.9, 0.13, 3, 2.8, 2.4); return; }
    if (this.tracker?.gesture === 'point') { this.drawPointer(h.ix, h.iy, h.amount, c); return; }
    const k = 0.25 + h.amount * 1.1;
    G.glow(h.tx, h.ty, 1.9, 0.2, c.r * 1.8, c.g * 1.8, c.b * 1.8); G.glow(h.ix, h.iy, 1.9, 0.2, c.r * 1.8, c.g * 1.8, c.b * 1.8);
    const d = Math.hypot(h.tx - h.ix, h.ty - h.iy), n = Math.min(26, Math.ceil(d / 0.07));
    for (let i = 1; i < n; i++) { const t = i / n; G.glow(h.tx + (h.ix - h.tx) * t, h.ty + (h.iy - h.ty) * t, 1.9, 0.065, c.r * k, c.g * k, c.b * k); }
  }

  private updateBot(dt: number) {
    if (!(this.state === 'intro' || this.botPlays)) return;
    const b = this.blade('bot'), B = this.bot;
    if (b.active) {
      B.t += dt / 0.15;
      const t = Math.min(1, B.t), arc = Math.sin(t * Math.PI) * 0.5;
      b.move(B.x0 + (B.x1 - B.x0) * t, B.y0 + (B.y1 - B.y0) * t + arc, dt, this.now);
      if (B.t >= 1) { b.end(); B.cool = this.botPlays ? 0.12 : rand(0.25, 0.7); }
      return;
    }
    B.cool -= dt;
    if (B.cool > 0) return;
    const f = this.fruits.find((q) => q.a.spec.id !== 'bomb' && !q.dead && (q.choice || (q.p.y > -0.6 && Math.abs(q.v.y) < 6.5)));
    if (!f) return;
    // Nhắm thêm một quả thứ hai để ra combo
    const g = this.fruits.find((q) => q !== f && !q.choice && q.a.spec.id !== 'bomb' && q.p.y > -1.5);
    let dx = g ? g.p.x - f.p.x : rand(-1, 1), dy = g ? g.p.y - f.p.y : rand(-0.8, 0.8); const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const cx = f.p.x + f.v.x * 0.07, cy = f.p.y + f.v.y * 0.07 - 0.45, far = g ? l + 2 : 2.4;
    Object.assign(B, { t: 0, x0: cx - dx * 2.2, y0: cy - dy * 2.2, x1: cx + dx * far, y1: cy + dy * far });
    b.begin(B.x0, B.y0);
  }

  /* ================================================================ TUNG QUẢ */
  private add(id: FruitId, x: number, y: number, z: number, scale = 1): Fruit {
    const a = getFruit(id);
    let g = wholeGeo.get(id); if (!g) { g = toGeometry(a.soup); wholeGeo.set(id, g); }
    const mesh = new THREE.Mesh(g, a.materials); mesh.scale.setScalar(scale);
    mesh.quaternion.setFromEuler(new THREE.Euler(rand(-0.5, 0.7), rand(0, 6), rand(-0.7, 0.7)));
    const f: Fruit = { a, mesh, p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(), w: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1.2, 3.4)), r: a.spec.radius * scale, scale, hp: 1, bob: rand(0, 6), dead: false, hitT: 0, age: 0, hover: -1 };
    mesh.position.copy(f.p); this.stage.scene.add(mesh); this.fruits.push(f);
    return f;
  }
  private launch(l: Launch) {
    if (this.state === 'intro' && this.stage.aspect > 1.1) { // chừa chỗ cho tên game bên trái
      const k = (x: number) => this.stage.worldW * 0.27 + x * 0.42;
      l = { ...l, x: k(l.x), apexX: k(l.apexX) };
    }
    const f = this.add(l.id, l.x, 0, rand(-1.3, 1.3), clamp(this.stage.playW / 8, 0.62, 1)); // vùng chơi hẹp: quả nhỏ lại
    f.p.y = -5.3 - f.r;
    const apexY = l.apexY * (1 - 2 * this.stage.margin.y);
    f.v.y = Math.sqrt(2 * GRAV * (apexY - f.p.y)); f.v.x = ((l.apexX - l.x) / f.v.y) * GRAV;
    if (this.state !== 'intro') this.sound.throwUp(PAN(l.x, this.stage.worldW), f.r);
  }
  private durian() {
    const f = this.add('durian', 0, -7, 0.5, 1.15 * clamp(this.stage.playW / 8, 0.7, 1));
    f.hp = 999; f.v.y = Math.sqrt(2 * GRAV * 7.6); f.w.set(0.5, 1.6, 0.3);
    return f;
  }

  /* ================================================================ CHÉM */
  private collide(b: Blade, dt: number) {
    if (!b.active || dt <= 0 || b.speed < (b.camera ? 5 : 3)) return;
    const ax = b.px, ay = b.py, dx = b.x - ax, dy = b.y - ay, L2 = dx * dx + dy * dy;
    if (L2 < 1e-7) return;
    const near = (p: THREE.Vector3, r: number) => {
      const k = CAM_Z / (CAM_Z - p.z), x = p.x * k, y = p.y * k; // chiếu về mặt phẳng lưỡi dao
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / L2), ex = ax + dx * t - x, ey = ay + dy * t - y;
      return ex * ex + ey * ey < r * r * k * k;
    };
    // Hướng chém: lấy theo vận tốc đã làm mượt, đỡ rung hơn một đoạn ngắn
    _d.set(b.vx, b.vy).normalize();
    for (const f of this.fruits) {
      if (f.dead || f.p.y < -6) continue;
      if (f.choice && f.age < (this.state === 'over' ? 1.2 : 0.5)) continue; // tay còn đang vung dở, đừng chọn nhầm
      const bomb = f.a.spec.id === 'bomb';
      if (!near(f.p, f.r * (bomb ? 0.72 : b.camera ? 1.16 : 1.0))) continue;
      if (f.hp > 1) { if (this.now - f.hitT > 0.09) this.hitDurian(f, b); continue; }
      if (bomb) this.explode(f); else this.cut(f, b);
    }
    for (const p of this.pieces) if (!p.dead && p.gen < 2 && p.age > 0.24 && p.r > 0.4 && near(p.p, p.r * 0.75)) this.recut(p, b);
  }

  /** Mặt phẳng cắt chứa hướng chém và tia nhìn, nên vết cắt trùng khít với vệt dao trên màn hình. */
  private plane(p: THREE.Vector3, q: THREE.Quaternion, scale: number, b: Blade, r: number, dir: THREE.Vector2) {
    _v.set(p.x, p.y, p.z - CAM_Z).normalize();
    const n = new THREE.Vector3(dir.x, dir.y, 0).cross(_v).normalize();
    const off = n.x * (b.x - p.x) + n.y * (b.y - p.y) + n.z * -p.z;
    const o = clamp(off, -r * 0.42, r * 0.42);
    const ln = n.clone().applyQuaternion(_q.copy(q).invert());
    return { n, ln, d: o / scale, off };
  }

  private spawnPieces(a: FruitAsset, soup: Soup, p: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3, q: THREE.Quaternion, scale: number, n: THREE.Vector3, ln: THREE.Vector3, d: number, dir: THREE.Vector2, speed: number, gen: number): boolean {
    const res = slice(soup, ln, d);
    if (!res) return false;
    res.parts.forEach((part, i) => {
      const s = i === 0 ? 1 : -1;
      const mesh = new THREE.Mesh(toGeometry(part.soup), a.materials);
      mesh.scale.setScalar(scale); mesh.quaternion.copy(q);
      const pos = part.center.clone().multiplyScalar(scale).applyQuaternion(q).add(p);
      const sep = rand(1.7, 2.6) + clamp(speed * 0.035, 0, 1.6), push = clamp(speed * 0.045, 0, 2.6);
      const vel = v.clone().multiplyScalar(0.55).addScaledVector(n, s * sep);
      vel.x += dir.x * push; vel.y += dir.y * push + 1.1;
      // Xoay cho mặt ruột hướng về người chơi
      const spin = _n.copy(n).multiplyScalar(-s).cross(Z).multiplyScalar(rand(1.9, 3)).clone().addScaledVector(w, 0.25).add(new THREE.Vector3(rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-1.3, 1.3)));
      mesh.position.copy(pos); this.stage.scene.add(mesh);
      this.pieces.push({ a, soup: part.soup, mesh, p: pos, v: vel, w: spin, gen, age: 0, r: a.spec.radius * scale * (gen === 1 ? 0.8 : 0.58), dead: false });
    });
    return true;
  }

  private splatter(a: FruitAsset, p: THREE.Vector3, dir: THREE.Vector2, r: number, k: number) {
    const S = this.stage, ang = Math.atan2(dir.y, dir.x);
    const n = Math.round(2 * k * a.spec.wet + 0.4);
    for (let i = 0; i < n; i++) {
      const far = i === 0 ? 0 : rand(0.4, 2.6) * r;
      S.splat(p.x + dir.x * far * sign() + rand(-0.4, 0.4), p.y + dir.y * far * sign() + rand(-0.5, 0.4), (i === 0 ? rand(0.3, 0.42) : rand(0.1, 0.22)) * Math.sqrt(r), ang + rand(-0.4, 0.4), i === 0 ? rand(1.1, 1.6) : 1, a.spec.juice);
    }
    this.sound.splat(PAN(p.x, S.worldW));
  }

  private cut(f: Fruit, b: Blade) {
    const S = this.stage, sp = f.a.spec, dir = _d.clone(), pan = PAN(f.p.x, S.worldW);
    const { n, ln, d, off } = this.plane(f.p, f.mesh.quaternion, f.scale, b, f.r, dir);
    this.spawnPieces(f.a, f.a.soup, f.p, f.v, f.w, f.mesh.quaternion, f.scale, n, ln, d, dir, b.speed, 1);
    f.dead = true;
    const hit = f.p.clone().addScaledVector(n, clamp(off, -f.r * 0.4, f.r * 0.4));
    S.particles.juice(hit, dir, b.speed, f.r, sp.juice, sp.juice2, sp.wet, sp.seed);
    S.particles.slash(hit, dir, f.r * 2.5, 1.6, 1.3, 0.9, 0.11);
    this.splatter(f.a, f.p, dir, f.r, 1);
    S.bladeLight.color.set(sp.juice2); S.bladeLight.position.set(f.p.x, f.p.y, f.p.z + 2.6); S.bladeLight.intensity = 9;
    S.shake(0.2 + f.r * 0.07); S.kickDir(-dir.x, -dir.y, 1.5 + clamp(b.speed * 0.02, 0, 1.2)); S.aberr(0.0016);
    if (navigator.vibrate) navigator.vibrate(12);

    if (this.state === 'intro') return;
    if (f.choice) { this.sound.slice(sp.sound, f.r, pan, 0); this.choose(f.choice, f.p); return; }
    if (this.state !== 'play') { this.sound.slice(sp.sound, f.r, pan, 0); return; }

    b.combo++; b.comboT = b.camera ? 0.42 : 0.3; b.comboX = f.p.x; b.comboY = f.p.y;
    this.sound.slice(sp.sound, f.r, pan, b.combo - 1);
    this.hitStop = Math.max(this.hitStop, 0.028 + Math.min(b.combo, 6) * 0.009);
    if (b.combo > 1) S.zoomPunch(0.12 * b.combo);
    this.fruitsCut++;
    const mul = this.goldT > 0 ? 2 : 1;
    let pts = sp.points;
    const sweet = Math.abs(off) < f.r * 0.13;
    if (sweet) { // cắt đúng giữa tâm
      pts += 10; this.perfect++;
      S.particles.add(P.Ring, f.p.x, f.p.y, 2, 0, 0, 0, f.r * 1.9, 0.35, 2, 1.3, 0.45);
      S.particles.burst(P.Leaf, f.p.x, f.p.y, 1.5, 14, 6, 0.09, 0.9, 0xffc24a, 1.2, 5);
    }
    this.addScore(pts * mul);
    const [sx, sy] = S.worldToScreen(f.p.x, f.p.y, f.p.z);
    this.ui.popup(sx, sy, `+${pts * mul}`, sweet ? 'sweet' : '', sweet ? t('sweet') : '');
    if (sp.id === 'star' || sp.id === 'chili' || sp.id === 'ice') this.power(sp.id, f.p);
  }

  private recut(p: Piece, b: Blade) {
    const S = this.stage, dir = _d.clone(), sp = p.a.spec, sc = p.mesh.scale.x;
    const { n, ln, d } = this.plane(p.p, p.mesh.quaternion, sc, b, p.r * 0.5, dir);
    if (!this.spawnPieces(p.a, p.soup, p.p, p.v, p.w, p.mesh.quaternion, sc, n, ln, d, dir, b.speed, p.gen + 1)) { p.gen = 9; return; }
    p.dead = true;
    S.particles.juice(p.p, dir, b.speed, p.r * 0.8, sp.juice, sp.juice2, sp.wet * 0.4);
    S.particles.slash(p.p, dir, p.r * 2, 1.2, 1, 0.7, 0.07);
    S.shake(0.08); S.kickDir(-dir.x, -dir.y, 0.6);
    if (Math.random() < 0.5) this.splatter(p.a, p.p, dir, p.r * 0.5, 0.3);
    if (this.state !== 'intro') this.sound.slice(sp.sound, 0.6, PAN(p.p.x, S.worldW), 0);
    if (this.state === 'play') this.addScore(2);
  }

  private hitDurian(f: Fruit, b: Blade) {
    const S = this.stage, sp = f.a.spec, dir = _d.clone();
    f.hitT = this.now; f.hp--;
    if (f.hover < 0) f.hover = 4.2; // trúng nhát đầu là bắt đầu lơ lửng, không rơi ngược xuống
    const n = 999 - f.hp;
    f.v.x += dir.x * 0.5; f.v.y = Math.max(f.v.y, 0) * 0.3 + 0.55 + dir.y * 0.4; f.w.set(rand(-3, 3), rand(-5, 5), rand(-3, 3));
    S.particles.juice(f.p, dir, b.speed, f.r * 0.8, sp.juice, sp.juice2, 0.8);
    S.particles.burst(P.Leaf, f.p.x, f.p.y, 1.5, 8, 9, 0.12, 0.8, 0x8a9434, 1, 9);
    S.particles.slash(f.p, dir, f.r * 2.4, 2, 1.5, 0.6, 0.13);
    if (n % 2) this.splatter(f.a, f.p, dir, 1.1, 0.5);
    S.shake(0.22 + Math.min(n, 20) * 0.012); S.kickDir(-dir.x, -dir.y, 2); S.zoomPunch(0.16); S.aberr(0.003);
    S.bladeLight.color.set(0xffe08a); S.bladeLight.position.set(f.p.x, f.p.y, 3); S.bladeLight.intensity = 11;
    this.hitStop = 0.035; this.addScore(sp.points * (this.goldT > 0 ? 2 : 1));
    this.sound.slice(n % 3 ? 'soft' : 'hard', 1.2, PAN(f.p.x, S.worldW), n);
    const [x, y] = S.worldToScreen(f.p.x, f.p.y + f.r + 0.4);
    this.ui.counter(x, y, n);
    if (n >= 4) this.takePhoto(n * 0.5 + 2, 0.02);
  }

  /** Sầu riêng vỡ thành nhiều múi. */
  private burstDurian(f: Fruit) {
    const S = this.stage, sp = f.a.spec; f.dead = true;
    let parts: Piece[] = []; const start = this.pieces.length;
    const fake = (o: { p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3 }, soup: Soup, q: THREE.Quaternion, gen: number) => {
      const a = rand(0, Math.PI), dir = new THREE.Vector2(Math.cos(a), Math.sin(a)), n = new THREE.Vector3(-dir.y, dir.x, 0);
      return this.spawnPieces(f.a, soup, o.p, o.v, o.w, q, f.scale, n, n.clone().applyQuaternion(_q.copy(q).invert()), 0, dir, 40, gen);
    };
    fake(f, f.a.soup, f.mesh.quaternion, 1);
    parts = this.pieces.slice(start);
    for (const p of parts) if (fake(p, p.soup, p.mesh.quaternion, 3)) p.dead = true;
    for (const p of this.pieces.slice(start)) { p.gen = 3; const k = rand(4, 8); _v.copy(p.p).sub(f.p); if (_v.lengthSq() < 0.01) _v.set(rand(-1, 1), rand(-1, 1), 0); p.v.copy(_v.normalize().multiplyScalar(k)); p.v.y += 3; }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI; S.particles.juice(f.p, new THREE.Vector2(Math.cos(a), Math.sin(a)), 50, f.r, sp.juice, sp.juice2, 1.5); }
    for (let i = 0; i < 6; i++) S.splat(f.p.x + rand(-3, 3), f.p.y + rand(-2.4, 2.4), rand(0.25, 0.6), rand(0, 6), 1.2, sp.juice);
    S.particles.burst(P.Leaf, f.p.x, f.p.y, 1.5, 90, 14, 0.13, 1.6, 0xffc24a, 1.3, 7);
    S.particles.add(P.Ring, f.p.x, f.p.y, 2, 0, 0, 0, 7, 0.6, 2, 1.3, 0.5);
    S.shock(f.p.x, f.p.y, 1); S.shake(0.9); S.flash(0xffe6a0, 0.5); S.zoomBlur(f.p.x, f.p.y, 0.16); S.aberr(0.006);
    this.sound.combo(8); this.sound.slice('hard', 2, 0, 0); this.sound.gong(0.8);
    this.ui.counter(0, 0, 0);
    this.hitStop = 0.12; this.takePhoto(99, 0.34);
  }

  private power(id: 'star' | 'chili' | 'ice', p: THREE.Vector3) {
    const S = this.stage; this.sound.power(id);
    S.shock(p.x, p.y, 0.8); S.shake(0.35);
    if (id === 'star') {
      this.goldT = 8; S.flash(0xffcf5a, 0.4); S.particles.burst(P.Leaf, p.x, p.y, 1.5, 130, 13, 0.13, 2.2, 0xffbe3a, 0.95, 5, 1);
      this.ui.banner(t('star'), t('star.about'), 'gold');
    } else if (id === 'chili') {
      this.dir.clear(); this.dir.frenzy = 5; S.flash(0xff4a1a, 0.4); S.particles.burst(P.Spark, p.x, p.y, 1.5, 110, 15, 0.09, 0.9, 0xff6a1a, 4, 3);
      this.ui.banner(t('chili'), t('chili.about'), 'hot');
    } else {
      this.freezeT = 5; S.flash(0xbfefff, 0.5); S.particles.burst(P.Spark, p.x, p.y, 1.5, 90, 10, 0.08, 1.2, 0x9fe8ff, 3, 1);
      this.ui.banner(t('ice'), t('ice.about'), 'cold');
    }
  }

  private explode(f: Fruit) {
    const S = this.stage; f.dead = true;
    const { x, y } = f.p;
    S.flash(0xfff2d8, 1); S.shake(1); S.shock(x, y, 1.6); S.zoomBlur(x, y, 0.3); S.aberr(0.009);
    S.blastLight.position.set(x, y, 3); S.blastLight.intensity = 300;
    const G = S.particles;
    G.burst(P.Spark, x, y, 1, 170, 24, 0.1, 0.9, 0xff8a2a, 5, 6, 1.4); G.burst(P.Spark, x, y, 1, 26, 5, 1.1, 0.42, 0xff7a20, 2.4, 0, 2);
    G.burst(P.Smoke, x, y, 0.6, 26, 5, 1.5, 1.5, 0x2a1a14, 1, -1, 2); G.burst(P.Leaf, x, y, 1.5, 60, 16, 0.12, 1.5, 0xd6281a, 1, 8, 1);
    G.add(P.Ring, x, y, 2, 0, 0, 0, 9, 0.55, 3, 1.6, 0.7);
    for (let i = 0; i < 3; i++) S.splat(x + rand(-1, 1), y + rand(-1, 1), rand(0.3, 0.55), rand(0, 6), 1.2, 0x070404);
    this.sound.bomb(); if (navigator.vibrate) navigator.vibrate([60, 40, 160]);
    this.hitStop = 0.16; this.slowMo(0.35, 0.7);
    for (const o of [...this.fruits, ...this.pieces]) { _v.copy(o.p).sub(f.p); const d = Math.max(0.6, _v.length()); o.v.addScaledVector(_v.normalize(), 22 / d); }
    for (const b of this.blades.values()) { b.combo = 0; b.end(); }
    if (this.state !== 'play') return;
    const [sx, sy] = S.worldToScreen(x, y);
    if (MODES[this.mode].lives) {
      // Quả bị nổ văng đi không tính là rơi
      for (const o of this.fruits) o.age = -99;
      this.dir.clear(); this.ui.popup(sx, sy, t('life.lost'), 'bad'); this.loseLife();
    } else { this.addScore(-Math.min(this.score, 50)); this.ui.popup(sx, sy, '−50', 'bad'); }
  }

  /* ================================================================ LUẬT CHƠI */
  private addScore(n: number) { this.score = Math.max(0, this.score + n); this.ui.score(this.score, this.best[this.mode]); }
  private loseLife() {
    this.lives--; this.ui.lives(this.lives); this.stage.mood.danger = 0.55;
    setTimeout(() => { this.stage.mood.danger = this.lives === 1 && this.state === 'play' ? 0.16 : 0; }, 500);
    if (this.lives <= 0) this.finish();
  }
  private slowMo(k: number, t: number) { this.slow = k; this.slowT = t; }

  private endCombo(b: Blade) {
    const n = b.combo; b.combo = 0;
    if (n < 3 || this.state !== 'play') return;
    const bonus = n * 10 * (this.goldT > 0 ? 2 : 1), S = this.stage;
    this.addScore(bonus); this.maxCombo = Math.max(this.maxCombo, n);
    const [x, y] = S.worldToScreen(b.comboX, b.comboY);
    this.ui.combo(x, y, n, bonus, praise(n));
    this.sound.combo(n);
    S.particles.burst(P.Leaf, b.comboX, b.comboY, 1.5, 22 + n * 9, 8 + n, 0.11, 1.4, 0xffc24a, 1.3, 5);
    S.particles.add(P.Ring, b.comboX, b.comboY, 2, 0, 0, 0, 2 + n * 0.5, 0.45, 2, 1.2, 0.4);
    S.shake(0.2 + n * 0.06); S.zoomPunch(0.2 + n * 0.07); S.aberr(Math.min(0.006, 0.001 * n));
    if (n >= 4) { this.slowMo(0.3, 0.3 + n * 0.03); S.shock(b.comboX, b.comboY, 0.7); S.zoomBlur(b.comboX, b.comboY, Math.min(0.075, 0.03 + n * 0.008)); this.sound.muffle(1400, 0.35, 0.15); }
  }

  private takePhoto(rank: number, delay: number) { if (rank > this.photoRank) this.shot = { t: delay, rank }; }

  /** Buông mọi lưỡi dao, để nhát chém dở không lỡ tay chọn mất một mục. */
  private dropBlades() { for (const b of this.blades.values()) { b.end(); b.combo = 0; b.trail.cut(); } }

  clearField() {
    for (const f of this.fruits) f.dead = true;
    this.sweep();
  }

  toMenu() {
    this.state = 'menu'; this.paused = false; this.clearField(); this.dropBlades(); this.resetMood();
    this.ui.screen('menu', { best: this.best });
    this.layoutChoices([['classic', 'watermelon'], ['rush', 'dragon'], ['zen', 'coconut']]);
    this.sound.intensity = 0.3;
  }
  private layoutChoices(list: [Choice, FruitId][]) {
    for (const f of this.fruits) if (f.choice) f.dead = true;
    for (const [c, id] of list) { const f = this.add(id, 0, 0, 0, 1.2); f.choice = c; f.w.set(0.25, 0.7, 0.12); }
    this.placeChoices(1);
  }
  /** Quả lựa chọn bám theo chỗ trống mà giao diện dành cho nó, nên màn hình nào cũng khớp. */
  private placeChoices(k: number) {
    for (const f of this.fruits) if (f.choice && !f.dead) {
      const s = this.ui.slot(f.choice); if (!s) continue;
      const [x, y] = this.stage.screenToWorld(s.x, s.y);
      const want = (s.r / innerHeight) * 10 / f.a.spec.radius;
      f.scale += (want - f.scale) * k; f.r = f.a.spec.radius * f.scale; f.mesh.scale.setScalar(f.scale * Math.min(1, 0.2 + f.age * 3));
      f.p.set(x, y + Math.sin(this.now * 1.6 + f.bob) * 0.1, 0);
    }
  }
  /** Chọn bằng bàn phím: xem như nhát chém ngang qua quả đó. */
  pick(c: string) {
    const f = this.fruits.find((q) => q.choice === c && !q.dead); if (!f) return;
    const b = this.blade('key'); b.begin(f.p.x - 2, f.p.y - 0.8); b.move(f.p.x, f.p.y, 0.03, this.now); b.vx = 50; b.vy = 20; b.speed = 54;
    _d.set(b.vx, b.vy).normalize(); this.cut(f, b); b.end();
  }
  private choose(c: Choice, p: THREE.Vector3) {
    this.stage.shock(p.x, p.y, 0.7); this.stage.zoomPunch(0.5); this.slowMo(0.4, 0.25);
    for (const f of this.fruits) if (f.choice && f.choice !== c && !f.dead) { f.choice = undefined; f.v.set(rand(-1, 1), 3, 0); f.age = -99; }
    this.state = 'finale'; this.finaleT = -1; this.ui.screen('none');
    setTimeout(() => { if (c === 'menu') this.toMenu(); else this.startRun(c === 'again' ? this.mode : c); }, 620);
  }

  startRun(m: Mode) {
    const M = MODES[m];
    this.mode = m; this.state = 'play'; this.paused = false; this.score = 0; this.lives = M.lives; this.time = M.time;
    this.fruitsCut = this.maxCombo = this.perfect = this.photoRank = 0; this.photo = null; this.shot = null; this.nextDurian = 500; this.lastTick = 0;
    this.goldT = this.freezeT = 0; this.resetMood(); this.dir = this.newDirector(m);
    for (const f of this.fruits) if (f.choice) f.dead = true;
    this.ui.screen('play', { mode: m }); this.ui.score(0, this.best[m]); this.ui.lives(this.lives); this.ui.time(M.time);
    this.ui.banner(t(`mode.${m}`), t(`start.${m}`), 'start');
    this.sound.intensity = 1; this.sound.start();
  }
  private resetMood() { Object.assign(this.stage.mood, { freeze: 0, frenzy: 0, gold: 0, danger: 0, gray: 0, dim: 1 }); }

  /** Hết giờ thì tung sầu riêng; hết mạng thì kết thúc luôn. */
  private finish() {
    this.dir.clear(); this.dir.frenzy = 0; this.freezeT = this.goldT = 0; this.resetMood();
    this.state = 'finale';
    if (MODES[this.mode].time) { this.finaleT = 0.9; this.ui.banner(t('timeup'), t('timeup.about'), 'start'); this.sound.gong(0.9); }
    else { this.finaleT = 0; this.stage.mood.gray = 0.8; this.slowMo(0.25, 1.1); this.sound.intensity = 0; this.overT = 1.7; this.sound.gong(1); }
  }
  private over() {
    this.state = 'over'; this.clearField(); this.dropBlades(); this.stage.mood.gray = 0; this.stage.mood.dim = 0.55;
    const record = this.score > this.best[this.mode];
    if (record) { this.best[this.mode] = this.score; try { localStorage.setItem('chem.best', JSON.stringify(this.best)); } catch { /* bỏ qua */ } }
    this.ui.screen('over', { stats: { mode: this.mode, score: this.score, best: this.best[this.mode], record, fruits: this.fruitsCut, maxCombo: this.maxCombo, perfect: this.perfect, photo: this.photo } });
    this.layoutChoices([['again', 'orange'], ['menu', 'mangosteen']]);
    this.sound.intensity = 0.2; if (record) this.sound.combo(6);
  }

  setPaused(p: boolean) {
    if (this.paused === p) return;
    this.paused = p; this.ui.pause(p);
    for (const b of this.blades.values()) b.end();
    if (p) this.sound.setFuse(0);
  }

  /* ================================================================ VÒNG LẶP */
  update(real: number, now: number) {
    this.now = now;
    const S = this.stage;
    this.updateHands(real);
    if (this.paused) { this.trails(now); S.update(real, 0, now); return; }

    this.hitStop -= real; this.slowT -= real;
    const base = this.slowT > 0 ? this.slow : this.freezeT > 0 ? 0.42 : 1;
    this.scale = damp(this.scale, base, 14, real);
    const dt = this.hitStop > 0 ? real * 0.04 : real * this.scale;

    this.updateBot(real);
    for (const b of this.blades.values()) {
      this.collide(b, real);
      if (b.shouldWhoosh(real) && this.state !== 'intro') this.sound.whoosh(b.speed, PAN(b.x, S.worldW));
      if (b.combo && (b.comboT -= real) <= 0) this.endCombo(b);
      if (!b.id.startsWith('hand') && b.active) b.speed *= Math.exp(-8 * real); // chuột đứng yên thì hết lực
    }
    this.rules(real, dt);
    this.physics(dt, real);
    this.trails(now);

    const heat = [...this.blades.values()].reduce((m, b) => Math.max(m, b.combo), 0);
    if (this.state === 'play') this.sound.intensity = damp(this.sound.intensity, this.dir.frenzy > 0 ? 3 : this.freezeT > 0 ? 0.4 : 1 + this.dir.level * 1.2 + heat * 0.15, 1.5, real);
    S.backdrop.u.uBeat.value = damp(S.backdrop.u.uBeat.value, 0, 6, real);
    S.update(real, dt, now);
  }
  private trails(now: number) { for (const b of this.blades.values()) b.trail.update(now); }

  private rules(real: number, dt: number) {
    const M = this.stage.mood, live = this.fruits.filter((f) => !f.dead && f.a.spec.id !== 'bomb').length;
    if (this.state === 'intro') { this.dir.update(dt, live); return; }
    if (this.state === 'play') {
      this.goldT -= real; this.freezeT -= real;
      M.gold = this.goldT > 0 ? 1 : 0; M.freeze = this.freezeT > 0 ? 1 : 0; M.frenzy = this.dir.frenzy > 0 ? 1 : 0;
      this.ui.powers(Math.max(0, this.goldT / 8), Math.max(0, this.freezeT / 5), Math.max(0, this.dir.frenzy / 5));
      // Camera không thấy tay thì ngừng tung quả và ngừng đồng hồ
      const waiting = !!this.tracker && this.noHand > 1.1 && !this.botPlays;
      const boss = this.fruits.some((f) => f.hp > 1);
      if (!waiting && !boss) this.dir.update(dt, live);
      if (MODES[this.mode].time && !waiting) {
        this.time -= real * (this.freezeT > 0 ? 0.35 : 1); this.ui.time(Math.max(0, this.time));
        const s = Math.ceil(this.time);
        if (s <= 5 && s > 0 && s !== this.lastTick) { this.lastTick = s; this.sound.tick(s === 1); this.stage.zoomPunch(0.15); }
        if (this.time <= 0) { this.finish(); return; }
      }
      if (this.mode === 'classic' && this.score >= this.nextDurian && !boss) { this.nextDurian = this.score + 900; this.dir.clear(); this.durian(); this.ui.banner(t('durian'), t('durian.about'), 'gold'); }
    } else if (this.state === 'finale' && this.finaleT > 0) {
      this.finaleT -= real; if (this.finaleT <= 0) { this.finaleT = 0; this.overT = 12; this.durian(); }
    } else if (this.state === 'finale' && this.overT > 0 && this.finaleT === 0) {
      this.overT -= real; if (this.overT <= 0) this.over();
    }
    if (this.state === 'menu' || this.state === 'over') this.placeChoices(0.3);
  }

  private spin(m: THREE.Object3D, w: THREE.Vector3, dt: number) {
    const a = w.length() * dt; if (a < 1e-6) return;
    m.quaternion.premultiply(_q.setFromAxisAngle(_v.copy(w).normalize(), a));
  }

  private physics(dt: number, real: number) {
    const S = this.stage, W = S.worldW; let fuse = 0;
    bombPulse.value = 0.7 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(this.now * 11), 2); magicPulse.value = 1 + 0.4 * Math.sin(this.now * 6);
    for (const f of this.fruits) {
      if (f.dead) continue;
      f.age += dt;
      const id = f.a.spec.id;
      if (!f.choice) {
        if (f.hp > 1) { // sầu riêng lơ lửng giữa màn hình rồi nổ
          if (f.hover < 0 && f.p.y > -0.2) f.hover = 4.2;
          if (f.hover < 0) f.v.y -= GRAV * dt;
          else {
            f.v.multiplyScalar(Math.exp(-2.4 * dt)); f.v.x -= f.p.x * 2.5 * dt; f.v.y += (0.2 - f.p.y) * 6 * dt;
            f.hover -= real;
            if (f.hover <= 0) { this.burstDurian(f); if (this.state === 'finale') this.overT = 2.1; continue; }
          }
        } else f.v.y -= GRAV * dt;
        f.p.addScaledVector(f.v, dt);
        // Va nhẹ vào mép trái phải để quả không bay khỏi vùng chơi
        const lim = S.playW / 2 - f.r * (S.margin.x > 0 ? 1 : 0.6); if (Math.abs(f.p.x) > lim && f.p.x * f.v.x > 0 && f.p.y > -4) f.v.x *= -0.6;
      }
      this.spin(f.mesh, f.w, dt);
      f.mesh.position.copy(f.p);
      const sq = f.hp > 1 ? 1 + 0.16 * Math.exp(-(this.now - f.hitT) * 14) : 1; if (f.hp > 1) f.mesh.scale.setScalar(f.scale * sq);
      if (id === 'bomb') {
        fuse = Math.max(fuse, 1 - Math.abs(f.p.x) / W);
        const tip = _n.set(0.36, 1.57, 0).multiplyScalar(f.a.spec.radius * f.scale).applyQuaternion(f.mesh.quaternion).add(f.p);
        S.particles.glow(tip.x, tip.y, tip.z + 0.2, rand(0.3, 0.5), 4, 1.6, 0.4);
        if (Math.random() < real * 90) S.particles.add(P.Spark, tip.x, tip.y, tip.z + 0.2, rand(-3.5, 3.5) + f.v.x * 0.2, rand(-2, 4) + f.v.y * 0.2, 1, rand(0.035, 0.07), rand(0.15, 0.4), 5, 2.4, 0.6, 9);
      } else if (id === 'star' || id === 'chili' || id === 'ice') {
        const c = id === 'star' ? [1, 0.62, 0.12] : id === 'chili' ? [1, 0.2, 0.05] : [0.25, 0.7, 1];
        S.particles.glow(f.p.x, f.p.y, f.p.z - 1.2, f.r * 2.3, c[0]! * 0.55, c[1]! * 0.55, c[2]! * 0.55);
        if (Math.random() < dt * 55) S.particles.add(id === 'star' ? P.Leaf : P.Spark, f.p.x + rand(-0.7, 0.7) * f.r, f.p.y + rand(-0.7, 0.7) * f.r, 0.6, rand(-0.6, 0.6), rand(-0.8, 0.5), 0, 0.07, rand(0.5, 1), c[0]! * 2, c[1]! * 2, c[2]! * 2, 1);
      }
      if (!f.choice && f.v.y < 0 && f.p.y < -5.4 - f.r) {
        f.dead = true;
        if (id !== 'bomb' && f.hp === 1 && f.age > 0 && this.state === 'play' && MODES[this.mode].lives) {
          const [x] = S.worldToScreen(f.p.x, 0);
          this.ui.popup(clamp(x, 60, innerWidth - 60), innerHeight - 70, t('dropped'), 'bad'); this.sound.miss(); S.shake(0.3); this.loseLife();
        }
      }
    }
    for (const p of this.pieces) {
      p.age += dt; p.v.y -= GRAV * 1.25 * dt; p.p.addScaledVector(p.v, dt); this.spin(p.mesh, p.w, dt); p.mesh.position.copy(p.p);
      if (p.age < 0.75 && Math.random() < dt * 26 * p.a.spec.wet * S.particles.density) { // nước nhỏ từ mặt cắt
        const c = new THREE.Color(p.a.spec.juice);
        S.particles.add(P.Drop, p.p.x + rand(-0.3, 0.3) * p.r, p.p.y + rand(-0.3, 0.3) * p.r, p.p.z + 0.2, p.v.x * 0.4, p.v.y * 0.4, 0, rand(0.03, 0.07), 0.8, c.r, c.g, c.b, 11, 0.4);
      }
      if (p.p.y < -7.5) p.dead = true;
    }
    this.sound.setFuse(this.paused ? 0 : clamp(fuse));
    const sh = S.backdrop.u.uShadow.value; let k = 0;
    for (const o of [...this.fruits, ...this.pieces]) { if (k >= MAX_SHADOW) break; if (!o.dead) sh[k++]!.set(o.p.x, o.p.y, o.r); }
    while (k < MAX_SHADOW) sh[k++]!.z = 0;
    this.sweep();
  }

  private sweep() {
    for (const f of this.fruits) if (f.dead) this.stage.scene.remove(f.mesh);
    for (const p of this.pieces) if (p.dead) { this.stage.scene.remove(p.mesh); p.mesh.geometry.dispose(); }
    this.fruits = this.fruits.filter((f) => !f.dead); this.pieces = this.pieces.filter((p) => !p.dead);
  }

  /** Gọi ngay sau khi vẽ xong khung hình: chụp lại khoảnh khắc đẹp nhất ván. */
  afterRender(real: number, canvas: HTMLCanvasElement) {
    if (this.state === 'play') for (const b of this.blades.values()) if (b.combo >= 2) this.takePhoto(b.combo, 0.09);
    if (!this.shot || (this.shot.t -= real) > 0) return;
    const c = document.createElement('canvas'), s = Math.min(1, 1280 / canvas.width);
    c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s);
    c.getContext('2d')!.drawImage(canvas, 0, 0, c.width, c.height);
    this.photo = c; this.photoRank = this.shot.rank; this.shot = null;
  }
  beat(s: number) { if (s % 4 === 0) this.stage.backdrop.u.uBeat.value = 1; }
}
