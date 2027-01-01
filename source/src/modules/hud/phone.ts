import { hintTrip } from '../../core/seamless/tripready-stash.ts';
import { TITLE } from '../../core/title.ts';
import { tally } from './nmission/tally.ts';
import type { TransitRoute } from '../../core/data.ts';
import './catalog.css';
import type { ActivityInfo, DiscoveryInfo } from '../activities/api.ts';
import type { App, Screen } from './app.ts';
import { activityGlyph, activityKind, catalog, leadWithOpening } from './catalog.ts';
import { badge, button, chip, h, hint, icon, Nav, row, say, set, text } from './dom.ts';
import { HOME_CHORES, HOME_USES, homeLine, homeStreet } from './nhome/homeguide.ts';
import { flavorWhen, leads, topicStyle } from './flavor.ts';
import { engaged, heading, reroute, routeRows } from '../activities/ncol2/enroute.ts';
import { noteRun, runChanged } from './nmission/stale.ts';
import { objectiveInUnits } from './move-guide/units.ts';
import { syncCompany } from './casey-objective/line.ts';
import { phoneToPack } from './ninput/quickheal.ts';
import { quickPick } from './ninput/quickpick.ts';
import { medalOf, medalTag, restart, shortcuts, withoutMedal } from './gameplay.ts';
import { anywhere, caseyOf, openingHeading } from './phone-apps/activities/opening-label.ts';
import { activityIcon, onDemand, retired, type Spot } from './places.ts';
import { capital, clock, dist, duration, eta, headsign, isXZ, money, nearbyStops, stopBase, stopGroup, speedIn, speedUnit, terminus, timer, type Line } from './util.ts';

export const MTD_CREDIT = `Data provided by MTD. ${TITLE} not affiliated with MTD`;

type Tab = 'activities' | 'homes' | 'transit' | 'journal' | 'stats' | 'pack';
const TABS: [Tab, string, string][] = [['activities', 'Activities', 'star'], ['homes', 'Homes', 'home'], ['transit', 'Transit', 'bus'], ['journal', 'Journal', 'book'], ['stats', 'Stats', 'chart'], ['pack', 'Backpack', 'pack']];

export const stat = (app: App, k: string) => Number(app.ctx.state.flags?.[`hud.${k}`]) || 0;

interface Page { title: string; build: () => void; from: number; up?: Page }
interface Act { label: string; run: () => void; disabled?: boolean; detail?: string }

export class Phone implements Screen {
  readonly toggle = 'phone';
  readonly el: HTMLElement;
  private app: App;
  private tab: Tab = 'activities';
  private time = text('span', '', '');
  private cash = text('span', '', '');
  private title = text('h2', '', '');
  private backBtn: HTMLElement;
  private tabEls = new Map<Tab, HTMLElement>();
  private tabs = h('div', 'gc-tabs');
  private nav: Nav;
  private credit = text('div', 'gc-credit', MTD_CREDIT);
  private detail?: Page;
  private list: typeof TABS = TABS;
  private jump?: DiscoveryInfo;
  private refresh = 0;
  private live?: () => string;
  private lastLive = '';

  constructor(app: App) {
    this.app = app;
    this.nav = new Nav('gc-list', app.sound);
    this.backBtn = button('gc-iconbtn', () => this.back(), icon('back'));
    this.backBtn.setAttribute('aria-label', 'Back');
    const x = button('gc-iconbtn', () => app.close(this), icon('close'));
    x.setAttribute('aria-label', 'Close phone');
    for (const [id, name, ic] of TABS) { const b = button('gc-tab', () => this.go(id), icon(ic), text('span', '', name)); this.tabEls.set(id, b); this.tabs.append(b); }
    const body = h('div', 'gc-phone gc-surface', h('div', 'gc-phone-status', this.time, this.cash), h('div', 'gc-head', this.backBtn, this.title, x), this.tabs, this.nav.el, this.credit, h('div', 'gc-foot', hint(['←', '→'], 'Tab', ['LB', 'RB']), hint('Enter', 'Select'), hint('⌫', 'Back')));
    body.setAttribute('role', 'dialog'); body.setAttribute('aria-label', 'Phone');
    this.el = h('div', 'gc-screen gc-phone-wrap', body);
    this.el.addEventListener('click', (e) => { if (e.target === this.el) app.close(this); });
  }

