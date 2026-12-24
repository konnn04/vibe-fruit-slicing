import * as THREE from 'three';
import { TAU, clamp, fbm, hash2, lerp, noise3, smoothstep } from '../core/math';

/** Màu sRGB 0..255 + độ cao (0..1) dùng làm bump. */
export type Texel = [r: number, g: number, b: number, h: number];
export type SkinFn = (x: number, y: number, z: number, lon: number, lat: number) => Texel;
export type FleshFn = (rho: number, theta: number, x: number, y: number) => Texel;

export const hex = (h: number): [number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
type RGB = readonly [number, number, number];
const mix = (a: RGB, b: RGB, t: number): [number, number, number] => {
  t = clamp(t);
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
};
const T = (c: RGB, h: number, shade = 1): Texel => [c[0] * shade, c[1] * shade, c[2] * shade, h];

/** Đặt true trước khi nướng để dùng texture nhỏ và lọc rẻ (máy không có GPU). */
export const bakeOptions = { low: false };

function bake(w: number, h: number, wrap: boolean, fn: (px: number, py: number) => Texel) {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    return { c, g, d: g.createImageData(w, h) };
  };
  const col = mk(), bmp = mk();
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const t = fn(x, y);
      col.d.data[i] = t[0]; col.d.data[i + 1] = t[1]; col.d.data[i + 2] = t[2]; col.d.data[i + 3] = 255;
      const b = clamp(t[3]) * 255;
      bmp.d.data[i] = bmp.d.data[i + 1] = bmp.d.data[i + 2] = b; bmp.d.data[i + 3] = 255;
    }
  }
  const tex = (o: typeof col, srgb: boolean) => {
    o.g.putImageData(o.d, 0, 0);
    const t = new THREE.CanvasTexture(o.c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) t.wrapS = THREE.RepeatWrapping;
    if (bakeOptions.low) t.minFilter = THREE.LinearMipmapNearestFilter; else t.anisotropy = 4;
    return t;
  };
  return { map: tex(col, true), bump: tex(bmp, false) };
}

export function bakeSkin(fn: SkinFn, w = bakeOptions.low ? 320 : 512, h = w / 2) {
  return bake(w, h, true, (px, py) => {
    const lon = (px / w) * TAU;
    const lat = (0.5 - (py + 0.5) / h) * Math.PI;
    const c = Math.cos(lat);
    return fn(c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon), lon, lat);
  });
}
export function bakeFlesh(fn: FleshFn, s = bakeOptions.low ? 224 : 384) {
  return bake(s, s, false, (px, py) => {
    const x = ((px + 0.5) / s) * 2 - 1, y = 1 - ((py + 0.5) / s) * 2;
    return fn(Math.min(1, Math.hypot(x, y)), Math.atan2(y, x), x, y);
  });
}

/** Điểm rải theo lưới lệch ngẫu nhiên: trả về [khoảng cách tới điểm gần nhất, id]. */
function cells(x: number, y: number, seed: number): [number, number] {
  const xi = Math.floor(x), yi = Math.floor(y);
  let best = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j;
    const dx = cx + 0.15 + 0.7 * hash2(cx, cy, seed) - x, dy = cy + 0.15 + 0.7 * hash2(cx, cy, seed + 1) - y;
    const d = dx * dx + dy * dy;
    if (d < best) { best = d; id = hash2(cx, cy, seed + 2); }
  }
  return [Math.sqrt(best), id];
}

/* ------------------------------------------------------------------ VỎ */

