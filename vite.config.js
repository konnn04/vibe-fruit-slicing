import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/**
 * MediaPipe nạp file .wasm lúc chạy, nên ta chép nó từ node_modules sang public/wasm.
 * Nhờ vậy game không phụ thuộc CDN và phiên bản wasm luôn khớp với package.
 */
function mediapipeWasm() {
  const files = ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm'];
  return {
    name: 'mediapipe-wasm',
    config() {
      const from = resolve('node_modules/@mediapipe/tasks-vision/wasm');
      const to = resolve('public/wasm');
      mkdirSync(to, { recursive: true });
      for (const f of files) {
        const src = resolve(from, f);
        const dst = resolve(to, f);
        if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) copyFileSync(src, dst);
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [mediapipeWasm()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
