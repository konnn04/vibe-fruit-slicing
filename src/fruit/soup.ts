import * as THREE from 'three';
import { TAU } from '../core/math';

/**
 * "Triangle soup": lưới tam giác không index, mỗi đỉnh 11 số
 * [pos.xyz, normal.xyz, uv.xy, color.rgb]. Dạng này rất tiện để cắt.
 *  - rind  : vỏ
 *  - flesh : mặt cắt (ruột)
 *  - extra : lá, cuống, gai (không cắt nhỏ, chỉ chia về một phía)
 */
export const STRIDE = 11;
export const TRI = STRIDE * 3;
export interface Soup { rind: Float32Array; flesh: Float32Array; extra: Float32Array }

export function toGeometry(s: Soup): THREE.BufferGeometry {
  const data = new Float32Array(s.rind.length + s.flesh.length + s.extra.length);
  data.set(s.rind, 0);
  data.set(s.flesh, s.rind.length);
  data.set(s.extra, s.rind.length + s.flesh.length);
  const ib = new THREE.InterleavedBuffer(data, STRIDE);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 6));
  g.setAttribute('color', new THREE.InterleavedBufferAttribute(ib, 3, 8));
  let o = 0;
  [s.rind, s.flesh, s.extra].forEach((a, i) => {
    const n = a.length / STRIDE;
    if (n) g.addGroup(o, n, i);
    o += n;
  });
  // Bao cầu cố định: đủ dùng, khỏi phải tính lại cho từng mảnh.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  return g;
}

export type ShapeFn = (x: number, y: number, z: number, lon: number) => [number, number, number];

/** Dựng vỏ từ mặt cầu UV rồi nắn theo `shape`. */
export function buildRind(shape: ShapeFn, radius: number, seg = 44, rings = 28): Float32Array {
  const w = seg + 1, P: THREE.Vector3[] = [], N: THREE.Vector3[] = [];
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
    const lon = (i / seg) * TAU, lat = (0.5 - j / rings) * Math.PI, c = Math.cos(lat);
    const p = shape(c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon), lon);
    P.push(new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(radius));
    N.push(new THREE.Vector3());
  }
  const tris: [number, number, number][] = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
    if (j > 0) tris.push([a, b, d]);
    if (j < rings - 1) tris.push([a, d, c]);
  }
  for (const [a, b, c] of tris) {
    e1.subVectors(P[b]!, P[a]!); e2.subVectors(P[c]!, P[a]!); e1.cross(e2);
    N[a]!.add(e1); N[b]!.add(e1); N[c]!.add(e1);
  }
  for (let j = 0; j <= rings; j++) { // hàn đường nối kinh tuyến
    const a = N[j * w]!, b = N[j * w + seg]!;
    a.add(b); b.copy(a);
  }
  for (const j of [0, rings]) { // hàn hai cực
    const s = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) s.add(N[j * w + i]!);
    for (let i = 0; i <= seg; i++) N[j * w + i]!.copy(s);
  }
  N.forEach((n) => n.normalize());
  const out = new Float32Array(tris.length * TRI);
  let o = 0;
  for (const t of tris) for (const k of t) {
    const p = P[k]!, n = N[k]!;
    out.set([p.x, p.y, p.z, n.x, n.y, n.z, (k % w) / seg, 1 - Math.floor(k / w) / rings, 1, 1, 1], o);
    o += STRIDE;
  }
  return out;
}

export function concat(list: Float32Array[]): Float32Array {
  const out = new Float32Array(list.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of list) { out.set(a, o); o += a.length; }
  return out;
}

const pushTri = (out: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ca: THREE.Color, cb: THREE.Color, cc: THREE.Color) => {
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  for (const [p, k] of [[a, ca], [b, cb], [c, cc]] as const) out.push(p.x, p.y, p.z, n.x, n.y, n.z, 0, 0, k.r, k.g, k.b);
};

/** Lá cong mọc theo hướng `dir` từ gốc `at`, ngả ra theo `out`. */
export function leaf(at: THREE.Vector3, dir: THREE.Vector3, bend: THREE.Vector3, len: number, wid: number, c0: number, c1: number, fold = 0.25): Float32Array {
  const out: number[] = [], S = 5;
  const side = new THREE.Vector3().crossVectors(dir, bend).normalize();
  const col0 = new THREE.Color(c0), col1 = new THREE.Color(c1);
  const pt = (t: number) => at.clone().addScaledVector(dir, len * t).addScaledVector(bend, len * t * t);
  const half = (t: number) => wid * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) * (1 - t * 0.3);
  for (let i = 0; i < S; i++) {
    const t0 = i / S, t1 = (i + 1) / S;
    const m0 = pt(t0).addScaledVector(bend, wid * fold), m1 = pt(t1).addScaledVector(bend, wid * fold);
    const w0 = half(t0), w1 = i === S - 1 ? 0 : half(t1);
    const k0 = col0.clone().lerp(col1, t0), k1 = col0.clone().lerp(col1, t1);
    for (const s of [-1, 1]) {
      const a = pt(t0).addScaledVector(side, w0 * s), b = pt(t1).addScaledVector(side, w1 * s);
      if (s > 0) { pushTri(out, m0, a, b, k0, k0, k1); pushTri(out, m0, b, m1, k0, k1, k1); }
      else { pushTri(out, m0, b, a, k0, k1, k0); pushTri(out, m0, m1, b, k0, k1, k1); }
    }
  }
  return new Float32Array(out);
}

/** Hình nón/cụt: gai sầu riêng, cuống, ngòi bom. */
export function cone(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number, c0: number, c1: number): Float32Array {
  const out: number[] = [];
  const ax = new THREE.Vector3().subVectors(b, a).normalize();
  const u = new THREE.Vector3(Math.abs(ax.y) > 0.9 ? 1 : 0, Math.abs(ax.y) > 0.9 ? 0 : 1, 0).cross(ax).normalize();
  const v = new THREE.Vector3().crossVectors(ax, u);
  const k0 = new THREE.Color(c0), k1 = new THREE.Color(c1);
  const at = (o: THREE.Vector3, r: number, i: number) => {
    const t = (i / sides) * TAU;
    return o.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r);
  };
  for (let i = 0; i < sides; i++) {
    const p0 = at(a, r0, i), p1 = at(a, r0, i + 1), q0 = at(b, r1, i), q1 = at(b, r1, i + 1);
    if (r1 > 0) { pushTri(out, p0, p1, q1, k0, k0, k1); pushTri(out, p0, q1, q0, k0, k1, k1); pushTri(out, b, q0, q1, k1, k1, k1); }
    else pushTri(out, p0, p1, b, k0, k0, k1);
  }
  return new Float32Array(out);
}
