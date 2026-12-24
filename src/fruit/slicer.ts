import * as THREE from 'three';
import { STRIDE, TRI, type Soup } from './soup';

/** Bộ đệm tự nở, tái sử dụng giữa các nhát chém để không tạo rác. */
class Writer {
  buf = new Float32Array(1 << 17);
  n = 0;
  reset() { this.n = 0; }
  private room(k: number) {
    if (this.n + k <= this.buf.length) return;
    const b = new Float32Array(this.buf.length * 2);
    b.set(this.buf); this.buf = b;
  }
  tri(src: Float32Array, o: number) {
    this.room(TRI);
    for (let i = 0; i < TRI; i++) this.buf[this.n + i] = src[o + i]!;
    this.n += TRI;
  }
  vert(src: ArrayLike<number>, o = 0) {
    this.room(STRIDE);
    for (let i = 0; i < STRIDE; i++) this.buf[this.n + i] = src[o + i]!;
    this.n += STRIDE;
  }
  out() { return this.buf.slice(0, this.n); }
}
const W = [new Writer(), new Writer(), new Writer(), new Writer(), new Writer(), new Writer()] as const;
const va = new Float32Array(STRIDE), vb = new Float32Array(STRIDE);

const cutEdge = (src: Float32Array, a: number, b: number, da: number, db: number, out: Float32Array) => {
  const t = da / (da - db);
  for (let i = 0; i < STRIDE; i++) out[i] = src[a + i]! + (src[b + i]! - src[a + i]!) * t;
};

export interface SliceResult {
  /** Hai nửa, gốc toạ độ đã dời về tâm của từng nửa. */
  parts: [{ soup: Soup; center: THREE.Vector3 }, { soup: Soup; center: THREE.Vector3 }];
}

/**
 * Cắt lưới bởi mặt phẳng n·p = d (hệ toạ độ của vật) và vá kín mặt cắt.
 * Mặt cắt được tô bằng toạ độ cực (tâm → vỏ), nên cắt góc nào ruột cũng đúng kiểu quả đó.
 */