  focus(e?: DiscoveryInfo) { this.jump = e; }

  onShow() {
    const e = this.jump, stories = !!this.app.ctx.services.activities?.discoveries?.length;
    this.jump = undefined;
    const A = this.app.ctx.services.activities, pack = !!A?.useItem && !!A.inventory;
    this.list = TABS.filter((t) => (t[0] !== 'journal' || stories) && (t[0] !== 'pack' || pack));
    this.tabEls.get('pack')!.hidden = !pack;
    if (!pack && this.tab === 'pack') this.tab = 'activities';
    if (pack && phoneToPack(this.app)) this.tab = 'pack';
    this.tabEls.get('journal')!.hidden = !stories;
    if (!stories && this.tab === 'journal') this.tab = 'activities';
    this.go(e ? 'journal' : this.tab);
    if (e) this.entry(e);
    this.frame(0);
  }

  private go(t: Tab, keep = -1) {
    this.tab = t; this.detail = undefined; this.live = undefined;
    for (const [id, b] of this.tabEls) b.classList.toggle('on', id === t);
    this.nav.clear();
    this.backBtn.hidden = true;
    set(this.title, TABS.find((q) => q[0] === t)![1]);
    this.credit.hidden = t !== 'transit' || !!this.app.ctx.data.manifest.fixture;
    this[t]();
    if (keep > 0) this.nav.select(Math.min(keep, this.nav.items.length - 1)); else this.nav.first();
    if (t === 'pack') {
      const { state, services } = this.app.ctx, items = services.activities.inventory ?? [], pick = quickPick(items, state.health, state.stamina);
      if (pick) this.nav.select(items.indexOf(pick));
    }
  }

  private open(title: string, build: () => void) {
    this.detail = { title, build, from: this.nav.index, up: this.detail };
    this.live = undefined;
    this.redraw(true);
  }
  private redraw(fresh: boolean) {
    const d = this.detail!, i = this.nav.index, top = this.nav.el.scrollTop;
    this.nav.clear();
    this.backBtn.hidden = false;
    set(this.title, d.title);
    d.build();
    if (fresh) this.nav.first(); else { this.nav.select(Math.min(i, this.nav.items.length - 1), false); this.nav.el.scrollTop = top; }
  }
  private info(main: string, ...more: (string | undefined | false)[]) {
    this.nav.note(h('div', 'gc-info', main ? text('p', '', main) : null, ...more.filter(Boolean).map((m) => text('div', 'gc-muted', m))));
  }
  private acts(list: Act[]) { for (const a of list) this.nav.add(row(a.label, a.detail), a.run, { disabled: a.disabled }); }
  private done(fn: () => void) { return () => { this.app.closeAll(); fn(); }; }
  private routeActs(s: Spot, travel = true): Act[] {
    const app = this.app, why = app.travelBlock();
    return [
      { label: 'Set route', run: this.done(() => { app.setWaypoint(s.at, s.name); app.toast(`Route set to ${s.name}`); }) },
      ...(travel ? [{ label: 'Fast travel', detail: why || undefined, disabled: !!why, run: () => app.travel(s) }] : []),
      { label: 'Show on map', run: () => app.openMap(s) },
    ];
  }

