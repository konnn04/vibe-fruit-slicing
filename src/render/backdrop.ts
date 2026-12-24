import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const MAX_SHADOW = 12;

/**
 * Nền "tranh sơn mài": hình webcam được chuyển thành son đỏ, cánh gián và nét vàng lá.
 * Khi không có camera, nền là vịnh đá vôi vẽ bằng cùng bảng màu.
 */
export class Backdrop {
  readonly mesh: THREE.Mesh;
  readonly u = {
    tVideo: { value: null as THREE.Texture | null },
    tSplat: { value: null as THREE.Texture | null },
    uSplatTexel: { value: new THREE.Vector2() },
    uVideo: { value: 0 },
    uNatural: { value: 0 },
    /** Độ tối nền do người chơi chỉnh, 0..1. */
    uDark: { value: 0 },
    uAspect: { value: 1.6 },
    uCover: { value: new THREE.Vector2(1, 1) },
    uVTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
    uTime: { value: 0 },
    uShake: { value: new THREE.Vector3() },
    uShadow: { value: Array.from({ length: MAX_SHADOW }, () => new THREE.Vector3()) },
    uFreeze: { value: 0 },
    uFrenzy: { value: 0 },
    uGold: { value: 0 },
    uDim: { value: 1 },
    uBeat: { value: 0 },
  };

  /** Bản nhẹ: tranh nền nướng sẵn ra ảnh nhỏ, mỗi khung hình chỉ dán lại. */
  readonly lightMesh: THREE.Mesh;
  private bakeRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private bakeQuad: FullScreenQuad;
  private bakedFor = '';
  private bakedAt = -1;
  private readonly lu = {
    tBake: { value: null as THREE.Texture | null }, tVideo: this.u.tVideo, tSplat: this.u.tSplat, uSplatTexel: this.u.uSplatTexel,
    uCover: this.u.uCover, uAspect: this.u.uAspect, uShake: this.u.uShake, uDim: this.u.uDim, uDark: this.u.uDark,
    uFreeze: this.u.uFreeze, uFrenzy: this.u.uFrenzy, uGold: this.u.uGold, uRaw: { value: 0 },
  };

