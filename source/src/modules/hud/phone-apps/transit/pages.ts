import type { TransitStop, XZ } from '../../../../core/data.ts';
import type { Bus, StopInfo, TransitService } from '../../../transit/api.ts';
import type { App } from '../../app.ts';
import type { AppHost, Child, Content, KeyHint, Page, PageSpec, RowSpec } from '../../phone-os/api.ts';
import type { Spot } from '../../places.ts';
import { dist, eta, isXZ, stopBase, type Line } from '../../util.ts';
import { placeRows } from '../common.ts';
import { TransitMap, type Marker, type Scene, type Stroke } from './map.ts';
import * as M from './model.ts';
import { bullet, bullets, BUS, countdown, everySecond, heading, liveTag, paintOf, say, tiles, tint, type Tile } from './parts.ts';

export interface Deps {
  hud: App;
  arrivals(ids: string[]): M.Board;
  frequency(l: Line): string;
  credit: string;
  leg: M.Leg;
}

const NEAR = 6, PREVIEW = 3, MOST = 14;
const BASE: KeyHint[] = [{ keys: 'Enter', label: 'Select' }, { keys: '⌫', label: 'Back' }];
const attempt = <T>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };

export class Transit {
  private d: Deps;
  private app: AppHost;
  private info?: Map<string, StopInfo>;

  constructor(d: Deps, app: AppHost) { this.d = d; this.app = app; }

  private get hud() { return this.d.hud; }
  private get net() { return this.d.hud.places; }
  private get ui() { return this.app.ui; }
  private get T(): TransitService | undefined { return this.hud.ctx.services.transit; }
  private me() { return this.hud.me(); }
  private goal(): XZ | null { const g = this.hud.ctx.state.waypoint ?? this.hud.ctx.services.activities?.objective?.target; return isXZ(g) ? g : null; }
  private ride() { const b = this.T?.riding; return b ? M.rideOf(b, this.T!.requested) : null; }
  private board(ids: string[]): M.Board { return attempt(() => M.tidyBoard(this.d.arrivals(ids)), { title: 'Next buses', list: [] }); }
  private away(m: number) { return m < 20 ? 'You’re here' : this.hud.fmtDist(m); }
  private walkText(m: number) { return m < 20 ? 'You’re here' : `${this.hud.fmtDist(m)} · ${M.walkMinutes(m)} min walk`; }
  private credited(build: (page: Page) => Content) {
    return (page: Page): Content => {
      const body = build(page);
      if (!this.d.credit) return body;
      const c = this.ui.div('transit-credit', this.d.credit);
      return [...(Array.isArray(body) ? body as Child[] : [body as Child]), c];
    };
  }
  private map(h: number, s: Scene) { return new TransitMap(this.hud, () => this.app.phone.appearance, h, s); }
  private facts() {
    return (this.info ??= new Map(attempt(() => this.T?.stops?.() ?? [], []).map((s) => [s.stop.id, s])));
  }
  private buses(keep: (b: Bus) => boolean): Marker[] {
    const out: Marker[] = [], riding = this.T?.riding;
    for (const b of this.T?.buses ?? []) {
      const at = M.busAt(b);
      if (at && b.route && (b === riding || keep(b))) out.push({ at, paint: paintOf(b.route), text: String(b.route.shortName), yaw: b.vehicle.yaw });
    }
    return out;
  }
  private walk(from: XZ, to: XZ): XZ[] {
    const m = dist(from, to);
    if (m < 20 || m > 900 || this.T?.riding) return [];
    const r = attempt(() => this.hud.ctx.services.world?.route(from, to, 'walk') ?? [], [] as XZ[]);
    return r.length > 1 ? [from, ...r, to] : [];
  }
  private go(at: XZ, name: string) { this.app.leave(() => { this.hud.setWaypoint(at, name); this.hud.toast(`Route set to ${name}`); }); }


