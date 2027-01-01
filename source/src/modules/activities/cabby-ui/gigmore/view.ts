import type { AppHost, Child, Control, Glyph, KeyHint, Kit, Page } from '../../../hud/phone-os/api.ts';
import type { Medal } from '../../api.ts';
import type { Gig, GigCategory, GigNeed, GigRecord } from '../../cabby-core/api.ts';
import { CATEGORIES } from '../kit/index.ts';
import type { GigsApp } from '../types.ts';
import { categoryOf, flipSaved, medalName, medalOf, take } from './model.ts';

export const MEDAL: Glyph = { path: 'M8 3l2.5 6M16 3l-2.5 6M12 9a6 6 0 100 12 6 6 0 000-12zm0 3.6l.9 1.7 1.8.3-1.3 1.3.3 1.8-1.7-.9-1.7.9.3-1.8-1.3-1.3 1.8-.3z' };

export const cat = (c: GigCategory) => CATEGORIES[categoryOf(c)];

export function tint<E extends HTMLElement>(ui: Kit, e: E, c: string, v = '--gm-c'): E { e.style.setProperty(v, ui.color(c)); return e; }

export function tradeGlyph(g: Pick<Gig, 'category' | 'kind' | 'label'>): string {
  const k = `${g.kind ?? ''} ${g.label ?? ''}`.toLowerCase();
  if (/fire/.test(k)) return 'flame';
  if (/medic|ambulance|first aid/.test(k)) return 'cross';
  if (/bike/.test(k)) return 'bike';
  if (/parcel|mail/.test(k)) return 'mail';
  if (/book|library/.test(k)) return 'book';
  if (/drink|party/.test(k)) return 'cup';
  return cat(g.category).glyph;
}

export function catIcon(ui: Kit, c: GigCategory, size = 36, g?: Gig): HTMLElement {
  const k = cat(c), e = ui.icon(g ? tradeGlyph(g) : k.glyph, k.color, size);
  e.classList.add('gm-ui-icon');
  return e;
}

export function needGlyph(k: GigNeed['kind'], label = ''): Glyph {
  switch (k) {
    case 'vehicle': return /foot/i.test(label) ? 'person' : /bike/i.test(label) ? 'bike' : /scooter/i.test(label) ? 'scooter' : 'car';
    case 'time': return 'clock';
    case 'rank': return 'trophy';
    case 'skill': return 'target';
    case 'other': return 'info';
    default: { const never: never = k; void never; return 'info'; }
  }
}

export const payOf = (app: AppHost, g: Gig) => app.phone.fmt.money(g.pay);
export const whereOf = (app: AppHost, g: Gig) => g.where?.trim() || app.phone.placeName(g.startsHere ? undefined : g.at) || 'Campus';

export function medalChip(ui: Kit, m: Medal, text = medalName(m)): HTMLElement {
  return ui.div(`gm-ui-medal gm-ui-${m}`, ui.glyph(MEDAL), ui.el('span', '', text));
}

export function group(ui: Kit, title: string, aside: Child, ...kids: Child[]): HTMLElement {
  return ui.div('gm-ui-group', ui.div('gm-ui-group-head', ui.div('gm-ui-group-title', title), aside ? ui.div('gm-ui-group-aside', aside) : null), ...kids);
}

export function outcome(app: AppHost, r: GigRecord, o: { key: string; brief?: boolean; run?: () => void }): HTMLElement {
  const ui = app.ui, f = app.phone.fmt, m = r.won ? medalOf(r.medal) : undefined;
  const took = r.seconds > 0 ? f.timer(r.seconds) : '', verdict = r.won ? 'Completed' : 'Not finished';
  const tag = m ? ui.div(`gm-ui-result-tag gm-ui-result-medal gm-ui-${m}`, ui.glyph(MEDAL), medalName(m)) : ui.div(`gm-ui-result-tag ${r.won ? 'gm-ui-won' : 'gm-ui-lost'}`, ui.glyph(r.won ? 'check' : 'close'), verdict);
  const lead = o.brief ? ui.div(`gm-ui-dot ${r.won ? 'gm-ui-won' : 'gm-ui-lost'}`, ui.glyph(r.won ? 'check' : 'close')) : catIcon(ui, r.category, 34);
  const money = ui.div(`gm-ui-money${r.pay > 0 ? '' : ' gm-ui-none'}`, r.pay > 0 ? `+${f.money(r.pay)}` : f.money(0));
  const e = o.brief
    ? ui.div('gm-ui-row gm-ui-outcome gm-ui-brief', lead, ui.div('gm-ui-main', ui.div('gm-ui-row-title', verdict), ui.div('gm-ui-row-sub', [f.clock(r.hour), took].filter(Boolean).join(' · '))), ui.div('gm-ui-end', money, m ? tag : null))
    : ui.div('gm-ui-row gm-ui-outcome', lead, ui.div('gm-ui-main', ui.div('gm-ui-row-title', r.title || cat(r.category).name), ui.div('gm-ui-result', tag, ui.el('span', 'gm-ui-when', f.clock(r.hour)))),
      ui.div('gm-ui-end', money, took ? ui.div('gm-ui-when', took) : null));
  return o.run ? ui.tap(e, o.run, { key: o.key }) : e;
}

