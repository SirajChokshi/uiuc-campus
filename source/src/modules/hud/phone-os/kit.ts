import type { AppIcon, ButtonSpec, Child, Color, Content, Glyph, Kit, LiveMap, MapSpec, RowSpec } from './api.ts';
import type { Gender } from '../../characters/api.ts';
import { faceOf } from './avatar.ts';
import { tap } from './focus.ts';
import { filled } from './nav-scheme.ts';
import { glyph } from './glyphs.ts';

const TINTS = new Set(['blue', 'green', 'red', 'orange', 'yellow', 'pink', 'purple', 'indigo', 'teal', 'mint', 'cyan', 'brown', 'gray', 'ink']);
const PALE = new Set(['yellow', 'mint', 'cyan', 'ink']);
export const color = (c: Color) => (TINTS.has(c) ? `var(--ph-${c})` : c);

export function put(e: Element, kids: Content | readonly Content[]) {
  for (const k of Array.isArray(kids) ? kids.flat() as Child[] : [kids as Child]) {
    if (k === null || k === undefined || k === false || k === '') continue;
    e.append(typeof k === 'object' ? k : document.createTextNode(filled(String(k))));
  }
  return e;
}
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  put(e, kids);
  return e;
}
export const div = (cls: string, ...kids: Child[]) => el('div', cls, ...kids);

const named = (c: Color) => { const n = TINTS.has(c) ? c : /^var\(--ph-(\w+)\)$/.exec(c)?.[1]; return n && TINTS.has(n) ? n : ''; };
const tint = <E extends HTMLElement>(e: E, c?: Color) => {
  if (!c) return e;
  e.style.setProperty('--c', color(c));
  const n = named(c);
  if (n) { e.style.setProperty('--ph-fg', `var(--ph-${n}-text)`); e.style.setProperty('--ph-on', PALE.has(n) ? `var(--ph-on-${n})` : '#ffffff'); }
  else e.classList.add('ph-anycolor');
  return e;
};
const sized = <E extends HTMLElement>(e: E, n?: number) => { if (n) e.style.setProperty('--s', `${n}px`); return e; };
const label = (s: string | number) => el('span', 'ph-clip', s);
const give = <E extends HTMLElement>(e: E, s?: string) => { const n = s?.length ?? 0; if (n > 8) e.style.setProperty('--ph-give', String(Math.round((n / 6) ** 3))); return e; };

export function icon(g: Glyph, c: Color = 'blue', size?: number) { return sized(tint(div('ph-icon', glyph(g)), c), size); }

let copies = 0;
export function ownIds(svg: string) {
  if (!svg.includes('id=')) return svg;
  const n = `-${++copies}`, ids = new Set([...svg.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]));
  const re = (id: string) => (ids.has(id) ? id + n : id);
  return svg.replace(/(\sid=["'])([^"']+)/g, (_, a, id) => a + re(id)).replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${re(id)})`).replace(/(href=["']#)([^"']+)/g, (_, a, id) => a + re(id));
}

export function appIcon(i: AppIcon, size?: number) {
  const e = sized(div('ph-appicon'), size);
  const [a, b] = Array.isArray(i.bg) ? i.bg : [i.bg as Color, i.bg as Color];
  e.style.background = `linear-gradient(180deg, ${color(a)}, ${color(b)})`;
  if (i.fg) e.style.color = color(i.fg);
  else if (!i.svg && PALE.has(named(b))) e.style.color = `var(--ph-on-${named(b)})`;
  if (i.svg) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 60 60'); s.setAttribute('class', 'ph-art'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ownIds(i.svg);
    e.append(s);
  } else if (i.glyph) e.append(glyph(i.glyph));
  else if (i.text) {
    const t = div('ph-appicon-text', i.text), n = [...i.text].length;
    if (n > 2) t.style.fontSize = `${Math.max(0.4, 1.9 / n)}em`;
    e.append(t);
  }
  return e;
}

const AVATARS = ['blue', 'orange', 'purple', 'green', 'pink', 'teal', 'indigo', 'red'];
export function avatar(o: { name: string; color?: Color; glyph?: Glyph; emoji?: string; size?: number; gender?: Gender }) {
  const who = faceOf(o);
  let n = 0; for (const ch of who.name) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const words = who.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
  const first = (w: string) => [...w][0];
  const ini = (words.length ? first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '') : '').toUpperCase();
  const face = who.emoji ? el('span', 'ph-emoji', who.emoji) : o.glyph ? glyph(o.glyph) : ini || glyph('person-fill');
  const e = sized(tint(div('ph-avatar', face), o.color ?? (ini || who.emoji || o.glyph ? AVATARS[n % AVATARS.length] : 'gray')), o.size);
  if (who.gender) e.setAttribute('data-gender', who.gender);
  return e;
}

const leads = new WeakMap<Element, number>();
const LEAD: [string, number][] = [['ph-icon', 30], ['ph-avatar', 40], ['ph-appicon', 60], ['ph-ring', 56], ['ph-iconbtn', 34]];
function leadWidth(k: Child) {
  if (!(k instanceof Element)) return 0;
  if (k instanceof SVGElement) return 18;
  const s = parseFloat((k as HTMLElement).style.getPropertyValue('--s') || (k as HTMLElement).style.width);
  return s || LEAD.find(([c]) => k.classList.contains(c))?.[1] || 30;
}