export const skins: Record<string, SkinFn> = {
  watermelon: (x, y, z, lon) => {
    const n = fbm(x * 3, y * 5, z * 3, 3);
    const s = Math.sin(lon * 9 + (n - 0.5) * 7) * 0.5 + 0.5;
    const jag = s + (noise3(x * 14, y * 18, z * 14) - 0.5) * 0.55;
    const c = mix(hex(0x123f1d), hex(0x7fbd4c), smoothstep(0.5, 0.78, jag));
    return T(mix(c, hex(0xd6d873), smoothstep(0.93, 1, Math.abs(y)) * 0.6), 0.5 + n * 0.1, 0.85 + n * 0.3);
  },
  ice: (x, y, z, lon) => {
    const n = fbm(x * 3, y * 5, z * 3, 3);
    const s = Math.sin(lon * 9 + (n - 0.5) * 7) * 0.5 + 0.5 + (noise3(x * 14, y * 18, z * 14) - 0.5) * 0.55;
    const frost = smoothstep(0.55, 0.75, fbm(x * 9, y * 9, z * 9, 3));
    return T(mix(mix(hex(0x1560a8), hex(0x9ee6ff), smoothstep(0.5, 0.78, s)), hex(0xffffff), frost * 0.8), 0.4 + frost * 0.5);
  },
  orange: (x, y, z) => {
    const p = noise3(x * 38, y * 38, z * 38), n = fbm(x * 2, y * 2, z * 2);
    const c = mix(hex(0xff8a0a), hex(0xffa92b), n);
    return T(mix(c, hex(0x7d8f1f), smoothstep(0.93, 1, y) * 0.8), 1 - smoothstep(0.5, 0.85, p) * 0.9, 0.93 + p * 0.09);
  },
  lime: (x, y, z) => {
    const p = noise3(x * 34, y * 34, z * 34), n = fbm(x * 2 + 4, y * 2, z * 2);
    const c = mix(hex(0x4f9a18), hex(0xa7d13a), smoothstep(0.3, 0.75, n));
    return T(mix(c, hex(0xd9d65a), smoothstep(0.9, 1, Math.abs(y)) * 0.6), 1 - smoothstep(0.5, 0.85, p) * 0.8);
  },
  mango: (x, y, z) => {
    const n = fbm(x * 2, y * 2, z * 2);
    const blush = smoothstep(0.1, 0.95, x * 0.55 + y * 0.45 + (n - 0.5) * 0.9 + 0.2);
    const sp = smoothstep(0.8, 0.9, noise3(x * 30, y * 30, z * 30));
    return T(mix(mix(hex(0xffc21c), hex(0xf0561d), blush * 0.85), hex(0xffe9a0), sp * 0.6), 0.5 + n * 0.15);
  },
  dragon: (x, y, z) => {
    const n = fbm(x * 4, y * 4, z * 4);
    return T(mix(hex(0xc4115f), hex(0xff4b93), n), n);
  },
  coconut: (x, y, z) => {
    const f = noise3(x * 26 + y * 2, y * 4, z * 26), n = fbm(x * 3, y * 2, z * 3), f2 = noise3(x * 55, y * 7, z * 55);
    return T(mix(hex(0x4b2a14), hex(0xb07a44), f * 0.6 + f2 * 0.35), f * 0.6 + f2 * 0.4, 0.75 + n * 0.5);
  },
  mangosteen: (x, y, z) => {
    const n = fbm(x * 3, y * 3, z * 3, 4);
    const scar = smoothstep(0.7, 0.82, fbm(x * 9 + 4, y * 9, z * 9));
    return T(mix(mix(hex(0x2d0a24), hex(0x7a2348), n), hex(0xb08058), scar * 0.55), 0.5 + n * 0.2);
  },
  passion: (x, y, z) => {
    const n = fbm(x * 3, y * 3, z * 3), dots = smoothstep(0.82, 0.9, noise3(x * 26, y * 26, z * 26));
    const wr = Math.abs(fbm(x * 7, y * 7, z * 7) - 0.5) * 2;
    return T(mix(mix(hex(0x3c1245), hex(0x8b2f74), n), hex(0xe5b7cf), dots * 0.7), wr);
  },
  strawberry: (() => {
    const N = 150, pts: number[] = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      pts.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
    return (x: number, y: number, z: number): Texel => {
      let d = -1;
      for (let i = 0; i < pts.length; i += 3) d = Math.max(d, x * pts[i]! + y * pts[i + 1]! + z * pts[i + 2]!);
      const a = Math.acos(Math.min(1, d));
      const seed = 1 - smoothstep(0.025, 0.04, a), pit = smoothstep(0.03, 0.12, a);
      const n = fbm(x * 3, y * 3, z * 3);
      const c = mix(mix(hex(0xc90f1c), hex(0xf5303a), n), hex(0xffd9b0), smoothstep(0.8, 1, y) * 0.7);
      return T(mix(c, hex(0xffd65c), seed), pit * 0.8 + seed * 0.45, lerp(0.72, 1, pit) + seed * 0.3);
    };
  })(),
  pineapple: (x, y, z, lon, lat) => {
    const u = (lon / TAU) * 13, v = lat * 3.4;
    const a = u + v, b = u - v;
    const fa = Math.abs(a - Math.round(a)) * 2, fb = Math.abs(b - Math.round(b)) * 2; // 0 ở mép ô
    const e = Math.min(fa, fb);
    const n = fbm(x * 8, y * 8, z * 8);
    const c = mix(hex(0x5e3a10), hex(0xf0a31f), smoothstep(0.05, 0.55, e + n * 0.15));
    const eye = smoothstep(0.78, 0.95, e);
    return T(mix(c, hex(0x7c4a16), eye * 0.8), smoothstep(0, 0.75, e) - eye * 0.2, 0.85 + n * 0.3);
  },
  durian: (x, y, z) => {
    const n = fbm(x * 5, y * 5, z * 5);
    return T(mix(hex(0x4d5a1d), hex(0x8b8f34), n), n);
  },
  star: (x, y, z, lon) => {
    const ridge = Math.pow(Math.abs(Math.cos(lon * 2.5)), 10);
    const n = fbm(x * 4, y * 4, z * 4);
    return T(mix(mix(hex(0xffc400), hex(0xffe45a), n), hex(0xf08a00), ridge * 0.55), 0.5 + n * 0.1);
  },
  chili: (x, y, z) => {
    const n = fbm(x * 2, y * 3, z * 2);
    return T(mix(hex(0xb80a0a), hex(0xff2a12), n), 0.5 + n * 0.1);
  },
  bomb: (x, y, z) => {
    const n = fbm(x * 6, y * 6, z * 6, 4), band = 1 - smoothstep(0.1, 0.12, Math.abs(y));
    const st = Math.sin(Math.atan2(z, x) * 9 + y * 20) > 0 ? 1 : 0;
    return T(mix(mix(hex(0x15151b), hex(0x34343f), n), mix(hex(0xd21f12), hex(0xf6d9a6), st), band), n * 0.5 + band * 0.4);
  },
};

