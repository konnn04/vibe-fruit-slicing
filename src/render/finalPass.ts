import * as THREE from 'three';

/** Khâu cuối: sóng xung kích, lệch màu, zoom blur, băng giá, tone map. */
export const FinalShader = {
  name: 'FinalPass',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAspect: { value: 1.6 },
    /** xy = tâm uv, z = tuổi (0..1), w = cường độ */
    uShock: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)) },
    uAberr: { value: 0 },
    uZoom: { value: new THREE.Vector3(0.5, 0.5, 0) },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uFreeze: { value: 0 },
    uDanger: { value: 0 },
    uGold: { value: 0 },
    uFrenzy: { value: 0 },
    uGray: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tDiffuse; uniform float uTime, uAspect, uAberr, uFreeze, uDanger, uGold, uFrenzy, uGray;
    uniform vec4 uShock[4]; uniform vec3 uZoom; uniform vec4 uFlash;
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    // Khronos PBR Neutral: giữ nguyên sắc độ tươi của trái cây
    vec3 neutral(vec3 c){
      float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
      float pk = max(c.r, max(c.g, c.b)); const float s = 0.76; if (pk < s) return c;
      const float d = 1.0 - s; float np = 1.0 - d * d / (pk + d - s); c *= np / pk;
      float g = 1.0 - 1.0 / (0.15 * (pk - np) + 1.0); return mix(c, vec3(np), g);
    }
    void main(){
      vec2 uv = vUv; vec2 asp = vec2(uAspect, 1.0);
      float ab = uAberr;
      for (int i = 0; i < 4; i++) {
        if (uShock[i].w <= 0.0 || uShock[i].z >= 1.0) continue;
        vec2 d = (uv - uShock[i].xy) * asp; float r = length(d) + 1e-4;
        float R = uShock[i].z * 1.35, k = uShock[i].w * (1.0 - uShock[i].z);
        float w = exp(-pow((r - R) / 0.07, 2.0));
        uv -= d / r / asp * w * k * 0.05; ab += w * k * 0.0022;
      }
      if (uFreeze > 0.0) { // mép màn hình đóng băng, khúc xạ nhẹ
        float e = smoothstep(0.28, 0.75, length((vUv - 0.5) * vec2(1.05, 1.0)));
        uv += (vec2(n(vUv * asp * 26.0), n(vUv * asp * 26.0 + 9.0)) - 0.5) * 0.03 * e * uFreeze;
      }
      vec2 dir = vUv - 0.5; vec3 c;
      if (uZoom.z > 0.002) {
        c = vec3(0.0); float j = h(gl_FragCoord.xy);
        for (int i = 0; i < 10; i++) { float t = (float(i) + j) / 10.0; c += texture2D(tDiffuse, mix(uv, uZoom.xy, t * uZoom.z)).rgb; }
        c /= 10.0;
      } else c = texture2D(tDiffuse, uv).rgb;
      if (ab > 0.0004) {
        c.r = mix(c.r, texture2D(tDiffuse, uv + dir * ab * 4.0).r, 0.85);
        c.b = mix(c.b, texture2D(tDiffuse, uv - dir * ab * 4.0).b, 0.85);
      }
      float v = length(dir * vec2(1.0, 1.05));
      if (uFreeze > 0.0) {
        // tinh thể: các mảnh Voronoi, mỗi mảnh nghiêng một hướng
        vec2 q = vUv * asp * 15.0, qi = floor(q), qf = fract(q); float b1 = 9.0, b2 = 9.0, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(x, y); float dd = length(g + vec2(h(qi + g), h(qi + g + 5.1)) - qf);
          if (dd < b1) { b2 = b1; b1 = dd; id = h(qi + g + 9.7); } else b2 = min(b2, dd);
        }
        float vein = smoothstep(0.09, 0.0, b2 - b1), e = smoothstep(0.46, 0.84, v + (id - 0.5) * 0.16);
        c = mix(c, vec3(0.42, 0.76, 1.0) * (0.35 + id * 0.55) + vein * 0.55, e * uFreeze * 0.85);
      }
      c += vec3(0.9, 0.05, 0.02) * smoothstep(0.32, 0.78, v) * uDanger;
      c += vec3(1.0, 0.56, 0.12) * smoothstep(0.5, 0.95, v) * uGold * (0.22 + 0.3 * n(vUv * asp * 6.0 + uTime));
      c += vec3(1.0, 0.18, 0.02) * smoothstep(0.46, 0.86, v + 0.08 * n(vec2(vUv.x * 9.0, vUv.y * 5.0 - uTime * 3.0))) * uFrenzy * 0.4;
      c = mix(c, vec3(dot(c, vec3(0.25, 0.6, 0.15))) * vec3(1.0, 0.86, 0.72), uGray);
      c = mix(c, uFlash.rgb * 1.4, uFlash.w);
      c = neutral(c * 1.06);
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (h(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.022;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
