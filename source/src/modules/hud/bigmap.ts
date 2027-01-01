import { hintTrip } from '../../core/seamless/tripready-stash.ts';
import type { XZ } from '../../core/data.ts';
import { boundsOf } from '../../core/geo.ts';
import type { App, Screen } from './app.ts';
import { MapAction } from './ninput/mapact.ts';
import type { Lore } from './flavor.ts';
import { blurb } from './nhome/blurbs.ts';
import { engaged } from '../activities/ncol2/enroute.ts';
import { drawFloor, MAP, polyPath } from './atlas.ts';
import { AUTHORED } from './authored.ts';
import { badge, button, chip, color, h, hint, icon, Nav, row, say, set, show, text } from './dom.ts';
import { arrow, dest, disc, drawRoute, fit, FONT, label, searchZone, tile, traffic, uiScale, type ToScreen } from './draw.ts';
import { forget, indoorNow } from './indoor/source.ts';
import type { Indoor } from './indoor/plan.ts';
import { dockSwitch, IndoorView, SWAP_KEY, swapSwitch } from './indoor/view.ts';
import { cone, DISPLAY, halo, pin, region, surround } from './look/marks.ts';
import { arrivals, frequency, MTD_CREDIT } from './phone.ts';
import { MapBrowse } from './ninput/mapbrowse.ts';
import { addressList, lotSpaces } from './lookup.ts';
import { syncMapCompany } from './casey-objective/line.ts';
import { goalTag } from './casey-objective/tag.ts';
import { CATEGORIES, type Category, type Label, type Spot } from './places.ts';
import { clamp, dist, distance, hours, money, plainName, shortAddress, shortStreet, stopBase, timer, type Line } from './util.ts';

type Hit = { x: number; y: number; w: number; h: number; spot?: Spot; waypoint?: boolean; label?: boolean };
const MAX_ZOOM = 6;

function isDark(c: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 90;
}

export class BigMap implements Screen {
  readonly pause = true;
  readonly cover = true;
  readonly toggle = 'map';
  readonly el: HTMLElement;
  private app: App;
  private canvas = h('canvas', 'gc-mapcanvas');
  private g = this.canvas.getContext('2d')!;
  private input = h('input');
  private nav: Nav;
  private side: HTMLElement;
  private card = h('div', 'gc-card gc-surface');
  private tip = h('div', 'gc-tip');
  private scaleBar = h('div', 'gc-scalebar');
  private cats = h('div', 'gc-cats');
  private modePlaces: HTMLElement;
  private modeTransit: HTMLElement;
  private clearBtn: HTMLElement;
  private crosshair = h('div', 'gc-cross');

  private cx = 0; private cz = 0; private zoom = 1;
  private tx = 0; private tz = 0; private tzoom = 1;
  private w = 1; private hgt = 1;
  private dirty = true;
  private hits: Hit[] = [];
  private live: Spot[] = [];
  private cat: Category | 'all' = 'all';
  private mode: 'places' | 'transit' = 'places';
  private act: MapAction;
  private selected?: Spot;
  private hover?: Hit;
  private line?: Line;
  private held = new Set<string>();
  private anchor?: { x: number; y: number; at: XZ };
  private paths = new Map<Line, Path2D>();
  private widths = new Map<string, number>();
  private browse?: MapBrowse<Hit>;
  private get steer() {
    const only = (t: Hit | undefined, run: (x: number, y: number) => void) => { const all = this.hits; this.hits = t ? [t] : []; run(t?.x ?? 0, t?.y ?? 0); this.hits = all; };
    const { input, config } = this.app.ctx;
    return (this.browse ??= new MapBrowse<Hit>({
      input, capture: config.capture, root: this.el, canvas: this.canvas, cross: this.crosshair, cats: this.cats, places: this.modePlaces, buses: this.modeTransit, card: this.card,
      hits: () => this.hits, centre: () => [this.ox, this.oy],
      pan: (x, y) => { this.crosshair.hidden = false; this.anchor = undefined; this.tx += x / this.tzoom; this.tz += y / this.tzoom; this.clampTarget(); },
      zoom: (f) => this.zoomBy(f),
      hover: (t) => only(t, (x, y) => this.hoverAt(x, y)),
      choose: (t) => only(t, (x, y) => this.clickAt(x, y)),
      list: (d) => this.key(d < 0 ? 'PadLB' : 'PadRB', false),
      settle: () => { this.deselect(); this.crosshair.hidden = true; this.nav.first(); },
      findMe: () => this.key('KeyC', false),
      view: () => [this.tx, this.tz, this.tzoom], look: ([x, z, k]) => this.flyTo([x, z], k),
      sound: () => this.app.sound(),
    }));
  }
  private focusNext?: Spot | Line;
  private results: Spot[] = [];
  private present?: Set<string>;
  private indoor?: Indoor | null;
  private plan?: IndoorView;
  private swap?: HTMLElement;
  private stage: HTMLElement;
  private inside = false;

