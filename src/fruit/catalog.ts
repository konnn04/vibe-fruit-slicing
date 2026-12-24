import * as THREE from 'three';
import { TAU } from '../core/math';
import { buildRind, concat, cone, leaf, type ShapeFn, type Soup } from './soup';
import { lightMaterial } from '../render/lightMaterial';
import { bakeFlesh, bakeOptions, bakeSkin, fleshes, skins } from './textures';

export type FruitId =
  | 'watermelon' | 'orange' | 'lime' | 'mango' | 'dragon' | 'coconut' | 'mangosteen'
  | 'passion' | 'strawberry' | 'pineapple' | 'durian' | 'star' | 'chili' | 'ice' | 'bomb';

export type SliceSound = 'juicy' | 'soft' | 'hard' | 'ice' | 'crisp';

export interface FruitSpec {
  id: FruitId;
  name: string;
  radius: number;
  points: number;
  /** Màu nước quả (tuyến tính hoá khi dùng). */
  juice: number;
  juice2: number;
  /** Lượng nước bắn ra. */
  wet: number;
  seed?: number;
  sound: SliceSound;
  rim: number;
  gloss: number;
  rough: number;
  bump: number;
}

export const SPECS: Record<FruitId, FruitSpec> = {
  watermelon: { id: 'watermelon', name: 'Dưa hấu', radius: 1.22, points: 10, juice: 0xf01f35, juice2: 0xff6b6b, wet: 1.6, seed: 0x1a0d0a, sound: 'juicy', rim: 0x9cd46a, gloss: 0.6, rough: 0.42, bump: 1.5 },
  orange: { id: 'orange', name: 'Cam', radius: 0.86, points: 10, juice: 0xff8a00, juice2: 0xffc04a, wet: 1.2, sound: 'juicy', rim: 0xffb84d, gloss: 0.35, rough: 0.45, bump: 1.1 },
  lime: { id: 'lime', name: 'Chanh', radius: 0.68, points: 15, juice: 0xb7e32c, juice2: 0xe8f8a0, wet: 0.9, sound: 'juicy', rim: 0xd6f57a, gloss: 0.4, rough: 0.42, bump: 0.9 },
  mango: { id: 'mango', name: 'Xoài', radius: 1.0, points: 10, juice: 0xffa81a, juice2: 0xffd45e, wet: 1.1, sound: 'soft', rim: 0xffd27a, gloss: 0.5, rough: 0.4, bump: 0.8 },
  dragon: { id: 'dragon', name: 'Thanh long', radius: 0.98, points: 10, juice: 0xff2f86, juice2: 0xffd3e6, wet: 1.1, seed: 0x120c0c, sound: 'soft', rim: 0xff9cc8, gloss: 0.3, rough: 0.5, bump: 2 },
  coconut: { id: 'coconut', name: 'Dừa', radius: 0.98, points: 15, juice: 0xd8ecec, juice2: 0xffffff, wet: 1.3, sound: 'hard', rim: 0xe0b483, gloss: 0, rough: 0.95, bump: 3 },
  mangosteen: { id: 'mangosteen', name: 'Măng cụt', radius: 0.8, points: 15, juice: 0xb0305f, juice2: 0xffeef3, wet: 0.9, sound: 'soft', rim: 0xd07ab4, gloss: 0.4, rough: 0.5, bump: 1 },
  passion: { id: 'passion', name: 'Chanh dây', radius: 0.74, points: 15, juice: 0xffa800, juice2: 0xffdb4d, wet: 1.1, seed: 0x15100c, sound: 'juicy', rim: 0xd394e0, gloss: 0.4, rough: 0.5, bump: 1.5 },
  strawberry: { id: 'strawberry', name: 'Dâu', radius: 0.74, points: 15, juice: 0xe8152a, juice2: 0xff7a7a, wet: 0.9, sound: 'soft', rim: 0xff9a8a, gloss: 0.7, rough: 0.32, bump: 4 },
  pineapple: { id: 'pineapple', name: 'Khóm', radius: 0.98, points: 10, juice: 0xffcb1f, juice2: 0xffef9a, wet: 1.2, sound: 'crisp', rim: 0xffd873, gloss: 0.1, rough: 0.7, bump: 9 },
  durian: { id: 'durian', name: 'Sầu riêng', radius: 1.5, points: 10, juice: 0xffd23f, juice2: 0xfff3b8, wet: 1.8, sound: 'hard', rim: 0xd9dd6a, gloss: 0, rough: 0.8, bump: 2 },
  star: { id: 'star', name: 'Khế vàng', radius: 0.95, points: 20, juice: 0xffc21a, juice2: 0xfff0a0, wet: 1.0, sound: 'crisp', rim: 0xffd84a, gloss: 1, rough: 0.2, bump: 0.6 },
  chili: { id: 'chili', name: 'Ớt hiểm', radius: 0.95, points: 20, juice: 0xff2a10, juice2: 0xff9a4a, wet: 0.7, seed: 0xffe7a8, sound: 'crisp', rim: 0xff7a4a, gloss: 1, rough: 0.18, bump: 0.6 },
  ice: { id: 'ice', name: 'Dưa băng', radius: 1.05, points: 20, juice: 0x4fd0ff, juice2: 0xe0fbff, wet: 1.3, sound: 'ice', rim: 0xaef0ff, gloss: 1, rough: 0.15, bump: 3 },
  bomb: { id: 'bomb', name: 'Bom', radius: 0.92, points: 0, juice: 0x222222, juice2: 0x222222, wet: 0, sound: 'hard', rim: 0xff3a1c, gloss: 0.3, rough: 0.5, bump: 1 },
};

