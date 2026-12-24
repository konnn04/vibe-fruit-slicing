import { clamp } from '../core/math';
import { t as tr } from '../i18n';
import type { WorkerIn, WorkerOut } from './hand.worker';
import { GestureDetector, OneEuro, type Gesture } from './pinch';

export interface Hand {
  id: number;
  /** Toạ độ thế giới của mũi dao và hai đầu ngón (t: cái, i: trỏ). */
  x: number; y: number; vx: number; vy: number;
  tx: number; ty: number; ix: number; iy: number;
  closed: boolean; amount: number;
  /** Mốc thời gian (s) của khung hình gần nhất có tay này. */
  seen: number;
  /** Tăng lên khi tay vừa xuất hiện lại, để không nối nhát chém xuyên màn hình. */
  epoch: number;
}
interface Slot { hand: Hand; pinch: GestureDetector; f: OneEuro[]; last: number }

type Mapper = (x: number, y: number) => [number, number];
const COAST = 0.16; // mất dấu dưới ngần này giây thì vẫn coi như còn tay

export class HandTracker {
  readonly video = document.createElement('video');
  sensitivity = 1;
  gesture: Gesture = 'pinch';
  /** Camera người chơi chọn; rỗng là để trình duyệt tự chọn. */
  deviceId = '';
  /** Gọi khi camera đang dùng bị rút hoặc bị ứng dụng khác chiếm. */
  onLost: (() => void) | null = null;
  /** Bỏ qua việc thử GPU (máy không có GPU). */
  cpu = false;
  private numHands = 2;
  delegate = ''; inferMs = 0; fps = 0;
  private worker: Worker | null = null;
  private busy = false;
  private slots: (Slot | null)[] = [null, null];
  private running = false;
  private epoch = 0;
  private lastT = 0;

  setHands(n: number) { this.numHands = n; if (this.running) this.worker?.postMessage({ type: 'hands', hands: n } satisfies WorkerIn); }

  constructor(private map: Mapper) {
    Object.assign(this.video, { playsInline: true, muted: true, autoplay: true });
  }

  async start(onStep: (s: 'camera' | 'model') => void) {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('no mediaDevices', 'NotSupportedError');
    onStep('camera');
    this.attach(await this.open());
    await this.video.play();
    onStep('model');
    try { await this.boot(); } catch (e) { this.stop(); throw e; }
    this.running = true;
    this.loop();
  }