  private activities() {
    const app = this.app, A = app.ctx.services.activities, me = app.me(), o = objectiveInUnits(A?.objective, app.settings.metric);
    noteRun(this, A);
    const links = shortcuts(app.ctx.services, app.ctx.interactions), link = (q: (typeof links)[number]) => this.nav.add(row(q.label, q.detail, chip(q.icon, q.color)), this.done(q.run), { disabled: q.disabled });
    if (o) {
      this.nav.note(h('div', 'gc-info gc-current', text('div', 'gc-eyebrow', `${heading(A)} · ${o.title}`), text('p', '', say(o.text)), text('div', 'gc-muted', [o.progress, isXZ(o.target) ? app.goal.shown(app.settings.metric) : '', typeof o.timeLeft === 'number' ? timer(o.timeLeft) : ''].filter(Boolean).join(' · '))));
      if (A.enRoute) for (const q of routeRows(A, links, (fn) => this.done(fn), (app.ctx.services.police?.level ?? 0) > 0)) this.nav.add(row(q.label, q.detail, chip(q.icon, q.color)), q.run, { disabled: q.disabled });
      else this.nav.add(row('Abandon activity', undefined, chip('close', '#e5484d')), () => this.open('Abandon activity?', () => {
        this.info(`Your progress in ${o.title} will be lost.`);
        this.acts([{ label: 'Keep going', run: () => this.back() }, { label: 'Abandon', run: this.done(() => A.abandon()) }]);
      }));
      const again = A.enRoute ? null : restart(app.ctx.services);
      if (again) this.nav.add(row('Restart activity', undefined, chip('flag', '#f7bb45')), () => this.open('Restart activity?', () => {
        this.info(`${o.title} starts over from the beginning.`);
        this.acts([{ label: 'Keep going', run: () => this.back() }, { label: 'Restart', run: this.done(() => { again(); }) }]);
      }));
    }
    const now = o && this.nav.el.querySelector<HTMLElement>('.gc-current p');
    if (now) syncCompany(now, o, A?.active);
    const list = [...(A?.list ?? [])].filter((a) => a && isXZ(a.at) && !retired(a))
      .sort((a, b) => Number(a.done && !onDemand(a)) - Number(b.done && !onDemand(b)) || Number(onDemand(b)) - Number(onDemand(a)) || dist(a.at, me) - dist(b.at, me));
    list.splice(0, list.length, ...leadWithOpening(list, A?.list ?? []));
    if (!list.length && !o) this.nav.note(h('div', 'gc-empty', icon('star'), text('p', '', 'No activities available right now.'), text('div', 'gc-muted', 'Explore campus and check back later.')));
    const shelf = catalog(list, A?.list ?? [], me, { anywhere: onDemand, wanted: A?.suggestion, busy: !!o });
    let group = '';
    const head = (g: string) => { if (g !== group) { group = g; this.nav.note(text('div', 'gc-group', g)); } };
    const fill = (items: ActivityInfo[]) => {
      group = '';
      for (const a of items) { head(caseyOf(A, a) ? 'At Casey' : onDemand(a) ? 'Start anywhere' : a.done ? 'Completed' : 'Around campus'); this.nav.add(...one(a)); }
    };
    const one = (a: ActivityInfo): [HTMLElement, () => void] => {
      const here = onDemand(a), st = activityIcon(a), at = caseyOf(A, a) ?? a.at, far = dist(at, me), d = app.fmtDist(far), c = A.collectibles, free = anywhere(A, a);
      const spot: Spot = { id: `act:${a.id}`, cat: 'activity', name: a.name, detail: activityKind(a), at, ...st, weight: 16, activity: a };
      const extra = a.kind === 'collectibles' && c?.total ? `${c.found} / ${c.total} found` : '';
      const won = medalOf(a);
      return [row(a.name, [activityKind(a), a.reward > 0 ? money(a.reward) : '', extra].filter(Boolean).join(' · '), chip((!a.done && activityGlyph(a)) || st.icon, st.color), won ? medalTag(won, free ? '' : d) : free ? undefined : d), () => this.open(a.name, () => {
        this.info(say(withoutMedal(a)), [activityKind(a), a.reward > 0 ? `Reward ${money(a.reward)}` : '', free ? '' : `${d} away`, extra].filter(Boolean).join(' · '), a.bestTime ? `Best time ${timer(a.bestTime)}` : a.done && 'Completed');
        if (won) this.nav.el.lastElementChild?.append(h('div', '', medalTag(won, '', 'Best: ')));
        const busy = engaged(A) ? 'Finish or abandon the current activity first' : (app.ctx.services.police?.level ?? 0) > 0 ? 'Lose the police first' : '';
        const verb = a.done ? 'Play again' : 'Start activity';
        this.acts(reroute(A, a, !here && far > 80
          ? [{ label: `${verb} now`, disabled: !!busy, detail: busy || 'Travel straight to the start', run: this.done(() => A.start(a.id, { travel: true })) },
            { label: 'Guide me there', disabled: !!busy, detail: `Follow a route for ${d}`, run: this.done(() => A.start(a.id)) },
            { label: 'Show on map', run: () => app.openMap(spot) }]
          : [{ label: verb, disabled: !!busy, detail: busy || undefined, run: this.done(() => A.start(a.id)) }, ...(here ? [] : this.routeActs(spot, false))]));
      })];
    };
    if (!shelf) { links.forEach(link); fill(list); }
    else {
      links.filter((q) => q.label.startsWith('Retry')).forEach(link);
      if (shelf.lead) { head(shelf.lead.kind === 'intro' ? openingHeading() : 'Next in the story'); this.nav.add(...one(shelf.lead)); }
      head('Browse by type');
      for (const q of shelf.shelves) {
        const r = row(q.name, undefined, chip(q.icon, q.color), String(q.list.length));
        r.classList.add('gc-shelf');
        this.nav.add(r, () => this.open(q.name, () => fill(q.list)));
      }
      if (shelf.picks.length) { head('Suggested'); for (const a of shelf.picks) this.nav.add(...one(a)); }
      const rest = links.filter((q) => !q.label.startsWith('Retry'));
      if (rest.length) head('Gear');
      rest.forEach(link);
    }
    if (A?.useItem && A.inventory) {
      const n = A.inventory.filter((i) => i.usable).reduce((t, i) => t + i.count, 0);
      if (list.length || o) head('Gear');
      this.nav.add(row('Backpack', n ? `${n} ${n === 1 ? 'item' : 'items'} ready to use` : 'Items you buy are kept here', chip('pack', '#c9956b')), () => this.open('Backpack', () => this.backpack()));
    }
  }

