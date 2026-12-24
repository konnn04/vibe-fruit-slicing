import { clamp, lerp, noise3, smoothstep } from '../../core/math';

type C3 = [number, number, number];
const INK: C3 = [0.012, 0.007, 0.006], GIAN: C3 = [0.075, 0.018, 0.01], SON: C3 = [0.36, 0.032, 0.012], VANG: C3 = [0.95, 0.6, 0.17];
const mix = (a: C3, b: C3, t: number): C3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul = (a: C3, k: number): C3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: C3, b: C3, k = 1): C3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const n2 = (x: number, y: number) => noise3(x + 100, y + 100, 1);
const fbm2 = (x: number, y: number) => { let s = 0, a = 0.5; for (let i = 0; i < 4; i++) { s += a * n2(x, y); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; a *= 0.5; } return s / 0.94; };
const rnd = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Vụn vàng quỳ: mỗi ô Voronoi một độ sáng. */
function flake(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; let best = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const dx = i + rnd(xi + i, yi + j) - fx, dy = j + rnd(xi + i + 7.7, yi + j + 7.7) - fy, d = dx * dx + dy * dy;
    if (d < best) { best = d; id = rnd(xi + i + 3.3, yi + j + 3.3); }
  }
  return 0.35 + 0.9 * (0.5 + 0.5 * Math.sin(id * 40)) ** 2;
}
function ridge(x: number, s: number, k: number) {
  x *= s; const i = Math.floor(x); let m = 0;
  for (let c = i - 1; c <= i + 1; c++) {
    const hh = rnd(c, k + 1), t = Math.abs(x - (c + 0.2 + 0.6 * rnd(c, k))) / (0.34 + 0.42 * rnd(c, k + 2));
    m = Math.max(m, (0.18 + 0.82 * hh * hh) * Math.sqrt(Math.max(0, 1 - t ** 2.6)));
  }
  return m * 0.86 + n2(x * 5, k + 4) * 0.07 + n2(x * 17, k + 9) * 0.022;
}

