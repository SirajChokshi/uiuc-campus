import type { Child, Glyph, Kit } from '../../phone-os/api.ts';
import { count, paint, unique, type Paint } from './model.ts';
import type { Line } from '../../util.ts';

export const BUS: Glyph = { fill: true, path: 'M7.5 2.5h9A4.5 4.5 0 0121 7v10a2 2 0 01-1.5 1.94V20.5a1 1 0 01-1 1H17a1 1 0 01-1-1V19H8v1.5a1 1 0 01-1 1H5.5a1 1 0 01-1-1v-1.56A2 2 0 013 17V7a4.5 4.5 0 014.5-4.5zM9 4.6v1.2h6V4.6zM5.4 7.6v5h13.2v-5zM7.3 14.4a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6zm9.4 0a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z' };
const WAVE: Glyph = 'M5 19h.01M5 13a6 6 0 016 6M5 7a12 12 0 0112 12';

export const paintOf = (l: { color: string; textColor?: string }) => paint(l.color, l.textColor);

export function tint<E extends HTMLElement>(e: E, p: Paint): E {
  e.style.setProperty('--tr-bg', p.bg); e.style.setProperty('--tr-fg', p.fg); e.style.setProperty('--tr-deep', p.deep);
  e.style.setProperty('--tr-l', p.onLight); e.style.setProperty('--tr-d', p.onDark);
  return e;
}

export function bullet(ui: Kit, text: string, p: Paint, size: 'xs' | 's' | 'm' | 'l' = 'm') {
  const t = String(text ?? '');
  return tint(ui.el('span', `transit-bullet transit-b-${size}${t.length > 2 ? ' transit-b-wide' : ''}`, t), p);
}

export function bullets(ui: Kit, lines: readonly Line[], max: number, size: 'xs' | 's' = 's') {
  const all = unique(lines), n = all.length > max ? max - 1 : max;
  return ui.div('transit-bullets', ...all.slice(0, n).map((l) => bullet(ui, l.shortName, paintOf(l), size)), all.length > n ? ui.el('span', `transit-more transit-b-${size}`, `+${all.length - n}`) : null);
}

export const say = (e: Element, t: string) => { if (e.textContent !== t) e.textContent = t; };

export function countdown(ui: Kit, when: string, live: boolean, small = false) {
  const pre = ui.el('span', 'transit-pre'), big = ui.el('span', 'transit-big'), unit = ui.el('span', 'transit-unit');
  const wave = live ? ui.glyph(WAVE, 'transit-wave') : null;
  const el = ui.div(`transit-count${small ? ' transit-count-s' : ''}`, pre, ui.div('transit-fig', wave, big), unit);
  let was: string | null = null;
  const set = (w: string) => {
    if (w === was) return;
    was = w;
    const c = count(w);
    say(pre, c.pre); say(big, c.big); say(unit, c.unit);
    el.classList.toggle('transit-soon', c.soon);
    el.classList.toggle('transit-sched', c.scheduled || !live);
    el.classList.toggle('transit-word', !c.unit);
  };
  set(when);
  return { el, set };
}

export const heading = (ui: Kit, title: string, aside?: Child) => ui.div('transit-heading', ui.div('transit-heading-t', title), aside ?? null);
export const liveTag = (ui: Kit) => ui.div('transit-live', ui.glyph(WAVE), 'Live');

export interface Tile { key: string; label: string; glyph: Glyph; run(): void; off?: boolean; main?: boolean }
export function tiles(ui: Kit, list: Tile[]) {
  return ui.div('transit-tiles', ...list.map((t) => ui.tap(ui.div(`transit-tile${t.main ? ' transit-main' : ''}`, ui.glyph(t.glyph), ui.div('', t.label)), t.run, { key: t.key, disabled: t.off })));
}

export function everySecond(fn: () => void) {
  let left = 1;
  return (dt: number) => { if ((left -= dt) <= 0) { left = 1; fn(); } };
}