  private pack() {
    this.detail = { title: 'Backpack', build: () => this.backpack(), from: 0 };
    this.backpack();
  }

  private backpack() {
    const A = this.app.ctx.services.activities, items = A.inventory ?? [];
    for (const e of A.effects ?? []) this.info('', `${e.name} active · ${timer(e.timeLeft)} left`);
    if (!items.length) this.nav.note(h('div', 'gc-empty', icon('pack'), text('p', '', 'Your backpack is empty.'), text('div', 'gc-muted', 'Visit cafes and shops around campus.')));
    for (const i of items) this.nav.add(row(i.name, i.idle ? `${i.idle} · ${i.effect}` : i.effect, chip(i.usable ? 'bag' : 'check', i.usable ? '#c9956b' : '#7d8794'), i.count > 1 ? `×${i.count}` : i.usable ? 'Use' : ''), () => { A.useItem?.(i.id); this.redraw(false); }, { disabled: !i.usable || !!i.idle });
  }

  private homes() {
    const app = this.app, H = app.ctx.services.homes, me = app.me(), list = H?.homes?.length ? H.homes : app.ctx.data.homes ?? [];
    if (list.length) this.info(list.length > 1 ? `You have ${list.length} homes on campus.` : 'You have a home on campus.', HOME_USES);
    if (!list.length) this.nav.note(h('div', 'gc-empty', icon('home'), text('p', '', 'No homes yet.')));
    else if (!app.travelBlock()) hintTrip(app.ctx);
    for (const hm of list) {
      const s = app.places.homeSpot(hm);
      if (!s) continue;
      const here = H?.current?.id === hm.id, d = app.fmtDist(dist(s.at, me));
      this.nav.add(row(s.name, homeLine(hm, s.detail), chip('home', s.color), here ? 'Here' : d), () => this.open(s.name, () => {
        this.info(hm.tagline || homeLine(hm, s.detail), [here ? 'You are home' : `${d} away`, homeStreet(hm), (H?.provenance?.(hm.id) ?? hm.provenance)?.status === 'inferred' ? 'Interior layout inferred' : ''].filter(Boolean).join(' · '));
        const why = here ? 'You are already here' : app.travelBlock();
        if (!why) hintTrip(app.ctx, hm.id);
        this.acts([{ label: 'Go home', detail: why || undefined, disabled: !!why, run: () => app.travel(s) }, ...this.routeActs(s, false)]);
        this.nav.note(text('div', 'gc-group', 'At home')); this.info('', ...HOME_CHORES);
      }));
    }
  }

  private lines(ls: Line[], max = 3) {
    const seen = new Set<string>(), uniq = ls.filter((l) => !seen.has(l.shortName) && seen.add(l.shortName));
    return h('span', 'gc-lines', ...uniq.slice(0, max).map((l) => badge(l.shortName, l.color, l.textColor)), uniq.length > max ? text('span', 'gc-muted', `+${uniq.length - max}`) : null);
  }

