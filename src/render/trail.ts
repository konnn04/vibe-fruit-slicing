import * as THREE from 'three';
import { clamp } from '../core/math';

const N = 40, SUB = 3, LIFE = 0.17;

/** Vệt lưỡi dao: dải băng mượt (Catmull-Rom), thon dần về đuôi. */
export class Trail {
  readonly mesh: THREE.Mesh;
  private pts: { x: number; y: number; t: number }[] = [];
  private pos = new Float32Array(N * SUB * 2 * 3);
  private uv = new Float32Array(N * SUB * 2 * 2);
  private geo = new THREE.BufferGeometry();
  readonly mat: THREE.ShaderMaterial;
  width = 0.25;

  constructor(edge: THREE.Color, uLight: { value: number }) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < N * SUB - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uEdge: { value: edge }, uT: { value: 0 }, uLight },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform vec3 uEdge; uniform float uT, uLight;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.98,78.23))) * 43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          float v = abs(vUv.y), t = vUv.x;                       // t: 0 đuôi → 1 mũi
          float brush = n(vec2(vUv.y * 9.0, t * 3.0 - uT * 5.0)); // xơ cọ như nét mực
          float dry = smoothstep(1.0 - t, 1.0 - t + 0.35, brush + t * 0.75);
          float body = smoothstep(1.0, 0.72, v) * dry;
          float core = smoothstep(0.62, 0.1, v) * smoothstep(0.05, 0.6, t);
          vec3 c = uEdge * (1.1 * body) + vec3(1.0, 0.97, 0.88) * core * 2.4;
          float a = body * smoothstep(0.0, 0.25, t);
          gl_FragColor = vec4(c * a, a * 0.8);
          if (uLight > 0.5) { float k = max(gl_FragColor.a, 0.001); gl_FragColor.rgb = gl_FragColor.a > 0.02 ? sqrt(gl_FragColor.rgb / k) * k : sqrt(min(gl_FragColor.rgb, 1.0)) * smoothstep(0.0, 0.25, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))); }
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30;
    this.mesh.userData.trail = this;
  }

  push(x: number, y: number, now: number) {
    const l = this.pts[this.pts.length - 1];
    if (l && Math.hypot(l.x - x, l.y - y) < 0.015) { l.t = now; return; }
    this.pts.push({ x, y, t: now });
    if (this.pts.length > N) this.pts.shift();
  }
  cut() { this.pts.length = 0; }

  update(now: number) {
    while (this.pts.length && now - this.pts[0]!.t > LIFE) this.pts.shift();
    const p = this.pts, m = p.length;
    this.mat.uniforms.uT!.value = now;
    if (m < 3) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const total = (m - 1) * SUB;
    let k = 0;
    for (let i = 0; i <= total; i++) {
      const f = Math.min(m - 1.0001, i / SUB), a = Math.floor(f), t = f - a;
      const p0 = p[Math.max(0, a - 1)]!, p1 = p[a]!, p2 = p[Math.min(m - 1, a + 1)]!, p3 = p[Math.min(m - 1, a + 2)]!;
      const cr = (q0: number, q1: number, q2: number, q3: number) =>
        0.5 * (2 * q1 + (q2 - q0) * t + (2 * q0 - 5 * q1 + 4 * q2 - q3) * t * t + (3 * q1 - q0 - 3 * q2 + q3) * t * t * t);
      const dr = (q0: number, q1: number, q2: number, q3: number) =>
        0.5 * (q2 - q0 + 2 * (2 * q0 - 5 * q1 + 4 * q2 - q3) * t + 3 * (3 * q1 - q0 - 3 * q2 + q3) * t * t);
      const x = cr(p0.x, p1.x, p2.x, p3.x), y = cr(p0.y, p1.y, p2.y, p3.y);
      let dx = dr(p0.x, p1.x, p2.x, p3.x), dy = dr(p0.y, p1.y, p2.y, p3.y);
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const s = i / total, age = clamp((now - (p1.t + (p2.t - p1.t) * t)) / LIFE);
      const w = this.width * Math.pow(1 - age, 0.8) * Math.pow(s, 0.55) * (s > 0.9 ? Math.sqrt((1 - s) / 0.1) : 1);
      for (const sd of [-1, 1]) {
        this.pos[k * 3] = x - dy * w * sd; this.pos[k * 3 + 1] = y + dx * w * sd; this.pos[k * 3 + 2] = 0;
        this.uv[k * 2] = s; this.uv[k * 2 + 1] = sd; k++;
      }
    }
    this.geo.setDrawRange(0, total * 6);
    this.geo.attributes.position!.needsUpdate = true;
    this.geo.attributes.uv!.needsUpdate = true;
  }

  /** Vẽ vệt dao bằng canvas 2D (bản không WebGL): một thân màu và một lõi trắng. */
  draw2d(g: CanvasRenderingContext2D, cx: number, cy: number, k: number) {
    if (!this.mesh.visible) return;
    const n = this.geo.drawRange.count / 6 + 1, P = this.pos, e = this.mat.uniforms.uEdge!.value as THREE.Color;
    const body = (w: number, fill: string) => {
      const at = (i: number, sd: number) => { // sd: 0 mép trái, 1 mép phải; co về đường giữa theo w
        const a = i * 6, b = a + 3, o = sd ? b : a, mx = (P[a]! + P[b]!) / 2, my = (P[a + 1]! + P[b + 1]!) / 2;
        return [cx + (mx + (P[o]! - mx) * w) * k, cy - (my + (P[o + 1]! - my) * w) * k] as const;
      };
      g.fillStyle = fill; g.beginPath(); g.moveTo(...at(0, 0));
      for (let i = 1; i < n; i++) g.lineTo(...at(i, 0));
      for (let i = n - 1; i >= 0; i--) g.lineTo(...at(i, 1));
      g.fill();
    };
    const c = (v: number) => Math.min(255, Math.sqrt(v) * 255) | 0;
    body(1, `rgba(${c(e.r)},${c(e.g)},${c(e.b)},.8)`); body(0.5, '#fffaf0');
  }
}