  private arrivals(b: M.Board, g: M.StopGroup, max: number, scope: string) {
    const ui = this.ui, live = M.isLive(b), goal = this.goal(), sets = new Map<string, (w: string) => void>();
    const rows = b.list.slice(0, max).map((a) => {
      const key = M.rowKey(a), p = M.paint(a.color, a.fg), c = countdown(ui, a.when, live);
      sets.set(key, c.set);
      const { dest, dir } = live ? M.splitHead(a.headsign) : { dest: a.headsign, dir: '' };
      const run = live ? M.onward(a, g.ids, this.net) : null;
      const toward = run && goal ? M.stopToward(run.ahead, g.spot.at, goal) : null;
      const sub = live ? [a.line?.name, dir || (run ? `${M.plural(run.ahead.length, 'stop')} ahead` : '')].filter(Boolean).join(' · ') : a.line ? M.endpoints(a.line) : '';
      const row = ui.div('transit-row transit-arr', bullet(ui, a.short, p),
        ui.div('transit-text', ui.div('transit-name', dest || a.headsign),
          toward ? ui.div('transit-sub transit-toward', ui.glyph('nav-fill'), 'Goes to your waypoint') : sub ? ui.div('transit-sub', sub) : null), c.el);
      const l = a.line;
      return l ? ui.tap(row, () => this.app.push(this.linePage(l, g.ids, live ? a.headsign : '')), { key: `${scope}:${key}`, label: `${a.short} ${a.headsign}, ${a.when}` }) : row;
    });
    return { rows, update: (n: M.Board) => { for (const a of n.list.slice(0, max)) sets.get(M.rowKey(a))?.(a.when); } };
  }

  private quiet(title: string, text = '') {
    return this.ui.div('transit-quiet', this.ui.glyph('moon'), this.ui.div('transit-text', this.ui.div('transit-name', title), text ? this.ui.div('transit-sub', text) : null));
  }


