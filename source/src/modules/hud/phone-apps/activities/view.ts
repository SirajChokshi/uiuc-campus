import type { XZ } from '../../../../core/data.ts';
import type { ActivityInfo, Medal } from '../../../activities/api.ts';
import type { App } from '../../app.ts';
import { activityKind } from '../../catalog.ts';
import { say, set, show } from '../../dom.ts';
import { restart, shortcuts, type Shortcut } from '../../gameplay.ts';
import { objectiveInUnits } from '../../move-guide/units.ts';
import { companyLine, setCompany } from '../../casey-objective/line.ts';
import { activityIcon, type Spot } from '../../places.ts';
import type { AppHost, Child, KeyHint, Kit, Page, PhoneApp, PhoneService } from '../../phone-os/api.ts';
import { capital, dist, isXZ, money, timer } from '../../util.ts';
import { busy } from '../common.ts';
import { glyph, medalArt } from './art.ts';
import { anywhere, caseyOf, openingHeading } from './opening-label.ts';
import { about, board, engaged, enRoute, facts, glyphOf, grouped, listKey, lookOf, medal, pitch, runActs, runHeading, runKey, share, timed, titles, type Board, type Order, type RunAct, type Service } from './model.ts';

export const ID = 'activities';
export const ACCENT = '#f0641a';

export class World {
  readonly hud: App;
  readonly phone: PhoneService;
  constructor(hud: App, phone: PhoneService) { this.hud = hud; this.phone = phone; }
  get A(): Service | undefined { return this.hud.ctx.services.activities; }
  get chased() { return (this.hud.ctx.services.police?.level ?? 0) > 0; }
  get ui() { return this.phone.ui; }
  me() { return this.hud.me(); }
  owner(a: ActivityInfo): PhoneApp | undefined {
    const o = this.phone.ownerOf ? this.phone.ownerOf(a) : this.phone.claimedBy(a.kind);
    return o && o.id !== ID ? o : undefined;
  }
  board(): Board { return board(this.A, this.me(), (a) => !!this.owner(a)); }
  why() { return busy(this.hud); }
  links(): Shortcut[] { return shortcuts(this.hud.ctx.services, this.hud.ctx.interactions); }
  away(a: ActivityInfo) { return dist(a.at, this.me()); }
  far(m: number) { return this.hud.fmtDist(m); }
  goal(target: XZ) { return this.hud.goal?.target ? this.hud.goal.shown(this.hud.settings.metric) : this.far(dist(target, this.me())); }
  now() { return objectiveInUnits(this.A?.objective, this.hud.settings.metric); }
  facts() { return facts(this.A, this.why(), this.links()); }
  all() { return `${openingHeading()}|${this.facts()}|${listKey(this.A?.list)}|${this.phone.apps.length}`; }
  spot(a: ActivityInfo): Spot { return { id: `act:${a.id}`, cat: 'activity', name: a.name, detail: activityKind(a), at: this.at(a), ...activityIcon(a), weight: 16, activity: a }; }
  casey(a: ActivityInfo) { return caseyOf(this.A, a); }
  anywhere(a: ActivityInfo) { return anywhere(this.A, a); }
  at(a: ActivityInfo) { return this.casey(a) ?? a.at; }
  gap(a: ActivityInfo) { const c = this.casey(a); return c ? dist(c, this.me()) : this.away(a); }
  near(at: XZ) {
    let best = '', low = 160;
    for (const s of this.hud.places?.spots ?? []) {
      if ((s.cat !== 'landmark' && s.cat !== 'building' && s.cat !== 'area') || s.quiet || !s.name) continue;
      const d = dist(s.at, at) - (s.cat === 'landmark' ? 30 : 0);
      if (d < low) { low = d; best = s.name; }
    }
    return best;
  }
}

export interface Ctx { w: World; app: AppHost; ui: Kit; open(a: ActivityInfo): void }

export class Live {
  private fns: (() => void)[] = [];
  private wait = 0;
  clear() { this.fns = []; this.wait = 0.25; }
  add(f: () => void) { f(); this.fns.push(f); }
  text(el: HTMLElement, f: () => string) { this.add(() => set(el, f())); return el; }
  frame = (dt: number) => { if ((this.wait -= dt) > 0) return; this.wait = 0.25; for (const f of this.fns) f(); };
}

export const HINTS: KeyHint[] = [{ keys: 'Enter', label: 'Select' }, { keys: '⌫', label: 'Back' }];

export function tinted<E extends HTMLElement>(e: E, a: ActivityInfo | { color: string; deep: string }) {
  const l = 'deep' in a ? a : lookOf(a);
  e.style.setProperty('--a', l.color); e.style.setProperty('--a2', l.deep);
  return e;
}

export function badge(ui: Kit, a: ActivityInfo, size = 44, tick = true) {
  const e = tinted(ui.div('activities-badge', glyph(ui, glyphOf(a, activityIcon(a).icon))), a);
  e.style.setProperty('--s', `${size}px`);
  if (tick && a.done && !medal(a)) e.append(ui.div('activities-tick', ui.glyph('check')));
  return e;
}