  constructor(app: App) {
    this.app = app;
    this.nav = new Nav('gc-list', app.sound);
    this.nav.wrap = false;
    this.input.type = 'search';
    this.input.placeholder = 'Search buildings, food, addresses';
    this.input.setAttribute('aria-label', 'Search the map');
    this.input.spellcheck = false;
    this.input.autocomplete = 'off';
    this.input.addEventListener('input', () => { if (this.inside) { this.leavePlan(); this.offerPlan(true); } this.setMode('places', true); this.fill(); });
    this.input.addEventListener('focus', () => this.el.classList.add('typing'));
    this.input.addEventListener('blur', () => this.el.classList.remove('typing'));

    this.modePlaces = button('gc-seg', () => this.setMode('places'), 'Places');
    this.modeTransit = button('gc-seg', () => this.setMode('transit'), icon('bus'), 'MTD routes');
    for (const [id, name] of CATEGORIES) {
      const b = button('gc-cat', () => this.filter(id), id === 'interior' && icon(AUTHORED.icon), name);
      b.dataset.cat = id;
      this.cats.append(b);
    }
    this.cats.addEventListener('wheel', (e) => { if (!e.deltaX) this.cats.scrollLeft += e.deltaY; }, { passive: true });
    const search = h('label', 'gc-search', icon('search'), this.input);
    this.side = h('div', 'gc-side gc-surface', search, h('div', 'gc-segs', this.modePlaces, this.modeTransit), this.cats, this.nav.el);
    if ((app.ctx.data.manifest.attribution ?? []).some((a) => /openstreetmap/i.test(`${a?.name} ${a?.url}`))) this.side.append(text('div', 'gc-credit', 'Map data © OpenStreetMap contributors'));

    const tool = (ic: string, name: string, run: () => void) => { const b = button('gc-iconbtn gc-tool', run, icon(ic)); b.title = name; b.setAttribute('aria-label', name); return b; };
    this.clearBtn = button('gc-btn gc-tool gc-clear', () => this.clearWaypoint(), icon('close'), 'Clear waypoint');
    const tools = h('div', 'gc-tools', this.clearBtn, tool('close', 'Close map', () => app.close(this)));
    const zooms = h('div', 'gc-zooms gc-surface', tool('plus', 'Zoom in', () => this.zoomBy(1.6)), tool('minus', 'Zoom out', () => this.zoomBy(1 / 1.6)), tool('locate', 'Find me', () => this.flyTo(app.me(), Math.max(this.tzoom, 1))), tool('expand', 'Show whole map', () => this.fitAll()));
    const keys = h('div', 'gc-mapkeys gc-surface', hint('Drag', 'Pan', ['LS']), hint(['+', '−'], 'Zoom', ['LT', 'RT']), hint('Enter', 'Waypoint', ['A']), hint('/', 'Search', null), hint([], 'List', ['LB', 'RB']), hint([], 'Clear', ['X']), hint('B', 'Buses', null), hint('T', 'Travel', ['Y']));
    this.act = new MapAction(keys.lastElementChild);
    this.card.hidden = this.tip.hidden = this.crosshair.hidden = true;
    const stage = (this.stage = h('div', 'gc-stage', tools, this.card, zooms, this.scaleBar, keys));
    this.el = h('div', 'gc-screen gc-bigmap', this.canvas, this.crosshair, this.tip, h('div', 'gc-maplayout', this.side, stage));
    this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', 'Map');
    this.bindPointer();
    void Promise.all([...[500, 600, 700, 800].map((w) => `${w} 12px ${FONT}`), `700 16px ${DISPLAY}`].map((f) => document.fonts?.load(f))).then(() => { this.widths.clear(); this.dirty = true; this.plan?.invalidate(); }, () => {});
    new ResizeObserver(() => this.resize()).observe(this.canvas);
  }

  focus(f?: Spot | Line) { this.focusNext = f; }

  onShow() {
    const me = this.app.me();
    this.app.places.refreshTransit();
    this.app.places.addInteriors();
    this.paths.clear();
    this.live = this.app.places.markers(this.app.markers);
    this.cx = this.tx = me[0]; this.cz = this.tz = me[1];
    this.zoom = this.tzoom = 1.1;
    this.steer.open();
    this.input.value = ''; this.cat = 'all'; this.selected = this.hover = this.line = undefined;
    this.held.clear(); this.el.classList.remove('picked'); this.card.hidden = this.tip.hidden = this.crosshair.hidden = true; this.anchor = undefined;
    this.modeTransit.hidden = !this.app.places.allLines.length;
    this.w = VW(); this.hgt = VH();
    const f = this.focusNext; this.focusNext = undefined;
    this.setMode('places');
    if (f && 'routes' in f) { this.setMode('transit'); this.pickLine(f); }
    else if (f) this.pick(f, true);
    this.updateTools();
    this.dirty = true;
    const hint = this.app.ctx.services.activities?.objective?.progress, lesson = hint === 'Map (M)' || hint === 'Open the map';
    if (!f && !lesson) this.enterPlan();
    else if (this.app.ctx.services.interiors?.inside || this.app.ctx.services.homes?.current) this.offerPlan(true);
  }
  onClose() { this.input.blur(); this.held.clear(); this.leavePlan(); this.plan?.close(); this.indoor = undefined; this.offerPlan(false); }

  forgetPlan() { forget(); }
  get picture() { return this.canvas; }
  private enterPlan() {
    const plan = (this.plan ??= new IndoorView(this.app, (at) => {
      this.leavePlan(); this.offerPlan(true);
      if (at) this.flyTo(at);
      this.frame(0);
    }, () => this.app.close(this)));
    const reuse = plan.ready;
    if (!reuse) this.indoor = indoorNow(this.app.ctx);
    if (!this.indoor) { this.offerPlan(false); return false; }
    this.input.blur(); this.held.clear();
    this.inside = true;
    this.el.prepend(plan.el); this.el.classList.add('gc-indoors');
    if (reuse) plan.resume(this.live);
    else try { plan.open(this.indoor, this.live); } catch (e) { console.warn('[hud] floor plan', e); this.leavePlan(); plan.close(); this.indoor = null; this.offerPlan(false); return false; }
    return true;
  }
  private leavePlan() { this.inside = false; this.plan?.release(); this.plan?.el.remove(); this.el.classList.remove('gc-indoors'); this.dirty = true; }
  private offerPlan(on: boolean) {
    if (on && !this.swap) this.swap = swapSwitch(false, () => { this.app.sound(); this.enterPlan(); this.frame(0); });
    this.dock();
    if (!on && this.swap) { this.swap.remove(); this.swap = undefined; }
    this.el.classList.toggle('gc-swappable', on);
  }
  private dock() {
    if (!this.swap) return;
    dockSwitch(this.swap, this.side, this.stage.parentElement!);
    this.swap.style.setProperty('--dock', `${this.stage.offsetLeft}px`);
  }

  private resize() { this.w = VW(); this.hgt = VH(); this.dirty = true; this.dock(); }
  private inset() { return this.w > 700 ? this.side.offsetWidth + 12 : 0; }
  private get ox() { return (this.w + this.inset()) / 2; }
  private get oy() { return this.w > 700 ? this.hgt / 2 : this.hgt * 0.36; }
  private from(x: number, y: number): XZ { return [this.cx + (x - this.ox) / this.zoom, this.cz + (y - this.oy) / this.zoom]; }
  private get minZoom() { const b = this.app.atlas.bounds; return Math.min(1, Math.min((this.w - this.inset()) / (b.maxX - b.minX), this.hgt / (b.maxZ - b.minZ)) * 0.8); }
  private clampTarget() {
    const b = this.app.atlas.bounds;
    this.tx = clamp(this.tx, b.minX, b.maxX); this.tz = clamp(this.tz, b.minZ, b.maxZ);
    this.tzoom = clamp(this.tzoom, this.minZoom, MAX_ZOOM);
    this.dirty = true;
  }
  private flyTo(at: XZ, zoom = this.tzoom) { this.anchor = undefined; [this.tx, this.tz] = at; this.tzoom = zoom; this.clampTarget(); }
  private zoomBy(f: number, x?: number, y?: number) {
    this.tzoom = clamp(this.tzoom * f, this.minZoom, MAX_ZOOM);
    if (x !== undefined && y !== undefined) {
      const at = this.from(x, y);
      this.anchor = { x, y, at };
      this.tx = at[0] - (x - this.ox) / this.tzoom; this.tz = at[1] - (y - this.oy) / this.tzoom;
    }
    this.clampTarget();
  }
  private fitBox(b: { minX: number; minZ: number; maxX: number; maxZ: number }, max = 2) {
    this.flyTo([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2], Math.min(max, (this.w - this.inset()) / (b.maxX - b.minX + 1), this.hgt / (b.maxZ - b.minZ + 1)) * 0.85);
  }
  private fitAll() { this.fitBox(this.app.atlas.bounds); }