  root(): PageSpec {
    const { params } = this.app, ui = this.ui;
    this.net.refreshTransit();
    if (typeof params.stop === 'string') { const g = M.groupOf(this.net, params.stop, this.me()); if (g) this.app.push(this.stopPage(g)); }
    else if (typeof params.route === 'string') {
      const l = [...this.net.lines, ...this.net.allLines].find((q) => q.key === params.route || q.routeIds.has(params.route as string) || q.shortName === params.route);
      if (l) this.app.push(this.linePage(l));
    } else if (params.ride && this.T?.riding) this.app.push(this.ridePage());

    let tick = () => {}, sig = '', from: XZ = this.me(), first = true;
    const maps = new Map<string, TransitMap>();
    const linesKey = () => this.net.lines.map((l) => l.key).join();
    const spec: PageSpec = {
      title: 'Transit', className: 'transit transit-root',
      tabs: [{ id: 'near', label: 'Nearby', glyph: 'nav-fill' }, { id: 'lines', label: 'Routes', glyph: 'route' }],
      hints: [{ keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Switch' }, ...BASE],
      frame: everySecond(() => tick()),
      control: (c, _e, page) => (page.el.classList.contains('transit-none') && (c === 'prev' || c === 'next' || c === 'left' || c === 'right')) || undefined,
      build: this.credited((page) => {
        this.net.refreshTransit();
        if (first) { first = false; if (params.tab === 'lines') queueMicrotask(() => { page.tab = 'lines'; }); }
        const tab = page.tab, want = tab === 'lines' && (this.net.lines.length || this.T?.riding) ? 'Routes' : 'Transit';
        page.setTitle(want);
        if (dist(this.me(), from) > 40) maps.clear();
        from = this.me();
        const ride = this.ride(), net = this.net;
        page.el.classList.toggle('transit-none', !net.lines.length && !ride);
        if (!net.lines.length && !ride) {
          sig = `${linesKey()}#`;
          tick = () => { net.refreshTransit(); if (`${linesKey()}#${M.rideKey(this.ride())}` !== sig) page.refresh(); };
          return this.closed();
        }
        const card = ride ? this.rideCard(ride) : null;
        const head = () => `${linesKey()}#${M.rideKey(this.ride())}`;
        sig = head();
        const stale = () => { net.refreshTransit(); if (head() !== sig) { page.refresh(); return true; } const r = this.ride(); if (r) card?.update(r); return false; };

        if (tab === 'lines') {
          tick = () => { stale(); };
          if (!net.lines.length) return [card?.el, this.closed()];
          let m = maps.get(`net:${linesKey()}`);
          if (!m) {
            const lines: Stroke[] = net.lines.flatMap((l) => M.directions(l, net).map((d) => ({ pts: d.pattern.points, paint: paintOf(l) })));
            const all = lines.flatMap((l) => l.pts as XZ[]), close = all.filter((q) => dist(q, from) < 1100);
            m = this.map(150, { frame: close.length > 20 ? [from, ...close] : all, lines, me: from, top: 12, bottom: 12, fill: true });
            maps.set(`net:${linesKey()}`, m);
          } else m.set({ me: from });
          return [card?.el, ui.tap(ui.div('transit-mapcard', m.el, ui.div('transit-chip', ui.glyph('expand'), 'Open map')), () => this.hud.openMap(), { key: 'netmap', label: 'Open map' }),
            heading(ui, net.liveTransit ? 'Running now' : 'All routes', ui.div('transit-aside', net.lines.some((l) => this.d.frequency(l)) ? 'Frequency' : M.plural(net.lines.length, 'route'))),
            ui.section(null, net.lines.map((l) => this.lineRow(l)))];
        }

        const groups = M.nearby(net, from, ride ? 3 : NEAR);
        const lead = ride ? null : groups[0] ?? null, rest = lead ? groups.slice(1) : groups;
        const updates: (() => boolean)[] = [];
        let feature: Child = null;
        if (lead) {
          const b = this.board(lead.ids), key = M.boardKey(b, PREVIEW), a = this.arrivals(b, lead, PREVIEW, 'f');
          const far = ui.div('transit-sub', this.walkText(lead.d));
          let m = maps.get(lead.key);
          const frame = this.around(lead, from);
          if (!m) maps.set(lead.key, (m = this.map(112, { frame, min: 260, pin: lead.spot.at, top: 44, bottom: 18, me: from, others: rest.map((g) => g.spot.at), walk: this.walk(from, lead.spot.at) })));
          else m.set({ me: from });
          const map = m;
          feature = ui.div('transit-feature',
            ui.tap(ui.div('transit-feature-head', m.el, ui.div('transit-feature-name', ui.div('transit-text', ui.div('transit-kicker', 'Closest stop'), ui.div('transit-title', lead.name), far),
                b.list.length > PREVIEW ? ui.div('transit-all', `All ${b.list.length}`) : null, ui.glyph('chevron', 'ph-chev'))),
              () => this.app.push(this.stopPage(lead)), { key: `s:${lead.key}`, label: lead.name }),
            a.rows.length ? ui.div('transit-list', ...a.rows) : this.quiet('No buses serving this stop right now'),
          );
          updates.push(() => {
            const n = this.board(lead.ids);
            if (M.boardKey(n, PREVIEW) !== key) return false;
            a.update(n); say(far, this.walkText(dist(lead.spot.at, this.me())));
            if (dist(this.me(), from) > 3) map.set({ me: this.me() });
            return true;
          });
        }
        const rows = rest.map((g) => {
          const b = this.board(g.ids), top = b.list[0], c = countdown(ui, top?.when ?? '', M.isLive(b), true);
          const far = ui.div('transit-far', this.away(g.d));
          const side = ui.div('transit-side', top ? ui.div('transit-next', bullet(ui, top.short, M.paint(top.color, top.fg), 'xs'), c.el) : null, far);
          const k = top ? M.rowKey(top) : '';
          updates.push(() => {
            const n = this.board(g.ids).list[0];
            if ((n ? M.rowKey(n) : '') !== k) return false;
            if (n) c.set(n.when);
            say(far, this.away(dist(g.spot.at, this.me())));
            return true;
          });
          return ui.tap(ui.div('transit-row transit-stop', ui.div('transit-text', ui.div('transit-name', g.name), bullets(ui, g.lines, 5)), side), () => this.app.push(this.stopPage(g)), { key: `s:${g.key}`, label: g.name });
        });
        tick = () => {
          if (stale()) return;
          if (!ride && dist(this.me(), from) > 60) { page.refresh(); return; }
          if (!updates.every((u) => u())) page.refresh();
        };
        return [card?.el, feature,
          rows.length ? [heading(ui, lead ? 'More nearby' : 'Nearby stops'), ui.section(null, rows)] : null,
          groups.length ? null : ui.empty({ glyph: 'pin', title: 'No stops nearby', text: 'Browse the routes to find a bus.' })].flat();
      }),
    };
    return spec;
  }

  private around(g: M.StopGroup, me: XZ): XZ[] {
    return dist(g.spot.at, me) < 450 ? [g.spot.at, me, ...g.corners.map((c) => c.at)] : g.corners.map((c) => c.at);
  }

  private closed() {
    const ui = this.ui, any = this.net.allLines.length > 0, h = this.app.phone.hour();
    const at = any ? M.resumes(this.net, h) : null;
    return ui.div('transit-closed', ui.div(`transit-orb${any ? ' transit-night' : ''}`, ui.glyph(any ? 'moon-fill' : BUS)),
      ui.div('ph-t-title2', any ? 'No buses running' : 'No bus service'),
      ui.div('transit-closed-t', any ? 'Service has ended for now.' : 'There are no bus routes in this area.'),
      at !== null ? ui.div('transit-resume', ui.glyph('clock'), `First bus around ${this.app.phone.fmt.clock(at)}`) : null);
  }

  private lineRow(l: Line) {
    const ui = this.ui, often = M.often(this.d.frequency(l)), to = M.endpoints(l);
    return ui.tap(ui.div('transit-row transit-arr', bullet(ui, l.shortName, paintOf(l)), ui.div('transit-text', ui.div('transit-name', l.name), to ? ui.div('transit-sub', to) : null), often ? ui.div('transit-often', often) : ui.glyph('chevron', 'ph-chev')),
      () => this.app.push(this.linePage(l)), { key: `l:${l.key}`, label: [`${l.shortName} ${l.name}`, to, this.d.frequency(l)].filter(Boolean).join(', ') });
  }


  private actions(s: Spot) {
    const rows = placeRows(this.hud, this.app, s, { travel: true });
    const of = (t: string) => rows.find((r) => r.title === t) as RowSpec;
    return { go: of('Directions'), fly: of('Fast travel'), map: of('Show on map') };
  }

  stopPage(start: M.StopGroup): PageSpec {
    const ui = this.ui, id = start.ids[0];
    let g = start, tick = () => {};
    const me = this.me(), ids = new Set(g.ids);
    const lines: Stroke[] = [];
    for (const l of g.lines) for (const p of l.patterns) if (p.stops?.some((s) => ids.has(s))) lines.push({ pts: p.points, paint: paintOf(l), faint: true });
    const coming = () => this.buses((b) => (b.upcoming ?? (b.nextStop ? [b.nextStop] : [])).some((s) => ids.has(s.id)));
    const m = this.map(190, { frame: this.around(g, me), min: 240, top: 48, bottom: 42, lines, pin: g.spot.at, corners: g.corners.slice(1).map((c) => c.at), me, walk: this.walk(me, g.spot.at), buses: coming(), goal: this.goal() });
    return {
      title: g.name, className: 'transit transit-detail', style: 'bleed',
      hints: [{ keys: 'E', pad: ['X'], label: 'Directions' }, ...BASE],
      control: (c, e) => { if (c === 'alt') { if (!e.repeat) this.actions(g.spot).go.run?.(); return true; } },
      frame: everySecond(() => tick()),
      build: this.credited((page) => {
        this.net.refreshTransit();
        g = M.groupOf(this.net, id, this.me()) ?? g;
        const b = this.board(g.ids), a = this.arrivals(b, g, MOST, 'a'), act = this.actions(g.spot);
        const key = () => `${M.boardKey(this.board(g.ids), MOST)}#${this.hud.travelBlock()}`;
        const sig = `${M.boardKey(b, MOST)}#${this.hud.travelBlock()}`;
        const far = ui.el('span', '', this.walkText(g.d)), facts = M.stopFacts(g, this.facts());
        let last = this.me();
        m.set({ me: last, buses: coming() });
        tick = () => {
          if (key() !== sig) { page.refresh(); return; }
          a.update(this.board(g.ids));
          const now = this.me();
          say(far, this.walkText(dist(g.spot.at, now)));
          const buses = coming();
          if (buses.length || dist(now, last) > 3) { last = now; m.set({ me: now, buses }); }
        };
        const list: Tile[] = [
          { key: 'go', label: 'Directions', glyph: 'nav-fill', main: true, run: () => act.go.run?.() },
          { key: 'fly', label: 'Fast travel', glyph: 'bolt-fill', off: act.fly.disabled, run: () => act.fly.run?.() },
          { key: 'map', label: 'Map', glyph: 'map', run: () => act.map.run?.() },
        ];
        return [ui.div('transit-hero', m.el), ui.div('transit-sheet',
          ui.div('transit-head', ui.div('ph-t-title2', g.name), ui.div('transit-meta', far), facts.length ? ui.div('transit-facts', facts.join(' · ')) : null),
          tiles(ui, list),
          act.fly.disabled && act.fly.subtitle ? ui.div('transit-why', ui.glyph('info'), `Fast travel: ${act.fly.subtitle}`) : null,
          heading(ui, b.title, M.isLive(b) && b.list.length ? liveTag(ui) : null),
          ui.section(null, a.rows.length ? a.rows : this.quiet('No buses are serving this stop right now.', 'Try another stop nearby.')))];
      }),
    };
  }


  linePage(start: Line, ids: readonly string[] = [], head = ''): PageSpec {
    const ui = this.ui, p = paintOf(start);
    let l = start;
    const fresh = () => this.net.lines.find((q) => q.key === start.key);
    let dirs = M.directions(l, this.net), at = M.pickDirection(dirs, this.net, this.me(), ids, head);
    const all = l.patterns.flatMap((q) => q.points);
    const m = this.map(210, { frame: all.length ? all : [this.me()], min: 500, top: 34, bottom: 40, stopPaint: p });
    let tick = () => {}, marked: string | null = null, list: M.Call[] = [], held = '';
    const clock = everySecond(() => tick());
    const mine = () => this.buses((b) => l.routeIds.has(b.route.id));
    const nearest = () => M.nearestOn(l, this.net, this.me());
    const toStop = () => { const n = nearest(); if (n) this.go(n.spot.at, stopBase(n.spot.name)); };
    const turn = (page: Page, d: number) => { if (dirs.length < 2) return; at = (at + d + dirs.length) % dirs.length; marked = null; this.app.phone.sound('toggle'); page.refresh(); };
    const mark = (id: string | null) => {
      if (id === marked) return;
      marked = id;
      const c = list.find((q) => q.id === id);
      m.set({ mark: c ? { at: c.at, label: c.name } : null });
    };
    return {
      title: `${l.shortName} ${l.name}`, className: 'transit transit-detail transit-line', style: 'bleed',
      hints: [...(dirs.length > 1 ? [{ keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Direction' }] : []), { keys: 'E', pad: ['X'], label: 'Nearest stop' }, ...BASE],
      control: (c, e, page) => {
        if (c === 'alt') { if (!e.repeat) toStop(); return true; }
        if ((c === 'prev' || c === 'next') && dirs.length > 1) { if (!e.repeat) turn(page, c === 'prev' ? -1 : 1); return true; }
      },
      frame: (dt, page) => {
        const k = page.focused?.getAttribute('data-key') ?? '';
        if (k !== held) { if (held && (k === 'go' || k === 'map')) page.body.scrollTop = 0; held = k; }
        mark(k.startsWith('c:') ? k.slice(2) : null);
        clock(dt);
      },
      build: this.credited((page) => {
        this.net.refreshTransit();
        const now = fresh();
        if (now && now !== l) { const k = dirs[at]?.key; l = now; dirs = M.directions(l, this.net); at = Math.max(0, dirs.findIndex((d) => d.key === k)); }
        const d = dirs[at], me = this.me(), n = nearest(), goal = this.goal();
        list = d ? M.calls(d.pattern, l, this.net) : [];
        const faint = l.patterns.filter((q) => q !== d?.pattern && q.headsign !== d?.headsign).map((q) => ({ pts: q.points, paint: p, faint: true }));
        const was = list.find((c) => c.id === marked);
        m.set({ lines: [...faint, ...(d ? [{ pts: d.pattern.points, paint: p }] : [])], stops: list.map((c) => c.at), me, buses: mine(), goal, mark: was ? { at: was.at, label: was.name } : null });

        let near = -1, low = Infinity;
        list.forEach((c, i) => { const v = dist(c.at, me) - (ids.includes(c.id) ? 1e5 : 0) + (i === list.length - 1 && i > 0 ? 60 : 0); if (v < low) { low = v; near = i; } });
        const toward = M.stopToward(list.slice(near + 1), list[near]?.at ?? me, goal);
        const nextAt = () => {
          const c = list[near];
          if (!c || !this.net.liveTransit) return '';
          return this.board([c.id]).list.find((a) => a.line?.key === l.key && M.splitHead(a.headsign).dest === d.dest)?.when ?? '';
        };
        const when = nextAt(), c0 = when ? countdown(ui, when, true, true) : null;
        const far = ui.el('span', '', n ? `${stopBase(n.spot.name)} · ${this.away(n.d)}` : '');
        let shown = mine().length;
        tick = () => {
          const buses = mine();
          if (buses.length || shown) m.set({ buses, me: this.me() });
          shown = buses.length;
          const q = nearest();
          if (q) say(far, `${stopBase(q.spot.name)} · ${this.away(q.d)}`);
          const w = nextAt();
          if (!!w !== !!c0) page.refresh(); else c0?.set(w);
        };

        const freq = this.d.frequency(l);
        const stops = list.map((c, i) => {
          const tag = i === near ? (ids.includes(c.id) ? 'This stop' : 'Nearest to you') : c === toward ? 'Closest to your waypoint' : i === list.length - 1 ? 'Last stop' : '';
          const side = i === near && c0 ? c0.el : c.change.length ? bullets(ui, c.change, 3, 'xs') : null;
          return ui.tap(ui.div(`transit-call${i === near ? ' transit-here' : ''}${c === toward ? ' transit-goal' : ''}`, ui.div('transit-rail', ui.el('i')),
            ui.div('transit-text', ui.div('transit-call-name', c.name), tag ? ui.div('transit-tag', tag) : null), side), () => { const g = M.groupOf(this.net, c.id, this.me()); if (g) this.app.push(this.stopPage(g)); }, { key: `c:${c.id}`, label: c.name });
        });

        let picker: HTMLElement | null = d ? heading(ui, M.toward(d.dest)) : null;
        if (dirs.length === 2) {
          const same = dirs[0].dest === dirs[1].dest;
          picker = ui.segmented({ options: dirs.map((q, i) => [String(i), same && q.dir ? q.dir : q.dest] as const), value: String(at), change: (v) => { if (Number(v) !== at) turn(page, 1); } });
          picker.setAttribute('data-key', 'dir');
          picker.classList.add('transit-seg');
        } else if (dirs.length > 2) {
          picker = ui.tap(ui.div('transit-dir', ui.div('transit-dir-step', ui.glyph('chevron-left')),
            ui.div('transit-text', ui.div('transit-kicker', [d.dir || 'Direction', `${at + 1} of ${dirs.length}`].join(' · ')), ui.div('transit-dir-t', M.toward(d.dest))),
            ui.div('transit-dir-step', ui.glyph('chevron'))), () => turn(page, 1), { key: 'dir', label: `${M.toward(d.dest)}. Change direction`, adjust: (k) => turn(page, k) });
          picker.firstElementChild!.addEventListener('click', (e) => { e.stopPropagation(); turn(page, -1); });
        }

        return tint(ui.div('transit-painted', ui.div('transit-hero', m.el), ui.div('transit-sheet',
          ui.div('transit-head transit-linehead', bullet(ui, l.shortName, p, 'l'), ui.div('transit-text', ui.div('ph-t-title2', l.name),
            ui.div('transit-meta', [now ? freq : 'Not running now', `${M.plural(M.stopCount(l, this.net), 'stop')} in this area`].filter(Boolean).join(' · ')))),
          ui.div('transit-acts',
            n ? ui.tap(ui.div('transit-act transit-main', ui.glyph('nav-fill'), ui.div('transit-text', ui.div('transit-act-t', 'Go to nearest stop'), ui.div('transit-act-s', far))), toStop, { key: 'go', label: 'Route to nearest stop' }) : null,
            ui.tap(ui.div('transit-act transit-act-side', ui.glyph('map'), ui.div('transit-act-t', 'Full map')), () => this.hud.openMap(l), { key: 'map', label: 'Show route on map' })),
          dirs.length === 2 ? heading(ui, 'Stops', d.dir && dirs[0].dest !== dirs[1].dest ? ui.div('transit-aside', d.dir) : null) : null,
          picker,
          stops.length ? ui.div('transit-calls', ...stops) : null)), p);
      }),
    };
  }


  private progress(r: M.Ride) {
    const at = M.busAt(r.bus) ?? this.me();
    if (!r.target || r.left === 0) return { v: 1, m: 0, eta: null as number | null };
    const m = M.rideLength(at, r.ahead.length ? r.ahead : [r.target], r.left - 1);
    const eta = M.rideEta(r.bus, attempt(() => this.T?.arrivals(r.target!.id) ?? [], []), m);
    return { v: this.d.leg.progress(`${r.bus.route.id}|${r.target.id}`, m), m, eta };
  }
  private rideWhen(r: M.Ride, q: { m: number; eta: number | null }) {
    if (r.left === 0) return r.standing ? 'Now' : '';
    return q.eta !== null ? eta(Math.max(5, q.eta)) : this.hud.fmtDist(q.m);
  }
  private ask(stop?: TransitStop) {
    const ok = attempt(() => !!this.T?.requestStop?.(stop?.id), false);
    this.app.phone.sound(ok ? 'success' : 'error');
    if (ok) this.app.phone.haptic(0.4);
    else this.app.toast('Can’t stop there now', 'info');
    this.app.top.refresh();
  }
  private getOff() { this.app.leave(() => { if (this.T?.riding?.atStop) void this.T.alight?.(); }); }

  private rideCard(r: M.Ride, full = false) {
    const ui = this.ui, p = paintOf(r.bus.route), q = this.progress(r);
    const c = countdown(ui, this.rideWhen(r, q), q.eta !== null || r.left === 0);
    const fill = ui.el('i'), dot = ui.div('transit-track-dot', ui.glyph(BUS));
    const track = ui.div('transit-track', fill, ...Array.from({ length: Math.min(Math.max(0, r.left - 1), 8) }, (_, i) => { const t = ui.el('b'); t.style.left = `${((i + 1) / (Math.min(r.left - 1, 8) + 1)) * 100}%`; return t; }), ui.el('b', 'transit-end'), dot);
    const set = (v: number) => track.style.setProperty('--v', v.toFixed(3));
    set(q.v);
    const body = ui.div('transit-ride-body',
      ui.div('transit-ride-top', bullet(ui, r.bus.route.shortName, p, 's'), ui.div('transit-ride-route', r.bus.route.name), ui.div('transit-ride-now', ui.el('i'), 'Now riding')),
      ui.div('transit-ride-dest', M.toward(r.dest)),
      r.target ? ui.div('transit-ride-main', ui.div('transit-text', ui.div('transit-ride-label', r.requested ? ui.glyph('bell-fill') : null, r.requested ? 'Stop requested' : r.label), ui.div('transit-ride-stop', stopBase(r.target.name))), c.el) : null,
      r.target ? track : null,
      r.then ? ui.div('transit-ride-then', r.then) : null);
    const can = this.T;
    const btn = r.standing && can?.alight ? ui.tap(ui.div('transit-ride-btn', ui.glyph('door'), 'Get off'), () => this.getOff(), { key: 'off' })
      : !r.requested && r.ahead.length && can?.requestStop ? ui.tap(ui.div('transit-ride-btn', ui.glyph('bell-fill'), 'Request stop'), () => this.ask(), { key: 'ask' }) : null;
    const more = full ? null : ui.tap(ui.div('transit-ride-btn transit-ghost', r.ahead.length ? `${M.plural(r.ahead.length, 'stop')} ahead` : 'Ride details', ui.glyph('chevron')), () => this.app.push(this.ridePage()), { key: 'ride', autofocus: true });
    if (!full && more) body.addEventListener('click', () => { this.app.phone.sound('tap'); this.app.push(this.ridePage()); });
    const el = tint(ui.div(`transit-ride${r.requested ? ' transit-asked' : ''}${full ? ' transit-full' : ' transit-open'}`, body, btn || more ? ui.div('transit-ride-btns', more, btn) : null), p);
    return { el, update: (n: M.Ride) => { const k = this.progress(n); set(k.v); c.set(this.rideWhen(n, k)); } };
  }

  ridePage(): PageSpec {
    const ui = this.ui;
    let tick = () => {}, m: TransitMap | undefined;
    const scene = (r: M.Ride): Scene => {
      const at = M.busAt(r.bus) ?? this.me(), p = paintOf(r.bus.route), l = M.lineOf(this.net, r.bus.route);
      const run = l?.patterns.find((q) => q.headsign === r.bus.headsign) ?? l?.patterns.find((q) => M.splitHead(q.headsign).dest === r.dest);
      const view = r.ahead.slice(0, Math.max(4, Math.min(r.left, 12))).map((s) => s.at);
      const end = r.ahead[r.ahead.length - 1]?.at, on = run && end ? M.between(run.points, at, end) : run?.points;
      return { frame: [at, ...view], min: 400, top: 44, bottom: 44, lines: run && on ? [...(on !== run.points ? [{ pts: run.points, paint: p, faint: true }] : []), { pts: on, paint: p }] : [], stops: [at, ...r.ahead.map((s) => s.at)], stopPaint: p,
        buses: [{ at, paint: p, text: String(r.bus.route.shortName), yaw: r.bus.vehicle?.yaw }], mark: r.requested && r.target ? { at: r.target.at, label: stopBase(r.target.name) } : null, goal: this.goal() };
    };
    return {
      title: 'Your ride', className: 'transit transit-detail', style: 'bleed',
      frame: everySecond(() => tick()),
      build: this.credited((page) => {
        const r = this.ride();
        if (!r) {
          tick = () => { if (this.ride()) page.refresh(); };
          return ui.empty({ glyph: 'bus', title: 'Ride over', text: 'You’re off the bus.' }, ui.button({ label: 'Find a stop', size: 'medium', kind: 'tinted', run: () => this.app.popToRoot() }));
        }
        const sig = M.rideKey(r), card = this.rideCard(r, true), s = scene(r), at = M.busAt(r.bus) ?? this.me();
        if (m) m.set(s); else m = this.map(180, s);
        const map = m;
        tick = () => {
          const n = this.ride();
          if (M.rideKey(n) !== sig) { page.refresh(); return; }
          card.update(n!);
          map.set({ buses: scene(n!).buses });
        };
        const toward = M.stopToward(r.ahead, at, this.goal()), p = paintOf(r.bus.route);
        let far = 0, prev = at, floor = 0;
        const rows = r.ahead.map((stop, i) => {
          far += dist(prev, stop.at); prev = stop.at;
          const e = i < 20 ? M.rideEta(r.bus, attempt(() => this.T?.arrivals(stop.id) ?? [], []), far) : null;
          const due = e !== null && e >= floor ? eta(Math.max(5, (floor = e))).replace(/ s$/, ' sec') : this.hud.fmtDist(far);
          const asked = r.requested && i === r.left - 1;
          const change = M.unique((this.net.served.get(stop.id) ?? []).filter((o) => o.shortName !== r.bus.route.shortName));
          const tag = asked ? 'Getting off here' : stop === toward ? 'Closest to your waypoint' : '';
          return ui.tap(ui.div(`transit-call${asked ? ' transit-here' : ''}${stop === toward ? ' transit-goal' : ''}`, ui.div('transit-rail', ui.el('i')),
            ui.div('transit-text', ui.div('transit-call-name', stopBase(stop.name)), tag || change.length ? ui.div('transit-call-sub', tag ? ui.el('span', 'transit-tag', tag) : change.length ? bullets(ui, change, 6, 'xs') : null) : null),
            ui.div('transit-far', due)), () => this.app.sheet(this.choose(stop, i + 1)), { key: `c:${stop.id}`, label: stop.name, autofocus: asked || (!r.requested && stop === toward) });
        });
        return tint(ui.div('transit-painted', ui.div('transit-hero', map.el), ui.div('transit-sheet', card.el,
          rows.length ? heading(ui, 'Stops ahead', ui.div('transit-aside', 'Pick one to get off')) : null,
          rows.length ? ui.div('transit-calls', ...rows) : null)), p);
      }),
    };
  }

  private choose(stop: TransitStop, n: number): PageSpec {
    const ui = this.ui, T = this.T, name = stopBase(stop.name);
    return {
      title: `${M.plural(n, 'stop')} away`, className: 'transit',
      build: (page) => {
        const why = (this.hud.ctx.services.police?.level ?? 0) > 0 ? 'Lose the police first' : '';
        return [ui.div('transit-head', ui.div('ph-t-title3', name), M.corner(stop.name) ? ui.div('transit-facts', M.corner(stop.name)) : null),
          ui.section(null,
            T?.requestStop ? ui.row({ key: 'ask', title: 'Ride there', subtitle: 'Get off when the bus arrives', glyph: 'bell-fill', color: 'red', chevron: false, run: () => { page.close(); this.ask(stop); } }) : null,
            T?.skipTo ? ui.row({ key: 'skip', title: 'Skip ahead', subtitle: why || 'Arrive at this stop right away', glyph: 'bolt-fill', color: 'purple', chevron: false, disabled: !!why,
              run: () => this.app.leave(() => { void Promise.resolve(T.skipTo!(stop.id)).then((ok) => { if (!ok && !((this.hud.ctx.services.police?.level ?? 0) > 0)) this.hud.toast('Can’t skip ahead right now'); }); }) }) : null)];
      },
    };
  }
}