export const medalName = (m: Medal) => capital(m);

export function head(ui: Kit, title: string, more?: { label: string; key: string; run(): void } | string) {
  return ui.div('activities-head', ui.div('activities-h', title),
    typeof more === 'string' ? ui.div('activities-aside', more) : more ? ui.tap(ui.div('activities-more', more.label), more.run, { key: more.key }) : null);
}

export function bar(ui: Kit, v: number, cls = '') {
  const e = ui.div(`activities-bar ${cls}`, ui.el('i'));
  fill(e, v);
  return e;
}
export function fill(e: HTMLElement, v: number) {
  const s = `${Math.round(Math.max(0, Math.min(1, v || 0)) * 1000) / 10}%`, i = e.firstElementChild as HTMLElement;
  if (i.style.width !== s) i.style.width = s;
}

export const where = (w: World, a: ActivityInfo) => (w.anywhere(a) ? 'Anywhere' : w.far(w.gap(a)));

export function row(c: Ctx, live: Live, a: ActivityInfo, o: RowLook = {}) {
  const { w, ui } = c, t = titles(a), m = medal(a), col = a.kind === 'collectibles' ? w.A?.collectibles : undefined;
  const any = w.anywhere(a), bits: Child[] = [ui.el('span', 'activities-kind', o.sub ?? t.kind)];
  if (!o.sub && m && a.reward > 0) bits.push(ui.el('span', 'activities-dot', '·'), ui.el('span', '', money(a.reward)));
  const main = ui.div('activities-main', ui.div('activities-name', t.title), ui.div('activities-meta', ...bits));
  if (col?.total) main.append(ui.div('activities-inline', bar(ui, col.found / col.total), ui.el('span', '', `${col.found}/${col.total} found`)));
  else if (o.rich) main.append(ui.div('activities-pitch', say(pitch(about(a).text))));
  else if (a.bestTime) main.append(ui.div('activities-best', ui.glyph('timer'), `Best ${timer(a.bestTime)}`));
  const place = any ? (o.rich && !o.grouped ? ui.el('span', 'activities-far', 'Anywhere') : null) : live.text(ui.el('span', 'activities-far'), () => where(w, a));
  const trail = o.trail ?? ui.div('activities-trail',
    m ? ui.div('activities-won', medalArt(m, 15), medalName(m)) : a.reward > 0 ? ui.div('activities-pay', money(a.reward)) : ui.glyph('chevron', 'ph-chev'), place);
  return tinted(ui.tap(ui.div(`activities-row${o.rich ? ' rich' : ''}`, badge(ui, a, o.rich ? 52 : 42), main, trail), () => c.open(a), { key: `a:${a.id}` }), a);
}

export const list = (ui: Kit, ...kids: Child[]) => ui.div('activities-list', ...kids);

const CHUNK = 24;
type RowLook = { rich?: boolean; grouped?: boolean; trail?: Child; sub?: string };
export function longList(c: Ctx, live: Live, page: Page, items: readonly ActivityInfo[], order: Order, o: { bare?: boolean; row?(a: ActivityInfo): RowLook } = {}) {
  const { ui } = c, box = ui.div('activities-long'), groups = o.bare ? [{ title: '', list: [...items] }] : grouped(items, order);
  let gi = 0, i = 0, n = 0, cur: HTMLElement | undefined;
  const more = (k: number) => {
    for (let left = k; left > 0 && gi < groups.length;) {
      const gr = groups[gi];
      if (!cur) { cur = list(ui); if (!o.bare) box.append(head(ui, gr.title, String(gr.list.length))); box.append(cur); }
      const a = gr.list[i++];
      cur.append(row(c, live, a, o.row?.(a)));
      left--; n++;
      if (i >= gr.list.length) { gi++; i = 0; cur = undefined; }
    }
  };
  more(Math.max(CHUNK, Number(page.state.rows) || 0));
  const grow = () => {
    if (gi >= groups.length) return;
    const end = box.getBoundingClientRect().bottom, f = page.focused;
    const nearEnd = end - page.body.getBoundingClientRect().bottom < 500 || (!!f && box.contains(f) && f.getBoundingClientRect().bottom > end - 400);
    if (nearEnd) { more(CHUNK); page.state.rows = n; }
  };
  live.add(() => { if (box.isConnected) grow(); });
  ((page.state.grow ??= []) as (() => void)[]).push(grow);
  return box;
}

export function sorter(page: Page, items: readonly ActivityInfo[]): [Order, HTMLElement | null] {
  const order = (page.state.order as Order | undefined) ?? 'near';
  if (items.length < 6) return ['near', null];
  const options: [Order, string][] = [['near', 'Nearest'], ['pay', 'Top pay']];
  if (items.some((a) => a.done) && items.some((a) => !a.done)) options.push(['new', 'Not done']);
  const now = options.some(([k]) => k === order) ? order : 'near';
  const seg = page.ui.segmented({ options, value: now, change: (v) => { page.state.order = v; page.state.rows = 0; page.refresh(); } });
  seg.setAttribute('data-key', 'order');
  return [now, seg];
}

