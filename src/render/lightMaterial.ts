import * as THREE from 'three';

/**
 * Vật liệu cho chế độ Nhẹ: chiếu sáng tính ở đỉnh, mỗi điểm ảnh chỉ đọc texture một lần.
 * Xuất thẳng màu hiển thị vì chế độ này không qua khâu hậu kỳ.
 */
export function lightMaterial(o: { map?: THREE.Texture; rim: number; rimK: number; gloss: number; self: number; pulse?: { value: number }; doubleSide?: boolean }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    defines: o.map ? { USE_TEX: 1 } : {},
    uniforms: {
      tMap: { value: o.map ?? null },
      uRim: { value: new THREE.Color(o.rim).multiplyScalar(o.rimK) },
      uGloss: { value: o.gloss }, uSelf: { value: o.self }, uPulse: o.pulse ?? { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      uniform vec3 uRim; uniform float uGloss, uSelf, uPulse;
      varying vec3 vL, vA; varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 N = normalize(mat3(modelMatrix) * normal);
        ${o.doubleSide ? 'if (N.z < 0.0) N = -N;' : ''}
        float key = max(dot(N, vec3(-0.383, 0.613, 0.690)), 0.0);
        float fil = max(dot(N, vec3(0.768, -0.329, 0.549)), 0.0);
        vL = vec3(1.0, 0.94, 0.85) * key * 0.92 + vec3(1.0, 0.48, 0.29) * fil * 0.22
           + mix(vec3(0.10, 0.04, 0.03), vec3(0.24, 0.20, 0.17), N.y * 0.5 + 0.5) + uSelf;
        float s = max(dot(N, vec3(-0.208, 0.334, 0.919)), 0.0); s *= s; s *= s; s *= s; s *= s; s *= s;
        float r = 1.0 - clamp(N.z, 0.0, 1.0);
        vA = vec3(1.0, 0.95, 0.86) * s * uGloss + uRim * r * r * uPulse * (0.45 + 0.55 * clamp(N.y * 0.7 + 0.5, 0.0, 1.0));
        #ifndef USE_TEX
          vL *= color;
        #endif
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vL, vA; varying vec2 vUv; uniform sampler2D tMap;
      void main() {
        #ifdef USE_TEX
          vec3 c = texture2D(tMap, vUv).rgb * vL + vA;
        #else
          vec3 c = vL + vA;
        #endif
        gl_FragColor = vec4(sqrt(c), 1.0);
      }`,
  });
}
