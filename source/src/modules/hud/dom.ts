import { keyLabel, keyWords } from '../../core/keymap.ts';
import { BINDINGS, type Action, type PadLayout } from '../../core/input.ts';
import { now as live } from '../../core/keys/prompt.ts';
import { capNamedLive, liveCap, liveReach, menuCaps, namedLive } from './keys-text/caps.ts';
import { classicKeys } from './keys-text/classic.ts';
import { follow, node, put, words } from './keys-text/words.ts';
import { memo } from './slim/gather-memo.ts';
import { inkOn } from './look/marks.ts';
import { EMBLEM_RULES, EMBLEMS } from './nhome/emblems.ts';
import { padFor, padForName, padText } from './pad.ts';
import { keyName } from './util.ts';

type Child = Node | string | number | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  append(e, kids);
  return e;
}
export function append(e: Element, kids: Child[]) {
  for (const k of kids) if (k !== null && k !== undefined && k !== false && k !== '') e.append(typeof k === 'object' ? k : live.live ? node(String(k)) : document.createTextNode(classic(String(k))));
}
export const text = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, s: unknown) => {
  const e = h(tag, cls);
  const v = s === null || s === undefined ? '' : String(s);
  if (live.live) put(e, v, tag, cls); else e.textContent = classic(v);
  return e;
};
const classic = (s: string) => classicKeys(s, device.pad, device.layout);
export function set(e: HTMLElement, s: string) { if (live.live) put(e, s); else { const v = classic(s); if (e.textContent !== v) e.textContent = v; } }
export function show(e: HTMLElement, on: boolean) { if (e.hidden === on) e.hidden = !on; }

export const clicks = { after: () => {} };

export function button(cls: string, run: () => void, ...kids: Child[]) {
  const b = h('button', cls, ...kids);
  b.type = 'button';
  b.tabIndex = -1;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => { e.stopPropagation(); if (!b.disabled) { run(); clicks.after(); } });
  return b;
}

export const kbd = (k: string) => text('kbd', '', k);
export function padCap(b: string) {
  const e = text('kbd', 'gc-pad', b);
  e.dataset.b = b;
  return e;
}

export const device: { pad: boolean; layout: PadLayout } = { pad: false, layout: 'foot' };
const said = new Map<string, string>();
export function say(t: string) {
  if (live.live) return words(t);
  if (!device.pad) return keyWords(t);
  if (!t) return t;
  const k = device.layout + live.version + t;
  let v = said.get(k);
  if (v === undefined) { if (said.size > 200) said.clear(); said.set(k, (v = padText(t, device.layout))); }
  return v;
}

const keyOf = (a: Action) => keyLabel(keyName(BINDINGS[a]?.[0] ?? a));
export const reachable = (a: Action) => (live.live ? liveReach(a) : !device.pad || !!padFor(a, device.layout, true));
export const cap = (a: Action) => (live.live ? liveCap(a) : device.pad ? padCap(padFor(a, device.layout)) : kbd(keyOf(a)));
export const capNamed = (k: string) => (live.live ? capNamedLive(k) : device.pad ? padCap(padForName(k, device.layout, true)) : kbd(keyLabel(k)));
export const reachableName = (k: string) => (live.live ? namedLive(k) : !device.pad || !!padForName(k, device.layout, true));
follow(device);

const MENU_PAD: Record<string, string> = { '↑↓': 'D-pad', '←→': 'D-pad', Enter: 'A', Esc: 'B', '⌫': 'B' };
export function hint(keys: string | string[], label: string, pad?: string[] | null, padLabel = label) {
  let ks = Array.isArray(keys) ? keys : [keys], bs = pad === undefined ? [MENU_PAD[ks.join('')] ?? ks.join('')] : pad ?? [];
  if (live.live) [ks, bs] = menuCaps(ks, bs, pad === undefined);
  return h('span', `gc-hint${bs.length ? '' : ' gc-kb-only'}${ks.length ? '' : ' gc-pad-only'}`, h('span', 'gc-caps gc-kb-only', ...ks.map(kbd)), h('span', 'gc-caps gc-pad-only', ...bs.map(padCap)), ...(padLabel === label ? [label] : [text('span', 'gc-kb-only', label), text('span', 'gc-pad-only', padLabel)]));
}