  private transit() {
    const app = this.app, P = app.places, T = app.ctx.services.transit;
    P.refreshTransit();
    if (!P.lines.length) { this.nav.note(h('div', 'gc-empty', icon('bus'), text('p', '', P.allLines.length ? 'No buses are running at this hour.' : 'No bus service in this area.'))); return; }
    if (T?.riding) this.nav.note(h('div', 'gc-info gc-current', text('div', 'gc-eyebrow', `Riding ${T.riding.route.shortName} ${T.riding.route.name}`), text('p', '', headsign(T.riding.headsign)), T.riding.nextStop ? text('div', 'gc-muted', `Next stop: ${T.riding.nextStop.name}`) : null));
    this.nav.note(text('div', 'gc-group', 'Nearby stops'));
    const stops = nearbyStops([...P.stops.values()].map((s) => ({ ...s.stop!, at: s.at })), P.served, app.me(), 4);
    for (const { stop, d, stops: group, lines } of stops) {
      const s = P.stops.get(stop.id);
      if (!s) continue;
      const ids = group.map((g) => g.id), name = stopBase(stop.name), spot = { ...s, name };
      this.nav.add(h('button', '', h('span', 'gc-row-main', text('span', 'gc-row-label', name), this.lines(lines, 6)), text('span', 'gc-row-trail', app.fmtDist(d))), () => this.open(name, () => {
        this.acts(this.routeActs(spot));
        const next = arrivals(app, ids);
        this.nav.note(text('div', 'gc-group', next.title));
        if (!next.list.length) this.nav.note(text('div', 'gc-empty', 'No buses are serving this stop right now.'));
        for (const a of next.list.slice(0, 14)) {
          const r = row(a.headsign, undefined, badge(a.short, a.color, a.fg), a.when);
          if (a.line) { const l = a.line; this.nav.add(r, () => this.line(l)); } else { r.classList.add('gc-row', 'static'); this.nav.note(r); }
        }
        const sig = (x: ReturnType<typeof arrivals>) => x.list.map((a) => a.headsign + a.when).join();
        this.live = () => sig(arrivals(app, ids));
        this.lastLive = sig(next);
      }));
    }
    this.nav.note(text('div', 'gc-group', P.liveTransit ? 'Routes running now' : 'Routes'));
    for (const l of P.lines) this.nav.add(row(l.name, frequency(l), badge(l.shortName, l.color, l.textColor)), () => this.line(l));
  }

  private line(l: Line) {
    const app = this.app, P = app.places;
    this.open(`${l.shortName} ${l.name}`, () => {
      const heads = [...new Set(l.patterns.map((p) => terminus(p.headsign) || p.headsign).filter(Boolean))];
      this.info(heads.length ? `To ${heads.slice(0, 3).join(' · ')}` : '', [frequency(l), `${new Set([...l.stops].map((id) => stopGroup(P.stops.get(id)?.name ?? id))).size} stops in this area`].filter(Boolean).join(' · '));
      let best: Spot | undefined, bd = Infinity;
      const me = app.me();
      for (const id of l.stops) { const s = P.stops.get(id); if (s && dist(s.at, me) < bd) { bd = dist(s.at, me); best = s; } }
      const b = best;
      this.acts([{ label: 'Show route on map', run: () => app.openMap(l) }, ...(b ? [{ label: 'Route to nearest stop', detail: `${stopBase(b.name)} · ${app.fmtDist(bd)}`, run: this.done(() => { app.setWaypoint(b.at, stopBase(b.name)); app.toast(`Route set to ${stopBase(b.name)}`); }) }] : [])]);
    });
  }

