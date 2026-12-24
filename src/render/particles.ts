import * as THREE from 'three';
import { clamp, rand } from '../core/math';

/** 0 giọt nước, 1 tia lửa/đốm sáng, 2 sương, 3 hạt, 4 vàng lá, 5 vệt chém, 6 vòng sóng, 7 khói */
export const enum P { Drop, Spark, Mist, Seed, Leaf, Slash, Ring, Smoke }

const MAX = 5000;
const tmp = new THREE.Color();

const toByte = (v: number) => (v >= 1 ? 255 : (Math.sqrt(v) * 255) | 0);
const sprites = new Map<number, HTMLCanvasElement>();
/** Quầng sáng tròn mềm, tạo một lần cho mỗi màu (làm tròn về 16 mức). */
function glowSprite(r: number, g: number, b: number): HTMLCanvasElement {
  const R = toByte(r) & 240, G = toByte(g) & 240, B = toByte(b) & 240, key = (R << 16) | (G << 8) | B;
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 48;
    const x = c.getContext('2d')!, gr = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    for (const [o, a] of [[0, 1], [0.25, 0.62], [0.55, 0.2], [1, 0]] as const) gr.addColorStop(o, `rgba(${R},${G},${B},${a})`);
    x.fillStyle = gr; x.fillRect(0, 0, 48, 48);
    if (sprites.size > 300) sprites.clear();
    sprites.set(key, c);
  }
  return c;
}

/** Toàn bộ hạt nằm trong một draw call duy nhất (instancing). */
export class Particles {
  readonly mesh: THREE.Mesh;
  /** Hệ số số lượng hạt, giảm khi máy yếu. */
  density = 1;
  readonly uLight = { value: 0 };
  private n = 0;
  private px = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private max = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private type = new Uint8Array(MAX);
  private grav = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private col = new Float32Array(MAX * 3);
  private seed = new Float32Array(MAX);
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private c: THREE.InstancedBufferAttribute;
  private geo: THREE.InstancedBufferGeometry;
  private glows: number[] = [];