  private bindPointer() {
    const c = this.canvas, pts = new Map<number, [number, number]>();
    let moved = 0;
    c.addEventListener('pointerdown', (e) => {
      this.input.blur();
      if (e.button === 2) return;
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX / uiScale, e.clientY / uiScale]);
      moved = pts.size > 1 ? 99 : 0;
      this.anchor = undefined; this.crosshair.hidden = true;
      this.tx = this.cx; this.tz = this.cz; this.tzoom = this.zoom;
    });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) { this.hoverAt(e.clientX / uiScale, e.clientY / uiScale); return; }
      const dx = e.clientX / uiScale - p[0], dy = e.clientY / uiScale - p[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) {
        const o = [...pts].find(([id]) => id !== e.pointerId)![1], before = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1, after = Math.hypot(e.clientX / uiScale - o[0], e.clientY / uiScale - o[1]);
        this.zoom = this.tzoom = clamp(this.zoom * (after / before), this.minZoom, MAX_ZOOM);
      }
      if (moved > 4) {
        c.classList.add('drag'); this.tip.hidden = true;
        const k = this.zoom * pts.size;
        this.tx = this.cx - dx / k; this.tz = this.cz - dy / k; this.clampTarget();
        this.cx = this.tx; this.cz = this.tz;
      } else return;
      pts.set(e.pointerId, [e.clientX / uiScale, e.clientY / uiScale]);
    });
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      c.classList.remove('drag');
      if (e.type === 'pointerup' && moved <= 4) this.clickAt(e.clientX / uiScale, e.clientY / uiScale);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.hover = undefined; this.tip.hidden = true; this.dirty = true; });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); this.clearWaypoint(); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      this.zoomBy(Math.exp(-clamp(d, -240, 240) * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX / uiScale, e.clientY / uiScale);
    }, { passive: false });
  }
  private hitAt(x: number, y: number) {
    for (let i = this.hits.length - 1; i >= 0; i--) { const t = this.hits[i]; if (Math.abs(t.x - x) <= t.w / 2 && Math.abs(t.y - y) <= t.h / 2) return t; }
  }
  private hoverAt(x: number, y: number) {
    const t = this.hitAt(x, y);
    if (t?.spot?.id !== this.hover?.spot?.id || !t !== !this.hover) this.dirty = true;
    this.hover = t;
    this.canvas.classList.toggle('over', !!t);
    const name = t?.waypoint ? this.app.nav.name || 'Waypoint' : t?.spot?.name;
    show(this.tip, !!name && !t!.label);
    if (name && !this.tip.hidden) {
      set(this.tip, name);
      this.tip.style.transform = `translate(${clamp(t!.x, 90, this.w - 90).toFixed(0)}px, ${(t!.y - 16).toFixed(0)}px) translate(-50%, -100%)`;
    }
  }
  private clickAt(x: number, y: number) {
    this.app.sound();
    const t = this.hitAt(x, y);
    if (t?.waypoint) { this.clearWaypoint(); return; }
    if (t?.spot) { this.pick(t.spot, false); return; }
    const at = this.from(x, y), { geo, services } = this.app.ctx, b = this.app.atlas.bounds;
    if (at[0] < b.minX || at[0] > b.maxX || at[1] < b.minZ || at[1] > b.maxZ) { this.deselect(); return; }
    const bd = geo.buildingAt(at[0], at[1]), known = bd?.name ? this.app.places.byBuilding.get(bd.id) : undefined;
    if (known && this.zoom > 0.4) { this.pick(known, false); return; }
    const street = services.world?.streetName(at[0], at[1]), where = shortAddress(bd?.address) || street || '';
    const s: Spot = { id: 'point', cat: 'point', name: where || 'Dropped pin', detail: 'Waypoint', at, icon: 'pin', color: MAP.waypoint, weight: 0 };
    this.app.setWaypoint(at, where);
    this.pick(s, false);
  }
  private isWaypoint(s: Spot) { return !!this.app.nav.target && dist(this.app.nav.target, s.at) < 3; }
  private toggleWaypoint(s: Spot) {
    if (this.isWaypoint(s)) return this.clearWaypoint();
    this.app.setWaypoint(s.at, s.name);
    this.renderCard(); this.updateTools();
  }
  private clearWaypoint() {
    this.app.setWaypoint(null);
    if (this.selected?.cat === 'point') this.deselect(); else this.renderCard();
    this.updateTools();
  }
  private updateTools() { this.clearBtn.hidden = !this.app.nav.target; this.dirty = true; }

  private filter(c: Category | 'all') {
    this.cat = c; this.fill();
    if (c === 'home' && !this.app.travelBlock()) hintTrip(this.app.ctx);
    if (c === 'interior' && this.results.length) this.fitBox(boundsOf(this.results.map((s) => s.at)), 1.6);
  }
  private setMode(m: 'places' | 'transit', quiet = false) {
    if (quiet && this.mode === m) return;
    this.mode = m; this.line = undefined; this.results = []; this.crosshair.hidden = true;
    if (m === 'transit') this.input.value = '';
    if (this.selected && !quiet) this.deselect();
    this.dirty = true;
    if (!quiet) this.fill();
  }
  private fill() {
    const n = this.nav, q = this.input.value.trim(), P = this.app.places, me = this.app.me();
    this.modePlaces.classList.toggle('on', this.mode === 'places');
    this.modeTransit.classList.toggle('on', this.mode === 'transit');
    this.cats.hidden = this.mode !== 'places';
    this.el.classList.toggle('searching', !!q || this.mode === 'transit');
    n.clear();
    if (this.mode === 'transit') {
      if (!P.lines.length) n.note(text('div', 'gc-empty', 'No buses are running at this hour.'));
      else n.add(row('All routes', `${P.lines.length} ${P.liveTransit ? 'running now' : 'routes'}`, chip('route', '#c9d1dc')), () => this.pickLine(undefined));
      for (const l of P.lines) {
        const it = n.add(row(l.name, frequency(l), badge(l.shortName, l.color, l.textColor)), () => this.pickLine(this.line === l ? undefined : l));
        if (this.line === l) it.el.classList.add('picked');
      }
      if (!this.app.ctx.data.manifest.fixture) n.note(text('div', 'gc-credit', MTD_CREDIT));
      n.first();
      return;
    }
    const has = (c: Category | 'all') => this.exists(c) || this.live.some((s) => s.cat === c);
    for (const b of this.cats.children as HTMLCollectionOf<HTMLElement>) { b.classList.toggle('on', b.dataset.cat === this.cat); b.hidden = !has(b.dataset.cat as Category); }
    let res = P.search(q, this.cat, this.live, me, 50);
    if (!q && this.cat === 'all' && !res.length) res = P.search('', 'building', [], me, 1e5).filter((s) => s.building?.name).sort((a, b) => b.weight - a.weight).slice(0, 30);
    this.results = q || this.cat !== 'all' ? res : [];
    const add = (s: Spot) => n.add(row(s.name, s.aka ? `aka ${s.aka}` : s.detail, mark(s), this.app.fmtDist(dist(s.at, me))), () => { this.input.blur(); this.pick(s, true); });
    if (!q && this.cat === 'all' && P.interiors.length) {
      const all = P.search('', 'interior', [], me), few = all.slice(0, all.length > NEARBY + 1 ? NEARBY : all.length);
      n.note(text('div', 'gc-group gc-interiors', 'Interiors nearby'));
      few.forEach(add);
      if (few.length < all.length) n.add(row(`Show all ${all.length} interiors`), () => { this.filter('interior'); this.nav.select(0); }).el.classList.add('gc-allinteriors');
      res = res.filter((s) => !few.some((f) => f.id === s.id));
    }
    if (!res.length && !n.items.length) n.note(text('div', 'gc-empty', q ? `Nothing matches “${q}”.` : 'Search for a building, shop, street or address.'));
    else if (!q && res.length) n.note(text('div', 'gc-group', this.cat === 'all' || this.cat === 'landmark' ? 'Highlights' : this.cat === 'interior' ? `${res.length} interiors, nearest first` : 'Nearest'));
    res.forEach(add);
    if (q) n.first(); else n.el.scrollTop = 0;
    this.dirty = true;
  }
  private exists(c: Category | 'all') { if (c === 'interior') return this.app.places.interiors.length > 0; this.present ??= new Set(['all', ...this.app.places.spots.map((s) => s.cat)]); return this.present.has(c); }

  private pickLine(l?: Line) {
    this.line = l; if (!l) this.fitAll();
    this.deselect();
    const i = l ? this.app.places.lines.indexOf(l) + 1 : this.nav.index;
    this.fill(); this.nav.select(i);
    if (l) this.fitBox(boundsOf(l.patterns.flatMap((p) => p.points)), 1.5);
    this.dirty = true;
  }

  private pick(s: Spot, fly: boolean) {
    this.selected = s;
    this.crosshair.hidden = true;
    if (fly) this.flyTo(s.at, Math.max(this.tzoom, s.cat === 'street' ? 0.9 : 1.6));
    this.renderCard(); this.updateTools();
  }
  private deselect() { this.act.offer(null); this.selected = undefined; this.card.hidden = true; this.el.classList.remove('picked'); this.dirty = true; }
  private renderCard() {
    const s = this.selected, app = this.app, c = this.card;
    if (!s) return;
    const x = button('gc-iconbtn', () => this.deselect(), icon('close'));
    x.setAttribute('aria-label', 'Dismiss');
    const on = this.isWaypoint(s), d = on ? app.nav.left : dist(s.at, app.me());
    const body = h('div', 'gc-card-body');
    const add = (v?: string | false, cls = 'gc-muted') => { if (v) body.append(text('div', cls, v)); };
    const driving = app.ctx.services.player.mode === 'drive', mins = Math.round(d / (driving ? 9 : 4) / 60);
    add([s.detail, `${app.fmtDist(d)}${mins >= 1 ? ` · ${mins} min ${driving ? 'drive' : 'run'}` : ''}`].filter(Boolean).join(' · '));
    if (on && app.nav.direct && d > 40) add('No road route found; showing a straight line.');
    add(s.activity?.description && say(s.activity.description), '');
    add(s.activity?.bestTime ? `Best time ${timer(s.activity.bestTime)}` : '');
    const b = s.cat === 'business' ? undefined : s.building;
    const guessed = new Set(s.prov?.inferred ?? []);
    const enter = (b || s.cat === 'business' || s.interior) && app.places.enterable(s);
    if (s.interior) body.append(h('div', 'gc-enterable', icon(AUTHORED.icon), 'Can be entered · Detailed interior'));
    const facts = [b && b.levels > 0 && !guessed.has('levels') ? `${b.levels} ${b.levels === 1 ? 'floor' : 'floors'}` : '', b?.yearBuilt && !guessed.has('yearBuilt') ? `Built ${b.yearBuilt}` : '', enter && !s.interior ? 'Can be entered' : ''];
    add(facts.filter(Boolean).join(' · '));
    if (s.lot) {
      const facts = [['Capacity', lotSpaces(s.lot)], ['Use', s.lot.use]].filter((r) => r[1]);
      if (facts.length) body.append(h('div', 'gc-facts', ...facts.flatMap(([k, v]) => [text('span', 'gc-muted', k), text('span', '', v)])));
    }
    const aka = s.aka ? [s.aka] : s.otherNames ?? [];
    if (aka.length) add(`Also known as ${aka.slice(0, 2).join('; ')}`);
    const [main, ...rest] = addressList(s.addresses), others = s.found ? [main, ...rest].filter((a) => a !== s.found) : rest;
    const shown = others.length > 3 ? 2 : 3;
    if (others.length) add(`Also at ${others.slice(0, shown).join('; ')}${others.length > shown ? ` and ${others.length - shown} more` : ''}`);
    const about = app.places.about(s), tales = about?.lore ?? [];
    const tale = (l: Lore) => h('div', 'gc-lore', l.title ? text('b', '', l.title) : null, l.when ? text('div', 'gc-when', l.when) : null, text('div', '', l.text));
    add(about?.note, 'gc-lore');
    const lead = about?.note ? 0 : 1;
    for (const l of tales.slice(0, lead)) body.append(tale(l));
    const open = hours(s.hours || about?.hours);
    const shop = app.places.businessOf(s), now = shop && app.ctx.services.activities?.shopStatus?.(shop);
    add(now, '');
    if (open.length) body.append(text('div', 'gc-group', 'Hours'), h('div', 'gc-hours gc-muted', ...open.map((o) => text('div', '', o))));
    if (about?.offerings.length) body.append(text('div', 'gc-group', 'Offerings'), h('ul', 'gc-offers', ...about.offerings.map((o) => text('li', '', o))));
    if (tales.length > lead) {
      body.append(text('div', 'gc-group', 'Around here'), ...tales.slice(lead, lead + FOLDED).map(tale));
      const rest = tales.slice(lead + FOLDED);
      if (rest.length) {
        const more = button('gc-more', () => more.replaceWith(...rest.map(tale)), `Show ${rest.length} more`);
        body.append(more);
      }
    }
    if (!about?.note && !tales.length) add(blurb(s), 'gc-notes');
    if (s.stop) {
      const next = arrivals(app, s.stop.id);
      if (next.list.length) body.append(text('div', 'gc-group', next.title));
      const ul = h('div', 'gc-arrivals');
      for (const a of next.list.slice(0, 8)) ul.append(button('gc-arrival', () => { if (a.line && app.places.lines.includes(a.line)) { this.setMode('transit'); this.pickLine(a.line); } }, badge(a.short, a.color, a.fg), text('span', 'gc-grow', a.headsign), text('span', 'gc-muted', a.when)));
      body.append(ul);
    }
    const why = app.travelBlock();
    const go = button('gc-btn', () => app.travel(s), icon(s.home ? 'home' : 'bolt'), s.home ? 'Go home' : 'Fast travel');
    go.disabled = !!why; go.title = why || 'Travel here (T)';
    if (s.home && !why) hintTrip(app.ctx, s.home.id);
    const wp = button('gc-btn primary', () => this.toggleWaypoint(s), icon(on ? 'close' : 'pin'), on ? 'Remove waypoint' : 'Set waypoint');
    add(why && `Fast travel unavailable: ${why.toLowerCase()}`);
    const acts = h('div', 'gc-actions', wp, go);
    const A = app.ctx.services.activities;
    this.act.offer(null);
    if (s.activity && A && !engaged(A) && !why) {
      const a = s.activity;
      go.remove();
      const start = () => { app.closeAll(); A.start(a.id, { travel: true }); };
      this.act.offer(start, !!a.done);
      acts.append(button('gc-btn', start, icon('flag'), `${a.done ? 'Replay' : 'Start'}${a.reward > 0 ? ` · ${money(a.reward)}` : ''}`));
    }
    c.replaceChildren(h('div', 'gc-head', mark(s), text('h2', '', s.name), x), body, acts);
    c.style.setProperty('--c', s.color);
    c.hidden = false;
    this.el.classList.add('picked');
  }

  back() {
    if (this.inside) { if (!this.plan!.back()) this.app.close(this); return; }
    if (this.selected) this.deselect();
    else if (this.input.value) { this.input.value = ''; this.fill(); }
    else if (this.line) this.pickLine(undefined);
    else this.app.close(this);
  }
  key(c: string, rep: boolean, e?: KeyboardEvent): boolean | 'pass' {
    const s = this.selected;
    if (this.inside) {
      if (c !== 'Slash' && c !== 'KeyF' && c !== 'KeyB') return this.plan!.key(c, rep, e);
      this.leavePlan(); this.offerPlan(true);
    }
    if (document.activeElement === this.input) {
      if (c === 'ArrowDown') this.nav.move(1);
      else if (c === 'ArrowUp') this.nav.move(-1);
      else if (c === 'Enter' || c === 'NumpadEnter') { if (!rep) { if (this.nav.index < 0) this.nav.select(0); this.nav.activate(); } }
      else if (c === 'Escape' || c === 'Tab') { this.input.blur(); if (c === 'Escape' && !this.input.value) return true; }
      else return 'pass';
      return true;
    }
    if (this.swap && (c === SWAP_KEY || (c === 'PadY' && !s))) { if (!rep) this.enterPlan(); return true; }
    switch (c) {
      case this.steer.key(c, rep, !!e) ? c : '': return true;
      case 'PadLT': this.zoomBy(1 / 1.4); return true;
      case 'PadRT': this.zoomBy(1.4); return true;
      case 'PadLB': case 'PadRB': this.deselect(); this.crosshair.hidden = true; this.nav.move(c === 'PadLB' ? -1 : 1); return true;
      case 'PadX': this.clearWaypoint(); return true;
      case 'PadY': c = 'KeyT'; break;
    }
    if (c === 'Slash' || c === 'KeyF') { if (this.w <= 700) this.deselect(); this.input.focus(); this.input.select(); return true; }
    if (/^(Arrow|Key[WASD]$)/.test(c)) {
      this.held.add(c); this.crosshair.hidden = false; this.anchor = undefined;
      if (this.app.ctx.config.capture) { if (!rep) this.pan(0.1); } else if (!rep) this.pan(0.02);
      return true;
    }
    switch (c) {
      case 'Equal': case 'NumpadAdd': case 'PageUp': this.zoomBy(1.4); return true;
      case 'Minus': case 'NumpadSubtract': case 'PageDown': this.zoomBy(1 / 1.4); return true;
      case 'Tab': this.deselect(); this.crosshair.hidden = true; this.nav.move(e?.shiftKey ? -1 : 1); return true;
      case 'KeyC': case 'Home': this.crosshair.hidden = true; this.flyTo(this.app.me(), Math.max(this.tzoom, 1)); return true;
    }
    if (rep) return true;
    switch (c) {
      case 'Enter': case 'NumpadEnter':
        if (!this.crosshair.hidden) this.clickAt(this.ox, this.oy);
        else if (s) this.toggleWaypoint(s);
        else if (this.nav.index >= 0) this.nav.activate();
        else this.clickAt(this.ox, this.oy);
        return true;
      case 'KeyE': case 'Space': if (s) this.toggleWaypoint(s); else this.nav.activate(); return true;
      case 'KeyT': if (s && !this.app.travelBlock() && !this.act.run()) this.app.travel(s); return true;
      case 'Backspace': case 'Delete': case 'KeyX': this.clearWaypoint(); return true;
      case 'KeyB': if (this.app.places.allLines.length) this.setMode(this.mode === 'transit' ? 'places' : 'transit'); return true;
      case 'KeyG': this.crosshair.hidden = true; this.fitAll(); return true;
    }
    return false;
  }
  keyUp(c: string) { this.held.delete(c); this.plan?.keyUp(c); }
  private pan(dt: number) {
    const has = (...k: string[]) => (k.some((q) => this.held.has(q)) ? 1 : 0), sp = (600 * dt) / this.tzoom;
    const dx = has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA'), dz = has('ArrowDown', 'KeyS') - has('ArrowUp', 'KeyW');
    if (dx || dz) { this.tx += dx * sp; this.tz += dz * sp; this.clampTarget(); }
  }

  frame(dt: number) {
    if (this.inside) { this.plan!.frame(dt); return; }
    if (VW() !== this.w || VH() !== this.hgt) this.resize();
    if (syncMapCompany(this.nav.el, this.app.ctx.services.activities, say, this.app.goal.color || MAP.objective)) this.dirty = true;
    if (this.held.size) this.pan(dt);
    this.steer.frame(dt);
    const t = this.app.ctx.config.capture ? 1 : 1 - Math.exp(-dt * 16);
    if (Math.abs(this.cx - this.tx) * this.zoom > 0.2 || Math.abs(this.cz - this.tz) * this.zoom > 0.2 || Math.abs(this.zoom / this.tzoom - 1) > 0.001) {
      this.zoom *= (this.tzoom / this.zoom) ** t;
      if (this.anchor) {
        const b = this.app.atlas.bounds, { x, y, at } = this.anchor;
        this.cx = clamp(at[0] - (x - this.ox) / this.zoom, b.minX, b.maxX); this.cz = clamp(at[1] - (y - this.oy) / this.zoom, b.minZ, b.maxZ);
      } else { this.cx += (this.tx - this.cx) * t; this.cz += (this.tz - this.cz) * t; }
      this.dirty = true;
    } else { this.cx = this.tx; this.cz = this.tz; this.zoom = this.tzoom; this.anchor = undefined; }
    if (this.dirty) { this.draw(); this.steer.drawn(); }
  }

  private linePath(l: Line) {
    let p = this.paths.get(l);
    if (!p) {
      p = new Path2D();
      for (const pat of l.patterns) for (let i = 0; i < pat.points.length; i++) { const [x, z] = pat.points[i]; if (i) p.lineTo(x, z); else p.moveTo(x, z); }
      this.paths.set(l, p);
    }
    return p;
  }

  private draw() {
    const { g, w, app, zoom: k } = this, H = this.hgt, ctx = app.ctx, S = ctx.services, dpr = fit(this.canvas, w, H, uiScale);
    const ox = this.ox, oy = this.oy, to: ToScreen = (p) => [ox + (p[0] - this.cx) * k, oy + (p[1] - this.cz) * k];
    const mx = this.cx + (w / 2 - ox) / k;
    const mz = this.cz + (H / 2 - oy) / k;
    this.crosshair.style.left = `${ox}px`; this.crosshair.style.top = `${oy}px`;
    g.setTransform(1, 0, 0, 1, (w / 2) * dpr, (H / 2) * dpr);
    this.dirty = !app.atlas.draw(g, mx, mz, (w / 2) * dpr, (H / 2) * dpr, k * dpr, app.tileBudget === Infinity ? Infinity : app.tileBudget * 2);
    const world = () => g.setTransform(k * dpr, 0, 0, k * dpr, (ox - this.cx * k) * dpr, (oy - this.cz * k) * dpr);
    const screen = () => g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vis = (x: number, y: number, m = 20) => x > -m && y > -m && x < w + m && y < H + m;
    const P = app.places, busMode = this.mode === 'transit';
    const inside = S.interiors?.inside, floor = inside?.interior?.floors?.find((f) => f.level === inside.level);

    world();
    g.lineJoin = g.lineCap = 'round';
    if (floor && k > 1) drawFloor(g, floor, inside!.building?.polygon, inside!.room, 1.5 / k);
    const hb = this.selected?.building;
    const shape = this.selected?.lot && (!hb || this.selected.lot.shape.length > 1) ? this.selected.lot.shape : hb && this.selected!.cat !== 'business' && hb.polygon?.[0] ? [hb.polygon] : [];
    for (const o of shape) { const p = polyPath(o); g.fillStyle = 'rgba(255,106,43,.32)'; g.fill(p); g.strokeStyle = 'rgba(255,106,43,.25)'; g.lineWidth = 9 / k; g.stroke(p); g.strokeStyle = '#ff8a52'; g.lineWidth = 2.2 / k; g.stroke(p); }
    if (busMode) {
      const ls = this.line ? [this.line] : P.lines;
      world(); g.fillStyle = 'rgba(13,17,23,.45)'; g.fillRect(this.cx - w / k, this.cz - H / k, (2 * w) / k, (2 * H) / k);
      for (const l of ls) {
        const p = this.linePath(l), c = color(l.color), lw = (this.line ? 4.5 : 2.2) / k;
        g.globalAlpha = this.line ? 1 : 0.8;
        if (this.line || isDark(c)) { g.strokeStyle = isDark(c) ? 'rgba(225,230,240,.85)' : '#0b0e13'; g.lineWidth = lw + (this.line ? 3 : 1.5) / k; g.stroke(p); }
        g.strokeStyle = c; g.lineWidth = lw; g.stroke(p);
      }
      g.globalAlpha = 1;
    }
    screen();
    surround(g, app.atlas.bounds, to([0, 0]), k, w, H, MAP.void);
    searchZone(g, ctx, to, k);
    drawRoute(g, app.nav, MAP.waypoint, to, 4.5);
    drawRoute(g, app.goal, app.goal.color || MAP.objective, to, 4.5);

    const boxes: [number, number, number, number][] = [];
    const free = (x0: number, y0: number, x1: number, y1: number) => {
      for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
      boxes.push([x0, y0, x1, y1]);
      return true;
    };
    const width = (s: string, wt: number, sz: number) => {
      const key = `${wt}|${sz}|${s}`;
      let v = this.widths.get(key);
      if (v === undefined) { g.font = `${wt} ${sz}px ${FONT}`; v = g.measureText(s).width; if (this.widths.size > 6000) this.widths.clear(); this.widths.set(key, v); }
      return v;
    };
    this.hits = [];
    const later: (() => void)[] = [];
    const marker = (s: Spot, r: number) => {
      const [x, y] = to(s.at);
      if (!vis(x, y)) return false;
      boxes.push([x - r - 2, y - r - 2, x + r + 2, y + r + 2]);
      this.hits.push({ x, y, w: r * 2 + 6, h: r * 2 + 6, spot: s });
      later.push(() => { const hot = this.hover?.spot?.id === s.id || this.selected?.id === s.id; if (hot) halo(g, x, y, r * 2.6, s.color, 0.6); if (s.interior) tile(g, x, y, hot ? r + 2.5 : r, s.color, s.icon); else disc(g, x, y, hot ? r + 2.5 : r, s.color, s.icon, s.glyph); });
      return true;
    };
    const me = to(app.me());
    boxes.push([me[0] - 10, me[1] - 10, me[0] + 10, me[1] + 10]);
    const tag = (s: string, x: number, y: number, c = MAP.text, force = false) => {
      const tw = width(s, 600, 12) / 2 + 4;
      if (free(x - tw, y - 9, x + tw, y + 9)) later.unshift(() => label(g, s, x, y, 600, 12, c));
      else if (force) { boxes.push([x - tw, y - 9, x + tw, y + 9]); later.push(() => label(g, s, x, y, 600, 12, c)); }
    };
    for (const r of [app.nav, app.goal]) if (r.target) {
      const [x, y] = to(r.target);
      boxes.push([x - 10, y - 10, x + 10, y + 10]);
      const name = r === app.goal ? S.activities?.objective?.title || 'Objective' : r.name;
      if (r === app.goal) { const t = goalTag(g, S.activities, name, x, y, [this.inset(), this.inset() || this.side.offsetParent === null || getComputedStyle(this.side).visibility === 'hidden' ? 0 : this.side.offsetTop + this.side.offsetHeight + 12, w, H], app.goal.color || MAP.objective, (s) => width(s, 600, 12)); boxes.push(t.room); later.push(t.draw); continue; }
      if (name && !(r === app.nav && this.selected && this.isWaypoint(this.selected))) tag(name, x, y + (r === app.goal ? 22 : 14), r === app.goal ? app.goal.color || MAP.objective : '#dcb0ff', true);
    }

    const marks = [...this.live].sort((a, b) => b.weight - a.weight);
    const shownMarks: Spot[] = [];
    const doors: { s: Spot; x: number; y: number }[] = [], only = this.cat === 'interior';
    const tr = k < 0.3 ? 6.5 : k < 0.6 ? 8.5 : 11;
    if (!busMode && (only || this.cat === 'all' || this.cat === 'landmark' || this.cat === 'building' || this.cat === 'business')) {
      const found = new Set(this.results.map((s) => s.id)), searching = !!this.input.value.trim();
      for (const s of P.interiors) {
        if (s.id === this.selected?.id || (searching ? !found.has(s.id) : (this.cat === 'business' || this.cat === 'landmark') && s.cat !== this.cat)) continue;
        const [x, y] = to(s.at);
        if (!vis(x, y)) continue;
        const m = k < 0.6 ? tr * 0.6 : tr * 0.75;
        if (doors.some((o) => Math.abs(o.x - x) < m * 2 && Math.abs(o.y - y) < m * 2)) continue;
        doors.push({ s, x, y });
        marker(s, tr); shownMarks.push(s);
      }
    }
    for (const s of marks) {
      const [x, y] = to(s.at);
      if (!vis(x, y) || (app.goal.target && dist(s.at, app.goal.target) < 6) || (only && !busMode && s.cat !== 'home')) continue;
      if ((busMode || (s.done && k < 0.8) || (k < 0.35 && s.cat !== 'home')) && this.cat !== s.cat) continue;
      const r = k < 0.5 && s.cat !== 'home' ? 8.5 : 11;
      if (!free(x - r, y - r, x + r, y + r) && s.cat !== 'home') continue;
      marker(s, r); shownMarks.push(s);
    }
    const sel = this.selected;
    if (sel && sel.cat !== 'point') { const [x, y] = to(sel.at); if (!shownMarks.some((m) => m.id === sel.id)) marker(sel, 11); tag(sel.name, x, y + 24, '#fff', true); }
    for (const s of shownMarks) if (!s.interior && s.id !== sel?.id && ((s.cat === 'home' && k > 0.35) || this.cat === s.cat || (k > 0.6 && (shownMarks.length < 7 || k > 2)))) { const [x, y] = to(s.at); tag(s.name, x, y + 22); }
    if (k >= 0.6 || only) for (const { s, x, y } of doors) {
      const ls = wrap(plainName(s.name)), tw = Math.max(...ls.map((q) => width(q, 600, 12))) / 2 + 3, th = ls.length * 7 + 1, off = tr + 4 + th;
      const at = [[x, y + off], [x, y - off], [x + tr + 5 + tw, y], [x - tr - 5 - tw, y]].find(([cx, cy]) => cx - tw > this.inset() && cx + tw < w - 4 && cy - th > 0 && cy + th < H && free(cx - tw, cy - th, cx + tw, cy + th));
      if (!at) continue;
      this.hits.unshift({ x: at[0], y: at[1], w: tw * 2, h: th * 2, spot: s, label: true });
      later.unshift(() => ls.forEach((q, i) => label(g, q, at[0], at[1] + (i - (ls.length - 1) / 2) * 14, 600, 12, this.hover?.spot?.id === s.id ? '#fff' : '#ffc2dc')));
    }
    if (this.cat !== 'landmark' && this.cat !== 'building') for (const s of this.results.slice(0, 30)) { const [x, y] = to(s.at); if (s.id !== sel?.id && vis(x, y) && !s.interior && !shownMarks.includes(s) && free(x - 7, y - 7, x + 7, y + 7)) marker(s, 8); }

    if (busMode ? this.line || k > 0.7 : k > 1.4) {
      g.lineWidth = 1.5;
      const lc = this.line ? color(this.line.color) : '#7fa6cc';
      for (const s of P.stops.values()) {
        const id = s.stop!.id;
        if (this.line ? !this.line.stops.has(id) : !P.served.has(id)) continue;
        const [x, y] = to(s.at);
        if (!vis(x, y)) continue;
        const r = this.line ? 5 : busMode ? 3 : 3.5;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
        g.fillStyle = busMode ? '#f2f4f7' : '#1a1f27'; g.fill();
        g.lineWidth = this.line ? 2.2 : 1.5; g.strokeStyle = lc; g.stroke();
        if (this.line || !busMode || k > 1) this.hits.unshift({ x, y, w: 16, h: 20, spot: s });
        if (this.line && k > 1.2) tag(stopBase(s.name), x, y + 15, MAP.dim);
      }
    }

    const texts: (() => void)[] = [];
    const used = new Map<string, [number, number][]>();
    const street = (minRank: number, maxRank: number) => {
      const sz = k > 2 ? 12 : 11, gap = k < 0.5 ? 520 : 340;
      for (const a of P.streets) {
        if (a.rank < minRank || a.rank > maxRank) continue;
        const need = a.rank >= 5 ? 0.3 : a.rank >= 4 ? 0.55 : a.rank >= 3 ? 0.9 : a.rank >= 1 ? 2.4 : 1.8;
        if (k < need || a.run * k < 50) continue;
        const [x, y] = to(a.at);
        if (!vis(x, y, 0)) continue;
        const prev = used.get(a.name);
        if (prev?.some((p) => Math.hypot(p[0] - x, p[1] - y) < gap)) continue;
        const name = shortStreet(a.name), tw = width(name, 500, sz);
        if (tw > a.run * k * 1.25) continue;
        const ex = (Math.abs(Math.cos(a.angle)) * tw + Math.abs(Math.sin(a.angle)) * sz) / 2 + 3, ey = (Math.abs(Math.sin(a.angle)) * tw + Math.abs(Math.cos(a.angle)) * sz) / 2 + 2;
        if (!free(x - ex, y - ey, x + ex, y + ey)) continue;
        used.set(a.name, [...(prev ?? []), [x, y]]);
        texts.push(() => { g.save(); g.translate(x, y); g.rotate(a.angle); label(g, name, 0, 0.5, 500, sz, '#d0d6df'); g.restore(); });
      }
    };
    const labels = (filter: (l: (typeof P.labels)[number]) => boolean, limit: number) => {
      const dup = new Set<string>();
      for (const l of P.labels) {
        if (limit <= 0) break;
        if (!filter(l)) continue;
        let [x, y] = to(l.at);
        const title = l.short ?? l.name;
        if (!vis(x, y, -10) || x < left || dup.has(title)) continue;
        if (l.region) {
          const t = l.name.toUpperCase(), tw = width(t, 700, 13) / 2 + 30;
          if (free(x - tw, y - 24, x + tw, y + 24)) { texts.push(() => region(g, t, x, y)); limit--; }
          continue;
        }
        const major = l.cat === 'landmark', biz = l.cat === 'business', sz = major ? 12.5 : 11.5, wt = major ? 600 : 500;
        const ls = wrap(title), tw = Math.max(...ls.map((q) => width(q, wt, sz))), th = ls.length * (sz + 2), dotR = biz ? 12 : 0;
        const pad = k < 0.35 ? 10 : k < 0.5 ? 14 : biz ? 4 : 7;
        const fits = (cx: number, cy: number) => free(cx - tw / 2 - pad - dotR, cy - th / 2 - pad, cx + tw / 2 + pad + dotR / 2, cy + th / 2 + pad);
        if (!fits(x, y)) {
          const o = major && k < 0.5 ? Math.max(44, l.slack * k) : Math.min(90, l.slack * k);
          const alt = o > 20 ? [[0, -o / 2], [0, o / 2], [0, -o], [0, o], [-o - tw / 4, 0], [o + tw / 4, 0]].find(([dx, dy]) => fits(x + dx, y + dy)) : undefined;
          if (!alt) continue;
          x += alt[0]; y += alt[1];
        }
        dup.add(title); limit--;
        this.hits.unshift({ x, y, w: tw + 8, h: th + 6, spot: l, label: true });
        const c = this.hover?.spot?.id === l.id ? '#fff' : biz ? '#b9c6d2' : l.cat === 'area' || l.icon === 'tree' ? (l.icon === 'tree' || l.color === '#8fb58c' ? '#9cc49a' : l.color) : major ? '#eef1f5' : '#c9d0da';
        texts.push(() => {
          if (biz) { g.beginPath(); g.arc(x - tw / 2 - 7, y, 3, 0, Math.PI * 2); g.fillStyle = l.color; g.fill(); }
          ls.forEach((q, i) => label(g, q, x, y + (i - (ls.length - 1) / 2) * (sz + 2), wt, sz, c));
        });
      }
    };
    const skip = (l: Label) => l.id === sel?.id || ((!!l.interior || only) && !busMode) || (!!sel && l.short === plainName(sel.name)), left = this.inset();
    const shownArea = Math.max(2, ((w - this.inset()) * H) / 1e5), sparse = P.labels.length < 40;
    labels((l) => l.region && k < 1, 6);
    labels((l) => l.cat === 'landmark' && !skip(l), Math.ceil(shownArea * (k < 0.35 ? 1.4 : k < 0.5 ? 1.8 : 3)));
    street(4, 9);
    if (!busMode) {
      const minW = sparse ? 0 : k < 0.35 ? 99 : k < 0.6 ? 7.6 : k < 1 ? 7.1 : k < 1.5 ? 6 : k < 2.2 ? 5 : k < 3.2 ? 3.5 : 0;
      labels((l) => (l.cat === 'building' || l.cat === 'area') && !l.region && l.weight >= minW && !skip(l), Math.ceil(shownArea * (k < 0.4 ? 0.6 : k < 0.7 ? 1.4 : 2.2)));
      street(0, 3);
      if (k > 1.5) labels((l) => l.cat === 'business' && !skip(l) && (!l.quiet || k > 3.5), Math.ceil(shownArea * (k > 3 ? 4 : 2)));
    }
    for (const f of texts) f();
    for (const f of later) f();
    if (sel && !hb && !sel.lot) { const [x, y] = to(sel.at); g.beginPath(); g.arc(x, y, 16, 0, Math.PI * 2); g.strokeStyle = MAP.accent; g.lineWidth = 2; g.stroke(); }
    traffic(g, ctx, to, ctx.time, (id) => busMode && (!this.line || this.line.routeIds.has(id)), 5);
    if (app.nav.target) {
      const [x, y] = to(app.nav.target);
      pin(g, x, y, 9, MAP.waypoint);
      const owner = sel && this.isWaypoint(sel) ? sel : shownMarks.find((m) => this.isWaypoint(m));
      this.hits.push(owner && owner.cat !== 'point' ? { x, y: y - 8, w: 26, h: 36, spot: owner } : { x, y: y - 8, w: 26, h: 36, waypoint: true });
    }
    if (app.goal.target) dest(g, ...to(app.goal.target), 8.5, app.goal.color || MAP.objective);
    halo(g, me[0], me[1], 34, '#6fb4ff', 0.45); cone(g, me[0], me[1], -(S.player.cameraYaw || 0), 64);
    arrow(g, me[0], me[1], -(S.player.yaw || 0), 1.35);

    const met = app.settings.metric, unit = met ? 1 : 0.3048, raw = (110 / k) / unit, mag = 10 ** Math.floor(Math.log10(raw)), n = [5, 2, 1].map((q) => q * mag).find((q) => q <= raw) ?? mag;
    const m = n * unit;
    this.scaleBar.style.width = `${Math.round(m * k)}px`;
    set(this.scaleBar, !met && n < 1000 ? `${n} ft` : distance(m, met));
  }
}

const VW = () => innerWidth / uiScale, VH = () => innerHeight / uiScale;

const NEARBY = 3;
const mark = (s: Spot) => { const c = chip(s.icon, s.color); if (s.interior) c.classList.add('gc-door'); return c; };

const FOLDED = 2;

function wrap(s: string) {
  if (s.length <= 22) return [s];
  const words = s.split(' ');
  if (words.length < 2) return [s];
  let best = 1, diff = Infinity, acc = 0;
  for (let i = 0; i < words.length - 1; i++) { acc += words[i].length + 1; const d = Math.abs(acc * 2 - s.length); if (d < diff) { diff = d; best = i + 1; } }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}
