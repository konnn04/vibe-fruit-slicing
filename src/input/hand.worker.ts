import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { fakeWebglCanvas, hasWebgl2 } from './noWebgl';

export type WorkerIn = { type: 'init'; base: string; cpu: boolean; hands: number } | { type: 'hands'; hands: number } | { type: 'frame'; bitmap: ImageBitmap; t: number };
export type WorkerOut =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'error'; message: string }
  /** 21 điểm x (x, y ảnh chuẩn hoá, x, y, z thế giới) cho mỗi tay */
  | { type: 'hands'; hands: Float32Array[]; t: number; ms: number };

/** Khai báo tối thiểu, tránh kéo lib "webworker" vào vì nó đụng với lib "DOM". */
const scope = self as unknown as { postMessage(m: WorkerOut, tr: Transferable[]): void; onmessage: ((e: MessageEvent<WorkerIn>) => void) | null };
const post = (m: WorkerOut, tr: Transferable[] = []) => scope.postMessage(m, tr);
let lm: HandLandmarker | null = null;
let last = 0;

async function init(base: string, cpu: boolean, numHands: number) {
  const files = await FilesetResolver.forVisionTasks(base + 'wasm', true);
  const webgl = hasWebgl2();
  let made = 0;
  // MediaPipe tiêu thụ `ModuleFactory` sau mỗi lần tạo, mà trình duyệt không chạy lại một module đã nạp.
  // Đổi query ở lần tạo sau để file nạp được chạy lại, nếu không sẽ gặp "ModuleFactory not set".
  const fileset = () => (made++ ? { ...files, wasmLoaderPath: `${files.wasmLoaderPath}?again=${made}` } : files);
  const make = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(fileset(), {
    ...(webgl ? {} : { canvas: fakeWebglCanvas() }),
    baseOptions: { modelAssetPath: base + 'models/hand_landmarker.task', delegate },
    runningMode: 'VIDEO', numHands,
    // Ngưỡng thấp hơn mặc định: tay vung nhanh bị nhoè, thà nhận hơi non còn hơn mất dấu
    minHandDetectionConfidence: 0.45, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.35,
  });
  /** Chạy nóng vài lần rồi đo thời gian mỗi khung (ms). */
  const time = (l: HandLandmarker) => {
    const img = new ImageData(320, 180); l.detectForVideo(img, ++last);
    const t = performance.now(); for (let i = 0; i < 3; i++) l.detectForVideo(img, ++last);
    return (performance.now() - t) / 3;
  };
  let delegate: 'GPU' | 'CPU' = 'CPU', gpuMs = Infinity, gpu: HandLandmarker | null = null;
  if (!cpu && webgl) {
    try { gpu = await make('GPU'); gpuMs = time(gpu); } catch (e) { console.warn('[hand] GPU không dùng được, chuyển sang CPU', e); gpu = null; }
  }
  if (gpu && gpuMs < 30) { lm = gpu; delegate = 'GPU'; }
  else { // GPU không có hoặc chậm: thử CPU rồi giữ bên nào nhanh hơn
    const c = await make('CPU'), ms = time(c);
    if (gpu && gpuMs <= ms) { c.close(); lm = gpu; delegate = 'GPU'; } else { gpu?.close(); lm = c; }
  }
  post({ type: 'ready', delegate });
}

scope.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    try { await init(m.base, m.cpu, m.hands); } catch (err) { post({ type: 'error', message: String((err as Error)?.message ?? err) }); }
    return;
  }
  if (m.type === 'hands') { await lm?.setOptions({ numHands: m.hands }); return; }
  const hands: Float32Array[] = [];
  const t0 = performance.now();
  try {
    if (lm) {
      last = Math.max(last + 1, Math.round(m.t));
      const r = lm.detectForVideo(m.bitmap, last);
      r.landmarks.forEach((pts, i) => {
        const w = r.worldLandmarks[i]!, a = new Float32Array(21 * 5);
        pts.forEach((p, k) => a.set([p.x, p.y, w[k]!.x, w[k]!.y, w[k]!.z], k * 5));
        hands.push(a);
      });
    }
  } catch (err) { console.warn('[hand] bỏ qua khung hình lỗi', err); }
  m.bitmap.close();
  post({ type: 'hands', hands, t: m.t, ms: performance.now() - t0 }, hands.map((h) => h.buffer));
};
