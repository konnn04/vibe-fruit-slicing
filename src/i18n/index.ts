import { en } from './en';
import { vi } from './vi';

export type Lang = 'vi' | 'en';
export type Key = keyof typeof vi;
type Params = Record<string, string | number>;
type Text = string | (string | Node)[];

const DICT: Record<Lang, Record<Key, string>> = { vi, en };
let current: Lang = 'vi';
export const getLang = () => current;

/** Lấy câu theo ngôn ngữ đang dùng, thay {ten} bằng giá trị trong `p`. */
export const t = (key: Key, p?: Params): string => {
  const s = DICT[current][key];
  return p ? s.replace(/\{(\w+)\}/g, (m, k: string) => String(p[k] ?? m)) : s;
};

/** Như `t`, nhưng một chỗ {ten} được thay bằng phần tử HTML. */
export const tNode = (key: Key, name: string, node: Node): (string | Node)[] => {
  const [a = '', b = ''] = DICT[current][key].split(`{${name}}`);
  return [a, node, b];
};

const live = new Map<Element, () => Text>();
/**
 * Ghi chữ vào phần tử và nhớ cách viết, để khi đổi ngôn ngữ chữ đó được viết lại.
 * Dùng cho chữ do code sinh ra; chữ cố định thì gắn `data-i18n` trong HTML.
 */
export function bindText(el: Element, make: () => Text) {
  live.set(el, make);
  write(el, make());
}
const write = (el: Element, x: Text) => { if (typeof x === 'string') el.textContent = x; else el.replaceChildren(...x); };

/** Lần đầu vào: đã chọn thì theo lựa chọn, chưa thì theo ngôn ngữ trình duyệt. */
export const detectLang = (saved: string): Lang =>
  saved === 'vi' || saved === 'en' ? saved : navigator.language.toLowerCase().startsWith('vi') ? 'vi' : 'en';

export function setLang(l: Lang) {
  current = l;
  document.documentElement.lang = l;
  document.title = t('title');
  document.querySelector('meta[name=description]')?.setAttribute('content', t('meta'));
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((e) => { e.textContent = t(e.dataset.i18n as Key); });
  document.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((e) => e.setAttribute('aria-label', t(e.dataset.i18nLabel as Key)));
  document.querySelector('.title')?.setAttribute('aria-label', t('title'));
  document.querySelectorAll('.title .half').forEach((e) => e.replaceChildren(t('title.1'), document.createElement('br'), t('title.2')));
  live.forEach((make, el) => write(el, make()));
}