  private journal() {
    const app = this.app, all = app.ctx.services.activities?.discoveries ?? [], me = app.me(), got = all.filter((d) => d.found);
    const fill = h('i'), away = (d: number) => (d <= 25 ? 'Here' : app.fmtDist(d));
    fill.style.transform = `scaleX(${got.length / Math.max(1, all.length)})`;
    this.nav.note(h('div', 'gc-progress', h('div', '', text('b', '', got.length), text('span', 'gc-muted', ` of ${all.length} discoveries found`)), h('div', 'gc-bar', fill)));
    const spotFor = (d: DiscoveryInfo): Spot => ({ id: `lore:${d.id}`, cat: 'area', name: d.place || d.name, detail: d.found ? d.group : `Something to discover · ${d.group}`, at: d.at!, icon: 'book', color: topicStyle(d.group)[1], weight: 4 });
    const lead = (d: DiscoveryInfo) => {
      const [ic, c] = topicStyle(d.group), s = spotFor(d);
      this.nav.add(row(s.name, [d.group, d.hint && 'Inside', d.time && capital(d.time)].filter(Boolean).join(' · '), chip(ic, c), away(dist(s.at, me))), () => this.open(s.name, () => {
        this.info(`${d.group}: there is something to discover here.`, d.hint ? `${d.hint}${d.time ? ` It turns up ${d.time}.` : ''}` : `Spend a moment exploring nearby${d.time ? ` ${d.time}` : ''}.`, dist(s.at, app.me()) > 25 && `${app.fmtDist(dist(s.at, app.me()))} away`);
        this.acts(this.routeActs(s, false));
      }));
    };
    const open = leads(all.filter((d) => d.available && !d.held), me, 3), later = leads(all.filter((d) => !d.available), me, 99);
    if (open.length) this.nav.note(text('div', 'gc-group', 'To find now'));
    open.forEach(lead);
    if (later.length) this.nav.add(row('At another hour', `${later.length} ${later.length === 1 ? 'place' : 'places'} to visit later`, chip('moon', '#8f9bb3')), () => this.open('At another hour', () => later.slice(0, 20).forEach(lead)));
    const groups = new Map<string, DiscoveryInfo[]>();
    for (const d of all) { const g = groups.get(d.group); if (g) g.push(d); else groups.set(d.group, [d]); }
    if (got.length) this.nav.note(text('div', 'gc-group', 'Your finds'));
    for (const [g, list] of groups) {
      const mine = list.filter((d) => d.found);
      if (!mine.length) continue;
      this.nav.add(row(g, undefined, chip(...topicStyle(g)), `${mine.length}/${list.length}`), () => this.open(g, () => {
        for (const d of mine) this.nav.add(row(d.name, d.place), () => this.entry(d));
      }));
    }
    if (!got.length) this.nav.note(text('div', 'gc-info gc-muted', 'Walk up to campus landmarks and linger to learn their stories. Every discovery pays.'));
    const loose = all.filter((d) => !d.found && !isXZ(d.at)).length;
    if (loose) this.nav.note(text('div', 'gc-info gc-muted', `${loose} more sayings and habits are picked up by finishing activities.`));
  }
  private entry(d: DiscoveryInfo) {
    const [ic, c] = topicStyle(d.group), f = this.app.ctx.data.flavor?.find?.((q) => q?.id === d.id), when = f ? flavorWhen(f) : '';
    this.open(d.name, () => {
      this.nav.note(h('div', 'gc-info', text('div', 'gc-eyebrow', d.group), text('p', 'gc-prose', d.description), when ? text('div', 'gc-muted', `When: ${when}`) : null));
      if (!isXZ(d.at)) return;
      const s: Spot = { id: `lore:${d.id}`, cat: 'area', name: d.place || d.name, notes: d.description, detail: d.group, at: d.at, icon: ic, color: c, weight: 4 };
      const far = dist(s.at, this.app.me());
      this.nav.note(text('div', 'gc-group', `${s.name} · ${far <= 25 ? 'You are here' : this.app.fmtDist(far)}`));
      this.acts(far <= 25 ? this.routeActs(s, false).slice(1) : this.routeActs(s));
    });
  }

