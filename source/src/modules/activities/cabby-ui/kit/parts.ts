import type { Kit } from '../../../hud/phone-os/api.ts';
import type { CabbyWho } from '../../cabby-core/api.ts';
import { RIDER, whoGender } from '../../cabby-core/gender.ts';
import { hash, svg } from './art.ts';
import { faceMarkup } from './faces.ts';

const faces = new Map<string, string>();

export function face(ui: Kit, name: string, seed: number, size = 44, who?: CabbyWho): HTMLElement {
  const s = Number.isFinite(seed) ? seed : typeof seed === 'string' ? hash(seed) : hash(String(name ?? ''));
  const role = who?.role || RIDER, gender = whoGender({ gender: who?.gender, role, name, seed: s }), key = `${s}|${gender}`;
  let m = faces.get(key);
  if (m === undefined) {
    if (faces.size > 200) faces.clear();
    faces.set(key, (m = faceMarkup(s, gender)));
  }
  const e = ui.div('ph-avatar cb-face', svg('0 0 100 100', m));
  e.setAttribute('data-gender', gender);
  e.setAttribute('data-role', role);
  e.style.setProperty('--s', `${size}px`);
  if (name) { e.setAttribute('role', 'img'); e.setAttribute('aria-label', name); }
  return e;
}

export function rating(ui: Kit, v: number): HTMLElement {
  return ui.div('cb-rating', ui.glyph('star-fill'), (Number(v) || 0).toFixed(2));
}

export function legs(ui: Kit, stops: { title: string; detail?: string; kind: 'pickup' | 'via' | 'dropoff' }[]): HTMLElement {
  return ui.div('cb-legs', ...stops.map((s) => ui.div(`cb-leg cb-leg-${s.kind}`, ui.div('cb-leg-dot'),
    ui.div('cb-leg-text', ui.text(s.title, 'headline'), s.detail ? ui.text(s.detail, 'footnote', 'secondary') : null))));
}

export function figure(ui: Kit, value: string, label: string): HTMLElement {
  return ui.div('cb-figure', ui.div('cb-figure-v', value), ui.div('cb-figure-l', label));
}

const LABEL_ROOM = 22;

export function bars(ui: Kit, values: number[], o: { labels?: string[]; color?: string; height?: number; active?: number; format?(v: number): string } = {}): HTMLElement {
  const vals = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const max = Math.max(0, ...vals), top = Math.max(1, max);
  const active = o.active ?? (max > 0 ? vals.indexOf(max) : -1);
  const labelled = !!o.labels?.some(Boolean);
  const every = vals.length > 10 ? Math.ceil(vals.length / 7) : 1;
  const h = o.height ?? 100;
  const e = ui.div(`cb-bars${labelled ? ' cb-bars-labelled' : ''}${vals.length > 12 ? ' cb-bars-dense' : ''}`, ...vals.map((v, i) => {
    const b = ui.div(`cb-bar${v ? '' : ' cb-bar-zero'}`);
    b.style.height = v ? `${Math.max(4, (v / top) * 100)}%` : '3px';
    b.style.setProperty('--i', String(Math.min(i, 12)));
    const label = o.labels?.[i] ?? '';
    if (label) b.title = o.format ? `${label}: ${o.format(v)}` : label;
    const show = every === 1 || (i - Math.max(0, active)) % every === 0;
    return ui.div(`cb-bar-col${active < 0 || i === active ? ' cb-bar-on' : ''}`, b, labelled ? ui.div('cb-bar-l', show ? label : '') : null);
  }));
  e.style.height = `${h + (labelled ? LABEL_ROOM : 0)}px`;
  if (o.color) e.style.setProperty('--c', ui.color(o.color));
  if (vals.length) {
    e.setAttribute('role', 'img');
    e.setAttribute('aria-label', vals.map((v, i) => `${o.labels?.[i] ? `${o.labels[i]} ` : ''}${o.format ? o.format(v) : v}`).join(', '));
  }
  return e;
}
