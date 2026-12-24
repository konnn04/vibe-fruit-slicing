import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { rand } from '../core/math';

const quadVert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Lớp nước quả bám trên nền. Lưu trong render target dạng (màu*độ dày, độ dày),
 * mỗi bước cho nước chảy xuống bằng feedback ping-pong nên vệt nước nhỏ giọt thật.
 */
export class Splats {
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private flow: FullScreenQuad;
  private flowMat: THREE.ShaderMaterial;
  private stampMat: THREE.ShaderMaterial;
  private stampScene = new THREE.Scene();
  private stampCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private queue: { u: number; v: number; s: number; rot: number; stretch: number; c: THREE.Color; seed: number }[] = [];
  private acc = 0;
  private aspect = 1;
  readonly texel = new THREE.Vector2();
  light = false;
  private idle = 99;

  constructor(private r: THREE.WebGLRenderer) {
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
    this.a = new THREE.WebGLRenderTarget(4, 4, o);
    this.b = new THREE.WebGLRenderTarget(4, 4, o);
    this.flowMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      uniforms: { tPrev: { value: null }, uTexel: { value: this.texel }, uFade: { value: 1 } },
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D tPrev; uniform vec2 uTexel; uniform float uFade;
        float h(float p){ return fract(sin(p * 91.7) * 43758.5); }
        float ch(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h(i),h(i+1.),f); }
        void main(){
          vec4 here = texture2D(tPrev, vUv);
          // mỗi cột có tốc độ chảy riêng, chỉ vài cột đủ nặng mới thành dòng
          float lane = smoothstep(0.62, 0.95, ch(vUv.x / uTexel.x * 0.11));
          float wob = (ch(vUv.y / uTexel.y * 0.05 + 9.0) - 0.5) * uTexel.x * 0.6;
          vec4 up = texture2D(tPrev, vUv + vec2(wob, uTexel.y * 1.6));
          float k = lane * smoothstep(0.55, 0.95, up.a) * step(here.a, up.a + 0.02);
          vec4 c = mix(here, up, k * 0.72);
          c *= uFade;
          c = max(c - 0.0006, 0.0);
          gl_FragColor = c;
        }`,
    });
    this.flow = new FullScreenQuad(this.flowMat);
    this.stampMat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uC: { value: new THREE.Color() }, uSeed: { value: 0 }, uM: { value: new THREE.Vector4() }, uR: { value: new THREE.Vector4() } },
      vertexShader: /* glsl */ `
        varying vec2 vP; uniform vec4 uM; uniform vec4 uR;
        void main(){ vP = position.xy * 1.0;
          vec2 q = vec2(position.x * uR.z, position.y);
          q = vec2(q.x * uR.x - q.y * uR.y, q.x * uR.y + q.y * uR.x) * uM.z;
          gl_Position = vec4(uM.xy + q * vec2(uM.w, 1.0), 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform vec3 uC; uniform float uSeed;
        float h(vec2 p){ return fract(sin(dot(p + uSeed, vec2(12.98,78.23))) * 43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          float r = length(vP), a = atan(vP.y, vP.x);
          vec2 d = vec2(cos(a), sin(a));
          float sp = n(d * 2.2 + 3.0) * 0.5 + pow(n(d * 6.5 + 7.0), 3.0) * 1.1;
          float edge = 0.26 + sp * 0.42;
          float m = smoothstep(edge, edge - 0.09, r);
          // giọt vệ tinh văng quanh
          for (int i = 0; i < 12; i++) {
            float fi = float(i); float an = h(vec2(fi, 1.0)) * 6.283; float rr = 0.42 + h(vec2(fi, 2.0)) * 0.5;
            float sz = 0.018 + 0.06 * pow(h(vec2(fi, 3.0)), 2.0);
            vec2 q = vP - vec2(cos(an), sin(an)) * rr;
            vec2 e = vec2(dot(q, vec2(cos(an), sin(an))) * 0.55, dot(q, vec2(-sin(an), cos(an))));
            m = max(m, smoothstep(sz, sz * 0.5, length(e)));
          }
          m *= 0.72 + 0.28 * n(vP * 4.0);
          if (m < 0.01) discard;
          gl_FragColor = vec4(uC * m, m);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.stampMat);
    quad.frustumCulled = false;
    this.stampScene.add(quad);
  }

  get texture() { return this.a.texture; }

  resize(aspect: number) {
    this.aspect = aspect;
    const h = this.light ? 240 : 640, w = Math.max(2, Math.round(h * Math.min(aspect, 2.4)));
    if (this.a.width === w && this.a.height === h) return;
    this.a.setSize(w, h); this.b.setSize(w, h);
    this.texel.set(1 / w, 1 / h);
    this.clear();
  }

  /** u,v trong 0..1; s là bán kính theo chiều cao màn hình (NDC). */
  stamp(u: number, v: number, s: number, dir: number, stretch: number, color: number) {
    this.queue.push({ u: u * 2 - 1, v: v * 2 - 1, s, rot: dir, stretch, c: new THREE.Color(color), seed: rand(0, 90) });
    this.idle = 0;
  }

  update(dt: number) {
    this.idle += dt;
    if (this.idle > 16) return; // nền đã khô, khỏi tốn GPU
    const prev = this.r.getRenderTarget(), auto = this.r.autoClear;
    this.r.autoClear = false;
    // Chế độ nhẹ: lưới thô hơn và chỉ chảy 15 lần/giây, tốc độ nhìn thấy vẫn tương đương
    const step = this.light ? 1 / 15 : 1 / 60, k = this.light ? 4 : 1;
    this.acc = Math.min(this.acc + dt, this.light ? step : 0.05);
    while (this.acc >= step) {
      this.acc -= step;
      this.flowMat.uniforms.tPrev!.value = this.a.texture;
      this.flowMat.uniforms.uFade!.value = Math.pow(this.idle > 5 ? 0.985 : 0.9975, k);
      this.r.setRenderTarget(this.b);
      this.flow.render(this.r);
      [this.a, this.b] = [this.b, this.a];
    }
    if (this.queue.length) {
      this.r.setRenderTarget(this.a);
      for (const q of this.queue.splice(0, 8)) {
        const U = this.stampMat.uniforms;
        U.uC!.value = q.c; U.uSeed!.value = q.seed;
        U.uM!.value.set(q.u, q.v, q.s, 1 / this.aspect);
        U.uR!.value.set(Math.cos(q.rot), Math.sin(q.rot), q.stretch, 0);
        this.r.render(this.stampScene, this.stampCam);
      }
    }
    this.r.setRenderTarget(prev);
    this.r.autoClear = auto;
  }

  clear() {
    const p = this.r.getRenderTarget();
    const c = new THREE.Color(); this.r.getClearColor(c); const al = this.r.getClearAlpha();
    this.r.setClearColor(0, 0);
    for (const t of [this.a, this.b]) { this.r.setRenderTarget(t); this.r.clear(true, false, false); }
    this.r.setClearColor(c, al);
    this.r.setRenderTarget(p);
  }
}