  constructor() {
    const m = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: this.u,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tVideo, tSplat;
        uniform vec2 uSplatTexel, uCover, uVTexel;
        uniform float uVideo, uNatural, uAspect, uTime, uFreeze, uFrenzy, uGold, uDim, uBeat, uDark;
        uniform vec3 uShake; uniform vec3 uShadow[${MAX_SHADOW}];

        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return s/.94; }
        // vụn vàng quỳ: ô Voronoi thô, mỗi mảnh nghiêng một kiểu nên bắt sáng khác nhau
        float leafFlake(vec2 p){ vec2 i=floor(p), f=fract(p); float b=9., id=0.;
          for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=vec2(h(i+g),h(i+g+7.7));
            float d=length(g+o-f); if(d<b){ b=d; id=h(i+g+3.3);} }
          return 0.35 + 0.9 * pow(0.5 + 0.5 * sin(id * 40.0 + uTime * 0.7), 2.0); }

        vec3 srgb(vec3 c){ return pow(c, vec3(2.2)); }
        float lum(vec2 u){ return dot(texture2D(tVideo, u).rgb, vec3(0.3, 0.55, 0.15)); }

        const vec3 INK  = vec3(0.012, 0.007, 0.006);
        const vec3 GIAN = vec3(0.075, 0.018, 0.010);  // cánh gián
        const vec3 SON  = vec3(0.36, 0.032, 0.012);   // son đỏ
        const vec3 VANG = vec3(0.95, 0.60, 0.17);     // vàng lá

        vec3 lacquer(float t){
          vec3 c = mix(INK, GIAN, smoothstep(0.05, 0.38, t));
          c = mix(c, SON * 0.42, smoothstep(0.38, 0.72, t));
          return mix(c, SON * 0.74, smoothstep(0.72, 1.0, t)); // giữ nền trầm để trái cây luôn nổi
        }

        vec3 webcam(vec2 uv, vec2 world){
          vec2 c = (uv - 0.5) * uCover + 0.5; c.x = 1.0 - c.x;
          vec2 e = uVTexel * 1.05;
          float tl=lum(c+vec2(-e.x,e.y)), t=lum(c+vec2(0,e.y)), tr=lum(c+e), l=lum(c-vec2(e.x,0)), m=lum(c), r=lum(c+vec2(e.x,0)),
                bl=lum(c-e), b=lum(c-vec2(0,e.y)), br=lum(c+vec2(e.x,-e.y));
          float gx=(tr+2.*r+br)-(tl+2.*l+bl), gy=(tl+2.*t+tr)-(bl+2.*b+br);
          float L=(tl+t+tr+l+m+r+bl+b+br)/9.0;
          float ed = smoothstep(0.14, 0.62, length(vec2(gx,gy)));
          float grain = (fbm(world * 5.0) - 0.5) * 0.12;
          float q = L * 0.98 + grain;
          float st = floor(q * 6.0) / 6.0 + smoothstep(0.35, 0.65, fract(q * 6.0)) / 6.0; // chồng lớp sơn
          vec3 col = lacquer(st);
          col += VANG * ed * leafFlake(world * 7.0) * 0.55;
          vec3 nat = srgb(texture2D(tVideo, c).rgb);
          return mix(col, nat, uNatural);
        }

        // sống núi đá vôi
        float ridge(float x, float s, float k){
          x *= s; float i = floor(x), m = 0.0;
          for (float j = -1.0; j <= 1.0; j++) {               // mỗi đảo là một khối dốc đứng, đỉnh tròn
            float c = i + j; float hh = h(vec2(c, k + 1.0));
            float t = abs(x - (c + 0.2 + 0.6 * h(vec2(c, k)))) / (0.34 + 0.42 * h(vec2(c, k + 2.0)));
            m = max(m, (0.18 + 0.82 * hh * hh) * sqrt(max(0.0, 1.0 - pow(t, 2.6))));
          }
          return m * 0.86 + n(vec2(x * 5.0, k + 4.0)) * 0.07 + n(vec2(x * 17.0, k + 9.0)) * 0.022;
        }
        vec3 bay(vec2 w){
          float flake = leafFlake(w * 13.0);
          vec3 col = mix(SON * 0.62, GIAN * 0.8, smoothstep(-0.25, 0.95, w.y + (fbm(w * 2.0 + uTime * 0.01) - 0.5) * 0.5));
          vec2 sc = w - vec2(0.42 * uAspect, 0.34); float sd = length(sc);           // mặt trời
          float disc = smoothstep(0.302, 0.298, sd);
          col = mix(col, VANG * (0.20 + 0.34 * flake) + SON * 0.5, disc);
          col += SON * 0.55 * exp(-max(sd - 0.3, 0.0) * 5.0);
          float cl = fbm(vec2(w.x * 1.6 + uTime * 0.02, w.y * 7.0));                 // dải mây dát vàng
          float band = smoothstep(0.62, 0.66, cl) * smoothstep(-0.1, 0.3, w.y);
          col = mix(col, VANG * 0.32 * flake, band * 0.55);
          float hz = -0.42;
          for (int i = 0; i < 4; i++) {
            float fi = float(i);
            float x = w.x + uTime * 0.004 * (fi + 1.0) + fi * 7.3;
            float y = hz + ridge(x, 2.1 + fi * 0.3, fi * 3.0) * (1.32 - fi * 0.27) - 0.05 - fi * 0.02;
            float d = y - w.y;
            float inside = smoothstep(0.0, 0.004, d);
            vec3 mc = mix(SON * 0.42, INK * 1.2, (fi + 0.7) / 4.0) + GIAN * 0.5 * n(w * vec2(14.0, 5.0) + fi);
            mc += SON * 0.35 * smoothstep(0.45, 0.0, w.y - hz) * (1.0 - fi / 4.0);
            col = mix(col, mc, inside);
            col += VANG * smoothstep(0.011, 0.0, abs(d)) * 0.42 * leafFlake(w * 16.0 + fi) * step(hz, w.y);
          }
          if (w.y < hz) {                                                            // mặt nước
            float dp = hz - w.y; float rp = n(vec2(w.x * 3.0 + sin(uTime * 0.3 + dp * 20.0) * 0.2, dp * 60.0 - uTime * 0.6));
            col = mix(GIAN * 0.8, INK, smoothstep(0.0, 0.6, dp));
            float gl = exp(-pow((w.x - 0.42 * uAspect) / (0.22 + dp * 0.5), 2.0));
            col += VANG * smoothstep(0.6, 0.85, rp) * (0.05 + gl * 0.35);
          }
          return col;
        }

        void main(){
          float ca = cos(uShake.z), sa = sin(uShake.z);
          vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
          #ifndef BAKE
          p = mat2(ca, sa, -sa, ca) * p * 0.975 + uShake.xy;     // chừa mép để rung không lộ viền
          #endif
          vec2 uv = p / vec2(uAspect, 1.0) + 0.5;
          vec2 w = p * 2.0;                                       // y: -1..1

          vec3 col = uVideo < 0.99 ? bay(w) : vec3(0.0);
          if (uVideo > 0.01) col = mix(col, webcam(uv, w), uVideo);

          #ifdef BAKE
            gl_FragColor = vec4(sqrt(col), 1.0); // màu hiển thị, căn bậc hai gần đúng sRGB
            return;
          #endif
          col = mix(col, vec3(dot(col, vec3(0.4,0.5,0.1))) * vec3(0.35, 0.9, 1.6) + vec3(0.0,0.012,0.03), uFreeze * 0.85);
          col = mix(col, col * vec3(1.5, 0.75, 0.6) + SON * 0.1 * (0.6 + uBeat), uFrenzy);
          col += VANG * 0.05 * uGold * leafFlake(w * 6.0) * (0.5 + 0.5 * n(w * 3.0 + uTime * 0.4));

          // bóng đổ của quả lên nền
          float sh = 1.0;
          for (int i = 0; i < ${MAX_SHADOW}; i++) {
            float R = uShadow[i].z; if (R <= 0.0) continue;
            float d = length(p * 10.0 - uShadow[i].xy - vec2(0.45, -0.65)) / R;
            sh *= 1.0 - 0.62 * smoothstep(1.35, 0.5, d);
          }
          col *= sh * uDim * (1.0 - uDark);

          // nước quả: độ dày là chiều cao, suy ra pháp tuyến để bắt sáng ướt
          vec4 s = texture2D(tSplat, uv);
          if (s.a > 0.01) {
            float k = 1.6;
            float hx = texture2D(tSplat, uv + vec2(uSplatTexel.x * k, 0.0)).a - texture2D(tSplat, uv - vec2(uSplatTexel.x * k, 0.0)).a;
            float hy = texture2D(tSplat, uv + vec2(0.0, uSplatTexel.y * k)).a - texture2D(tSplat, uv - vec2(0.0, uSplatTexel.y * k)).a;
            vec3 N = normalize(vec3(-hx * 1.9, -hy * 1.9, 1.0));
            vec3 base = s.rgb / max(s.a, 0.001);
            float df = 0.36 + 0.5 * max(dot(N, normalize(vec3(-0.4, 0.7, 0.55))), 0.0);
            float sp = pow(max(dot(N, normalize(vec3(-0.3, 0.6, 0.95))), 0.0), 60.0);
            float al = smoothstep(0.06, 0.34, s.a);
            vec3 wet = base * df * (0.65 + 0.35 * sh) + sp * 0.5;
            col = mix(col, wet, al * 0.9);
          }
          float vg = smoothstep(1.5, 0.35, length(vUv - 0.5) * 1.75);
          gl_FragColor = vec4(col * mix(mix(0.35, 0.82, uNatural * uVideo), 1.0, vg), 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;

    this.bakeQuad = new FullScreenQuad(new THREE.ShaderMaterial({ defines: { BAKE: 1 }, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader }));
    this.lu.tBake.value = this.bakeRT.texture;
    const lm = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: this.lu,
      vertexShader: /* glsl */ `
        varying vec2 vUv, vP; uniform float uAspect; uniform vec3 uShake;
        void main(){
          float ca = cos(uShake.z), sa = sin(uShake.z);
          vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
          p = mat2(ca, sa, -sa, ca) * p * 0.975 + uShake.xy;
          vUv = p / vec2(uAspect, 1.0) + 0.5; vP = uv - 0.5;
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv, vP; uniform sampler2D tBake, tVideo, tSplat; uniform vec2 uCover, uSplatTexel;
        uniform float uRaw, uDim, uDark, uFreeze, uFrenzy, uGold;
        void main(){
          vec3 c;
          if (uRaw > 0.5) { vec2 q = (vUv - 0.5) * uCover + 0.5; c = texture2D(tVideo, vec2(1.0 - q.x, q.y)).rgb; }
          else c = texture2D(tBake, vUv).rgb;
          if (uFreeze > 0.01) c = mix(c, dot(c, vec3(0.4, 0.5, 0.1)) * vec3(0.55, 0.95, 1.3) + vec3(0.0, 0.05, 0.1), uFreeze * 0.85);
          c *= 1.0 + vec3(0.22, -0.1, -0.2) * uFrenzy + vec3(0.18, 0.12, 0.0) * uGold;
          c *= sqrt(uDim * (1.0 - uDark));
          vec4 s = texture2D(tSplat, vUv);
          if (s.a > 0.05) {
            float h = texture2D(tSplat, vUv + vec2(-uSplatTexel.x, uSplatTexel.y)).a - s.a;
            c = mix(c, sqrt(s.rgb / s.a * (0.74 - h * 0.9)) + max(-h - 0.12, 0.0) * 0.9, smoothstep(0.06, 0.4, s.a) * 0.92);
          }
          gl_FragColor = vec4(c * (1.0 - dot(vP, vP) * (uRaw > 0.5 ? 0.35 : 0.8)), 1.0);
        }`,
    });
    this.lightMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lm);
    this.lightMesh.frustumCulled = false; this.lightMesh.renderOrder = -100; this.lightMesh.visible = false;
  }

  /** Chỉ vẽ lại tranh khi có khung camera mới (tối đa 15 lần/giây) hoặc khi khung nhìn đổi. */
  bakeLight(r: THREE.WebGLRenderer, now: number) {
    const live = this.u.uVideo.value > 0.01, raw = this.u.uNatural.value > 0.5 && this.u.uVideo.value > 0.5;
    this.lu.uRaw.value = raw ? 1 : 0;
    if (raw) return;
    const a = this.u.uAspect.value, h = live ? 200 : 300, w = Math.max(2, Math.round(h * a));
    const key = `${w}x${h}`;
    if (key === this.bakedFor && (!live || now - this.bakedAt < 1 / 15)) return;
    // Tranh vịnh là hình tĩnh nhưng tốn công, nên lúc camera đang hiện dần thì coi như đã hiện hẳn
    const keep = this.u.uVideo.value; if (live) this.u.uVideo.value = 1;
    this.bakedFor = key; this.bakedAt = now;
    if (this.bakeRT.width !== w || this.bakeRT.height !== h) this.bakeRT.setSize(w, h);
    const p = r.getRenderTarget(); r.setRenderTarget(this.bakeRT); this.bakeQuad.render(r); r.setRenderTarget(p);
    this.u.uVideo.value = keep;
  }
}