  private stats() {
    const app = this.app, st = app.ctx.state, A = app.ctx.services.activities, list = (A?.list ?? []).filter((a) => a.kind !== 'discovery'), met = app.settings.metric, stories = A?.discoveries ?? [];
    const rows: [string, string][] = [
      ['Earned', money(stat(app, 'earned'))], ['Spent', money(stat(app, 'spent'))],
      ['Time played', duration(stat(app, 'played'))],
      ...tally(list, st.flags, stat(app, 'completed')),
      ...(A?.collectibles?.total ? [['Keepsakes found', `${A.collectibles.found} / ${A.collectibles.total}`] as [string, string]] : []),
      ['On foot', app.fmtDist(stat(app, 'walked'))], ['Driven', app.fmtDist(stat(app, 'driven'))],
      ['Top speed', `${Math.round(speedIn(stat(app, 'topSpeed'), met))} ${speedUnit(met)}`],
      ['Bus rides', String(stat(app, 'rides'))], ['Buildings visited', String(stat(app, 'visited'))],
      ...(stories.length ? [['Discoveries', `${stories.filter((d) => d.found).length} / ${stories.length}`] as [string, string]] : []),
      ['Highest wanted level', '★'.repeat(stat(app, 'wanted')) || 'None'], ['Times busted', String(stat(app, 'busted'))],
    ];
    this.nav.note(h('div', 'gc-wallet', text('div', 'gc-muted', 'Balance'), text('div', 'gc-wallet-n', money(st.money))));
    for (const [k, v] of rows) this.nav.note(h('div', 'gc-stat', text('span', '', k), text('b', '', v)));
  }

  back() {
    const d = this.detail;
    if (!d || this.tab === 'pack') this.app.close(this);
    else if (!d.up) this.go(this.tab, d.from);
    else { this.detail = d.up; this.live = undefined; this.redraw(true); this.nav.select(Math.min(d.from, this.nav.items.length - 1)); }
  }

  key(c: string, r: boolean) {
    const T = this.list, i = T.findIndex((t) => t[0] === this.tab), n = T.length;
    if (r && /^(ArrowLeft|ArrowRight|Pad)/.test(c)) return true;
    if (c === 'ArrowRight' || c === 'KeyD' || c === 'PadRB') { this.app.sound('tab'); this.go(T[(i + 1) % n][0]); }
    else if (c === 'ArrowLeft' || c === 'KeyA' || c === 'PadLB') { this.app.sound('tab'); this.go(T[(i + n - 1) % n][0]); }
    else if (/^Digit[1-9]$/.test(c) && Number(c[5]) <= n) this.go(T[Number(c[5]) - 1][0]);
    else if (c === 'Backspace') this.back();
    else if (!this.nav.items.length && (c === 'ArrowDown' || c === 'ArrowUp' || c === 'KeyS' || c === 'KeyW')) this.nav.el.scrollTop += c === 'ArrowDown' || c === 'KeyS' ? 60 : -60;
    else return this.nav.key(c, r);
    return true;
  }

  frame(dt: number) {
    const { ctx } = this.app;
    if (ctx.services.env) set(this.time, clock(ctx.services.env.time));
    set(this.cash, money(ctx.state.money));
    if (this.tab === 'activities' && this.detail?.title !== 'Backpack' && runChanged(this, ctx.services.activities)) this.go('activities');
    if (this.live && this.detail && (this.refresh -= dt) <= 0) {
      this.refresh = 1;
      if (this.live() !== this.lastLive) this.redraw(false);
    }
  }
}

export const frequency = (l: Line) => (Number.isFinite(l.headway) && l.headway < 4 * 3600 ? `Every ${Math.max(1, Math.round(l.headway / 60))} min` : '');

export function arrivals(app: App, stopIds: string | string[]) {
  const P = app.places, ids = typeof stopIds === 'string' ? [stopIds] : stopIds, seen = new Set<string>();
  let live: { route: TransitRoute; headsign: string; eta: number }[] = [];
  try { live = ids.flatMap((id) => (app.ctx.services.transit?.arrivals(id) ?? []).filter((a) => a?.route)).sort((a, b) => a.eta - b.eta); } catch {   }
  live = live.filter((a) => { const k = `${a.route.shortName}|${a.headsign}`; return !seen.has(k) && !!seen.add(k); });
  if (live.length || P.liveTransit) return { title: 'Next buses', list: live.map((a) => ({ short: a.route.shortName, color: a.route.color, fg: a.route.textColor, headsign: headsign(a.headsign) || a.route.name, when: eta(a.eta), line: P.lines.find((l) => l.routeIds.has(a.route.id)) })) };
  const lines = [...new Set(ids.flatMap((id) => P.served.get(id) ?? []))];
  return { title: 'Scheduled routes', list: lines.map((l) => ({ short: l.shortName, color: l.color, fg: l.textColor, headsign: l.name, when: Number.isFinite(l.headway) ? `every ${Math.max(1, Math.round(l.headway / 60))} min` : '', line: l as Line | undefined })) };
}
