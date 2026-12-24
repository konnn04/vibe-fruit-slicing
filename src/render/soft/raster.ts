import * as THREE from 'three';
import { STRIDE } from '../../fruit/soup';
import { CAM_Z } from '../stageBase';

/** Bảng tra: byte sRGB → tuyến tính, và tuyến tính (0..2) → byte hiển thị. */
const LIN = new Float32Array(256).map((_, i) => (i / 255) ** 2);
const OUT = new Uint8Array(2049).map((_, i) => Math.min(255, Math.sqrt(i / 1024) * 255));

interface Tex { d: Uint8ClampedArray; w: number; h: number }
interface Mat { tex: Tex | null; rim: THREE.Color; gloss: number; self: number; pulse: { value: number }; two: boolean }

/**
 * Bộ vẽ tam giác bằng CPU, có bộ đệm chiều sâu, texture và chiếu sáng theo đỉnh.
 * Cùng công thức ánh sáng với `lightMaterial`, nên bản này trông gần như bản Nhẹ.
 */
export class Raster {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private img!: ImageData;
  private px!: Uint32Array;
  private depth!: Float32Array;
  private w = 0; private h = 0;
  // Vùng đã vẽ, để lần sau chỉ xoá đúng chỗ đó
  private x0 = 0; private y0 = 0; private x1 = -1; private y1 = -1;
  private mats = new Map<THREE.Material, Mat>();
  // Đỉnh tạm: x y z u v lr lg lb ar ag ab
  private V = [new Float64Array(11), new Float64Array(11), new Float64Array(11)] as const;

  resize(w: number, h: number) {
    this.w = this.canvas.width = w; this.h = this.canvas.height = h;
    this.img = this.g.createImageData(w, h); this.px = new Uint32Array(this.img.data.buffer);
    this.depth = new Float32Array(w * h).fill(-1e9); this.x1 = this.y1 = -1;
  }

  begin() {
    if (this.x1 >= this.x0) {
      for (let y = this.y0; y <= this.y1; y++) { const o = y * this.w; this.px.fill(0, o + this.x0, o + this.x1 + 1); this.depth.fill(-1e9, o + this.x0, o + this.x1 + 1); }
      this.g.clearRect(this.x0, this.y0, this.x1 - this.x0 + 1, this.y1 - this.y0 + 1);
    }
    this.x0 = this.w; this.y0 = this.h; this.x1 = -1; this.y1 = -1;
  }
  end() {
    if (this.x1 >= this.x0) this.g.putImageData(this.img, 0, 0, this.x0, this.y0, this.x1 - this.x0 + 1, this.y1 - this.y0 + 1);
  }

  private mat(m: THREE.Material): Mat {
    let r = this.mats.get(m);
    if (!r) {
      const u = (m as THREE.ShaderMaterial).uniforms, src = (u.tMap!.value as THREE.CanvasTexture | null)?.image as HTMLCanvasElement | undefined;
      const tex = src ? { d: src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data, w: src.width, h: src.height } : null;
      r = { tex, rim: u.uRim!.value, gloss: u.uGloss!.value, self: u.uSelf!.value, pulse: u.uPulse as { value: number }, two: m.side === THREE.DoubleSide };
      this.mats.set(m, r);
    }
    return r;
  }

