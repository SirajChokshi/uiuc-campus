import type { AppHost, Child, Glyph, Kit, PhoneService } from '../../../hud/phone-os/api.ts';
import type { CabbyCar, CabbyDrive, RideTier } from '../../cabby-core/api.ts';
import { carArt, TIERS } from '../kit/index.ts';
import { condition, feeOf, lookOf, type Part } from './model.ts';

export const tierOf = (t: RideTier) => TIERS[t] ?? TIERS.standard;

export function tinted<E extends HTMLElement>(ui: Kit, e: E, color: string): E {
  e.style.setProperty('--cbe-c', ui.color(color));
  return e;
}

export const tierChip = (ui: Kit, t: RideTier, full = false) => tinted(ui, ui.div(`cbe-chip${t === 'standard' ? ' cbe-chip-plain' : ''}`, full ? tierOf(t).name : tierOf(t).short), tierOf(t).color);

export function badge(ui: Kit, name: string): HTMLElement {
  const l = lookOf(name);
  return tinted(ui, ui.div('cbe-badge', ui.glyph(l.glyph), ui.el('span', '', name)), l.color);
}

export function medal(ui: Kit, glyph: Glyph, color: string, cls = ''): HTMLElement {
  return tinted(ui, ui.div(`cbe-medal ${cls}`, ui.glyph(glyph)), color);
}

export function group(ui: Kit, title: string, aside: Child, ...kids: Child[]): HTMLElement {
  return ui.div('cbe-group', ui.div('cbe-group-head', ui.div('cbe-group-title', title), aside ? ui.div('cbe-group-aside', aside) : null), ...kids);
}

export function split(ui: Kit, parts: Part[]): HTMLElement {
  const on = parts.filter((p) => p.share > 0);
  return ui.div('cbe-split', ...on.map((p) => { const i = ui.div(`cbe-split-part cbe-k-${p.id}`); i.style.flexGrow = String(Math.max(p.share, 0.03)); return i; }));
}

export function bigMoney(ui: Kit, text: string, cls = ''): HTMLElement {
  const m = /^(\D*?)\$?([\d,.]+)$/.exec(text);
  return ui.div(`cbe-money ${cls}${text.length > 8 ? ' cbe-money-long' : ''}`, ...(m && text.includes('$') ? [ui.el('span', 'cbe-money-sign', `${m[1]}$`), ui.el('span', '', m[2])] : [text]));
}

export const quiet = (ui: Kit, glyph: Glyph, title: string, text: string) =>
  ui.div('cbe-card cbe-quiet', ui.div('cbe-quiet-icon', ui.glyph(glyph)), ui.div('cbe-grow', ui.div('cbe-strong', title), ui.div('cbe-sub', text)));

export function garage(ui: Kit, c: CabbyCar, width: number, cls = ''): HTMLElement {
  const e = ui.div(`cbe-garage ${cls}`, carArt(c.kind, c.paint, width));
  if (/^#[0-9a-f]{3,8}$/i.test(c.paint)) e.style.setProperty('--cbe-paint', c.paint);
  return e;
}

export function health(ui: Kit, c: CabbyCar): HTMLElement {
  const h = condition(c.health), fill = ui.div('cbe-health-fill');
  fill.style.width = `${Math.max(h.pct, 3)}%`;
  return tinted(ui, ui.div('cbe-health', ui.div('cbe-health-top', ui.el('span', '', 'Condition'), ui.el('span', 'cbe-health-word', h.pct ? `${h.word} · ${h.pct}%` : h.word)), ui.div('cbe-health-track', fill)), h.color);
}

export function fee(ui: Kit, c: CabbyCar, f: PhoneService['fmt']): HTMLElement {
  const x = feeOf(c);
  if (!x) return ui.div('cbe-fee cbe-fee-here', 'Ready to go');
  return ui.div(`cbe-fee${x.fix ? ' cbe-fee-fix' : ''}`, x.fix ? ui.glyph('wrench') : null, ui.el('span', 'cbe-fee-l', x.label), ui.el('span', 'cbe-fee-v', x.value > 0 ? f.money(x.value) : 'Free'));
}

export function where(c: CabbyCar, f: PhoneService['fmt']): string {
  if (c.driving) return 'Driving';
  if (c.out) return c.distance !== undefined && c.distance > 15 ? `${f.dist(c.distance)} away` : 'Parked nearby';
  return 'In garage';
}

export function findDealer(app: AppHost, d: CabbyDrive) {
  if (d.findDealer()) { app.phone.sound('success'); if (app.phone.isOpen && app.phone.current === app.id) app.leave(); return; }
  app.phone.sound('error');
  app.toast('No route to a dealer right now', 'warning');
}

export const dealerRow = (app: AppHost, d: CabbyDrive, sub = 'Get directions to the nearest dealer') =>
  app.ui.tap(app.ui.div('cbe-link', medal(app.ui, 'key', 'green', 'cbe-medal-sq'), app.ui.div('cbe-grow', app.ui.div('cbe-strong', 'Find a car dealer'), app.ui.div('cbe-sub', sub)), app.ui.glyph('nav-fill', 'cbe-link-go')),
    () => findDealer(app, d), { key: 'cbe-dealer' });