/* ------------------------------------------------------------------ RUỘT */

/** Ruột họ cam chanh: múi, màng trắng, tép mọng. */
const citrus = (rind: number, pulpA: number, pulpB: number, n: number): FleshFn => (rho, th, x, y) => {
  if (rho > 0.945) return T(hex(rind), 0.6);
  const pith = hex(0xfff3d2);
  const k = (th / TAU) * n;
  const d = Math.abs(k - Math.round(k)) * (TAU / n) * rho; // khoảng cách tới màng
  const ves = noise3(Math.cos(th) * 13 * (0.6 + rho) + 20, Math.sin(th) * 13 * (0.6 + rho) + 20, rho * 5);
  const ves2 = noise3(th * 26, rho * 7, 3);
  const pulp = mix(hex(pulpA), hex(pulpB), ves * 0.6 + ves2 * 0.55 - 0.1);
  const mem = smoothstep(0.012, 0.034, d) * smoothstep(0.07, 0.13, rho) * (1 - smoothstep(0.845, 0.885, rho));
  const spark = smoothstep(0.8, 0.95, noise3(x * 30, y * 30, 9)) * 40;
  const c = mix(pith, pulp, mem);
  return [c[0] + spark, c[1] + spark, c[2] + spark * 0.5, 0.35 + mem * (0.3 + ves2 * 0.4)];
};

const seedRing = (rho: number, th: number, r0: number, n: number, phase: number, len: number, wid: number) => {
  const k = (th / TAU) * n + phase, i = Math.round(k);
  const jr = r0 + (hash2(((i % n) + n) % n, n, 5) - 0.5) * 0.1;
  const dx = (rho - jr) / len, dy = ((k - i) * (TAU / n) * rho) / (wid * (1 + dx * 0.35));
  return Math.hypot(dx, dy);
};