  mesh(mesh: THREE.Mesh, k: number) {
    const geo = mesh.geometry, D = (geo.attributes.position as THREE.InterleavedBufferAttribute).data.array as Float32Array, mats = mesh.material as THREE.Material[];
    mesh.updateMatrix();
    const m = mesh.matrix.elements, q = mesh.scale.x, cx = this.w / 2, cy = this.h / 2, V = this.V;
    const a0 = m[0]!, a1 = m[1]!, a2 = m[2]!, a4 = m[4]!, a5 = m[5]!, a6 = m[6]!, a8 = m[8]!, a9 = m[9]!, a10 = m[10]!, a12 = m[12]!, a13 = m[13]!, a14 = m[14]!;
    for (const gr of geo.groups) {
      const M = this.mat(mats[gr.materialIndex!]!), pulse = M.pulse.value, T = M.tex;
      const rr = M.rim.r * pulse, rg = M.rim.g * pulse, rb = M.rim.b * pulse;
      for (let t = gr.start; t < gr.start + gr.count; t += 3) {
        for (let i = 0; i < 3; i++) {
          const o = (t + i) * STRIDE, v = V[i]!, x = D[o]!, y = D[o + 1]!, z = D[o + 2]!;
          const wz = a2 * x + a6 * y + a10 * z + a14, p = (CAM_Z / (CAM_Z - wz)) * k;
          v[0] = cx + (a0 * x + a4 * y + a8 * z + a12) * p; v[1] = cy - (a1 * x + a5 * y + a9 * z + a13) * p; v[2] = wz;
        }
        const A = V[0], B = V[1], C = V[2];
        const area = (B[0]! - A[0]!) * (C[1]! - A[1]!) - (B[1]! - A[1]!) * (C[0]! - A[0]!);
        if (M.two ? Math.abs(area) < 0.01 : area > -0.01) continue; // mặt sau (trục y màn hình hướng xuống)
        for (let i = 0; i < 3; i++) {
          const o = (t + i) * STRIDE, v = V[i]!, x = D[o + 3]!, y = D[o + 4]!, z = D[o + 5]!;
          let nx = (a0 * x + a4 * y + a8 * z) / q, ny = (a1 * x + a5 * y + a9 * z) / q, nz = (a2 * x + a6 * y + a10 * z) / q;
          if (M.two && nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const key = Math.max(0, -0.383 * nx + 0.613 * ny + 0.69 * nz), fil = Math.max(0, 0.768 * nx - 0.329 * ny + 0.549 * nz), up = ny * 0.5 + 0.5;
          let lr = key * 0.92 + fil * 0.22 + 0.1 + 0.14 * up + M.self, lg = key * 0.865 + fil * 0.106 + 0.04 + 0.16 * up + M.self, lb = key * 0.782 + fil * 0.064 + 0.03 + 0.14 * up + M.self;
          let s = Math.max(0, -0.208 * nx + 0.334 * ny + 0.919 * nz); s *= s; s *= s; s *= s; s *= s; s *= s; s *= M.gloss;
          const r1 = 1 - Math.min(1, Math.max(0, nz)), rk = r1 * r1 * (0.45 + 0.55 * Math.min(1, Math.max(0, ny * 0.7 + 0.5)));
          if (T) { v[3] = D[o + 6]! * T.w; v[4] = (1 - D[o + 7]!) * T.h; } else { lr *= D[o + 8]!; lg *= D[o + 9]!; lb *= D[o + 10]!; }
          v[5] = lr; v[6] = lg; v[7] = lb; v[8] = s + rr * rk; v[9] = s * 0.95 + rg * rk; v[10] = s * 0.86 + rb * rk;
        }
        this.tri(A, B, C, area, T);
      }
    }
  }

  private tri(A: Float64Array, B: Float64Array, C: Float64Array, area: number, T: Tex | null) {
    const W = this.w, ax = A[0]!, ay = A[1]!, bx = B[0]!, by = B[1]!, cx = C[0]!, cy = C[1]!;
    const minx = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), maxx = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5 + 1e-6));
    const miny = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), maxy = Math.min(this.h - 1, Math.floor(Math.max(ay, by, cy) - 0.5 + 1e-6));
    if (minx > maxx || miny > maxy) return;
    if (minx < this.x0) this.x0 = minx; if (maxx > this.x1) this.x1 = maxx; if (miny < this.y0) this.y0 = miny; if (maxy > this.y1) this.y1 = maxy;
    const inv = 1 / area, px = this.px, dp = this.depth;
    // Toạ độ trọng tâm: w1 cho B, w2 cho C, tăng đều theo x
    const d1x = (cy - ay) * inv, d1y = -(cx - ax) * inv, d2x = -(by - ay) * inv, d2y = (bx - ax) * inv;
    const eps = -1e-5, a2 = A[2]!, b2 = B[2]! - a2, c2 = C[2]! - a2;
    const L0 = A[5]!, L1 = A[6]!, L2 = A[7]!, S0 = A[8]!, S1 = A[9]!, S2 = A[10]!;
    const bL0 = B[5]! - L0, cL0 = C[5]! - L0, bL1 = B[6]! - L1, cL1 = C[6]! - L1, bL2 = B[7]! - L2, cL2 = C[7]! - L2;
    const bS0 = B[8]! - S0, cS0 = C[8]! - S0, bS1 = B[9]! - S1, cS1 = C[9]! - S1, bS2 = B[10]! - S2, cS2 = C[10]! - S2;
    const u0 = A[3]!, v0 = A[4]!, bu = B[3]! - u0, cu = C[3]! - u0, bv = B[4]! - v0, cv = C[4]! - v0;
    for (let y = miny; y <= maxy; y++) {
      const ry = y + 0.5 - ay, rx = minx + 0.5 - ax;
      let w1 = rx * d1x + ry * d1y, w2 = rx * d2x + ry * d2y, i = y * W + minx;
      for (let x = minx; x <= maxx; x++, i++, w1 += d1x, w2 += d2x) {
        if (w1 < eps || w2 < eps || w1 + w2 > 1.00001) continue;
        const z = a2 + b2 * w1 + c2 * w2;
        if (z <= dp[i]!) continue;
        dp[i] = z;
        let r = L0 + bL0 * w1 + cL0 * w2, g = L1 + bL1 * w1 + cL1 * w2, b = L2 + bL2 * w1 + cL2 * w2;
        if (T) {
          let tx = (u0 + bu * w1 + cu * w2) | 0, ty = (v0 + bv * w1 + cv * w2) | 0;
          if (tx >= T.w) tx = T.w - 1; else if (tx < 0) tx = 0;
          if (ty >= T.h) ty = T.h - 1; else if (ty < 0) ty = 0;
          const o = (ty * T.w + tx) * 4;
          r *= LIN[T.d[o]!]!; g *= LIN[T.d[o + 1]!]!; b *= LIN[T.d[o + 2]!]!;
        }
        r = (r + S0 + bS0 * w1 + cS0 * w2) * 1024; g = (g + S1 + bS1 * w1 + cS1 * w2) * 1024; b = (b + S2 + bS2 * w1 + cS2 * w2) * 1024;
        px[i] = 0xff000000 | (OUT[b > 2048 ? 2048 : b | 0]! << 16) | (OUT[g > 2048 ? 2048 : g | 0]! << 8) | OUT[r > 2048 ? 2048 : r | 0]!;
      }
    }
  }
}
