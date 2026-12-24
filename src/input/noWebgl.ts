/**
 * MediaPipe chạy bằng CPU vẫn đòi WebGL, nhưng chỉ để chép ảnh vào texture rồi đọc điểm ảnh ra.
 * Khi trình duyệt tắt WebGL, ta đưa cho nó một "WebGL giả" làm đúng hai việc đó bằng canvas 2D.
 */
export function hasWebgl2(): boolean {
  try { return !!new OffscreenCanvas(1, 1).getContext('webgl2'); } catch { return false; }
}

type Pixels = { data: Uint8ClampedArray; width: number; height: number };

export function fakeWebglCanvas(): OffscreenCanvas {
  const canvas = new OffscreenCanvas(1, 1);
  const scratch = new OffscreenCanvas(1, 1), g2 = scratch.getContext('2d', { willReadFrequently: true })!;
  const store = new WeakMap<object, Pixels>();
  let bound: object | null = null, attached: object | null = null;

  const grab = (src: ImageBitmap | ImageData): Pixels => {
    if (src instanceof ImageData) return src;
    if (scratch.width !== src.width || scratch.height !== src.height) { scratch.width = src.width; scratch.height = src.height; }
    g2.drawImage(src, 0, 0);
    return g2.getImageData(0, 0, src.width, src.height);
  };
  const impl: Record<string, unknown> = {
    canvas,
    getExtension: () => ({}),
    getSupportedExtensions: () => [],
    getContextAttributes: () => ({ alpha: true, antialias: false }),
    getParameter: (p: number) => (p === 0x1f02 ? 'WebGL 2.0 (OpenGL ES 3.0 Chromium)' : p === 0x1f01 || p === 0x1f00 ? 'Canvas 2D' : 16),
    getError: () => 0,
    isContextLost: () => false,
    checkFramebufferStatus: () => 0x8cd5,
    clientWaitSync: () => 0x911a,
    getSyncParameter: () => 0x9119,
    createTexture: () => ({}), createFramebuffer: () => ({}), createBuffer: () => ({}), fenceSync: () => ({}),
    bindTexture: (_t: number, tex: object | null) => { bound = tex; },
    texImage2D: (...a: unknown[]) => {
      const src = a[a.length - 1];
      if (bound && (src instanceof ImageBitmap || src instanceof ImageData)) store.set(bound, grab(src));
    },
    framebufferTexture2D: (_a: number, _b: number, _c: number, tex: object | null) => { attached = tex; },
    readPixels: (_x: number, _y: number, w: number, h: number, _f: number, _t: number, dst: Uint8Array, off = 0) => {
      const p = attached && store.get(attached);
      if (p) dst.set(p.data.subarray(0, w * h * 4), off);
    },
  };
  // Mọi hàm khác không làm gì. Thuộc tính bắt đầu bằng "current" là chỗ Emscripten tự ghi trạng thái.
  const gl = new Proxy(impl, {
    get: (o, k) => (k in o ? o[k as string] : typeof k !== 'string' || /^current|Ext$|^then$/.test(k) ? undefined : /^[A-Z0-9_]+$/.test(k) ? 0 : () => undefined),
  });
  Object.defineProperty(canvas, 'getContext', { writable: true, configurable: true, value: (t: string) => (t.startsWith('webgl') ? gl : null) });
  return canvas;
}
