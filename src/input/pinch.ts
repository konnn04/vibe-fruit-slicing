import { clamp } from '../core/math';

/** Bộ lọc One Euro: đứng yên thì mượt, vung nhanh thì bám sát (Casiez et al., 2012). */
export class OneEuro {
  private x = NaN; private dx = 0;
  constructor(private minCut = 2.2, private beta = 0.9, private dCut = 1.5) {}
  private a(c: number, dt: number) { const r = 2 * Math.PI * c * dt; return r / (r + 1); }
  reset() { this.x = NaN; this.dx = 0; }
  next(v: number, dt: number) {
    if (Number.isNaN(this.x)) { this.x = v; return v; }
    const d = (v - this.x) / dt;
    this.dx += (d - this.dx) * this.a(this.dCut, dt);
    this.x += (v - this.x) * this.a(this.minCut + this.beta * Math.abs(this.dx), dt);
    return this.x;
  }
}

/** 'pinch': chụm ngón cái với ngón trỏ. 'point': gập các ngón, chừa ngón trỏ. */
export type Gesture = 'pinch' | 'point';

/**
 * Nhận biết cử chỉ rút dao.
 * - pinch: khoảng cách 3D giữa hai đầu ngón, chia cho cỡ bàn tay.
 * - point: ngón trỏ duỗi hơn ba ngón kia bao nhiêu. Không cần thấy rõ hai đầu ngón chạm nhau,
 *   nên hợp với camera mờ. Xoè tay hoặc nắm tay thì bốn ngón như nhau, điểm gần bằng 0.
 * - Cả hai đều là tỉ lệ trong bàn tay nên không phụ thuộc tay xa hay gần, xoay hướng nào.
 * - Hai ngưỡng (đóng/mở) khác nhau để không nhấp nháy.
 * - Muốn nhả phải mở liên tục một khoảng ngắn, vì ảnh nhoè lúc vung tay hay đo sai một vài khung.
 */
export class GestureDetector {
  closed = false;
  /** 0 = tay thả lỏng, 1 = đã đúng cử chỉ. */
  amount = 0;
  private openFor = 0;

  update(a: Float32Array, aspect: number, dt: number, sensitivity: number, gesture: Gesture): boolean {
    const w = (i: number, j: number) => {
      const p = i * 5, q = j * 5;
      return Math.hypot(a[p + 2]! - a[q + 2]!, a[p + 3]! - a[q + 3]!, a[p + 4]! - a[q + 4]!);
    };
    const im = (i: number, j: number) => {
      const p = i * 5, q = j * 5;
      return Math.hypot((a[p]! - a[q]!) * aspect, a[p + 1]! - a[q + 1]!);
    };
    if (gesture === 'point') {
      const ext = (d: typeof w, tip: number, base: number) => d(tip, 0) / Math.max(d(base, 0), 1e-3);
      const score = (d: typeof w) => ext(d, 8, 5) - (ext(d, 12, 9) + ext(d, 16, 13) + ext(d, 20, 17)) / 3;
      const v = score(w) * 0.8 + clamp(score(im), -0.5, 1) * 0.2, on = 0.24 / sensitivity;
      this.amount = clamp(v / on);
      return this.latch(v > on, v < on * 0.42, v < -0.12, dt);
    }
    const palm3 = Math.max(w(0, 9), w(5, 17) * 1.25, 0.03), palm2 = Math.max(im(0, 9), im(5, 17) * 1.25, 0.01);
    // Lấy giá trị nhỏ hơn có trọng số: chiều sâu z của MediaPipe nhiễu hơn x, y
    const g3 = w(4, 8) / palm3, g2 = im(4, 8) / palm2;
    const gap = g3 * 0.55 + g2 * 0.45;
    const on = 0.3 * sensitivity, off = 0.52 * sensitivity;
    this.amount = 1 - clamp((gap - on * 0.7) / (0.95 - on * 0.7));
    return this.latch(gap < on, gap > off, gap > off * 1.7, dt);
  }

  private latch(on: boolean, off: boolean, surelyOff: boolean, dt: number) {
    if (!this.closed) { if (on) { this.closed = true; this.openFor = 0; } }
    else if (off) { this.openFor += dt; if (this.openFor > 0.07 || surelyOff) this.closed = false; }
    else this.openFor = 0;
    return this.closed;
  }
}