/** Vịnh đá vôi, vẽ một lần cho mỗi tỉ lệ màn hình. */
export function paintBay(aspect: number): HTMLCanvasElement {
  const H = 300, W = Math.max(2, Math.round(H * aspect)), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, img = g.createImageData(W, H), hz = -0.42;
  const top = Array.from({ length: 4 }, (_, f) => Float32Array.from({ length: W }, (_, px) => hz + ridge(((px + 0.5) / W - 0.5) * 2 * aspect + 10 + f * 7.3, 2.1 + f * 0.3, f * 3) * (1.32 - f * 0.27) - 0.05 - f * 0.02));
  for (let py = 0, o = 0; py < H; py++) {
    const y = 1 - (2 * (py + 0.5)) / H;
    for (let px = 0; px < W; px++, o += 4) {
      const x = ((px + 0.5) / W - 0.5) * 2 * aspect; let col: C3;
      if (y >= hz) {
        col = mix(mul(SON, 0.62), mul(GIAN, 0.8), smoothstep(-0.25, 0.95, y + (n2(x * 2, y * 2) - 0.5) * 0.5));
        const sd = Math.hypot(x - 0.42 * aspect, y - 0.34);
        if (sd < 0.302) col = mix(col, add(mul(VANG, 0.2 + 0.34 * flake(x * 13, y * 13)), SON, 0.5), 1 - smoothstep(0.298, 0.302, sd));
        col = add(col, SON, 0.55 * Math.exp(-Math.max(sd - 0.3, 0) * 5));
        if (y > -0.1) { const band = smoothstep(0.62, 0.66, fbm2(x * 1.6, y * 7)) * smoothstep(-0.1, 0.3, y); if (band > 0) col = mix(col, mul(VANG, 0.32 * flake(x * 13, y * 13)), band * 0.55); }
        for (let f = 0; f < 4; f++) {
          const d = top[f]![px]! - y;
          if (d > 0) col = add(add(mix(mul(SON, 0.42), mul(INK, 1.2), (f + 0.7) / 4), GIAN, 0.5 * n2(x * 14 + f, y * 5)), SON, 0.35 * smoothstep(0.45, 0, y - hz) * (1 - f / 4));
          if (Math.abs(d) < 0.014) col = add(col, VANG, smoothstep(0.014, 0, Math.abs(d)) * 0.42 * flake(x * 16 + f, y * 16));
        }
      } else {
        const dp = hz - y; col = mix(mul(GIAN, 0.8), INK, smoothstep(0, 0.6, dp));
        col = add(col, VANG, smoothstep(0.6, 0.85, n2(x * 3 + Math.sin(dp * 20) * 0.2, dp * 60)) * (0.05 + 0.35 * Math.exp(-(((x - 0.42 * aspect) / (0.22 + dp * 0.5)) ** 2))));
      }
      for (let i = 0; i < 3; i++) img.data[o + i] = Math.sqrt(clamp(col[i]!)) * 255;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Bộ lọc sơn mài cho webcam: chồng lớp sơn theo độ sáng, dát vàng theo đường nét. */
export class LacquerFilter {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private lum = new Float32Array(0);
  private grain = new Float32Array(0);
  private gold = new Float32Array(0);
  /** Bảng màu 256 bậc: đen then → cánh gián → son đỏ (đã ở dạng hiển thị). */
  private ramp = (() => {
    const r = new Float32Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const q = (i / 255) * 6, t = Math.floor(q) / 6 + smoothstep(0.35, 0.65, q - Math.floor(q)) / 6;
      let c = mix(INK, GIAN, smoothstep(0.05, 0.38, t)); c = mix(c, mul(SON, 0.42), smoothstep(0.38, 0.72, t)); c = mix(c, mul(SON, 0.74), smoothstep(0.72, 1, t));
      r.set(c, i * 3);
    }
    return r;
  })();
  private show = new Uint8Array(1025).map((_, i) => Math.sqrt(i / 1024) * 255);

  run(v: HTMLVideoElement, sx: number, sy: number, sw: number, sh: number, aspect: number) {
    const H = 180, W = Math.max(8, Math.round(H * aspect)), c = this.canvas;
    if (c.width !== W || c.height !== H) {
      c.width = W; c.height = H; const n = W * H; this.lum = new Float32Array(n);
      this.grain = Float32Array.from({ length: n }, (_, i) => (n2(((i % W) / H) * 10, (Math.floor(i / W) / H) * 10) - 0.5) * 0.12);
      this.gold = Float32Array.from({ length: n }, (_, i) => flake(((i % W) / H) * 14, (Math.floor(i / W) / H) * 14) * 0.55);
    }
    const g = this.g; g.setTransform(-1, 0, 0, 1, W, 0); g.drawImage(v, sx, sy, sw, sh, 0, 0, W, H); g.setTransform(1, 0, 0, 1, 0, 0);
    const img = g.getImageData(0, 0, W, H), d = img.data, L = this.lum, R = this.ramp, S = this.show;
    for (let i = 0, o = 0; i < L.length; i++, o += 4) L[i] = (d[o]! * 0.3 + d[o + 1]! * 0.55 + d[o + 2]! * 0.15) / 255;
    for (let y = 0; y < H; y++) {
      const u = (y ? y - 1 : 0) * W, m = y * W, b = (y < H - 1 ? y + 1 : y) * W;
      for (let x = 0; x < W; x++) {
        const l = x ? x - 1 : 0, r = x < W - 1 ? x + 1 : x;
        const tl = L[u + l]!, tc = L[u + x]!, tr = L[u + r]!, ml = L[m + l]!, mc = L[m + x]!, mr = L[m + r]!, bl = L[b + l]!, bc = L[b + x]!, br = L[b + r]!;
        const gx = tr + 2 * mr + br - tl - 2 * ml - bl, gy = tl + 2 * tc + tr - bl - 2 * bc - br, i = m + x;
        let e = (Math.sqrt(gx * gx + gy * gy) - 0.14) / 0.48; e = e < 0 ? 0 : e > 1 ? 1 : e * e * (3 - 2 * e); e *= this.gold[i]!;
        let q = ((tl + tc + tr + ml + mc + mr + bl + bc + br) / 9 * 0.98 + this.grain[i]!) * 255 | 0; q = (q < 0 ? 0 : q > 255 ? 255 : q) * 3;
        const o = i * 4;
        d[o] = S[Math.min(1024, (R[q]! + 0.95 * e) * 1024) | 0]!; d[o + 1] = S[Math.min(1024, (R[q + 1]! + 0.6 * e) * 1024) | 0]!; d[o + 2] = S[Math.min(1024, (R[q + 2]! + 0.17 * e) * 1024) | 0]!;
      }
    }
    g.putImageData(img, 0, 0);
  }
}
