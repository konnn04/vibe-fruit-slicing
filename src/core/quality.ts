export type QualityPref = 'auto' | 'high' | 'light';

/**
 * `hasWebGL`: có WebGL 2 hay không. `softwareGL`: có, nhưng do CPU vẽ.
 * Trình duyệt trên máy không có GPU (hoặc đã tắt tăng tốc phần cứng) vẫn chạy WebGL,
 * nhưng bằng CPU: SwiftShader, llvmpipe, hay "Microsoft Basic Render Driver" (WARP).
 * Nhận ra sớm để dùng luôn đường vẽ nhẹ, khỏi bắt người chơi chịu lag rồi mới hạ.
 */
export const { softwareGL, hasWebGL } = (() => {
  try {
    const g = document.createElement('canvas').getContext('webgl2');
    if (!g) return { softwareGL: false, hasWebGL: false };
    const e = g.getExtension('WEBGL_debug_renderer_info');
    const name = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER));
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return { hasWebGL: true, softwareGL: /swiftshader|llvmpipe|softpipe|software|basic render|warp/i.test(name) };
  } catch { return { softwareGL: false, hasWebGL: false }; }
})();