function row(r: RowSpec) {
  const lead = r.lead ?? (r.glyph ? icon(r.glyph, r.color) : null);
  const value = r.value !== undefined && r.value !== '' ? div(`ph-row-value${String(r.value).length > 14 ? ' ph-value-long' : ''}`, r.value) : null;
  const e = div(`ph-row${r.tone ? ` ph-${r.tone}` : ''}${r.wrap ? ' ph-wrap' : ''}`,
    lead,
    div('ph-row-main', div('ph-row-title', r.title), r.subtitle ? div('ph-row-sub', r.subtitle) : null),
    value,
    r.trail,
    (r.chevron ?? (!!r.run && !r.trail && !r.tone)) ? glyph('chevron', 'ph-chev') : null);
  if (r.lead || r.glyph) { e.classList.add('ph-led'); leads.set(e, leadWidth(lead)); }
  if (r.run) tap(e, r.run, r);
  else if (r.disabled) e.classList.add('ph-off');
  return e;
}

function button(b: ButtonSpec) {
  const size = b.size ?? 'large', kind = b.kind ?? 'filled';
  const e = tint(div(`ph-btn ph-${kind} ph-${size}${(b.block ?? size === 'large') ? ' ph-block' : ''}`, b.glyph ? glyph(b.glyph) : null, b.label ? el('span', '', b.label) : null), b.color);
  return tap(give(e, b.label), b.run, { ...b, label: undefined });
}