export const COMMON: FruitId[] = ['watermelon', 'orange', 'lime', 'mango', 'dragon', 'coconut', 'mangosteen', 'passion', 'strawberry', 'pineapple'];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ell = (a: number, b: number, c: number): ShapeFn => (x, y, z) => [x * a, y * b, z * c];
/** Phân bố đều n điểm trên mặt cầu. */
const fib = (n: number) => Array.from({ length: n }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return V(Math.cos(a) * r, y, Math.sin(a) * r);
});

function buildShape(id: FruitId, R: number): Soup {
  const extra: Float32Array[] = [];
  let shape: ShapeFn = ell(1, 1, 1), seg = 44, rings = 28;
  const up = V(0, 1, 0);
  const stem = (y: number, len: number, r: number, c0 = 0x5b6b22, c1 = 0x8a6a3a) =>
    extra.push(cone(V(0, y * R, 0), V(0.06 * R, (y + len) * R, 0), r * R, r * 0.75 * R, 7, c0, c1));
  const calyx = (n: number, y: number, len: number, wid: number, lift: number, c0: number, c1: number, r0 = 0.05) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, o = V(Math.cos(a), 0, Math.sin(a));
      extra.push(leaf(o.clone().multiplyScalar(r0 * R).setY(y * R), o.clone().setY(lift).normalize(), up.clone().multiplyScalar(lift > 0 ? -0.35 : 0.2), len * R, wid * R, c0, c1));
    }
  };

  switch (id) {
    case 'watermelon': case 'ice': shape = ell(0.95, 1.14, 0.95); stem(1.1, 0.16, 0.05); break;
    case 'orange':
      shape = (x, y, z) => { const k = 1 - 0.07 * Math.exp(-(1 - y) * 40); return [x, y * 0.95 * k, z]; };
      calyx(5, 0.89, 0.14, 0.05, 0.1, 0x55701c, 0x3f5a16); break;
    case 'lime': shape = (x, y, z) => [x * 0.94, y * (1.06 + 0.12 * Math.pow(Math.abs(y), 8)), z * 0.94]; stem(1.15, 0.06, 0.06); break;
    case 'mango': shape = (x, y, z) => [x * 0.84 + 0.17 * y * y - 0.06, y * 1.14, z * 0.72]; stem(1.08, 0.14, 0.05); break;
    case 'dragon': {
      shape = ell(0.86, 1.08, 0.86);
      for (const p of fib(30)) {
        if (p.y > 0.9) continue;
        const at = V(p.x * 0.84, p.y * 1.05, p.z * 0.84).multiplyScalar(R);
        const dir = p.clone().multiplyScalar(0.55).add(V(0, 0.75, 0)).normalize();
        extra.push(leaf(at, dir, p.clone().multiplyScalar(0.35), 0.52 * R, 0.17 * R, 0xf0297c, 0x8fc63a));
      }
      calyx(8, 1.0, 0.55, 0.12, 1.6, 0xf0297c, 0x8fc63a, 0.16); break;
    }
    case 'coconut': shape = (x, y, z, lon) => { const k = 1 + 0.035 * Math.cos(lon * 3) * (1 - y * y); return [x * k, y * 1.04, z * k]; }; break;
    case 'mangosteen': shape = ell(1, 0.88, 1); calyx(4, 0.84, 0.46, 0.25, 0.12, 0x6f8c33, 0x9aa648); stem(0.84, 0.24, 0.09, 0x6f8c33); break;
    case 'passion': shape = ell(0.97, 1.03, 0.97); stem(1.0, 0.12, 0.05); break;
    case 'strawberry':
      shape = (x, y, z) => { const w = 0.42 + 0.58 * Math.pow((y + 1) / 2, 0.55); return [x * w, y * 1.12, z * w]; };
      calyx(9, 1.07, 0.52, 0.12, 0.22, 0x3f8a22, 0x7cc23c); stem(1.08, 0.22, 0.05, 0x5c9a2c, 0x7cc23c); break;
    case 'pineapple': {
      seg = 52; rings = 34;
      shape = (x, y, z, lon) => {
        const lat = Math.asin(y), u = (lon / TAU) * 13, v = lat * 3.4;
        const f = (q: number) => Math.abs(q - Math.round(q)) * 2;
        const k = 1 + 0.045 * Math.min(f(u + v), f(u - v));
        const s = Math.pow(1 - y * y, -0.12);
        return [x * 0.8 * k * Math.min(s, 1.4), y * 1.1, z * 0.8 * k * Math.min(s, 1.4)];
      };
      for (let ring = 0; ring < 4; ring++) for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + ring * 0.6, o = V(Math.cos(a), 0, Math.sin(a));
        const lift = 0.55 + ring * 0.75;
        extra.push(leaf(o.clone().multiplyScalar(0.1 * R).setY((1.02 + ring * 0.03) * R), o.clone().setY(lift).normalize(), o.clone().multiplyScalar(0.3), (0.6 + ring * 0.13) * R, 0.09 * R, 0x2f6b2a, 0x9cc25a, 0.5));
      }
      break;
    }
    case 'durian':
      shape = (x, y, z, lon) => { const k = 0.86 * (1 + 0.05 * Math.cos(lon * 5) * (1 - y * y)); return [x * k, y * 0.98, z * k]; };
      for (const p of fib(210)) {
        const k = 0.86 * (1 + 0.05 * Math.cos(Math.atan2(p.z, p.x) * 5) * (1 - p.y * p.y));
        const at = V(p.x * k, p.y * 0.98, p.z * k).multiplyScalar(R * 0.97);
        extra.push(cone(at, at.clone().addScaledVector(p, 0.23 * R), 0.115 * R, 0, 5, 0x5c6a20, 0xd6cf6e));
      }
      stem(0.95, 0.35, 0.1, 0x6a5a2a, 0x8a7a4a); break;
    case 'star':
      seg = 90;
      shape = (x, y, z, lon) => { const k = 0.52 + 0.55 * Math.pow(Math.abs(Math.cos(lon * 2.5)), 1.5); return [x * k, y * 1.18, z * k]; };
      stem(1.14, 0.12, 0.05); break;
    case 'chili':
      shape = (x, y, z) => { const w = 0.1 + 0.3 * Math.pow((y + 1) / 2, 0.6); return [x * w - 0.3 * y * y + 0.12, y * 1.2, z * w]; };
      extra.push(cone(V(-0.18 * R, 1.12 * R, 0), V(-0.42 * R, 1.62 * R, 0), 0.13 * R, 0.05 * R, 7, 0x3f8a22, 0x6fb23a)); break;
    case 'bomb':
      extra.push(cone(V(0, 0.93 * R, 0), V(0, 1.14 * R, 0), 0.26 * R, 0.24 * R, 14, 0x8a5a1c, 0xe0b050));
      extra.push(cone(V(0, 1.12 * R, 0), V(0.14 * R, 1.4 * R, 0), 0.05 * R, 0.04 * R, 6, 0xc9a878, 0xc9a878));
      extra.push(cone(V(0.14 * R, 1.4 * R, 0), V(0.36 * R, 1.55 * R, 0), 0.04 * R, 0.035 * R, 6, 0xc9a878, 0xc9a878)); break;
  }
  if (bakeOptions.low) { seg = Math.round(seg * 0.7); rings = Math.round(rings * 0.7); }
  return { rind: buildRind(shape, R, seg, rings), flesh: new Float32Array(0), extra: concat(extra) };
}

