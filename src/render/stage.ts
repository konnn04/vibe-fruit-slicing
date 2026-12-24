import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { damp } from '../core/math';
import { setLightMaterials } from '../fruit/catalog';
import { softwareGL } from '../core/quality';
import { FinalShader } from './finalPass';
import { Splats } from './splats';
import { StageBase, WORLD_H } from './stageBase';

/** Cách vẽ bằng WebGL: bản Đẹp có hậu kỳ, bản Nhẹ vẽ thẳng ra màn hình. */
export class Stage extends StageBase {
  readonly renderer: THREE.WebGLRenderer;
  readonly splats: Splats;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private veil: THREE.Mesh;
  private veilU = { uFlash: { value: new THREE.Vector4() }, uMood: { value: new THREE.Vector4() } };

  constructor(canvas: HTMLCanvasElement, light = false) {
    super();
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false }));
    r.toneMapping = THREE.NoToneMapping;
    r.setClearColor(0x0a0403, 1);
    this.splats = new Splats(r);
    this.scene.add(this.backdrop.mesh, this.backdrop.lightMesh, this.particles.mesh);
    this.veil = this.buildVeil(); this.scene.add(this.veil);
    this.scene.environment = this.buildEnv();
    this.scene.environmentIntensity = 0.55;

    const key = new THREE.DirectionalLight(0xfff0d8, 2.7); key.position.set(-5, 8, 9);
    const fill = new THREE.DirectionalLight(0xff7a4a, 0.7); fill.position.set(7, -3, 5);
    const back = new THREE.DirectionalLight(0xffc36b, 1.6); back.position.set(3, 6, -7);
    this.scene.add(key, fill, back, this.bladeLight, this.blastLight);
    this.blastLight.position.z = 3;

    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.55, 1.0);
    this.composer.addPass(this.bloom);
    const fin = new ShaderPass(FinalShader);
    this.fin = fin; this.composer.addPass(fin);
    this.setLight(light);
  }

  /** Màn phủ thay cho khâu hậu kỳ ở bản nhẹ: chớp sáng và ám màu bốn góc. */
  private buildVeil() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: this.veilU,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `varying vec2 vP; void main(){ vP = uv - 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vP; uniform vec4 uFlash, uMood; void main(){ float m = uMood.a * smoothstep(0.1, 0.5, dot(vP, vP)) * (1.0 - uFlash.a); gl_FragColor = vec4(uFlash.rgb * uFlash.a + uMood.rgb * m, uFlash.a + m); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 40; m.visible = false;
    return m;
  }

  setLight(v: boolean) {
    this.light = v; this.splats.light = v; this.particles.uLight.value = v ? 1 : 0;
    this.particles.density = v ? 0.45 : 1;
    this.backdrop.mesh.visible = !v; this.backdrop.lightMesh.visible = v;
    setLightMaterials(v);
    const px = devicePixelRatio || 1;
    this.dpr = (v ? Math.min(px, (softwareGL ? 480 : 720) / innerHeight) : Math.min(px, 2)) * this.resScale;
    this.ft = 16; this.slowFor = 0;
    this.resize();
  }

  /** Phòng chụp ảo với vài tấm softbox, cho phản xạ bóng bẩy trên vỏ quả. */
  private buildEnv() {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0x1c0a07);
    const box = (c: number, k: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    box(0xfff4e0, 9, -5, 7, 5, 5, 4); box(0xffb060, 5, 8, 1, 2, 2, 8);
    box(0xff5030, 2.5, -8, -2, 0, 3, 7); box(0xffe0a8, 5, 2, 4, -8, 9, 2); box(0x7a2010, 1.5, 0, -8, 0, 14, 14);
    const g = new THREE.PMREMGenerator(this.renderer), t = g.fromScene(s, 0.02).texture;
    g.dispose();
    return t;
  }

  override setVideo(v: HTMLVideoElement | null) {
    this.backdrop.u.tVideo.value?.dispose();
    const t = v ? new THREE.VideoTexture(v) : null;
    if (t) { t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; }
    this.backdrop.u.tVideo.value = t;
    super.setVideo(v);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.measure();
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false);
    if (this.light) { this.composer.setPixelRatio(1); this.composer.setSize(4, 4); } // trả lại bộ nhớ
    else {
      this.composer.setPixelRatio(this.dpr); this.composer.setSize(w, h);
      this.bloom.setSize((w * this.dpr) / 2, (h * this.dpr) / 2);
    }
    this.splats.resize(this.aspect);
  }

  splat(x: number, y: number, size: number, dir: number, stretch: number, color: number) {
    this.splats.stamp(x / this.worldW + 0.5, y / WORLD_H + 0.5, size, dir, stretch, color);
  }

  override update(dt: number, gdt: number, now: number) {
    super.update(dt, gdt, now);
    const B = this.backdrop.u;
    this.splats.update(Math.min(dt, 0.05));
    B.tSplat.value = this.splats.texture;
    B.uSplatTexel.value.copy(this.splats.texel);
  }

  render() {
    if (!this.light) { this.veil.visible = false; this.composer.render(); return; }
    const f = this.fin.uniforms.uFlash!.value as THREE.Vector4, M = this.veilU.uMood.value;
    this.veilU.uFlash.value.copy(f); M.set(...this.moodTint());
    this.veil.visible = f.w > 0.01 || M.w > 0.01;
    this.backdrop.bakeLight(this.renderer, this.fin.uniforms.uTime!.value);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }

  /** Tự hạ độ phân giải khi máy đuối; hạ hết mức mà vẫn đuối thì chuyển sang bản nhẹ. */
  adapt(dt: number) {
    if (document.hidden || dt > 1) return;
    this.ft = damp(this.ft, dt * 1000, 1.5, dt); this.fps = 1000 / this.ft;
    this.slowFor = this.ft > (this.light ? 27 : 21) ? this.slowFor + dt : 0;
    if (this.slowFor < 2) return;
    this.slowFor = 0;
    // Dưới 25 FPS thì giảm từ từ là vô ích, chuyển luôn
    if (!this.light && this.autoLight && (this.ft > 40 || this.dpr <= 0.7)) { this.setLight(true); this.onLight?.(); return; }
    const floor = this.light ? Math.min(1, 270 / innerHeight) : 0.65;
    if (this.dpr <= floor) return;
    this.dpr = Math.max(floor, this.dpr * 0.8);
    this.particles.density = Math.max(this.light ? 0.25 : 0.45, this.particles.density * 0.85);
    this.ft = 16; this.resize();
  }
}