function fit(v: HTMLElement, room: number) {
  const em = [...(v.textContent ?? '')].reduce((n, ch) => n + (/[.,:;'!| il]/.test(ch) ? 0.3 : /[A-Zmw%@]/.test(ch) ? 0.75 : 0.62), 0);
  const k = room / (em * 22);
  if (k < 1) v.style.setProperty('--ph-fit', Math.max(0.6, k).toFixed(2));
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number(v) || 0));

const KNOB = 12;

export function makeKit(map: (o: MapSpec) => HTMLElement, liveMap: (o: MapSpec) => LiveMap): Kit {

  if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
    document.documentElement.style.setProperty('--ph-track-scale', '0.25');
    document.documentElement.style.setProperty('--ph-font-os', '-apple-system, BlinkMacSystemFont, system-ui, sans-serif');
  }
  return {
    el, div, tap, glyph, icon, appIcon, row, button, avatar, color, map, liveMap,
    section(o, ...rows) {
      const list = div('ph-list');
      put(list, rows);
      let prev: Element | null = null;
      for (const k of list.children) {
        const w = prev && leads.get(prev);
        if (w && w !== 30 && k instanceof HTMLElement) k.style.setProperty('--ph-inset', `${28 + w}px`);
        prev = k;
      }
      return div('ph-section', o?.title ? div('ph-section-title', o.title) : null, list.childNodes.length ? list : null, o?.footer ? div('ph-section-foot', o.footer) : null);
    },
    iconButton: (g, label, run, o = {}) => tint(tap(div('ph-iconbtn', glyph(g)), run, { ...o, label }), o.color),
    toggle(r) {
      let on = r.on;
      const sw = div(`ph-switch${on ? ' on' : ''}`, el('i'));
      const set = (v: boolean) => { if (v === on) return; on = v; sw.classList.toggle('on', on); e.setAttribute('aria-checked', String(on)); r.change(on); };
      const e = row({ ...r, trail: sw, run: () => set(!on), adjust: (d) => set(d > 0) });
      e.setAttribute('role', 'switch'); e.setAttribute('aria-checked', String(on));
      return e;
    },
    segmented(o) {
      let i = Math.max(0, o.options.findIndex(([v]) => v === o.value));
      const thumb = div('ph-seg-thumb');
      const segs = o.options.map(([, l], k) => {
        const s = div('ph-seg-opt', l);
        s.setAttribute('role', 'tab');
        s.addEventListener('click', (e) => { e.stopPropagation(); pick(k); });
        return s;
      });
      const e = div('ph-seg', thumb, ...segs);
      e.setAttribute('role', 'tablist');
      e.style.setProperty('--n', String(Math.max(1, segs.length)));
      const paint = () => { e.style.setProperty('--i', String(i)); segs.forEach((s, k) => { s.classList.toggle('on', k === i); s.setAttribute('aria-selected', String(k === i)); }); };
      const pick = (k: number) => { k = Math.max(0, Math.min(segs.length - 1, k)); if (k === i) return; i = k; paint(); o.change(o.options[i][0]); };
      paint();
      return tap(e, () => pick((i + 1) % segs.length), { adjust: (d) => pick(i + d) });
    },
    slider(o) {
      const step = o.step ?? (o.max - o.min) / 10;
      let v = o.value;
      const out = div('ph-row-value'), fill = div('ph-fillbar'), track = div('ph-track', fill, el('i'));
      const e = div('ph-slider', div('ph-slider-head', div('ph-row-title', o.label), out), track);
      e.setAttribute('role', 'slider'); e.setAttribute('aria-label', o.label);
      e.setAttribute('aria-valuemin', String(o.min)); e.setAttribute('aria-valuemax', String(o.max));
      const paint = () => { track.style.setProperty('--v', String(clamp01((v - o.min) / (o.max - o.min)))); out.textContent = o.format ? o.format(v) : String(Math.round(v * 100) / 100); e.setAttribute('aria-valuenow', String(v)); };
      const set = (n: number) => { n = Math.min(o.max, Math.max(o.min, o.min + Math.round((n - o.min) / step) * step)); if (n !== v) { v = n; paint(); o.change(v); } };
      const at = (p: PointerEvent) => {
        const b = track.getBoundingClientRect(), k = KNOB * (b.width / (track.offsetWidth || b.width || 1));
        set(o.min + clamp01((p.clientX - b.left - k) / Math.max(1, b.width - 2 * k)) * (o.max - o.min));
      };
      track.addEventListener('pointerdown', (p) => { track.setPointerCapture(p.pointerId); at(p); });
      track.addEventListener('pointermove', (p) => { if (track.hasPointerCapture(p.pointerId)) at(p); });
      paint();
      return tap(e, () => {}, { adjust: (d) => set(v + d * step) });
    },
    card(o, ...kids) {
      const e = tint(div(`ph-card${o?.color ? ' ph-colored' : ''}${o?.cls ? ` ${o.cls}` : ''}`, ...kids), o?.color);
      return o?.run ? tap(e, o.run, { key: o.key }) : e;
    },
    hero: (o, ...kids) => tint(div(`ph-hero${o.color ? ' ph-colored' : ''}`, o.art ? div('ph-hero-art', o.art) : null,
      o.glyph ? icon(o.glyph, o.color, 48) : null, o.eyebrow ? div('ph-eyebrow', o.eyebrow) : null, div('ph-hero-title', o.title), o.text ? div('ph-hero-text', o.text) : null, ...kids), o.color),
    text(s, style = 'body', tone) {
      const e = div(`ph-t-${style}`, s);
      if (tone === 'secondary' || tone === 'tertiary') e.classList.add(`ph-${tone}`);
      else if (tone) {
        const n = named(tone);
        if (n) e.style.color = `var(--ph-${n}-text)`;
        else { tint(e, tone); e.style.color = 'var(--ph-fg)'; }
      }
      return e;
    },
    hstack(gap, ...kids) { const e = div('ph-hstack', ...kids); e.style.gap = `${gap}px`; return e; },
    vstack(gap, ...kids) { const e = div('ph-vstack', ...kids); e.style.gap = `${gap}px`; return e; },
    grid(cols, ...kids) {
      const e = div('ph-grid', ...kids);
      e.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      for (const v of e.querySelectorAll<HTMLElement>(':scope > .ph-stat > .ph-stat-value')) fit(v, (306 - 10 * (cols - 1)) / cols - 28);
      return e;
    },
    spacer: () => div('ph-spacer'),
    pill: (s, c, g) => give(tint(el('span', `ph-pill${c ? ' ph-colored' : ''}`, g ? glyph(g) : null, s ? label(s) : null), c), s),
    stat(name, value, o = {}) {
      const v = div('ph-stat-value', value);
      fit(v, 270);
      return tint(div('ph-stat', div('ph-stat-label', o.glyph ? glyph(o.glyph) : null, name ? label(name) : null), v), o.color);
    },
    progress(v, c) {
      const e = tint(div('ph-progress', el('i')), c), k = clamp01(v);
      e.style.setProperty('--v', String(k));
      if (k > 0) e.classList.add('ph-started');
      e.setAttribute('role', 'progressbar'); e.setAttribute('aria-valuenow', String(Math.round(k * 100)));
      return e;
    },
    ring(v, o = {}) {
      const e = sized(tint(div('ph-ring'), o.color), o.size), k = clamp01(v);
      e.innerHTML = `<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5"/><circle class="on" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${k * 100} 100"${k > 0 ? '' : ' visibility="hidden"'}/></svg>`;
      if (o.label) {
        const t = el('span', '', o.label), n = [...o.label].length;
        if (n > 4) t.style.fontSize = `${Math.max(0.55, 4.4 / n)}em`;
        e.append(t);
      }
      return e;
    },
    stars(v, max = 5) {
      const halves = Math.round((Number(v) || 0) * 2) / 2;
      const e = div('ph-stars', ...Array.from({ length: max }, (_, i) => {
        if (halves >= i + 1) return glyph('star-fill', 'on');
        if (halves > i) return el('span', 'ph-star-half', glyph('star-fill'), glyph('star-fill', 'on'));
        return glyph('star-fill', '');
      }));
      e.setAttribute('role', 'img'); e.setAttribute('aria-label', `${v} of ${max} stars`);
      return e;
    },
    empty: (o, ...kids) => div('ph-empty', o.glyph ? glyph(o.glyph) : null, div('ph-t-title3', o.title), o.text ? div('ph-t-subhead ph-secondary', o.text) : null, ...kids),
  };
}