/** Viền sáng kiểu "rim light" giúp quả tách khỏi nền sơn mài tối. */
function addRim<M extends THREE.Material>(m: M, color: number, k: number, pulse?: { value: number }, self = 0): M {
  const uRim = { value: new THREE.Color(color).multiplyScalar(k) };
  const uPulse = pulse ?? { value: 1 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = uRim;
    s.uniforms.uPulse = uPulse;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;\nuniform float uPulse;')
      .replace('#include <opaque_fragment>', `
        float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
        outgoingLight += diffuseColor.rgb * ${self.toFixed(2)};
        outgoingLight += uRim * rimF * uPulse * (0.45 + 0.55 * clamp(normal.y * 0.7 + 0.5, 0.0, 1.0));
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rim' + self;
  return m;
}

/** `materials` là mảng đang dùng, mọi mesh trỏ chung vào nó nên đổi phần tử là đổi hết. */
export interface FruitAsset { spec: FruitSpec; soup: Soup; materials: THREE.Material[]; full: THREE.Material[]; light: THREE.Material[] }
let useLight = false;
export function setLightMaterials(v: boolean) {
  useLight = v;
  for (const a of cache.values()) (v ? a.light : a.full).forEach((m, i) => { a.materials[i] = m; });
}
export const bombPulse = { value: 1 };
export const magicPulse = { value: 1 };

const cache = new Map<FruitId, FruitAsset>();
export function getFruit(id: FruitId): FruitAsset {
  let a = cache.get(id);
  if (a) return a;
  const spec = SPECS[id];
  const skin = bakeSkin(skins[id]!), flesh = bakeFlesh(fleshes[id]!);
  const magic = id === 'star' || id === 'chili' || id === 'ice';
  const pulse = id === 'bomb' ? bombPulse : magic ? magicPulse : undefined;
  const skinMat = addRim(new THREE.MeshPhysicalMaterial({
    map: skin.map, bumpMap: skin.bump, bumpScale: spec.bump, roughness: spec.rough,
    clearcoat: spec.gloss, clearcoatRoughness: 0.18, metalness: id === 'star' ? 0.25 : 0,
    ...(magic ? { emissiveMap: skin.map, emissive: 0xffffff, emissiveIntensity: 0.16 } : {}),
  }), spec.rim, id === 'bomb' ? 1.0 : magic ? 1.8 : 0.75, pulse);
  const fleshMat = addRim(new THREE.MeshPhysicalMaterial({
    map: flesh.map, bumpMap: flesh.bump, bumpScale: 2.2, roughness: 0.34,
    clearcoat: spec.wet > 0.8 ? 0.85 : 0.3, clearcoatRoughness: 0.12,
    // Phát sáng nhẹ theo chính màu ruột, giả lập ánh sáng xuyên qua thịt quả
    emissiveMap: flesh.map, emissive: 0xffffff, emissiveIntensity: magic ? 0.22 : 0.26,
  }), spec.juice2, 0.25);
  const extraMat = addRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), spec.rim, 0.3, undefined, 0.3);
  const light = [
    lightMaterial({ map: skin.map, rim: spec.rim, rimK: id === 'bomb' ? 0.8 : magic ? 1 : 0.42, gloss: 0.12 + spec.gloss * 0.6, self: magic ? 0.2 : 0.04, pulse }),
    lightMaterial({ map: flesh.map, rim: spec.juice2, rimK: 0.12, gloss: 0.25, self: 0.24 }),
    lightMaterial({ rim: spec.rim, rimK: 0.2, gloss: 0.1, self: 0.22, doubleSide: true }),
  ];
  a = { spec, soup: buildShape(id, spec.radius), materials: [], full: [skinMat, fleshMat, extraMat], light };
  a.materials.push(...(useLight ? a.light : a.full));
  cache.set(id, a);
  return a;
}