const melon = (rind: number, white: number, a: number, b: number, seed: number): FleshFn => (rho, th, x, y) => {
  if (rho > 0.955) return T(hex(rind), 0.6);
  const g = noise3(x * 40, y * 40, 1), n = fbm(x * 4, y * 4, 2);
  let c = mix(hex(a), hex(b), n * 0.7 + g * 0.35);
  c = mix(c, hex(white), smoothstep(0.8, 0.9, rho));
  c = mix(c, hex(rind), smoothstep(0.92, 0.955, rho) * 0.55);
  const s = Math.min(seedRing(rho, th, 0.62, 11, 0, 0.062, 0.03), seedRing(rho, th, 0.36, 7, 0.4, 0.055, 0.027));
  if (s < 1) return T(mix(hex(seed), hex(0xffffff), smoothstep(0.55, 0, Math.hypot(s, 0)) * 0.12), 0.95);
  return T(c, 0.35 + g * 0.45, s < 1.35 ? 0.8 : 1);
};

export const fleshes: Record<string, FleshFn> = {
  watermelon: melon(0x1c5a25, 0xeef6c8, 0xe81f35, 0xff5a5c, 0x1a0d0a),
  ice: melon(0x2b82c9, 0xf2fdff, 0x3fc3f5, 0xb5f1ff, 0x0b3f78),
  orange: citrus(0xff8a0a, 0xff7a00, 0xffb637, 10),
  lime: citrus(0x5fa51c, 0x9ccf2f, 0xdcf08a, 9),
  mango: (rho, th, x, y) => {
    if (rho > 0.96) return T(hex(0xf6a01c), 0.6);
    const f = noise3(th * 14, rho * 3, 4), n = fbm(x * 5, y * 5, 3);
    const c = mix(hex(0xff9d0f), hex(0xffc93e), f * 0.5 + n * 0.5);
    const pit = Math.hypot(x / 0.5, y / 0.2) + (noise3(x * 9, y * 9, 2) - 0.5) * 0.12;
    if (pit < 1) return T(mix(hex(0xf8e2a4), hex(0xc79a4a), noise3(x * 5, y * 40, 1) * 0.8), 0.7 + 0.3 * noise3(x * 5, y * 40, 1));
    return T(mix(c, hex(0xe87f06), 1 - smoothstep(1, 1.35, pit)), 0.4 + f * 0.3);
  },
  dragon: (rho, _t, x, y) => {
    if (rho > 0.9) return T(mix(hex(0xff5fa5), hex(0xc4115f), smoothstep(0.9, 0.98, rho)), 0.6);
    const [d, id] = cells(x * 13, y * 13, 11);
    const c = mix(hex(0xfdfbfa), hex(0xffc4dc), smoothstep(0.74, 0.9, rho));
    const r = 0.17 + id * 0.1;
    if (d < r && rho < 0.84) return T(hex(0x17110f), 0.95);
    return T(c, 0.45 + 0.2 * noise3(x * 20, y * 20, 1), d < r + 0.1 ? 0.88 : 1);
  },
  coconut: (rho, th, x, y) => {
    if (rho > 0.93) return T(mix(hex(0x6b4020), hex(0xa06c3a), noise3(th * 40, rho * 9, 1)), noise3(th * 40, rho * 20, 1));
    if (rho > 0.87) return T(hex(0x2e180b), 0.4);
    if (rho > 0.58) return T(mix(hex(0xe9e6dc), hex(0xffffff), smoothstep(0.58, 0.66, rho)), 0.8);
    const w = fbm(x * 3, y * 3, 1);
    return T(mix(hex(0x6f8d94), hex(0xc6d9da), smoothstep(-0.4, 0.5, -y + x * 0.5) * 0.7 + w * 0.3), 0.1);
  },
  mangosteen: (rho, th, x, y) => {
    const wob = 0.6 + (noise3(Math.cos(th) * 2 + 5, Math.sin(th) * 2 + 5, 1) - 0.5) * 0.03;
    const n = noise3(x * 18, y * 18, 2);
    if (rho > 0.95) return T(hex(0x3c1030), 0.6);
    if (rho > wob) return T(mix(hex(0xb0355a), hex(0x6b173c), smoothstep(wob, 0.95, rho) + (n - 0.5) * 0.4), 0.5 + n * 0.3);
    const k = (th / TAU) * 6, d = Math.abs(k - Math.round(k)) * (TAU / 6) * rho;
    const seg = smoothstep(0.012, 0.09, d) * smoothstep(wob, wob - 0.09, rho);
    return T(mix(hex(0xc98a9d), hex(0xfffdf6), seg), 0.2 + seg * 0.75);
  },
  passion: (rho, _t, x, y) => {
    if (rho > 0.93) return T(hex(0x5d1f56), 0.6);
    if (rho > 0.8) return T(mix(hex(0xfff2dc), hex(0xe2a5bd), smoothstep(0.84, 0.93, rho)), 0.7);
    const [d] = cells(x * 5.2, y * 5.2, 31);
    const c = mix(hex(0xf08a00), hex(0xffcf2e), smoothstep(0.2, 0.62, d));
    if (d < 0.2) return T(hex(0x1b1310), 1);
    return T(c, 0.75 - d * 0.6, 0.85 + noise3(x * 12, y * 12, 3) * 0.25);
  },
  strawberry: (rho, th, x, y) => {
    if (rho > 0.95) return T(hex(0xd4141f), 0.6);
    const f = noise3(Math.cos(th) * 12 + 20, Math.sin(th) * 12 + 20, rho * 2);
    let c = mix(hex(0xfff0e6), hex(0xff6f6a), smoothstep(0.05, 0.42, rho + (f - 0.5) * 0.25));
    c = mix(c, hex(0xe3202b), smoothstep(0.45, 0.92, rho));
    return T(mix(c, hex(0xffe5dc), smoothstep(0.62, 0.85, f) * (1 - rho) * 0.8), 0.4 + f * 0.4 + 0.1 * noise3(x * 30, y * 30, 1));
  },
  pineapple: (rho, th, x, y) => {
    if (rho > 0.93) return T(mix(hex(0xa8701c), hex(0x5e3a10), noise3(th * 12, 1, 1)), noise3(th * 12, 1, 1));
    const f = noise3(Math.cos(th) * 16 + 30, Math.sin(th) * 16 + 30, rho * 2.5), g = noise3(x * 28, y * 28, 5);
    let c = mix(hex(0xffcf26), hex(0xffe873), f * 0.8 + g * 0.2);
    c = mix(c, hex(0xfff3b0), 1 - smoothstep(0.17, 0.25, rho));
    return T(mix(c, hex(0xe59a12), smoothstep(0.78, 0.93, rho) * 0.7), 0.3 + f * 0.6);
  },
  durian: (rho, th, x, y) => {
    if (rho > 0.95) return T(hex(0x747a2a), 0.6);
    const k = (th / TAU) * 5, i = Math.round(k), a = (k - i) * (TAU / 5);
    const lx = rho * Math.cos(a) - 0.5, ly = rho * Math.sin(a);
    const lobe = Math.hypot(lx / 0.27, ly / 0.19);
    const n = fbm(x * 6, y * 6, 2);
    if (lobe < 1) return T(mix(hex(0xffd23f), hex(0xffef9e), n * 0.8 + (1 - lobe) * 0.3), 0.95 - lobe * 0.4);
    return T(mix(hex(0xfff6d8), hex(0xcfc27a), smoothstep(0.8, 0.95, rho) + (n - 0.5) * 0.4), 0.35 + n * 0.2, lobe < 1.16 ? 0.78 : 1);
  },
  star: (rho, th, x, y) => {
    if (rho > 0.95) return T(hex(0xffc400), 0.6);
    const n = fbm(x * 6, y * 6, 3), k = (th / TAU) * 5, a = (k - Math.round(k)) * (TAU / 5);
    const sd = Math.hypot((rho - 0.3) / 0.12, (a * rho) / 0.035);
    if (sd < 1) return T(hex(0x9a5a12), 0.9);
    return T(mix(hex(0xfff0a0), hex(0xffd21e), n * 0.6 + rho * 0.4), 0.4 + n * 0.3);
  },
  chili: (rho, _t, x, y) => {
    if (rho > 0.7) return T(mix(hex(0xff5a35), hex(0xd01010), smoothstep(0.7, 0.95, rho)), 0.7);
    const [d] = cells(x * 5, y * 5, 7);
    return d < 0.26 ? T(hex(0xffe7a8), 1) : T(hex(0xc23a1c), 0.2);
  },
  bomb: () => T(hex(0x111111), 0.5),
};
