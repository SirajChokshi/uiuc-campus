import { isGender, nameGender } from '../../characters/api.ts';
import { speakerGender } from '../phone-messages/dialogue.ts';
import { actionRow } from './actions.ts';
import type { AppIcon, Child, Color, Glyph } from './api.ts';
import { agoText, joinLines, lineOf, spring, threadOf, unreadLines } from './notify-core.ts';
import { safe, type OS, type Posted } from './os.ts';

export function div(cls: string, ...kids: Child[]) {
  const e = document.createElement('div');
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false && k !== '') e.append(typeof k === 'object' ? k : String(k));
  return e;
}
export const setText = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; };

const SVG = 'http://www.w3.org/2000/svg';
export function svg(view: string, cls: string, inner: string) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', view); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = inner;
  return s;
}

const SOLID: Record<string, string> = {
  lock: '<path d="M7.5 10V7.6a4.5 4.5 0 019 0V10" fill="none" stroke="currentColor" stroke-width="2.3"/><rect x="5" y="10" width="14" height="11" rx="2.6"/>',
  unlock: '<path d="M12.5 10V6.6a4.5 4.5 0 019 0V8" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><rect x="3" y="10" width="14" height="11" rx="2.6"/>',
  camera: '<path fill-rule="evenodd" d="M9.2 4.2h5.6c.6 0 1.1.3 1.4.8l1 1.6h2.3A2.5 2.5 0 0122 9.1v8.4a2.5 2.5 0 01-2.5 2.5h-15A2.5 2.5 0 012 17.5V9.1a2.5 2.5 0 012.5-2.5h2.3l1-1.6c.3-.5.8-.8 1.4-.8zM12 8.6a4.6 4.6 0 100 9.2 4.6 4.6 0 000-9.2zm0 1.7a2.9 2.9 0 110 5.8 2.9 2.9 0 010-5.8z"/>',
  map: '<path d="M3 6.4l5.2-2.2v13.6L3.7 19.9a.5.5 0 01-.7-.5zM9.7 4.2l4.6 2v13.6l-4.6-2zM15.8 6.2l4.5-2.1a.5.5 0 01.7.5v13l-5.2 2.2z"/>',
  sun: '<circle cx="12" cy="12" r="4.8"/><path d="M12 2.2v2.2M12 19.6v2.2M2.2 12h2.2M19.6 12h2.2M5.1 5.1l1.5 1.5M17.4 17.4l1.5 1.5M5.1 18.9l1.5-1.5M17.4 6.6l1.5-1.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  cloud: '<path d="M7 19a5 5 0 01-.8-9.9A6.5 6.5 0 0118.6 10 4.5 4.5 0 0117.5 19z"/>',
  rain: '<path d="M7 15a4.5 4.5 0 01-.7-8.9A6 6 0 0118 7a4 4 0 01-.5 8z"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  fog: '<path d="M4 7h16M6 11h14M4 15h13M8 19h10" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  wallet: '<path d="M5 5h12.5a1.5 1.5 0 011.5 1.5V7H5.5A1.5 1.5 0 015 5z" opacity=".6"/><path fill-rule="evenodd" d="M3 7.5c.5.6 1.2 1 2 1h14a2 2 0 012 2V18a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 18zm14 5.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z"/>',
  pin: '<path fill-rule="evenodd" d="M12 2.5a7 7 0 017 7c0 5-5.6 10.8-6.4 11.6a.85.85 0 01-1.2 0C10.6 20.3 5 14.5 5 9.5a7 7 0 017-7zm0 4.3a2.7 2.7 0 100 5.4 2.7 2.7 0 000-5.4z"/>',
  bus: '<path fill-rule="evenodd" d="M7 2.5h10A3.5 3.5 0 0120.5 6v11a2 2 0 01-1.5 1.9V20a1.5 1.5 0 01-3 0v-1H8v1a1.5 1.5 0 01-3 0v-1.1A2 2 0 013.5 17V6A3.5 3.5 0 017 2.5zM6 7v5h12V7zm1.5 7.3a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6zm9 0a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z"/>',
  car: '<path fill-rule="evenodd" d="M7.4 4.5h9.2c1 0 1.9.6 2.3 1.6L20.6 10c.9.4 1.4 1.2 1.4 2.2V18a1.5 1.5 0 01-1.5 1.5h-1A1.5 1.5 0 0118 18v-1H6v1a1.5 1.5 0 01-1.5 1.5h-1A1.5 1.5 0 012 18v-5.8c0-1 .5-1.8 1.4-2.2l1.7-3.9c.4-1 1.3-1.6 2.3-1.6zm.4 2L6.3 10h11.4l-1.5-3.5zM6.5 12.2a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8zm11 0a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z"/>',
  photo: '<path fill-rule="evenodd" d="M5 4h14a3 3 0 013 3v10a3 3 0 01-3 3H5a3 3 0 01-3-3V7a3 3 0 013-3zm3.2 3.2a1.9 1.9 0 100 3.8 1.9 1.9 0 000-3.8zM4.5 17.5h15l-4.6-6.3-3.6 4.6-2.4-2.8z"/>',
  up: '<path d="M5.5 14.5L12 8l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  down: '<path d="M5.5 9.5L12 16l6.5-6.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  x: '<path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
};
export const GLYPH_FOR: Record<string, string> = { camera: 'camera', photos: 'photo', maps: 'map', transit: 'bus', cabby: 'car', messages: 'message-fill', activities: 'star-fill', homes: 'home-fill' };