export const ICONS: Record<string, string> = {
  ...EMBLEMS,
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  door: 'M13 4h6v16h-6M4 12h10m-4-4l4 4-4 4',
  flag: 'M6 21V4m0 1h11l-2.5 4L17 13H6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  target: 'M12 4a8 8 0 100 16 8 8 0 000-16zm0 5a3 3 0 100 6 3 3 0 000-6z',
  bus: 'M7 4h10a2 2 0 012 2v11H5V6a2 2 0 012-2zM5 12h14M8 17v3m8-3v3',
  pin: 'M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0113 0c0 4.8-6.5 11-6.5 11zm0-8.8a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4z',
  bag: 'M5 8h14l-1 12H6zM9 8V7a3 3 0 016 0v1',
  food: 'M7 3v8m-2.5-8v5a2.5 2.5 0 005 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 8v2H17',
  cup: 'M5 8h11v6a5 5 0 01-5 5h-1a5 5 0 01-5-5zM16 10h1.5a2.5 2.5 0 010 5H16',
  drink: 'M6 4h12l-6 8zM12 12v8m-4 0h8',
  car: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v3m10-3v3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  cross: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z',
  shield: 'M12 3l8 3v6c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V6z',
  cash: 'M12 3v18M16 6.8C15.3 5.7 13.8 5 12 5c-2.4 0-4 1.3-4 3.2 0 4.3 8 2.6 8 7.3 0 2-1.7 3.5-4 3.5-2 0-3.6-.8-4.3-2',
  building: 'M5 20V5h9v15m0-10h5v10M3 20h18M9 9h1m-1 4h1',
  book: 'M4 5h6a2 2 0 012 2v13a2 2 0 00-2-2H4zm16 0h-6a2 2 0 00-2 2v13a2 2 0 012-2h6z',
  tree: 'M12 3l6 9h-3l4 5H5l4-5H6zm0 14v4',
  road: 'M8 3L4 21M16 3l4 18M12 4v3m0 4v3m0 4v2',
  trophy: 'M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a4 4 0 004 4m9-5h3v1a4 4 0 01-4 4m-4 3v6m-4 0h8',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  person: 'M12 4a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM5 20a7 7 0 0114 0',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zm5 12l5 5',
  locate: 'M12 6a6 6 0 100 12 6 6 0 000-12zm0-4v4m0 12v4M2 12h4m12 0h4',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14m6-12v14',
  chart: 'M5 20V11m7 9V4m7 16v-6',
  back: 'M15 5l-7 7 7 7',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zm0-6v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20 14A8.5 8.5 0 0110 4a8.5 8.5 0 1010 10z',
  cloud: 'M7 18a4.5 4.5 0 01-.5-9A6 6 0 0118 10a4 4 0 01-.5 8z',
  rain: 'M7 15a4.5 4.5 0 01-.5-9A6 6 0 0118 7a4 4 0 01-.5 8zM9 18l-1 3m5-3l-1 3m5-3l-1 3',
  snow: 'M12 3v18M4.2 7.5l15.6 9m0-9l-15.6 9',
  fog: 'M4 8h16M6 12h14M4 16h12M8 20h8',
  parking: 'M8 20V4h5a4.5 4.5 0 010 9H8',
  fuel: 'M5 20V5h9v15M3 20h13M5 10h9m0-2l4 3v6a1.5 1.5 0 003 0V9l-3-3',
  route: 'M6 17a2 2 0 100 4 2 2 0 000-4zM18 3a2 2 0 100 4 2 2 0 000-4zM8 19h8a3.5 3.5 0 000-7H8a3.5 3.5 0 010-7h8',
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  camera: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  gem: 'M7 4h10l4 5-9 11L3 9zM3 9h18M9.5 9L12 20l2.5-11',
  bike: 'M6 13a3.5 3.5 0 100 7 3.5 3.5 0 000-7zm12 0a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM6 16.5l4-8h5l3 8M9 6h3m3-.5h2.5l-2.5 3',
  compass: 'M12 3a9 9 0 100 18 9 9 0 000-18zm3.5 5.5l-2 5-5 2 2-5z',
  pack: 'M6 10a6 6 0 0112 0v10H6zM9 15h6v5H9zM10 9h4',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  bell: 'M6 17v-6a6 6 0 0112 0v6l1.5 1h-15zM10 20.5a2.5 2.5 0 004 0',
  chat: 'M4 5h16v11H10l-5 4v-4H4z',
  dot: 'M12 9a3 3 0 100 6 3 3 0 000-6z',
};