export function save({ app, gigs }: GigsApp, id: string): boolean {
  const r = flipSaved(gigs, id);
  if (r === 'full') { app.phone.sound('error'); app.toast('Your saved list is full', 'warning'); return false; }
  app.phone.sound('toggle');
  if (r === 'saved') { app.phone.haptic(0.2); app.toast('Saved for later', 'heart-fill'); } else app.toast('Removed from Saved', 'heart');
  return r === 'saved';
}

export function start({ app, gigs }: GigsApp, id: string, travel: boolean) {
  const phone = app.phone, ctx = app.ctx;
  phone.haptic(0.4);
  app.leave(() => {
    const no = take(gigs, id, travel);
    if (!no) { phone.sound('success'); return; }
    phone.sound('error');
    const hud = ctx.services.hud;
    if (hud) hud.toast(no, 3.5); else phone.notify({ app: app.id, id: 'gigs.refused', title: 'Not right now', body: no, params: { gig: id }, level: 'urgent' });
  });
}

export const TAB_HINTS: readonly KeyHint[] = [{ keys: 'Enter', label: 'Select' }, { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Tabs' }, { keys: '⌫', label: 'Back' }];
export const inner = (p: Page) => p.body.querySelector<HTMLElement>('[data-scroll]');

export function inset(s: HTMLElement): HTMLElement { s.dataset.inset ||= '50'; return s; }

const tappable = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-tap]')].filter((e) => e.getClientRects().length > 0);
const aims = new WeakMap<HTMLElement, { to: number; at: number }>();

export function glide(s: HTMLElement, by: number) {
  const now = performance.now(), was = aims.get(s), from = was && now - was.at < 300 ? was.to : s.scrollTop;
  const to = Math.max(0, Math.min(s.scrollHeight - s.clientHeight, from + by));
  aims.set(s, { to, at: now });
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  s.scrollTo({ top: to, behavior: still ? 'auto' : 'smooth' });
}

export function scrollStep(p: Page, s: HTMLElement | null, c: Control | null): boolean {
  if (!s || (c !== 'up' && c !== 'down')) return false;
  const d = c === 'down' ? 1 : -1, room = d > 0 ? s.scrollHeight - s.clientHeight - s.scrollTop : s.scrollTop;
  const v = s.getBoundingClientRect(), k = v.height / (s.offsetHeight || 1) || 1, f = p.focused;
  const r = f && s.contains(f) ? f.getBoundingClientRect() : null;
  if (room < 2) return !!r && edge(p, s, r, d, k);
  if (!r && f && d > 0) return false;
  const next = tappable(s).filter((e) => e !== f).map((e) => ({ e, b: e.getBoundingClientRect() }))
    .filter(({ b }) => (r ? (d > 0 ? b.top >= r.bottom - 8 * k : b.bottom <= r.top + 8 * k) : d > 0 ? b.bottom > v.top : b.top < v.bottom))
    .sort((a, b) => (d > 0 ? a.b.top - b.b.top : b.b.bottom - a.b.bottom))[0];
  if (next && (d > 0 ? next.b.top - v.bottom : v.top - next.b.bottom) / k < 50) {
    if (r || !f) return false;
    p.focus(next.e);
    return true;
  }
  glide(s, d * 130);
  return true;
}

export function edge(p: Page, s: HTMLElement, r: DOMRect, d: 1 | -1, k = 1): boolean {
  const beyond = tappable(s).some((e) => {
    if (e === p.focused) return false;
    const b = e.getBoundingClientRect(), along = ((b.top + b.bottom) - (r.top + r.bottom)) / 2 * d;
    return along >= 4 && (d > 0 ? b.top >= r.bottom - 8 * k : b.bottom <= r.top + 8 * k);
  });
  if (beyond) return false;
  if (d < 0) return true;
  const tab = p.el.querySelector<HTMLElement>(`[data-key="tab:${p.tab}"]`);
  if (!tab) return false;
  p.focus(tab);
  return true;
}
