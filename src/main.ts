import { Sound } from './audio/sound';
import { getFruit, SPECS, type FruitId } from './fruit/catalog';
import { hasWebGL, softwareGL, type QualityPref } from './core/quality';
import { bakeOptions } from './fruit/textures';
import { Game } from './game/game';
import { bindText, detectLang, getLang, setLang, t, tNode, type Key } from './i18n';
import { HandTracker } from './input/handTracker';
import { SoftStage } from './render/soft/softStage';
import { Stage } from './render/stage';
import type { StageBase } from './render/stageBase';
import { $, Ui } from './ui/ui';

const canvas = $<HTMLCanvasElement>('gl');
const ui = new Ui();
const sound = new Sound();
const status = $('status');
type Say = Key | '' | (() => string);
const say = (el: Element, x: Say) => bindText(el, () => (typeof x === 'function' ? x() : x && t(x)));
const setStatus = (x: Say, err = false) => { say(status, x); status.classList.toggle('err', err); };
const store = {
  get: (k: string, d: string) => { try { return localStorage.getItem('chem.' + k) ?? d; } catch { return d; } },
  set: (k: string, v: string) => { try { localStorage.setItem('chem.' + k, v); } catch { /* chế độ ẩn danh */ } },
};

function boot() {
  setLang(detectLang(store.get('lang', '')));
  const quality = store.get('quality', 'auto') as QualityPref;
  const cpuOnly = softwareGL || !hasWebGL;
  const startLight = !hasWebGL || quality === 'light' || (quality === 'auto' && softwareGL);
  bakeOptions.low = startLight && cpuOnly;
  let stage: StageBase;
  try { stage = hasWebGL ? new Stage(canvas, startLight) : new SoftStage(canvas); } catch (e) {
    console.error(e);
    setStatus('err.gfx', true);
    for (const id of ['btn-cam', 'btn-mouse']) $<HTMLButtonElement>(id).disabled = true;
    return;
  }
  const game = new Game(stage, sound, ui);
  sound.onBeat = (s) => game.beat(s);
  const tracker = new HandTracker((x, y) => stage.landmarkToWorld(x, y));
  let ready = false;

  // GPU treo giữa chừng: nếu trình duyệt không tự phục hồi thì tải lại, lần này sẽ rơi về cách vẽ còn dùng được
  let lost = 0;
  canvas.addEventListener('webglcontextlost', () => { lost = window.setTimeout(() => location.reload(), 3000); });
  canvas.addEventListener('webglcontextrestored', () => clearTimeout(lost));

  /* ---------- chuột và cảm ứng */
  const pts = new Map<number, { x: number; y: number }>();
  canvas.addEventListener('pointerdown', (e) => {
    if (game.state === 'intro' || game.paused) return;
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = stage.screenToWorld(e.clientX, e.clientY);
    pts.set(e.pointerId, { x, y }); game.blade('p' + e.pointerId).begin(x, y);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    [p.x, p.y] = stage.screenToWorld(e.clientX, e.clientY);
  });
  const up = (e: PointerEvent) => { if (pts.delete(e.pointerId)) game.blade('p' + e.pointerId).end(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  document.querySelectorAll<HTMLButtonElement>('.choice').forEach((b) => b.addEventListener('click', () => game.pick(b.dataset.choice!)));

  /* ---------- vòng lặp */
  let last = performance.now();
  const frame = (t: number) => {
    const raw = (t - last) / 1000, dt = Math.min(0.05, Math.max(0.001, raw)); last = t;
    const now = performance.now() / 1000;
    for (const [id, p] of pts) { const b = game.blade('p' + id); if (b.active && Math.hypot(p.x - b.x, p.y - b.y) > 0.004) b.move(p.x, p.y, dt, now); else { b.px = b.x; b.py = b.y; } }
    game.update(dt, now);
    stage.render();
    game.afterRender(dt, canvas);
    ui.tick(dt);
    if (ready) stage.adapt(raw);
    requestAnimationFrame(frame);
  };

  /* ---------- vào game */
  const enter = async (camera: boolean) => {
    const btns = [$<HTMLButtonElement>('btn-cam'), $<HTMLButtonElement>('btn-mouse')];
    btns.forEach((b) => (b.disabled = true));
    void sound.unlock();
    if (camera) {
      try {
        await tracker.start((s) => setStatus(s === 'camera' ? 'ask.camera' : 'load.model'));
        stage.setVideo(tracker.video); game.tracker = tracker; void listCameras();
        tracker.video.addEventListener('resize', () => stage.resize());
      } catch (e) {
        console.error(e);
        const n = (e as Error).name;
        setStatus(
          n === 'NotAllowedError' ? 'err.denied' : n === 'NotFoundError' ? 'err.none' : n === 'NotReadableError' ? 'err.busy' : n === 'NotSupportedError' ? 'err.https'
          : () => t('err.tracker', { why: (e as Error).message }), true);
        btns.forEach((b) => (b.disabled = false));
        return;
      }
    }
    setStatus(''); ui.setMouseMode(!camera); btns.forEach((b) => (b.disabled = false));
    game.toMenu(); sound.start();
  };
  $('btn-cam').addEventListener('click', () => void enter(true));
  $('btn-mouse').addEventListener('click', () => void enter(false));

  /* ---------- công cụ và tạm dừng */
  const mute = $('t-mute');
  const setMute = (m: boolean) => { sound.setMuted(m); mute.setAttribute('aria-pressed', String(m)); store.set('mute', m ? '1' : ''); };
  setMute(!!store.get('mute', '')); mute.addEventListener('click', () => { setMute(!sound.muted); mute.blur(); });
  for (const id of ['t-pause', 't-set']) $(id).addEventListener('click', () => { if (game.state !== 'finale') game.setPaused(true); });
  const full = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});
  $('t-full').addEventListener('click', () => { full(); $('t-full').blur(); });
  $('p-resume').addEventListener('click', () => game.setPaused(false));
  $('p-menu').addEventListener('click', () => { game.setPaused(false); game.toMenu(); });
  $('pause').addEventListener('close', () => game.setPaused(false));

  /* ---------- bảng cài đặt: chỉnh là áp dụng ngay và nhớ cho lần sau */
  const range = (id: string, key: string | (() => string), def: number, apply: (v: number) => void, suffix = '%') => {
    const el = $<HTMLInputElement>(id), out = el.nextElementSibling as HTMLOutputElement;
    const k = () => (typeof key === 'string' ? key : key());
    const set = (v: number) => { el.value = String(v); out.textContent = `${el.value}${suffix}`; apply(+el.value); };
    set(+store.get(k(), String(def)));
    el.addEventListener('input', () => { set(+el.value); store.set(k(), el.value); });
    return set;
  };
  const radio = (name: string, value: string, apply: (v: string) => void) => {
    const all = [...document.querySelectorAll<HTMLInputElement>(`[name=${name}]`)];
    const set = (v: string) => { all.forEach((r) => (r.checked = r.value === v)); apply(v); };
    all.forEach((r) => r.addEventListener('change', () => { set(r.value); store.set(name, r.value); }));
    set(value);
    return set;
  };

  const hint = () => say($('q-hint'), () => {
    const q = document.querySelector<HTMLInputElement>('[name=quality]:checked')?.value;
    return t(
      !hasWebGL ? 'q.nowebgl'
      : q === 'auto' ? (!stage.light ? 'q.auto.high' : softwareGL ? 'q.auto.cpu' : 'q.auto.light')
      : q === 'high' ? (softwareGL ? 'q.high.cpu' : 'q.high.about') : 'q.light.about');
  });
  let scaled = false;
  range('s-res', 'res', 100, (v) => { stage.resScale = v / 100; if (scaled) stage.setLight(stage.light); scaled = true; });
  radio('quality', quality, (v) => {
    stage.autoLight = v === 'auto';
    const want = v === 'light' || (v === 'auto' && softwareGL);
    if (want !== stage.light || stage.resScale !== 1) stage.setLight(want);
    hint();
  });
  if (!hasWebGL) document.querySelectorAll<HTMLInputElement>('[name=quality]').forEach((q) => { q.checked = q.value === 'light'; q.disabled = true; });
  stage.onLight = hint;
  range('s-shake', 'shake', 100, (v) => (stage.shakeScale = v / 100));
  const fps = $('fps'), fpsBox = $<HTMLInputElement>('s-fps');
  const showFps = (v: boolean) => { fpsBox.checked = v; fps.hidden = !v; store.set('fps', v ? '1' : ''); };
  showFps(!!store.get('fps', '')); fpsBox.addEventListener('change', () => showFps(fpsBox.checked));

  range('s-master', 'v.master', 100, (v) => sound.setVolume('master', v / 100));
  range('s-music', 'v.music', 100, (v) => sound.setVolume('music', v / 100));
  range('s-fx', 'v.fx', 100, (v) => sound.setVolume('fx', v / 100));
  // Buông tay khỏi thanh trượt thì phát thử một nhát chém để nghe mức mới
  for (const id of ['s-master', 's-fx']) $(id).addEventListener('change', () => sound.slice('juicy', 1, 0, 1));

  // Mỗi kiểu nền nhớ độ tối riêng: camera gốc cần tối hơn để trái cây nổi
  let look = store.get('look', '0');
  const setDark = range('s-dark', () => `dark${look}`, look === '1' ? 45 : 0, (v) => (stage.backdrop.u.uDark.value = v / 100));
  const setLook = radio('look', look, (v) => {
    look = v; stage.backdrop.u.uNatural.value = +v; setDark(+store.get(`dark${v}`, v === '1' ? '45' : '0'));
  });

  tracker.cpu = cpuOnly;
  radio('hands', store.get('hands', cpuOnly ? '1' : '2'), (v) => tracker.setHands(+v));
  range('s-sense', 'sense%', 100, (v) => (tracker.sensitivity = v / 100));

  radio('gesture', store.get('gesture', 'pinch'), (v) => {
    const g = v === 'point' ? 'point' : 'pinch';
    tracker.gesture = g; ui.setGesture(g);
    say($('ges-hint'), `gesture.${g}.about`);
  });

  /* ---------- vùng chơi: hiện khung trong lúc kéo và một lát sau khi buông */
  let adjusting = 0;
  const showField = () => { document.body.classList.add('adjusting'); clearTimeout(adjusting); adjusting = window.setTimeout(() => document.body.classList.remove('adjusting'), 1800); };
  const root = document.documentElement.style;
  range('s-mx', 'margin.x', 0, (v) => { stage.margin.x = v / 100; root.setProperty('--mx', String(v / 100)); });
  range('s-my', 'margin.y', 0, (v) => { stage.margin.y = v / 100; root.setProperty('--my', String(v / 100)); });
  for (const id of ['s-mx', 's-my']) $(id).addEventListener('input', showField);

  /* ---------- chọn camera */
  const camSel = $<HTMLSelectElement>('s-cam'), camHint = $('cam-hint');
  const camNote = (x: Say, err = false) => { say(camHint, x); camHint.classList.toggle('err', err); };
  tracker.deviceId = store.get('camera', '');
  const listCameras = async () => {
    const on = !!game.tracker, cams = on ? await tracker.cameras() : [];
    camSel.replaceChildren(...(cams.length ? cams.map((c) => new Option(c.label, c.id)) : [new Option(t('cam.off'), '')]));
    camSel.disabled = cams.length < 2;
    if (cams.length) camSel.value = tracker.activeId;
    if (!on) camNote('cam.off.about');
    else if (!camHint.classList.contains('err')) camNote(cams.length === 1 ? 'cam.one' : '');
  };
  camSel.addEventListener('change', async () => {
    const name = camSel.selectedOptions[0]?.text ?? '';
    camSel.disabled = true; camNote(() => t('cam.switching', { name }));
    try {
      await tracker.switchCamera(camSel.value);
      store.set('camera', camSel.value); stage.setVideo(tracker.video); camNote('');
    } catch (e) {
      console.error(e);
      const busy = (e as Error).name === 'NotReadableError';
      camNote(() => t(busy ? 'cam.fail.busy' : 'cam.fail', { name }), true);
    }
    await listCameras();
  });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => void listCameras());
  tracker.onLost = () => { camNote('cam.lost', true); void listCameras().then(() => { camSel.disabled = camSel.options.length < 1; }); if (game.state !== 'finale') game.setPaused(true); };
  void listCameras();

  // Trang web không được phép mở địa chỉ nội bộ của trình duyệt, nên chỉ hiện để người chơi chép
  const scheme = /Edg\//.test(navigator.userAgent) ? 'edge' : 'chrome';
  const code = (text: string) => { const c = document.createElement('code'); c.textContent = text; return c; };
  bindText($('gpu-1'), () => tNode('gpu.1', 'url', code(`${scheme}://settings/system`)));
  bindText($('gpu-check'), () => tNode('gpu.check', 'url', code(`${scheme}://gpu`)));

  /* ---------- ngôn ngữ */
  const setLangUi = radio('lang', getLang(), (v) => {
    setLang(v === 'en' ? 'en' : 'vi');
    $('t-lang').textContent = v === 'en' ? 'VI' : 'EN';
    if (!game.tracker) void listCameras(); // dòng "Chưa bật camera" nằm trong <select>
  });
  $('t-lang').addEventListener('click', () => { const v = getLang() === 'vi' ? 'en' : 'vi'; setLangUi(v); store.set('lang', v); });

  setInterval(() => {
    if (!fps.hidden) fps.textContent = t('fps', { fps: stage.fps.toFixed(0), size: `${canvas.width}×${canvas.height}`, how: t(!hasWebGL ? 'fps.cpu' : stage.light ? 'fps.light' : 'fps.high') });
    if (game.paused) $('p-diag').textContent = game.tracker ? t('diag', { fps: tracker.fps.toFixed(0), ms: tracker.inferMs.toFixed(0), how: tracker.delegate }) : '';
  }, 400);

  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'p' || (k === 'escape' && !game.paused)) { if (game.state === 'finale') return; game.setPaused(!game.paused); if (k === 'escape') e.preventDefault(); }
    else if (k === 'm') setMute(!sound.muted);
    else if (k === 'f') full();
    else if (k === 'v') { setLook(look === '1' ? '0' : '1'); store.set('look', look); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (game.state === 'play') game.setPaused(true); sound.suspend(); } else { last = performance.now(); sound.resume(); }
  });

  /* ---------- nướng texture từng quả một để trang không đứng hình */
  const ids = Object.keys(SPECS) as FruitId[];
  const btns = [$<HTMLButtonElement>('btn-cam'), $<HTMLButtonElement>('btn-mouse')];
  btns.forEach((b) => (b.disabled = true));
  let i = 0;
  const bakeNext = () => {
    if (i < ids.length) { const n = Math.round((i / ids.length) * 100); setStatus(() => t('load', { n })); getFruit(ids[i++]!); setTimeout(bakeNext, 0); return; }
    setStatus(''); btns.forEach((b) => (b.disabled = false));
    ui.screen('intro'); last = performance.now(); requestAnimationFrame(frame);
    setTimeout(() => (ready = true), 3000);
  };
  bakeNext();
  if (import.meta.env.DEV) Object.assign(window, { __game: game, __stage: stage, __tracker: tracker, __sound: sound });
}
boot();