export function slice(s: Soup, n: THREE.Vector3, d: number): SliceResult | null {
  W.forEach((w) => w.reset());
  // Mỗi đoạn trên mép cắt: ax ay az bx by bz rho
  const seg: number[] = [];

  ([s.rind, s.flesh] as const).forEach((src, g) => {
    const P = W[g === 0 ? 0 : 1]!, N = W[g === 0 ? 3 : 4]!;
    const rim = g === 0 ? 1 : 0.7;
    for (let o = 0; o < src.length; o += TRI) {
      const o1 = o + STRIDE, o2 = o1 + STRIDE;
      const d0 = src[o]! * n.x + src[o + 1]! * n.y + src[o + 2]! * n.z - d;
      const d1 = src[o1]! * n.x + src[o1 + 1]! * n.y + src[o1 + 2]! * n.z - d;
      const d2 = src[o2]! * n.x + src[o2 + 1]! * n.y + src[o2 + 2]! * n.z - d;
      const s0 = d0 >= 0, s1 = d1 >= 0, s2 = d2 >= 0;
      if (s0 === s1 && s1 === s2) { (s0 ? P : N).tri(src, o); continue; }
      // Xoay để đỉnh A là đỉnh nằm lẻ một phía
      let A = o, B = o1, C = o2, dA = d0, dB = d1, dC = d2, sA = s0;
      if (s1 !== s0 && s1 !== s2) { A = o1; B = o2; C = o; dA = d1; dB = d2; dC = d0; sA = s1; }
      else if (s2 !== s0 && s2 !== s1) { A = o2; B = o; C = o1; dA = d2; dB = d0; dC = d1; sA = s2; }
      cutEdge(src, A, B, dA, dB, va);
      cutEdge(src, A, C, dA, dC, vb);
      const one = sA ? P : N, two = sA ? N : P;
      one.vert(src, A); one.vert(va); one.vert(vb);
      two.vert(va); two.vert(src, B); two.vert(src, C);
      two.vert(va); two.vert(src, C); two.vert(vb);
      seg.push(va[0]!, va[1]!, va[2]!, vb[0]!, vb[1]!, vb[2]!, rim);
    }
  });
  if (seg.length < 21 || !W[0].n || !W[3].n) return null;

  // Tâm mặt cắt, trọng số theo độ dài đoạn
  let cx = 0, cy = 0, cz = 0, L = 0;
  for (let i = 0; i < seg.length; i += 7) {
    const l = Math.hypot(seg[i]! - seg[i + 3]!, seg[i + 1]! - seg[i + 4]!, seg[i + 2]! - seg[i + 5]!);
    cx += (seg[i]! + seg[i + 3]!) * 0.5 * l; cy += (seg[i + 1]! + seg[i + 4]!) * 0.5 * l; cz += (seg[i + 2]! + seg[i + 5]!) * 0.5 * l;
    L += l;
  }
  if (L < 1e-5) return null;
  cx /= L; cy /= L; cz /= L;
  const u = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  u.addScaledVector(n, -u.dot(n)).normalize();
  const v = new THREE.Vector3().crossVectors(n, u);

  const vert = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1];
  const put = (w: Writer, x: number, y: number, z: number, rho: number, sgn: number) => {
    const px = x - cx, py = y - cy, pz = z - cz;
    const a = px * u.x + py * u.y + pz * u.z, b = px * v.x + py * v.y + pz * v.z;
    const r = Math.hypot(a, b) || 1;
    vert[0] = x; vert[1] = y; vert[2] = z;
    vert[3] = n.x * sgn; vert[4] = n.y * sgn; vert[5] = n.z * sgn;
    vert[6] = 0.5 + (0.5 * rho * a) / r; vert[7] = 0.5 + (0.5 * rho * b) / r;
    w.vert(vert);
  };
  for (let i = 0; i < seg.length; i += 7) {
    let ax = seg[i]!, ay = seg[i + 1]!, az = seg[i + 2]!, bx = seg[i + 3]!, by = seg[i + 4]!, bz = seg[i + 5]!;
    const rho = seg[i + 6]!;
    const nx = (ay - cy) * (bz - cz) - (az - cz) * (by - cy);
    const ny = (az - cz) * (bx - cx) - (ax - cx) * (bz - cz);
    const nz = (ax - cx) * (by - cy) - (ay - cy) * (bx - cx);
    if (nx * n.x + ny * n.y + nz * n.z < 0) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; [az, bz] = [bz, az]; }
    // Nửa dương có mặt cắt quay về -n, nửa âm quay về +n
    put(W[4], cx, cy, cz, 0, 1); put(W[4], ax, ay, az, rho, 1); put(W[4], bx, by, bz, rho, 1);
    put(W[1], cx, cy, cz, 0, -1); put(W[1], bx, by, bz, rho, -1); put(W[1], ax, ay, az, rho, -1);
  }

  for (let o = 0; o < s.extra.length; o += TRI) {
    let m = 0;
    for (let k = 0; k < 3; k++) {
      const q = o + k * STRIDE;
      m += s.extra[q]! * n.x + s.extra[q + 1]! * n.y + s.extra[q + 2]! * n.z;
    }
    (m / 3 >= d ? W[2] : W[5]).tri(s.extra, o);
  }

  const finish = (i: 0 | 3) => {
    const soup: Soup = { rind: W[i].out(), flesh: W[i + 1]!.out(), extra: W[i + 2]!.out() };
    const c = new THREE.Vector3();
    const r = soup.rind;
    for (let o = 0; o < r.length; o += STRIDE) { c.x += r[o]!; c.y += r[o + 1]!; c.z += r[o + 2]!; }
    c.multiplyScalar(STRIDE / r.length);
    for (const a of [soup.rind, soup.flesh, soup.extra]) {
      for (let o = 0; o < a.length; o += STRIDE) { a[o] = a[o]! - c.x; a[o + 1] = a[o + 1]! - c.y; a[o + 2] = a[o + 2]! - c.z; }
    }
    return { soup, center: c };
  };
  return { parts: [finish(0), finish(3)] };
}
