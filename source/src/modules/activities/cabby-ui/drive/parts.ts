import type { Child, Glyph, Kit, TapOptions } from '../../../hud/phone-os/api.ts';
import type { CabbyCar, Rider, RiderMood, RideTier } from '../../cabby-core/api.ts';
import { lookOf, tierInfo } from '../earn/model.ts';
import { carArt, face, figure, legs, rating, TIERS } from '../kit/index.ts';
import type { CabbyWho } from '../../cabby-core/api.ts';
import { clamp01, surgeText } from './model.ts';

export const tierOf = (t: RideTier) => TIERS[t] ?? TIERS.standard;

export function put(el: Node, s: string) { if (el.textContent !== s) el.textContent = s; }

export function setVar(el: HTMLElement, name: string, v: number) {
  const s = (Math.round(v * 500) / 500).toString();
  if (el.style.getPropertyValue(name) !== s) el.style.setProperty(name, s);
}

const MOODS: Record<RiderMood, [Glyph, string]> = {
  regular: ['person', 'gray'], hurry: ['timer', 'orange'], gentle: ['heart', 'teal'], errand: ['bag', 'indigo'],
  thrill: ['flame', 'red'], vip: ['briefcase', 'blue'], star: ['sparkle', 'purple'],
};

export function parts(ui: Kit) {
  const div = ui.div;
  const tint = <E extends HTMLElement>(e: E, c: string) => { e.style.setProperty('--cbd-c', ui.color(c)); return e; };

  const button = (label: string, run: () => void, o: TapOptions & { kind?: 'main' | 'brand' | 'soft' | 'danger'; glyph?: Glyph; small?: boolean; cls?: string } = {}) => {
    const { kind = 'main', glyph, small, cls, ...t } = o;
    return ui.tap(div(`cbd-btn cbd-btn-${kind}${small ? ' cbd-btn-small' : ''}${cls ? ` ${cls}` : ''}`, glyph ? ui.glyph(glyph) : null, ui.el('span', 'cbd-btn-label', label)), run, t);
  };
  const square = (glyph: Glyph, label: string, run: () => void, o: TapOptions & { kind?: 'soft' | 'danger' } = {}) => {
    const { kind = 'soft', ...t } = o;
    const e = ui.tap(div(`cbd-btn cbd-btn-${kind} cbd-btn-sq`, ui.glyph(glyph)), run, { ...t, label });
    e.title = label;
    return e;
  };

  const chip = (text: Child, o: { glyph?: Glyph; color?: string; cls?: string } = {}) => {
    const e = div(`cbd-chip${o.color ? ' cbd-chip-c' : ''}${o.cls ? ` ${o.cls}` : ''}`, o.glyph ? ui.glyph(o.glyph) : null, ui.el('span', '', text));
    return o.color ? tint(e, o.color) : e;
  };
  const tier = (t: RideTier) => tint(div(`cbd-tier cbd-tier-${t}`, ui.glyph(tierInfo(t).glyph), ui.el('span', '', tierOf(t).short)), tierOf(t).color);
  const surge = (v: number) => chip(surgeText(v), { glyph: 'bolt-fill', cls: 'cbd-surge' });
  const tag = (r: Rider) => { const [g, c] = MOODS[r.mood] ?? MOODS.regular; return r.tag ? chip(r.tag, { glyph: g, color: c }) : null; };
  const badge = (b: string) => { const l = lookOf(b); return chip(b, { glyph: l.glyph, color: l.color, cls: 'cbd-badge' }); };
  const party = (n: number) => { const e = div('cbd-party', ui.glyph(n > 1 ? 'people' : 'person'), String(Math.max(1, n))); e.setAttribute('aria-label', `${n} riding`); return e; };
  const avatar = (name: string, seed: number, size: number, who: CabbyWho) => div('cbd-face', face(ui, name, seed, size, who));
  const stars = (v: number, cls = '') => {
    const e = div(`cbd-stars ${cls}`);
    for (let i = 0; i < 5; i++) e.append(ui.glyph('star-fill', i < Math.round(v) ? 'cbd-on' : ''));
    e.setAttribute('aria-label', `${Math.round(v)} of 5 stars`);
    return e;
  };
  const car = (c: CabbyCar, w: number) => {
    const e = div('cbd-car', carArt(c.kind, c.paint, w));
    if (/^#[0-9a-f]{3,8}$/i.test(c.paint)) e.style.setProperty('--cbd-paint', c.paint);
    return e;
  };
  const bar = (v: number) => { const e = div('cbd-bar', div('cbd-bar-fill')); setVar(e, '--cbd-v', clamp01(v)); return e; };
  const fig = (value: string, label: string) => {
    const f = figure(ui, value, label), v = f.querySelector('.cb-figure-v') ?? f;
    return { el: div('cbd-fig', f), set: (s: string) => put(v, s) };
  };
  const rate = (v: number) => div('cbd-rate', rating(ui, Number.isFinite(v) ? v : 5));
  const route = (stops: Parameters<typeof legs>[1]) => {
    const l = legs(ui, stops);
    [...l.children].forEach((c, i) => { if (stops[i].title.length > 40) c.classList.add('cbd-leg-long'); });
    return div('cbd-legs', l);
  };

  return { div, tint, button, square, chip, tier, surge, tag, badge, party, avatar, stars, car, bar, fig, rate, route };
}
export type Parts = ReturnType<typeof parts>;