const SVG = 'http://www.w3.org/2000/svg';
export function icon(name: string, cls = 'gc-icon') {
  const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[name] ?? ICONS.dot);
  s.append(p);
  return s;
}

const KIND_ICONS: [RegExp, string, string][] = [
  ...EMBLEM_RULES,
  [/\b(home|safehouse|residence)\b/, 'home', '#5fb98a'],
  [/\b(objective|goal|target|destination)\b/, 'target', '#f2b43c'],
  [/waypoint/, 'pin', '#c77dff'],
  [/police|\bcop\b|wanted|enemy|pursuit/, 'shield', '#e5484d'],
  [/\bbus\b|transit|\bmtd\b/, 'bus', '#6fa8dc'],
  [/coffee|cafe|café|\btea\b|bakery|donut|bagel|juice|smoothie/, 'cup', '#c9956b'],
  [/food|restaurant|dining|pizza|burger|grill|deli\b|sandwich|taco|ice cream|dessert|chicken/, 'food', '#e08a4f'],
  [/\bbar\b|\bpub\b|drink|night ?club|brewery|tavern|lounge/, 'drink', '#c77db0'],
  [/\bbike|bicycl/, 'bike', '#2fd08a'],
  [/\brace\b|racing|time ?trial/, 'flag', '#f2b43c'],
  [/deliver|parcel|package/, 'box', '#ff7a1a'],
  [/\bphoto|camera/, 'camera', '#22d3e0'],
  [/collect|keepsake|\bgem\b/, 'gem', '#f5c518'],
  [/\bdash\b|sprint/, 'bolt', '#b46cff'],
  [/\btour\b/, 'compass', '#3d9bff'],
  [/\bintro\b/, 'flag', '#ffb020'],
  [/\bcar\b|vehicle|garage|taxi|\bride\b|\btow|auto repair/, 'car', '#7fb3c8'],
  [/fuel|\bgas\b/, 'fuel', '#b8a07a'],
  [/parking/, 'parking', '#7f9cc0'],
  [/hospital|clinic|health|pharm|medic|doctor|dentist|drug/, 'cross', '#e07a7a'],
  [/\bbank|\batm\b|cash|money|\bjob\b|credit union/, 'cash', '#7cc47c'],
  [/library|book|study|academic|school/, 'book', '#9aa7d9'],
  [/sport|stadium|arena|\bgym\b|fitness|challenge/, 'trophy', '#e3a64a'],
  [/shop|store|market|grocery|retail|cloth|mall|convenience/, 'bag', '#7fb3c8'],
  [/\bnpc\b|contact|person|giver/, 'person', '#f2b43c'],
  [/activit|mission|quest|\bevent\b/, 'star', '#f2b43c'],
  [/\bpark\b|garden|nature|\bwood|\bquad/, 'tree', '#7fae7a'],
  [/landmark|statue|monument|attraction|\bpoi\b/, 'star', '#9fb4cc'],
];
const kindHit = memo((s?: string) => { const k = String(s ?? '').toLowerCase().replace(/[_-]+/g, ' '); return k ? KIND_ICONS.find(([re]) => re.test(k)) : undefined; });
const isColor = memo((c: string) => CSS.supports('color', c));
export function kindStyle(kind: string | undefined, iconName?: string) {
  const hit = kindHit(kind);
  const own = iconName && (Object.hasOwn(ICONS, iconName) ? iconName : iconName === 'goal' ? 'target' : [...iconName].length > 2 ? kindHit(iconName)?.[1] : undefined);
  return { icon: own ?? hit?.[1] ?? 'dot', color: hit?.[2] ?? '#c9d1dc', glyph: !own && iconName && [...iconName].length <= 2 ? iconName : undefined };
}

export function color(c: string | undefined, fallback = '#8a94a6') {
  if (typeof c === 'string' && /^[0-9a-f]{6}$/i.test(c)) return `#${c}`;
  return typeof c === 'string' && c.length < 40 && isColor(c) ? c : fallback;
}