  private async open(): Promise<MediaStream> {
    const size = this.cpu
      ? { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 30 } }
      : { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 60 } };
    const get = (video: MediaTrackConstraints | true) => navigator.mediaDevices.getUserMedia({ audio: false, video });
    if (this.deviceId) {
      try { return await get({ deviceId: { exact: this.deviceId }, ...size }); }
      catch (e) { // camera đã chọn không còn cắm: quay về mặc định, lỗi khác thì báo ra
        if (!['OverconstrainedError', 'NotFoundError'].includes((e as DOMException).name)) throw e;
        this.deviceId = '';
      }
    }
    return get({ facingMode: 'user', ...size }).catch((e: DOMException) => { if (e.name !== 'OverconstrainedError') throw e; return get(true); });
  }

  private attach(stream: MediaStream) {
    (this.video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
    this.video.srcObject = stream;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (this.video.srcObject === stream) this.onLost?.(); });
  }

  /** Danh sách camera. Trình duyệt chỉ cho biết tên sau khi đã được cấp quyền. */
  async cameras(): Promise<{ id: string; label: string }[]> {
    const all = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    return all.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d, i) => ({ id: d.deviceId, label: d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || `Camera ${i + 1}` }));
  }
  /** Camera đang chạy thật sự. */
  get activeId() { return (this.video.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings().deviceId ?? ''; }

  /** Đổi camera ngay trong lúc chơi. Mở được camera mới rồi mới tắt camera cũ; lỗi thì giữ nguyên. */
  async switchCamera(id: string) {
    const before = this.deviceId; this.deviceId = id;
    if (!this.running) return;
    try { this.attach(await this.open()); await this.video.play(); this.slots = [null, null]; }
    catch (e) { this.deviceId = before; throw e; }
  }

  private boot() {
    return new Promise<void>((ok, no) => {
      const w = (this.worker = new Worker(new URL('./hand.worker.ts', import.meta.url), { type: 'module' }));
      const timer = setTimeout(() => no(new Error(tr('err.timeout'))), 60000);
      w.onerror = (e) => { clearTimeout(timer); no(new Error(e.message || tr('err.load'))); };
      w.onmessage = (e: MessageEvent<WorkerOut>) => {
        const m = e.data;
        if (m.type === 'ready') { clearTimeout(timer); this.delegate = m.delegate; ok(); }
        else if (m.type === 'error') { clearTimeout(timer); no(new Error(m.message)); }
        else { this.busy = false; this.inferMs += (m.ms - this.inferMs) * 0.1; this.receive(m.hands, m.t / 1000); }
      };
      w.postMessage({ type: 'init', base: new URL(import.meta.env.BASE_URL, location.href).href, cpu: this.cpu, hands: this.numHands } satisfies WorkerIn);
    });
  }

  stop() {
    this.running = false;
    this.worker?.terminate(); this.worker = null; this.busy = false;
    (this.video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
  }

  private loop = () => {
    if (!this.running) return;
    const send = async () => {
      if (!this.running) return;
      const t = performance.now();
      if (!this.busy && this.video.readyState >= 2 && !document.hidden) {
        this.busy = true;
        try {
          const h = 360, w = Math.round((h * this.video.videoWidth) / this.video.videoHeight);
          const bitmap = await createImageBitmap(this.video, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' });
          if (this.worker) this.worker.postMessage({ type: 'frame', bitmap, t } satisfies WorkerIn, [bitmap]);
          else bitmap.close();
        } catch { this.busy = false; }
      }
      this.loop();
    };
    if ('requestVideoFrameCallback' in this.video) this.video.requestVideoFrameCallback(send);
    else requestAnimationFrame(send);
  };

  private receive(hands: Float32Array[], t: number) {
    // Máy yếu nhận diện chậm thì tay vẫn phải được coi là "còn", nên chặn trên phần trễ được tính
    const seen = Math.max(t, performance.now() / 1000 - 0.08);
    const dtAll = Math.max(0.001, t - this.lastT); this.lastT = t;
    this.fps += (1 / dtAll - this.fps) * 0.1;
    const aspect = this.video.videoWidth / this.video.videoHeight || 1.7;
    const pts = hands.map((a) => {
      const [tx, ty] = this.map(a[4 * 5]!, a[4 * 5 + 1]!), [ix, iy] = this.map(a[8 * 5]!, a[8 * 5 + 1]!);
      return { a, tx, ty, ix, iy, ...(this.gesture === 'point' ? { x: ix, y: iy } : { x: (tx + ix) / 2, y: (ty + iy) / 2 }) };
    });
    // Ghép tay mới với tay cũ theo vị trí dự đoán (ổn định hơn nhãn trái/phải khi vung nhanh)
    const pairs: [number, number, number][] = [];
    this.slots.forEach((s, i) => s && pts.forEach((p, j) => {
      const d = clamp(t - s.last, 0, 0.1);
      pairs.push([Math.hypot(s.hand.x + s.hand.vx * d - p.x, s.hand.y + s.hand.vy * d - p.y), i, j]);
    }));
    pairs.sort((a, b) => a[0] - b[0]);
    const usedS = new Set<number>(), usedP = new Map<number, number>();
    for (const [d, i, j] of pairs) {
      if (usedS.has(i) || usedP.has(j) || d > 7) continue;
      usedS.add(i); usedP.set(j, i);
    }
    pts.forEach((p, j) => {
      let i = usedP.get(j);
      if (i === undefined) {
        i = this.slots.findIndex((s, k) => !s && !usedS.has(k));
        if (i < 0) i = this.slots.findIndex((_, k) => !usedS.has(k));
        if (i < 0) return;
        usedS.add(i);
        this.slots[i] = {
          hand: { id: i, x: p.x, y: p.y, vx: 0, vy: 0, tx: p.tx, ty: p.ty, ix: p.ix, iy: p.iy, closed: false, amount: 0, seen, epoch: ++this.epoch },
          pinch: new GestureDetector(), f: Array.from({ length: 6 }, () => new OneEuro()), last: t - 1 / 30,
        };
      }
      const s = this.slots[i]!, H = s.hand, dt = clamp(t - s.last, 0.004, 0.12); s.last = t;
      const x = s.f[0]!.next(p.x, dt), y = s.f[1]!.next(p.y, dt);
      H.vx = (x - H.x) / dt; H.vy = (y - H.y) / dt; H.x = x; H.y = y;
      H.tx = s.f[2]!.next(p.tx, dt); H.ty = s.f[3]!.next(p.ty, dt); H.ix = s.f[4]!.next(p.ix, dt); H.iy = s.f[5]!.next(p.iy, dt);
      H.closed = s.pinch.update(p.a, aspect, dt, this.sensitivity, this.gesture); H.amount = s.pinch.amount; H.seen = seen;
    });
  }

  /** Các tay đang còn hiệu lực tại thời điểm `now` (giây, performance.now()/1000). */
  hands(now: number): Hand[] {
    const out: Hand[] = [];
    this.slots.forEach((s, i) => {
      if (!s) return;
      if (now - s.hand.seen > COAST + 0.1) this.slots[i] = null; else out.push(s.hand);
    });
    return out;
  }
}