  constructor() {
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (name: string) => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, at);
      return at;
    };
    this.a = mk('aPos'); this.b = mk('aVel'); this.c = mk('aCol');
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uLight: this.uLight },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aPos; attribute vec4 aVel; attribute vec4 aCol;
        varying vec2 vP; varying vec4 vC; varying float vT; varying float vS; varying float vR;
        void main() {
          vP = position.xy; vR = clamp(0.13 / max(aPos.w, 0.01), 0.012, 0.13); vC = aCol;
          vT = floor(aVel.w); vS = fract(aVel.w);
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          vec2 v = (viewMatrix * vec4(aVel.xyz, 0.0)).xy;
          float sp = length(v);
          vec2 d = sp > 1e-3 ? v / sp : vec2(1.0, 0.0);
          vec2 q = position.xy;
          float s = aPos.w;
          vec2 off;
          if (vT < 0.5) off = (d * q.x * (1.0 + min(sp * 0.075, 2.6)) + vec2(-d.y, d.x) * q.y / (1.0 + min(sp * 0.02, 0.6))) * s;
          else if (vT < 1.5) off = (d * q.x * (1.0 + min(sp * 0.28, 9.0)) + vec2(-d.y, d.x) * q.y) * s;
          else if (vT > 4.5 && vT < 5.5) off = (d * q.x * sp + vec2(-d.y, d.x) * q.y * s);
          else {
            float a = vS * 6.283 + (vT > 2.5 && vT < 4.5 ? aPos.y * 1.7 + aPos.x : 0.0);
            if (vT > 5.5 && vT < 6.5) a = 0.0;
            float ca = cos(a), sa = sin(a);
            if (vT > 3.5 && vT < 4.5) q.y *= 0.25 + 0.75 * abs(sin(aPos.y * 3.0 + vS * 20.0));
            off = mat2(ca, sa, -sa, ca) * q * s;
          }
          mv.xy += off;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vC; varying float vT; varying float vS; varying float vR; uniform float uLight;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main() {
          float r = length(vP), a = vC.a; vec3 c = vC.rgb; vec4 o = vec4(0.0);
          if (vT < 0.5) {                       // giọt nước: mặt cầu giả có phản xạ
            if (r > 1.0) discard;
            vec3 N = vec3(vP, sqrt(1.0 - r * r));
            float df = 0.55 + 0.6 * max(dot(N, normalize(vec3(-0.4, 0.7, 0.6))), 0.0);
            float sp = pow(max(dot(N, normalize(vec3(-0.35, 0.6, 0.75))), 0.0), 40.0);
            float bk = pow(max(dot(N, normalize(vec3(0.5, -0.7, 0.3))), 0.0), 3.0);
            float al = smoothstep(1.0, 0.82, r) * a;
            o = vec4((c * (df + bk * 0.8) + sp * 1.6) * al, al * 0.94);
          } else if (vT < 1.5) {                // tia lửa: cộng sáng
            float g = pow(max(0.0, 1.0 - r), 2.2);
            o = vec4(c * g * a, 0.0);
          } else if (vT < 2.5) {                // sương nước
            float g = pow(max(0.0, 1.0 - r), 1.5) * (0.5 + 0.8 * n(vP * 2.5 + vS * 40.0));
            o = vec4(c * g * a, g * a * 0.55);
          } else if (vT < 3.5) {                // hạt
            vec2 q = vP * vec2(1.0, 1.7 + vP.x * 0.6); float d = length(q);
            if (d > 1.0) discard;
            float sp = smoothstep(0.35, 0.0, length(q - vec2(-0.2, 0.4)));
            o = vec4((c + sp * 0.5) * a, a);
          } else if (vT < 4.5) {                // vàng lá
            float e = max(abs(vP.x), abs(vP.y)) + (n(vP * 3.0 + vS * 60.0) - 0.5) * 0.7;
            if (e > 0.8) discard;
            o = vec4(c * (0.5 + 1.8 * n(vP * 2.0 + vS * 9.0)) * a, a);
          } else if (vT < 5.5) {                // vệt chém
            float w = 1.0 - abs(vP.x); float g = smoothstep(w * w, 0.0, abs(vP.y));
            float core = smoothstep(w * w * 0.35, 0.0, abs(vP.y));
            o = vec4((c * g + vec3(2.5) * core) * a * smoothstep(0.0, 0.45, w), 0.0);
          } else if (vT < 6.5) {                // vòng sóng
            float g = smoothstep(vR, 0.0, abs(r - 0.86));
            o = vec4(c * g * a, 0.0);
          } else {                              // khói
            float g = smoothstep(1.0, 0.1, r + (n(vP * 2.2 + vS * 50.0) - 0.5) * 0.9);
            o = vec4(c * g * a, g * a);
          }
          gl_FragColor = o;
          if (uLight > 0.5) { float k = max(gl_FragColor.a, 0.001); gl_FragColor.rgb = gl_FragColor.a > 0.02 ? sqrt(gl_FragColor.rgb / k) * k : sqrt(min(gl_FragColor.rgb, 1.0)) * smoothstep(0.0, 0.25, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))); }
        }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  add(type: P, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, r: number, g: number, b: number, grav = 0, drag = 0) {
    if (this.n >= MAX) return;
    const i = this.n++, j = i * 3;
    this.px[j] = x; this.px[j + 1] = y; this.px[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.col[j] = r; this.col[j + 1] = g; this.col[j + 2] = b;
    this.type[i] = type; this.size[i] = size; this.life[i] = this.max[i] = life;
    this.grav[i] = grav; this.drag[i] = drag; this.seed[i] = Math.random() * 0.99;
  }

  /** Đốm sáng chỉ sống trong một khung hình (con trỏ tay, hào quang). */
  glow(x: number, y: number, z: number, size: number, r: number, g: number, b: number, a = 1) {
    this.glows.push(x, y, z, size, r, g, b, a);
  }

  /** Nước quả phun dọc theo đường chém. */
  juice(p: THREE.Vector3, dir: THREE.Vector2, speed: number, radius: number, c1: number, c2: number, wet: number, seed?: number) {
    const A = tmp.set(c1).clone(), B = tmp.set(c2).clone();
    const k = wet * this.density, nx = -dir.y, ny = dir.x;
    const push = clamp(speed * 0.16, 1, 6);
    for (let i = 0; i < 62 * k; i++) {
      const t = rand(-1, 1) * radius * 0.9, side = rand(-1, 1);
      const sp = Math.pow(Math.random(), 1.8) * 10 + 0.8;
      const vx = nx * side * sp * 0.62 + dir.x * (rand(-0.25, 1) * push + t * 1.6);
      const vy = ny * side * sp * 0.62 + dir.y * (rand(-0.25, 1) * push + t * 1.6) + rand(0, 3.4);
      const c = Math.random() < 0.3 ? B : A;
      const big = Math.random() < 0.12;
      this.add(P.Drop, p.x + dir.x * t, p.y + dir.y * t, p.z + rand(0, 0.7), vx, vy, rand(-1, 4), big ? rand(0.1, 0.19) : rand(0.025, 0.085), rand(0.5, 1.25), c.r, c.g, c.b, 13, 0.7);
    }
    for (let i = 0; i < 7 * k; i++) {
      const t = rand(-0.8, 0.8) * radius;
      this.add(P.Mist, p.x + dir.x * t, p.y + dir.y * t, p.z + 0.5, nx * rand(-2, 2) + dir.x * push * 0.4, ny * rand(-2, 2) + dir.y * push * 0.4, 0, rand(0.5, 1.2) * radius, rand(0.25, 0.5), A.r * 0.9, A.g * 0.9, A.b * 0.9, 0, 3);
    }
    if (seed !== undefined) {
      const S = tmp.set(seed);
      for (let i = 0; i < 11 * k; i++) {
        this.add(P.Seed, p.x + dir.x * rand(-0.6, 0.6), p.y + dir.y * rand(-0.6, 0.6), p.z + 0.4, nx * rand(-6, 6) + dir.x * push * 0.6, ny * rand(-6, 6) + rand(0, 5), rand(0, 3), rand(0.045, 0.08), rand(0.8, 1.4), S.r, S.g, S.b, 14, 0.3);
      }
    }
  }

  slash(p: THREE.Vector3, dir: THREE.Vector2, len: number, r: number, g: number, b: number, w = 0.1) {
    this.add(P.Slash, p.x, p.y, 2.2, dir.x * len, dir.y * len, 0, w, 0.2, r, g, b);
  }

  burst(type: P, x: number, y: number, z: number, count: number, speed: number, size: number, life: number, color: number, boost = 1, grav = 0, drag = 1.5) {
    const c = tmp.set(color);
    for (let i = 0; i < count * this.density; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * Math.pow(Math.random(), 0.6);
      this.add(type, x, y, z, Math.cos(a) * s, Math.sin(a) * s, rand(-0.3, 0.5) * s * 0.4, size * rand(0.5, 1.3), life * rand(0.5, 1.2), c.r * boost, c.g * boost, c.b * boost, grav, drag);
    }
  }

  update(dt: number) {
    const { px, vel, life, max, size, type, grav, drag, col, seed } = this;
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array;
    let i = 0;
    while (i < this.n) {
      life[i]! -= dt;
      const j = i * 3;
      if (life[i]! <= 0 || px[j + 1]! < -7) {
        const l = --this.n, m = l * 3;
        for (let k = 0; k < 3; k++) { px[j + k] = px[m + k]!; vel[j + k] = vel[m + k]!; col[j + k] = col[m + k]!; }
        life[i] = life[l]!; max[i] = max[l]!; size[i] = size[l]!; type[i] = type[l]!; grav[i] = grav[l]!; drag[i] = drag[l]!; seed[i] = seed[l]!;
        continue;
      }
      const ty = type[i]!, t = 1 - life[i]! / max[i]!;
      if (ty !== P.Slash) {
        const f = Math.exp(-drag[i]! * dt);
        vel[j] = vel[j]! * f; vel[j + 1] = vel[j + 1]! * f - grav[i]! * dt; vel[j + 2] = vel[j + 2]! * f;
        px[j] = px[j]! + vel[j]! * dt; px[j + 1] = px[j + 1]! + vel[j + 1]! * dt; px[j + 2] = px[j + 2]! + vel[j + 2]! * dt;
      }
      let s = size[i]!, al = 1;
      switch (ty) {
        case P.Drop: s *= 1 - t * t * 0.7; al = Math.min(1, (1 - t) * 5); break;
        case P.Spark: s *= 1 - t * 0.6; al = (1 - t) * (1 - t); break;
        case P.Mist: s *= 0.6 + t * 1.2; al = (1 - t) * 0.5; break;
        case P.Smoke: s *= 0.5 + Math.sqrt(t) * 1.2; al = (1 - t) * 0.7; break;
        case P.Ring: s *= 0.15 + 0.85 * (1 - Math.pow(1 - t, 3)); al = (1 - t) * (1 - t); break;
        case P.Slash: s *= 1 - t; al = 1 - t; break;
        case P.Leaf: al = Math.min(1, (1 - t) * 3); break;
      }
      const q = i * 4;
      A[q] = px[j]!; A[q + 1] = px[j + 1]!; A[q + 2] = px[j + 2]!; A[q + 3] = s;
      B[q] = vel[j]!; B[q + 1] = vel[j + 1]!; B[q + 2] = vel[j + 2]!; B[q + 3] = ty + seed[i]!;
      C[q] = col[j]!; C[q + 1] = col[j + 1]!; C[q + 2] = col[j + 2]!; C[q + 3] = al;
      i++;
    }
    let k = this.n;
    for (let g = 0; g < this.glows.length && k < MAX; g += 8, k++) {
      const q = k * 4, G = this.glows;
      A[q] = G[g]!; A[q + 1] = G[g + 1]!; A[q + 2] = G[g + 2]!; A[q + 3] = G[g + 3]!;
      B[q] = B[q + 1] = B[q + 2] = 0; B[q + 3] = P.Spark;
      C[q] = G[g + 4]!; C[q + 1] = G[g + 5]!; C[q + 2] = G[g + 6]!; C[q + 3] = G[g + 7]!;
    }
    this.glows.length = 0;
    this.geo.instanceCount = k;
    for (const at of [this.a, this.b, this.c]) { at.clearUpdateRanges(); at.addUpdateRange(0, k * 4); at.needsUpdate = k > 0; }
    this.mesh.visible = k > 0;
  }

  clear() { this.n = 0; }

  /** Vẽ bằng canvas 2D (bản không WebGL). `k` là số điểm ảnh trên một đơn vị thế giới. */
  draw2d(g: CanvasRenderingContext2D, cx: number, cy: number, k: number, camZ: number) {
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array;
    const css = (q: number, a = 1) => `rgba(${toByte(C[q]!)},${toByte(C[q + 1]!)},${toByte(C[q + 2]!)},${a})`;
    for (let i = 0; i < this.geo.instanceCount; i++) {
      const q = i * 4, z = camZ / (camZ - A[q + 2]!), x = cx + A[q]! * k * z, y = cy - A[q + 1]! * k * z, s = A[q + 3]! * k * z, al = C[q + 3]!;
      const type = Math.floor(B[q + 3]!), sd = B[q + 3]! - type, vx = B[q]!, vy = -B[q + 1]!, sp = Math.hypot(vx, vy);
      if (s < 0.2 || al < 0.02) continue;
      switch (type) {
        case P.Drop: case P.Seed: {
          g.fillStyle = css(q, al);
          const long = type === P.Drop ? s * (1 + Math.min(sp * 0.075, 2.6)) : s, wide = type === P.Drop ? s : s * 0.6;
          g.beginPath(); g.ellipse(x, y, long, wide, Math.atan2(vy, vx), 0, 6.283); g.fill();
          if (s > 2.2) { g.fillStyle = `rgba(255,255,255,${0.75 * al})`; g.fillRect(x - s * 0.4, y - s * 0.5, s * 0.34, s * 0.34); }
          break;
        }
        case P.Leaf: {
          const a = sd * 6.283 + A[q + 1]! * 1.7 + A[q]!, h = s * (0.25 + 0.75 * Math.abs(Math.sin(A[q + 1]! * 3 + sd * 20)));
          g.fillStyle = css(q, al);
          const c = Math.cos(a), n = Math.sin(a), ax = c * s, ay = n * s, bx = -n * h, by = c * h;
          g.beginPath(); g.moveTo(x + ax, y + ay); g.lineTo(x + bx, y + by); g.lineTo(x - ax, y - ay); g.lineTo(x - bx, y - by); g.fill();
          break;
        }
        case P.Slash: {
          const nx = -vy / (sp || 1), ny = vx / (sp || 1), lx = vx * k, ly = vy * k;
          for (const [w, c] of [[s, css(q, al * 0.8)], [s * 0.4, `rgba(255,255,255,${al})`]] as const) {
            g.fillStyle = c; g.beginPath(); g.moveTo(x - lx, y - ly); g.lineTo(x + nx * w, y + ny * w); g.lineTo(x + lx, y + ly); g.lineTo(x - nx * w, y - ny * w); g.fill();
          }
          break;
        }
        case P.Ring:
          g.strokeStyle = css(q, al * 0.9); g.lineWidth = Math.max(1, Math.min(0.09 * k, s * 0.09)); g.beginPath(); g.arc(x, y, s * 0.86, 0, 6.283); g.stroke(); break;
        case P.Spark: {
          // Đốm nhỏ vẽ bằng nét thẳng, đốm lớn mới cần quầng mềm
          if (s < 5 && sp > 0.5) { g.strokeStyle = css(q, Math.min(1, al * 1.4)); g.lineWidth = Math.max(1, s * 0.7); const l = Math.min(sp * 0.28, 9) * s / sp; g.beginPath(); g.moveTo(x - vx * l, y - vy * l); g.lineTo(x, y); g.stroke(); break; }
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, al);
          g.drawImage(glowSprite(C[q]!, C[q + 1]!, C[q + 2]!), x - s, y - s, s * 2, s * 2);
          g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; break;
        }
        default: // sương và khói
          g.globalAlpha = Math.min(1, al * (type === P.Smoke ? 1 : 0.55));
          g.drawImage(glowSprite(C[q]!, C[q + 1]!, C[q + 2]!), x - s, y - s, s * 2, s * 2); g.globalAlpha = 1;
      }
    }
  }
}
