import * as THREE from 'three';
import { damp } from '../core/math';
import { Backdrop } from './backdrop';
import { FinalShader } from './finalPass';
import { Particles } from './particles';

/** Chiều cao thế giới tại mặt phẳng z = 0. */
export const WORLD_H = 10;
export const FOV = 30;
export const CAM_Z = WORLD_H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** Phóng nhẹ khung webcam để tay với ra ngoài mép màn hình vẫn còn được nhận diện. */
const VIDEO_ZOOM = 1.12;

/**
 * Phần nhìn mà luật chơi cần biết: toạ độ, rung lắc, sắc thái. Không đụng tới cách vẽ.
 * Có hai cách vẽ: `Stage` (WebGL) và `SoftStage` (canvas 2D, khi trình duyệt không có WebGL).
 */
export abstract class StageBase {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1.6, 1, 60);
  readonly particles = new Particles();
  readonly backdrop = new Backdrop();
  readonly bladeLight = new THREE.PointLight(0xffd9a0, 0, 9, 1.6);
  readonly blastLight = new THREE.PointLight(0xff7a30, 0, 30, 1.2);
  aspect = 1.6;
  worldW = 16;
  reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  dpr = 1;
  /** Đang dùng đường vẽ nhẹ (không hậu kỳ, vật liệu rẻ, độ phân giải thấp). */
  light = false;
  /** Cho phép tự chuyển sang bản nhẹ khi máy đuối. */
  autoLight = true;
  /** Người chơi chỉnh: độ nét 0.5..1, độ rung 0..1. */
  resScale = 1;
  shakeScale = 1;
  /** Lề vùng chơi, tính theo phần của màn hình (0..0.35): trái cây chỉ bay trong phần còn lại. */
  margin = { x: 0, y: 0 };
  get playW() { return this.worldW * (1 - 2 * this.margin.x); }
  onLight: (() => void) | null = null;
  fps = 60;
  /** Đích của các trạng thái không khí, game chỉ việc đặt giá trị. */
  mood = { freeze: 0, frenzy: 0, gold: 0, danger: 0, gray: 0, dim: 1 };

  protected fin: { uniforms: Record<string, THREE.IUniform> } = { uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms) };
  protected video: HTMLVideoElement | null = null;
  protected ft = 16;
  protected slowFor = 0;
  private trauma = 0;
  private kick = new THREE.Vector2();
  private kickV = new THREE.Vector2();
  private punch = 0;
  private shockI = 0;

  constructor() {
    this.camera.position.z = CAM_Z;
    addEventListener('resize', () => this.resize());
  }

  abstract setLight(v: boolean): void;
  abstract resize(): void;
  abstract render(): void;
  abstract adapt(dt: number): void;
  abstract splat(x: number, y: number, size: number, dir: number, stretch: number, color: number): void;

  setVideo(v: HTMLVideoElement | null) { this.video = v; this.cover(); }

  protected measure() {
    this.aspect = innerWidth / innerHeight; this.worldW = WORLD_H * this.aspect;
    this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix();
    this.backdrop.u.uAspect.value = this.aspect;
    this.fin.uniforms.uAspect!.value = this.aspect;
    this.cover();
  }

  protected cover() {
    const v = this.video;
    if (!v?.videoWidth) return;
    const V = v.videoWidth / v.videoHeight, A = this.aspect;
    this.backdrop.u.uCover.value.set(A > V ? 1 : A / V, A > V ? V / A : 1).divideScalar(VIDEO_ZOOM);
    const k = v.videoHeight / 360;
    this.backdrop.u.uVTexel.value.set(k / v.videoWidth, k / v.videoHeight);
  }

  /** Toạ độ MediaPipe (0..1, gốc trên-trái, chưa lật gương) → toạ độ thế giới. */
  landmarkToWorld(x: number, y: number): [number, number] {
    const c = this.backdrop.u.uCover.value;
    return [((0.5 - x) / c.x) * this.worldW, ((0.5 - y) / c.y) * WORLD_H];
  }
  screenToWorld(px: number, py: number): [number, number] {
    return [(px / innerWidth - 0.5) * this.worldW, (0.5 - py / innerHeight) * WORLD_H];
  }
  worldToScreen(x: number, y: number, z = 0): [number, number] {
    const k = CAM_Z / (CAM_Z - z);
    return [((x * k) / this.worldW + 0.5) * innerWidth, (0.5 - (y * k) / WORLD_H) * innerHeight];
  }

  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount * Math.sqrt(this.shakeScale) * (this.reducedMotion ? 0.25 : 1)); }
  /** Giật máy quay theo hướng nhát chém. */
  kickDir(x: number, y: number, k: number) { if (!this.reducedMotion) { k *= this.shakeScale; this.kickV.x += x * k; this.kickV.y += y * k; } }
  zoomPunch(k: number) { if (!this.reducedMotion) this.punch = Math.min(1, this.punch + k * this.shakeScale); }
  flash(c: number, a: number) {
    const k = new THREE.Color(c);
    (this.fin.uniforms.uFlash!.value as THREE.Vector4).set(k.r, k.g, k.b, this.reducedMotion ? a * 0.3 : a);
  }
  aberr(k: number) { const u = this.fin.uniforms.uAberr!; u.value = Math.max(u.value, k); }
  zoomBlur(x: number, y: number, k: number) {
    if (this.reducedMotion) return;
    (this.fin.uniforms.uZoom!.value as THREE.Vector3).set(x / this.worldW + 0.5, y / WORLD_H + 0.5, k);
  }
  shock(x: number, y: number, k: number) {
    const s = (this.fin.uniforms.uShock!.value as THREE.Vector4[])[this.shockI++ % 4]!;
    s.set(x / this.worldW + 0.5, y / WORLD_H + 0.5, 0, k);
  }
  /** dt: thời gian thật; gdt: thời gian game (đã slow-motion). */
  update(dt: number, gdt: number, now: number) {
    const F = this.fin.uniforms, B = this.backdrop.u, M = this.mood;
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const t = this.trauma * this.trauma, q = now * 34;
    const nz = (s: number) => Math.sin(q * 1.0 + s) * 0.5 + Math.sin(q * 1.73 + s * 2.3) * 0.3 + Math.sin(q * 2.91 + s * 5.1) * 0.2;
    // lò xo giật máy
    this.kickV.addScaledVector(this.kick, -520 * dt).multiplyScalar(Math.exp(-17 * dt));
    this.kick.addScaledVector(this.kickV, dt);
    this.kick.clampLength(0, 0.45);
    this.punch = damp(this.punch, 0, 7, dt);
    const sx = nz(1) * t * 0.62 + this.kick.x, sy = nz(4) * t * 0.62 + this.kick.y, sr = nz(9) * t * 0.05;
    this.camera.position.set(-sx, -sy, CAM_Z);
    this.camera.rotation.z = sr;
    this.camera.zoom = 1 + this.punch * 0.07; this.camera.updateProjectionMatrix();
    B.uShake.value.set(-sx * 0.055, -sy * 0.055, sr * 0.6);

    for (const s of F.uShock!.value as THREE.Vector4[]) if (s.z < 1) s.z = Math.min(1, s.z + dt * 1.5);
    F.uAberr!.value = damp(F.uAberr!.value, 0, 6, dt);
    (F.uZoom!.value as THREE.Vector3).z = damp((F.uZoom!.value as THREE.Vector3).z, 0, 5, dt);
    (F.uFlash!.value as THREE.Vector4).w = damp((F.uFlash!.value as THREE.Vector4).w, 0, 10, dt);
    F.uTime!.value = B.uTime.value = now;
    B.uFreeze.value = F.uFreeze!.value = damp(B.uFreeze.value, M.freeze, 5, dt);
    if (F.uFreeze!.value < 0.003) F.uFreeze!.value = 0;
    B.uFrenzy.value = F.uFrenzy!.value = damp(B.uFrenzy.value, M.frenzy, 5, dt);
    B.uGold.value = F.uGold!.value = damp(B.uGold.value, M.gold, 5, dt);
    F.uDanger!.value = damp(F.uDanger!.value, M.danger, 6, dt);
    F.uGray!.value = damp(F.uGray!.value, M.gray, 3, dt);
    B.uDim.value = damp(B.uDim.value, M.dim, 3, dt);
    B.uVideo.value = damp(B.uVideo.value, this.video && this.video.readyState >= 2 ? 1 : 0, 2.5, dt);
    this.bladeLight.intensity = damp(this.bladeLight.intensity, 0, 12, dt);
    this.blastLight.intensity = damp(this.blastLight.intensity, 0, 5, dt);
    this.particles.update(gdt);
  }

  /** Chớp sáng và sắc thái mạnh nhất lúc này: [r, g, b, độ đậm] để phủ lên bốn góc. */
  protected moodTint(): [number, number, number, number] {
    const F = this.fin.uniforms;
    const list: [number, number, number, number][] = [
      [0.85, 0.08, 0.04, F.uDanger!.value * 1.6], [0.62, 0.88, 1, F.uFreeze!.value * 0.75],
      [1, 0.3, 0.08, F.uFrenzy!.value * 0.6], [0.95, 0.68, 0.2, F.uGold!.value * 0.5],
    ];
    const top = list.reduce((a, b) => (b[3] > a[3] ? b : a));
    top[3] = Math.min(0.9, top[3]);
    return top;
  }
}