export function ico(os: OS, g: Glyph, cls = ''): SVGSVGElement {
  if (typeof g === 'string' && Object.hasOwn(SOLID, g)) return svg('0 0 24 24', `nt-ico ${cls}`.trim(), SOLID[g]);
  return os.ui.glyph(g, cls || undefined);
}

export const tint = (os: OS, c: Color) => os.ui.color(c);

const FALLBACK: AppIcon = { bg: ['#a5a5ab', '#6e6e75'], glyph: 'bell-fill' };
const MESSAGES: AppIcon = { bg: ['#67f07e', '#0bc42a'], glyph: 'message-fill' };
export const iconOf = (os: OS, app: string): AppIcon => os.apps.get(app)?.icon ?? (app === 'messages' ? MESSAGES : FALLBACK);

export const threadFor = (os: OS, n: Posted) => {
  const id = threadOf(n);
  return id && n.app === 'messages' ? safe(() => os.phone.messages.thread(id), undefined) : undefined;
};
export const nameIn = (os: OS) => (id: string) => os.phone.messages.get(id)?.name;

export function lead(os: OS, n: Posted, size = 38) {
  const icon = iconOf(os, n.app);
  let who = n.avatar;
  const t = threadFor(os, n);
  if (!who) { if (t) who = t.contact; }
  else if (t && (who as { id?: string }).id === t.contact.id) who = t.contact;
  if (!who) return div('nt-lead', os.ui.appIcon(icon, size));
  const named = nameGender(who.name);
  const gender = who.gender ?? (t ? undefined : speakerGender(os.ctx, who.name) ?? (isGender(named) ? named : undefined));
  const face = os.ui.avatar({ name: who.name || n.title, color: who.color, glyph: who.glyph, emoji: who.emoji, gender, size });
  const e = div('nt-lead nt-face', face, div('nt-badge', os.ui.appIcon(icon, Math.round(size * 0.45))));
  e.style.setProperty('--nt-s', `${size}px`);
  return e;
}

export function freshLine(os: OS, n: Posted) {
  const t = threadFor(os, n), m = t?.messages[t.messages.length - 1];
  return m && !m.mine && m.by ? lineOf(m, nameIn(os), os.phone.fmt.money) || n.body || '' : n.body ?? '';
}

