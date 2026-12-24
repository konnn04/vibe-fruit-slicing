import '@fontsource/dela-gothic-one/latin-400.css';
import '@fontsource/dela-gothic-one/latin-ext-400.css';
import '@fontsource/dela-gothic-one/vietnamese-400.css';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './style.css';
import { bindText, t } from '../i18n';
import type { Gesture } from '../input/pinch';
import type { Mode } from '../game/director';
import type { RunStats } from '../game/game';

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const LIFE = `<svg viewBox="0 0 48 34" aria-hidden="true"><path d="M1 5a23 23 0 0 0 46 0z" fill="#2c7a34"/><path d="M4.500 5a19.500 19.500 0 0 0 39 0z" fill="#e9f3c4"/><path d="M7 5a17 17 0 0 0 34 0z" fill="#ec2338"/><path d="M15 10l1.500 4M24 11v4.500M33 10l-1.500 4M20 17l.8 2.500M28 17l-.8 2.500" stroke="#1a0d0a" stroke-width="2.400" stroke-linecap="round"/></svg>`;

type ScreenData = { best?: Record<Mode, number>; mode?: Mode; stats?: RunStats };

/** Lớp giao diện DOM nằm trên canvas. Không chứa luật chơi. */
export class Ui {
  private fx = $('fx');
  private score$ = $<HTMLOutputElement>('score');
  private shown = 0; private target = 0;
  private counterEl: HTMLDivElement | null = null;
  private lastTime = '';
  private stats: RunStats | null = null;

  constructor() { $('btn-save').addEventListener('click', () => this.savePhoto()); }

  screen(name: 'intro' | 'menu' | 'play' | 'over' | 'none', d: ScreenData = {}) {
    document.body.dataset.screen = name;
    if (name !== 'play') this.powers(0, 0, 0);
    if (name !== 'none') this.counter(0, 0, 0);
    if (d.best) for (const m of ['classic', 'rush', 'zen'] as const) {
      const n = d.best[m];
      bindText(document.querySelector(`#menu [data-choice=${m}] em`)!, () => (n ? t('best', { n }) : ''));
    }
    if (d.mode) $('time').hidden = d.mode === 'classic';
    if (d.stats) this.results(d.stats);
  }
  private mouse = false;
  private gesture: Gesture = 'pinch';
  setMouseMode(mouse: boolean) { this.mouse = mouse; this.guide(); }
  setGesture(g: Gesture) { this.gesture = g; this.guide(); }
  private guide() {
    const point = this.gesture === 'point';
    document.body.dataset.gesture = this.mouse ? 'mouse' : this.gesture;
    bindText($('menu-title'), () => t(this.mouse ? 'menu.mouse' : point ? 'menu.point' : 'menu.pinch'));
    bindText($('lead'), () => t(point ? 'lead.point' : 'lead.pinch'));
  }

