import * as THREE from 'three';
import { Trail } from '../render/trail';

/** Một lưỡi dao: tay, chuột, ngón chạm hoặc bot đều quy về dạng này. */
export class Blade {
  x = 0; y = 0; px = 0; py = 0;
  vx = 0; vy = 0; speed = 0;
  active = false;
  /** Tay qua camera được nới bán kính chạm và thời gian combo. */
  camera = false;
  combo = 0; comboT = 0; comboX = 0; comboY = 0;
  epoch = -1;
  readonly trail: Trail;
  readonly color: THREE.Color;
  private whoosh = 0;

  constructor(readonly id: string, color: number, uLight: { value: number }) {
    this.color = new THREE.Color(color);
    this.trail = new Trail(this.color, uLight);
  }

  begin(x: number, y: number) {
    this.x = this.px = x; this.y = this.py = y; this.vx = this.vy = this.speed = 0;
    this.active = true; this.trail.cut();
  }
  end() { this.active = false; }

  move(x: number, y: number, dt: number, now: number) {
    this.px = this.x; this.py = this.y; this.x = x; this.y = y;
    const k = 1 - Math.exp(-30 * dt);
    this.vx += ((x - this.px) / dt - this.vx) * k; this.vy += ((y - this.py) / dt - this.vy) * k;
    this.speed = Math.hypot(this.vx, this.vy);
    this.trail.push(x, y, now);
  }

  /** Trả về true mỗi khi cú vung đủ nhanh để phát tiếng gió. */
  shouldWhoosh(dt: number): boolean {
    this.whoosh -= dt;
    if (this.active && this.speed > 22 && this.whoosh <= 0) { this.whoosh = 0.24; return true; }
    return false;
  }
}