export function badge(short: string, bg: string | undefined, fg?: string) {
  const b = text('span', 'gc-line', short), c = color(bg);
  b.style.background = c;
  b.style.color = fg ? color(fg, '#fff') : contrast(c);
  return b;
}
function contrast(c: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) > 150 ? '#111' : '#fff';
}

export function chip(name: string, c: string) {
  const e = h('span', 'gc-chip', icon(name));
  e.style.setProperty('--c', c);
  e.style.setProperty('--on-c', inkOn(c));
  return e;
}

export interface NavItem { el: HTMLElement; run?: () => void; adjust?: (dir: number) => void;   slide?: boolean; disabled?: boolean }

export class Nav {
  items: NavItem[] = [];
  index = -1;
  wrap = true;
  el: HTMLElement;
  private sound: (name: string) => void;
  constructor(cls = 'gc-list', sound: (name: string) => void = () => {}) { this.el = h('div', cls); this.el.setAttribute('role', 'list'); this.sound = sound; }

  clear() { this.items = []; this.index = -1; this.el.replaceChildren(); }
  add(el: HTMLElement, run?: () => void, o: { adjust?: (d: number) => void; slide?: boolean; disabled?: boolean } = {}) {
    const it: NavItem = { el, run, ...o }, i = this.items.push(it) - 1;
    el.classList.add('gc-row');
    el.setAttribute('role', 'listitem');
    el.classList.toggle('off', !!o.disabled);
    if (el instanceof HTMLButtonElement) { el.type = 'button'; el.tabIndex = -1; }
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('pointermove', (e) => { if (this.index !== i && (e.movementX || e.movementY)) this.select(i, false); });
    el.addEventListener('click', () => { this.select(i, false); this.activate(); });
    this.el.append(el);
    return it;
  }
  note(el: HTMLElement) { this.el.append(el); }

  select(i: number, scroll = true) {
    this.items[this.index]?.el.classList.remove('sel');
    this.index = i >= 0 && i < this.items.length ? i : -1;
    const it = this.items[this.index];
    if (!it) return;
    it.el.classList.add('sel');
    if (scroll) it.el.scrollIntoView({ block: 'nearest' });
  }
  first() { const i = this.items.findIndex((t) => !t.disabled); this.select(i < 0 ? 0 : i, false); this.el.scrollTop = 0; }
  move(d: number) {
    const n = this.items.length;
    if (!n) return;
    let i = this.index;
    for (let k = 0; k < n; k++) {
      i = i < 0 ? (d > 0 ? 0 : n - 1) : this.wrap ? (i + d + n) % n : Math.max(0, Math.min(n - 1, i + d));
      if (!this.items[i].el.hidden) break;
    }
    this.select(i);
    this.sound('hover');
  }
  activate() {
    const it = this.items[this.index];
    if (!it || it.disabled) return;
    this.sound('click');
    if (it.run) it.run(); else it.adjust?.(1);
  }
  get current() { return this.items[this.index]; }
  key(code: string, repeat = false): boolean {
    if (code === 'ArrowDown' || code === 'KeyS') this.move(1);
    else if (code === 'ArrowUp' || code === 'KeyW') this.move(-1);
    else if (repeat && device.pad && !this.current?.slide && (code === 'ArrowLeft' || code === 'ArrowRight')) return true;
    else if ((code === 'ArrowLeft' || code === 'KeyA') && this.current?.adjust) this.current.adjust(-1);
    else if ((code === 'ArrowRight' || code === 'KeyD') && this.current?.adjust) this.current.adjust(1);
    else if (code === 'PageDown') this.select(Math.min(this.items.length - 1, this.index + 6));
    else if (code === 'PageUp') this.select(Math.max(0, this.index - 6));
    else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space' || code === 'KeyE') { if (!repeat) this.activate(); }
    else return false;
    return true;
  }
}

export function row(label: string, detail?: string, lead?: Element, trail?: Child) {
  return h('button', '', lead, h('span', 'gc-row-main', text('span', 'gc-row-label', label), detail ? text('span', 'gc-row-detail', detail) : null), trail ? h('span', 'gc-row-trail', trail) : null);
}