export const growing = (page: Page) => (page.state.grow as (() => void)[] | undefined)?.forEach((f) => f());


export function runAct(c: Ctx, q: RunAct) {
  const { w, app } = c, A = w.A;
  if (!A) return;
  const key = runKey(A), id = A.active?.id;
  const go = () => app.leave(() => {
    if (runKey(w.A) !== key) return;
    switch (q.id) {
      case 'abandon': case 'cancel': A.abandon(); break;
      case 'restart': if (!restart(w.hud.ctx.services)?.()) w.hud.toast('Can’t restart right now'); break;
      case 'travel': if (id) A.start(id, { travel: true }); break;
      default: { const never: never = q.id; return never; }
    }
  });
  if (q.ask) app.confirm({ ...q.ask, cancel: 'Keep going', destructive: q.id === 'abandon', run: go }); else go();
}

export const actsNow = (w: World) => (w.A?.objective ? runActs(w.A, { restart: !!restart(w.hud.ctx.services), chased: w.chased }) : []);

export function readout(c: Ctx, live: Live) {
  const { w, ui } = c;
  const company = companyLine(), text = ui.div('activities-goal'), prog = ui.div('activities-prog'), track = bar(ui, 0);
  const stat = (g: string, label: string) => { const v = ui.div('activities-fig'); return { v, el: ui.div('activities-stat', ui.div('activities-cap', glyph(ui, g), label), v) }; };
  const away = stat('nav-fill', 'Distance'), clock = stat('timer', 'Time left');
  const stats = ui.div('activities-stats', away.el, clock.el), progBox = ui.div('activities-progbox', prog, track);
  live.add(() => {
    const o = w.now();
    if (!o) return;
    set(text, say(o.text ?? '')); setCompany(company, o, w.A?.active);
    const p = o.progress ? say(o.progress) : '', s = share(o.progress);
    show(progBox, !!p); set(prog, p); show(track, s !== null); if (s !== null) fill(track, s);
    const hasAt = isXZ(o.target), hasT = timed(o);
    show(away.el, hasAt); show(clock.el, hasT); show(stats, hasAt || hasT);
    if (hasAt) set(away.v, w.goal(o.target!));
    if (hasT) { set(clock.v, timer(o.timeLeft!)); clock.el.classList.toggle('low', o.timeLeft! <= 10); }
  });
  return ui.div('activities-readout', text, company, progBox, stats);
}

export function runButtons(c: Ctx, acts: RunAct[]) {
  const { ui } = c;
  const look: Record<RunAct['id'], [string, 'gray' | 'destructive' | 'filled']> = { restart: ['refresh', 'gray'], abandon: ['close', 'destructive'], travel: ['bolt-fill', 'filled'], cancel: ['close', 'destructive'] };
  return ui.div('activities-acts', ...acts.map((q) => ui.button({ key: `run:${q.id}`, autofocus: q.id === 'travel', label: q.label, glyph: look[q.id][0], kind: look[q.id][1], size: 'medium', run: () => runAct(c, q) })));
}

export function runCard(c: Ctx, live: Live, ride?: Shortcut) {
  const { w, ui, app } = c, A = w.A!, o = A.objective!, a = A.active ?? undefined, routed = enRoute(A);
  const top = ui.div('activities-runhead', a ? badge(ui, a, 40, false) : ui.icon('flag', ACCENT, 40),
    ui.div('activities-main', ui.div('activities-eyebrow', ui.el('i', 'activities-pulse'), runHeading(A)), ui.div('activities-runtitle', o.title || a?.name || 'Activity')),
    a ? ui.glyph('chevron', 'ph-chev') : null);
  if (a) ui.tap(top, () => c.open(a), { key: 'run', label: o.title });
  const card = ui.div(`activities-run${routed ? ' routed' : ''}`, top, readout(c, live),
    ride ? ui.tap(ui.div('activities-ride', ui.icon(ride.icon, '#14a3a0', 30), ui.div('activities-main', ui.div('activities-name', ride.label), ui.div('activities-meta', ride.detail)), ui.glyph('chevron', 'ph-chev')), () => app.leave(ride.run), { key: 'ride', disabled: ride.disabled }) : null,
    runButtons(c, actsNow(w)));
  return routed ? tinted(card, { color: '#2f7cf6', deep: '#1b3fa8' }) : tinted(card, { color: ACCENT, deep: '#b8321a' });
}

export function blocked(c: Ctx): HTMLElement | null {
  const { w, ui } = c;
  if (!w.chased || engaged(w.A)) return null;
  return ui.div('activities-warn', ui.glyph('shield'), ui.div('', ui.div('activities-name', 'Lose the police first'), ui.div('activities-meta', 'New activities wait until the chase is over.')));
}