  slot(choice: string) {
    const e = document.querySelector<HTMLElement>(`body[data-screen] .screen [data-choice='${choice}'] .slot`);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width * 0.36 } : null;
  }

  score(v: number, best: number) {
    if (v === 0) { this.shown = 0; this.score$.textContent = '0'; }
    if (v > this.target) this.score$.animate([{ transform: 'scale(1.16)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
    this.target = v;
    bindText($('best'), () => (best ? (v > best ? t('best.new') : t('best', { n: best })) : ''));
  }
  tick(dt: number) {
    if (this.shown === this.target) return;
    const d = this.target - this.shown;
    this.shown = Math.abs(d) < 1.5 ? this.target : this.shown + d * Math.min(1, dt * 16);
    this.score$.textContent = String(Math.round(this.shown));
  }
  lives(n: number) {
    const el = $('lives');
    if (n >= 3) el.innerHTML = LIFE.repeat(3);
    el.hidden = n <= 0 && !el.children.length;
    el.setAttribute('aria-label', t('lives', { n: Math.max(0, n) }));
    [...el.children].forEach((c, i) => c.classList.toggle('lost', 3 - i > n));
  }
  clearLives() { $('lives').innerHTML = ''; }
  time(s: number) {
    const t = String(Math.ceil(s)); if (t === this.lastTime) return;
    this.lastTime = t; const e = $('time'); e.textContent = t; e.classList.toggle('low', s <= 10 && s > 0);
    if (s <= 5) e.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  }
  powers(gold: number, cold: number, hot: number) {
    const k = $('powers').children as HTMLCollectionOf<HTMLElement>;
    [gold, cold, hot].forEach((v, i) => { k[i]!.style.display = v > 0 ? 'block' : 'none'; k[i]!.style.setProperty('--v', `${v * 100}%`); });
  }

  private put(cls: string, x: number, y: number, ms: number) {
    const e = document.createElement('div'); e.className = cls;
    e.style.left = `${x}px`; e.style.top = `${y}px`; this.fx.append(e); setTimeout(() => e.remove(), ms);
    return e;
  }
  popup(x: number, y: number, text: string, cls = '', sub = '') {
    const e = this.put(`pop ${cls}`, Math.min(innerWidth - 60, Math.max(60, x)), Math.max(60, y), 850); e.textContent = text;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; e.append(s); }
  }
  combo(x: number, y: number, n: number, bonus: number, praise: string) {
    const e = this.put('combo', x, Math.min(innerHeight * 0.75, Math.max(innerHeight * 0.3, y)), 1250);
    e.style.setProperty('--n', String(Math.min(n, 9))); e.style.setProperty('--r', `${(Math.random() * 10 - 5).toFixed(1)}deg`);
    const b = document.createElement('b'), s = document.createElement('span');
    b.textContent = praise; s.textContent = t('combo', { n, bonus }); e.append(b, s);
    const half = e.offsetWidth / 2 + 24; // giữ chữ nằm trọn trong màn hình
    e.style.left = `${half * 2 > innerWidth ? innerWidth / 2 : Math.min(innerWidth - half, Math.max(half, x))}px`;
  }
  counter(x: number, y: number, n: number) {
    if (n <= 0) { this.counterEl?.remove(); this.counterEl = null; return; }
    if (!this.counterEl) { this.counterEl = document.createElement('div'); this.counterEl.className = 'counter'; this.fx.append(this.counterEl); }
    const e = this.counterEl; e.textContent = String(n); e.style.left = `${x}px`; e.style.top = `${Math.max(150, y)}px`;
    e.animate([{ transform: `scale(1.45) rotate(${Math.random() * 16 - 8}deg)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
  }
  banner(t: string, sub: string, cls: string) {
    const b = $('banner'); b.className = ''; void b.offsetWidth;
    b.children[0]!.textContent = t; b.children[1]!.textContent = sub; b.className = `show ${cls}`;
  }
  handLost(v: boolean) { $('hand-lost').classList.toggle('show', v && document.body.dataset.screen !== 'intro'); }
  pause(p: boolean) {
    const d = $<HTMLDialogElement>('pause'), playing = document.body.dataset.screen === 'play';
    if (p) { bindText($('p-title'), () => t(playing ? 'pause' : 'settings')); bindText($('p-resume'), () => t(playing ? 'resume' : 'done')); }
    if (p && !d.open) d.showModal(); else if (!p && d.open) d.close(); }

  private results(s: RunStats) {
    this.stats = s;
    bindText($('r-mode'), () => t(`mode.${s.mode}`));
    bindText($('r-record'), () => (s.record ? t('best.new') : t('best', { n: s.best })));
    $('r-fruits').textContent = String(s.fruits); $('r-combo').textContent = String(s.maxCombo); $('r-sweet').textContent = String(s.perfect);
    const out = $('r-score'), t0 = performance.now();
    const roll = () => { const k = Math.min(1, (performance.now() - t0) / 900); out.textContent = String(Math.round(s.score * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(roll); };
    roll();
    const f = $('photo'); f.hidden = !s.photo;
    if (s.photo) { const c = f.querySelector('canvas')!; c.width = s.photo.width; c.height = s.photo.height; c.getContext('2d')!.drawImage(s.photo, 0, 0); }
  }

  /** Ghép khung vỏ trứng và điểm số quanh ảnh rồi tải về máy. */
  private savePhoto() {
    const s = this.stats; if (!s?.photo) return;
    const W = s.photo.width, H = s.photo.height, m = Math.round(W * 0.028), foot = Math.round(W * 0.11);
    const c = document.createElement('canvas'); c.width = W + m * 2; c.height = H + m + foot;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f5e8cf'; g.fillRect(0, 0, c.width, c.height); g.drawImage(s.photo, m, m);
    g.fillStyle = '#4a160c'; g.textBaseline = 'middle'; g.font = `${foot * 0.46}px "Dela Gothic One"`; g.fillText(t('title'), m, H + m + foot / 2);
    g.textAlign = 'right'; g.fillStyle = '#b3260f'; g.fillText(t('photo.score', { n: s.score }), c.width - m, H + m + foot / 2);
    c.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `chem-hoa-qua-${s.score}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/jpeg', 0.92);
  }
}