export function waitingLines(os: OS, n: Posted): string[] {
  const t = threadFor(os, n);
  const l = t ? unreadLines(t, 4, nameIn(os), os.phone.fmt.money) : [];
  return l.length ? l : n.body ? [n.body] : [];
}

export interface Card { el: HTMLElement; main: HTMLElement; title: HTMLElement; when: HTMLElement; body: HTMLElement; acts: HTMLElement | null }

export function fillBody(body: HTMLElement, lines: readonly string[]) {
  const text = joinLines(lines);
  body.hidden = !text;
  body.classList.toggle('nt-joined', lines.length > 1);
  setText(body, text);
}

export function actions(os: OS, n: Posted, keys?: HTMLElement | null) {
  const row = actionRow(os, n, keys);
  if (row) for (const b of row.children) {
    const t = b.lastChild;
    if (t && t.nodeType === 3) { const l = document.createElement('span'); l.className = 'nt-act-label'; t.replaceWith(l); l.append(t); }
  }
  return row;
}

export function card(os: OS, n: Posted, lines: readonly string[] = n.body ? [n.body] : [], cls = '', keys?: HTMLElement | null): Card {
  const title = div('ph-notice-title', n.title), when = div('ph-notice-when', agoText(os.phone.played - n.at)), body = div('ph-notice-body');
  fillBody(body, lines);
  const main = div('ph-notice-main', div('ph-notice-head', title, when), body);
  const acts = actions(os, n, keys);
  const el = div(`ph-notice${acts ? ' nt-asks' : ''}${cls ? ` ${cls}` : ''}`, lead(os, n), main, acts);
  const app = os.apps.get(n.app);
  if (acts && app?.tint && app.tint !== 'ink' && app.tint !== 'yellow') el.style.setProperty('--nt-act', tint(os, app.tint));
  return { el, main, title, when, body, acts };
}


const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const OUT = 'cubic-bezier(0.4, 0, 0.7, 0.2)';
const running = new WeakMap<Element, Animation>();

export function play(os: OS, el: Element, frames: Keyframe[], ms: number, o: { ease?: string; delay?: number; done?: () => void; hold?: boolean } = {}) {
  running.get(el)?.cancel();
  running.delete(el);
  if (os.still || typeof el.animate !== 'function') { o.done?.(); return; }
  const a = el.animate(frames, { duration: ms, easing: o.ease ?? EASE, delay: o.delay ?? 0, fill: o.hold ? 'both' : 'backwards' });
  running.set(el, a);
  a.onfinish = () => { if (running.get(el) === a) { if (!o.hold) running.delete(el); o.done?.(); } };
}
export const stop = (el: Element) => { running.get(el)?.cancel(); running.delete(el); };
export const leave = (os: OS, el: Element, frames: Keyframe[], ms: number, done: () => void) => play(os, el, frames, ms, { ease: OUT, done, hold: true });

const curves = new Map<number, number[]>();
export function sprung(f: (v: number) => Keyframe, damping = 0.72): Keyframe[] {
  let c = curves.get(damping);
  if (!c) curves.set(damping, (c = spring(damping)));
  return c.map(f);
}
export const bounce = (os: OS, el: Element, f: (v: number) => Keyframe, ms = 560, damping = 0.72, delay = 0) => play(os, el, sprung(f, damping), ms, { ease: 'linear', delay });

export function caps(key: string, pad: string) {
  const a = document.createElement('kbd'), b = document.createElement('kbd');
  a.textContent = key; a.className = 'gc-kb-only';
  b.textContent = pad; b.className = 'gc-pad gc-pad-only'; b.dataset.b = pad;
  return div('nt-caps', a, b);
}

export function nudge(os: OS, c: Card, box: HTMLElement) {
  bounce(os, box, (v) => ({ scale: String(1 + 0.025 * Math.sin(Math.min(1, Math.max(0, v)) * Math.PI)) }), 360, 0.9);
}
