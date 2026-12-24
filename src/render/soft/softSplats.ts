import * as THREE from 'three';
import { TAU, rand } from '../../core/math';

interface Drip { x: number; y: number; r: number; v: number; left: number; c: string }
const css = (c: THREE.Color, k: number, a = 1) => { const f = (v: number) => Math.min(255, Math.sqrt(v * k) * 255) | 0; return `rgba(${f(c.r)},${f(c.g)},${f(c.b)},${a})`; };

/** Vệt nước quả vẽ bằng canvas 2D: vũng nước, giọt văng, vài dòng chảy xuống, khô dần. */
export class SoftSplats {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private drips: Drip[] = [];
  private fadeT = 0;
  private idle = 99;
  get empty() { return this.idle > 14; }

  resize(aspect: number) { this.canvas.height = 360; this.canvas.width = Math.round(360 * Math.min(aspect, 2.4)); this.drips = []; this.idle = 99; }

  stamp(u: number, v: number, size: number, dir: number, stretch: number, color: number) {
    const g = this.g, H = this.canvas.height, x = u * this.canvas.width, y = (1 - v) * H, R = (size * H) / 2, c = new THREE.Color(color), a0 = -dir;
    this.idle = 0;
    const N = 11 + ((Math.random() * 5) | 0), pts: [number, number][] = [];
    for (let i = 0; i < N * 2; i++) { // xen kẽ gai và lõm
      const a = (i / (N * 2)) * TAU, r = R * (i % 2 ? rand(0.3, 0.4) : rand(0.42, 0.55) + (Math.random() < 0.35 ? rand(0.1, 0.42) : 0));
      pts.push([Math.cos(a) * r * stretch, Math.sin(a) * r]);
    }
    const blob = (k: number, dx: number, dy: number, fill: string) => {
      g.fillStyle = fill; g.beginPath();
      for (let i = 0; i <= pts.length; i++) {
        const p = pts[i % pts.length]!, q = pts[(i + 1) % pts.length]!, mx = ((p[0] + q[0]) / 2) * k + dx, my = ((p[1] + q[1]) / 2) * k + dy;
        if (i) g.quadraticCurveTo(p[0] * k + dx, p[1] * k + dy, mx, my); else g.moveTo(mx, my);
      }
      g.fill();
    };
    g.save(); g.translate(x, y); g.rotate(a0);
    const lx = -Math.sin(a0) * -1, ly = -Math.cos(a0); // hướng "lên" của màn hình trong hệ đã xoay
    blob(1, 0, 0, css(c, 0.42)); blob(0.93, lx * R * 0.02, ly * R * 0.02, css(c, 0.72)); blob(0.72, lx * R * 0.05, ly * R * 0.05, css(c, 0.95, 0.55));
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU), d = R * rand(0.6, 1), r = R * (0.02 + 0.07 * Math.random() ** 2), px = Math.cos(a) * d, py = Math.sin(a) * d;
      g.fillStyle = css(c, 0.66); g.beginPath(); g.ellipse(px, py, r * 1.7, r, a, 0, TAU); g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = Math.max(1, R * 0.03); g.lineCap = 'round';
    g.beginPath(); g.arc(x, y, R * 0.3, -2.5, -1.7); g.stroke();
    if (R > 22) for (let i = 0; i < 3 && this.drips.length < 26; i++) this.drips.push({ x: x + rand(-0.3, 0.3) * R, y: y + R * 0.2, r: rand(0.018, 0.045) * R, v: rand(18, 60), left: rand(0.3, 1.1) * R, c: css(c, 0.7) });
  }

  update(dt: number) {
    this.idle += dt; if (this.empty) return;
    const g = this.g;
    for (const d of this.drips) {
      const s = Math.min(d.left, d.v * dt); d.y += s; d.left -= s; d.v *= Math.exp(-0.9 * dt);
      g.fillStyle = d.c; g.fillRect(d.x - d.r * 0.7, d.y - s - 1, d.r * 1.4, s + 1); g.beginPath(); g.arc(d.x, d.y, d.r, 0, TAU); g.fill();
    }
    this.drips = this.drips.filter((d) => d.left > 0.5 && d.v > 3);
    this.fadeT += dt;
    if (this.fadeT > 0.35) { this.fadeT = 0; g.globalCompositeOperation = 'destination-out'; g.fillStyle = `rgba(0,0,0,${this.idle > 5 ? 0.16 : 0.055})`; g.fillRect(0, 0, this.canvas.width, this.canvas.height); g.globalCompositeOperation = 'source-over'; }
    if (this.empty) g.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
