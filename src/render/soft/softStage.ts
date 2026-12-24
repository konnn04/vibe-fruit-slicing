import * as THREE from 'three';
import { damp } from '../../core/math';
import { setLightMaterials } from '../../fruit/catalog';
import { Trail } from '../trail';
import { CAM_Z, StageBase, WORLD_H } from '../stageBase';
import { Raster } from './raster';
import { LacquerFilter, paintBay } from './softBackdrop';
import { SoftSplats } from './softSplats';

/** Cách vẽ khi trình duyệt không có WebGL: mọi thứ do CPU làm, xuất ra canvas 2D. */
export class SoftStage extends StageBase {
  private g: CanvasRenderingContext2D;
  private raster = new Raster();
  private splats = new SoftSplats();
  private lacquer = new LacquerFilter();
  private bay: HTMLCanvasElement | null = null;
  private bayFor = 0;
  private lacquerAt = -1;
  private corner = document.createElement('canvas');
  private shade = document.createElement('canvas');
  private cornerFor = '';
  private lines = 480;

  constructor(private canvas: HTMLCanvasElement) {
    super();
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.light = true; this.autoLight = false; this.particles.density = 0.4;
    setLightMaterials(true);
    this.shade.width = this.shade.height = 64;
    const s = this.shade.getContext('2d')!, r = s.createRadialGradient(32, 32, 8, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = r; s.fillRect(0, 0, 64, 64);
    this.resize();
  }

  setLight(_v: boolean) { this.resize(); }

  resize() {
    this.measure();
    this.dpr = Math.min(devicePixelRatio || 1, this.lines / innerHeight) * this.resScale;
    const w = Math.max(2, Math.round(innerWidth * this.dpr)), h = Math.max(2, Math.round(innerHeight * this.dpr));
    this.canvas.width = w; this.canvas.height = h;
    this.raster.resize(w, h); this.splats.resize(this.aspect); this.cornerFor = '';
  }

  splat(x: number, y: number, size: number, dir: number, stretch: number, color: number) {
    this.splats.stamp(x / this.worldW + 0.5, y / WORLD_H + 0.5, size, dir, stretch, color);
  }
  override update(dt: number, gdt: number, now: number) { super.update(dt, gdt, now); this.splats.update(dt); }

  render() {
    const g = this.g, W = this.canvas.width, H = this.canvas.height, k = H / WORLD_H, B = this.backdrop.u, F = this.fin.uniforms, sh = B.uShake.value;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // Nền: phóng dư 2,5% để rung không lộ mép
    const o = 1 / 0.975, c = Math.cos(sh.z), s = Math.sin(sh.z);
    g.setTransform(c * o, s * o, -s * o, c * o, W / 2 - sh.x * H * o, H / 2 + sh.y * H * o);
    this.drawBackdrop(W, H);
    if (!this.splats.empty) g.drawImage(this.splats.canvas, -W / 2, -H / 2, W, H);
    for (const v of B.uShadow.value) if (v.z > 0) { const r = v.z * k * 1.35; g.drawImage(this.shade, (v.x + 0.45) * k - r, (-v.y + 0.65) * k - r, r * 2, r * 2); }

    // Trái cây: vẽ vào đệm riêng rồi dán lên, rung và zoom áp bằng phép biến đổi khi dán
    this.raster.begin();
    const trails: Trail[] = [];
    for (const m of this.scene.children) {
      const mesh = m as THREE.Mesh;
      if (Array.isArray(mesh.material)) this.raster.mesh(mesh, k); else if (mesh.userData.trail) trails.push(mesh.userData.trail as Trail);
    }
    this.raster.end();
    const cam = this.camera, z = cam.zoom, cr = Math.cos(cam.rotation.z), sr = Math.sin(cam.rotation.z);
    g.setTransform(cr * z, sr * z, -sr * z, cr * z, W / 2 - cam.position.x * k * z, H / 2 + cam.position.y * k * z);
    g.drawImage(this.raster.canvas, -W / 2, -H / 2);
    this.particles.draw2d(g, 0, 0, k, CAM_Z);
    for (const t of trails) t.draw2d(g, 0, 0, k);

    g.setTransform(1, 0, 0, 1, 0, 0);
    const [r, gg, b, a] = this.moodTint();
    if (a > 0.02) {
      const key = `${r},${gg},${b}`;
      if (key !== this.cornerFor) {
        this.cornerFor = key; const q = this.corner; q.width = 96; q.height = 54;
        const x = q.getContext('2d')!, gr = x.createRadialGradient(48, 27, 20, 48, 27, 56), col = `${(r * 255) | 0},${(gg * 255) | 0},${(b * 255) | 0}`;
        gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(1, `rgba(${col},1)`); x.fillStyle = gr; x.fillRect(0, 0, 96, 54);
      }
      g.globalAlpha = a; g.drawImage(this.corner, 0, 0, W, H); g.globalAlpha = 1;
    }
    const f = F.uFlash!.value as THREE.Vector4;
    if (f.w > 0.02) { g.fillStyle = `rgba(${(f.x * 255) | 0},${(f.y * 255) | 0},${(f.z * 255) | 0},${f.w})`; g.fillRect(0, 0, W, H); }
  }

  private drawBackdrop(W: number, H: number) {
    const g = this.g, B = this.backdrop.u, v = this.video, live = v && v.readyState >= 2 && v.videoWidth;
    if (live) {
      const c = B.uCover.value, sw = c.x * v.videoWidth, sh = c.y * v.videoHeight, sx = (v.videoWidth - sw) / 2, sy = (v.videoHeight - sh) / 2, now = B.uTime.value;
      if (B.uNatural.value > 0.5) { g.save(); g.scale(-1, 1); g.drawImage(v, sx, sy, sw, sh, -W / 2, -H / 2, W, H); g.restore(); }
      else {
        if (now - this.lacquerAt > 1 / 16) { this.lacquerAt = now; this.lacquer.run(v, sx, sy, sw, sh, this.aspect); }
        g.drawImage(this.lacquer.canvas, -W / 2, -H / 2, W, H);
      }
    } else {
      if (!this.bay || Math.abs(this.bayFor - this.aspect) > 0.12) { this.bay = paintBay(this.aspect); this.bayFor = this.aspect; }
      g.drawImage(this.bay, -W / 2, -H / 2, W, H);
    }
    const veil = (c: string) => { g.fillStyle = c; g.fillRect(-W, -H, W * 2, H * 2); };
    if (B.uFreeze.value > 0.02) veil(`rgba(20,70,120,${0.55 * B.uFreeze.value})`);
    if (B.uFrenzy.value > 0.02) veil(`rgba(150,20,0,${0.22 * B.uFrenzy.value})`);
    const dark = 1 - Math.sqrt(Math.max(0, B.uDim.value * (1 - B.uDark.value)));
    if (dark > 0.02) veil(`rgba(0,0,0,${dark})`);
  }

  adapt(dt: number) {
    if (document.hidden || dt > 1) return;
    this.ft = damp(this.ft, dt * 1000, 1.5, dt); this.fps = 1000 / this.ft;
    this.slowFor = this.ft > 27 ? this.slowFor + dt : 0;
    if (this.slowFor < 2 || this.lines <= 240) return;
    this.slowFor = 0; this.ft = 16; this.lines = Math.max(240, this.lines * 0.8); this.particles.density = Math.max(0.2, this.particles.density * 0.85);
    this.resize();
  }
}
