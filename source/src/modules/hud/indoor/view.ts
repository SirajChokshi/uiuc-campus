import { closeCap, nameClose } from '../keys-world/screens.ts';
import type { Bounds, XZ } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import type { App } from '../app.ts';
import { MAP } from '../atlas.ts';
import { button, chip, color, h, hint, icon, kbd, kindStyle, Nav, padCap, row, say, set, show, text } from '../dom.ts';
import { arrow, dest, disc, fit, FONT, label, uiScale, type ToScreen } from '../draw.ts';
import { cone, halo, pin } from '../look/marks.ts';
import type { Spot } from '../places.ts';
import { arrived, beyondAt, destOf, legBeyond, namedBeyond } from '../nwater/beyond.ts';
import { drawBeyond, linkBeyond, nameBeyond, nameDests } from '../nwater/beyond-paint.ts';
import { clearOf, closeLook, controlsOf, edgeExits, type Box } from '../nwater/frame.ts';
import { aboveBar, BAR, GUIDE_KEY, GuideBar, pressAgain } from '../nwater/guide.ts';
import { climbSaid } from '../nwater/tidy.ts';
import { drawPlanPursuers, planPursuers } from '../move-action/indoors.ts';
import { clamp, dist, pathLength } from '../util.ts';
import { addCompany } from '../casey-objective/line.ts';
import { planTag } from '../casey-objective/tag.ts';
import { companyOf } from '../casey-objective/words.ts';
import { counters, floorsSaid, goalsFor, legTo, listedOn, nearestLevel, type Goal, type Leg } from './goals.ts';
import { backdrop, compass, drawPlan, edgeMark, ghost, pip, plate, ring, SIGN, Surroundings, TINT, walkLine, waySign } from './paint.ts';
import { fold, generic } from './names.ts';
import { around, climbToward, exitToward, isCore, isWay, roomAt, shortFloors, union, walkable, WAY_NAME, type FloorPlan, type Indoor, type PlanRoom, type PlanWay, type WayKind } from './plan.ts';

export const SWAP_KEY = 'KeyQ';
const GUIDE = '#8fd0ff';
const VW = () => innerWidth / uiScale, VH = () => innerHeight / uiScale;
const RANK: Record<WayKind, number> = { exit: 0, elevator: 1, stairs: 2, ramp: 2, home: 3, door: 4 };

interface Target {
  of: object;
  name: string; at: XZ;
  way?: PlanWay; goal?: Goal; room?: PlanRoom;
  floor?: number;
}
interface Hit extends Target { x: number; y: number; r: number }

const ofGoal = (q: Goal): Target => ({ of: q, name: q.name, at: q.at, goal: q });
const ofWay = (w: PlanWay, at = w.at): Target => ({ of: w, name: w.name, at, way: w });
const ofRoom = (r: PlanRoom): Target => ({ of: r, name: r.name, at: r.at, room: r });

export const narrow = () => matchMedia('(max-width: 700px)').matches;
export function dockSwitch(el: HTMLElement, side: HTMLElement, stage: HTMLElement) {
  if (narrow()) { if (el.parentElement !== side) side.children[0]?.after(el); } else if (el.parentElement !== stage) stage.prepend(el);
}

export function swapSwitch(indoor: boolean, swap: () => void) {
  const opt = (mine: boolean, ic: string, name: string, other: string) => {
    const b = button(`gc-swap-opt${indoor === mine ? ' on' : ''}`, () => { if (indoor !== mine) swap(); }, icon(ic), name);
    b.setAttribute('aria-pressed', String(indoor === mine));
    if (indoor !== mine) { b.setAttribute('aria-label', other); b.title = `${other} (Q)`; }
    return b;
  };
  const el = h('div', 'gc-swap gc-surface',
    opt(true, 'plan', 'Floor plan', 'Show floor plan'), opt(false, 'map', 'Campus map', 'Show campus map'),
    h('span', 'gc-swap-cap', h('span', 'gc-kb-only', kbd('Q')), h('span', 'gc-pad-only', padCap('Y'))));
  el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Switch map');
  return el;
}

export class IndoorView {
  readonly el: HTMLElement;
  private app: App;
  private out: (at?: XZ) => void;
  private canvas = h('canvas', 'gc-mapcanvas');
  private g = this.canvas.getContext('2d')!;
  private tip = h('div', 'gc-tip');
  private title = h('h2');
  private floor = h('div', 'gc-plan-floor');
  private sub = h('div', 'gc-muted gc-plan-sub');
  private nav: Nav;
  private floors = h('div', 'gc-floors gc-surface');
  private floorList = h('div', 'gc-floorlist');
  private upBtn: HTMLButtonElement;
  private downBtn: HTMLButtonElement;
  private legend = h('div', 'gc-legend');
  private floorKeys = hint(['[', ']'], 'Floor', ['X']);
  private scaleBar = h('div', 'gc-scalebar');
  private side: HTMLElement;
  private swap: HTMLElement;
  private stage: HTMLElement;
  private swapRight = 0;
  private guide: GuideBar;
  private controls: Box[] | null = null;

  private I: Indoor | null = null;
  private p: FloorPlan | null = null;
  private hood: Surroundings | null = null;
  private goals: Goal[] = [];
  private legs = new Map<Goal, Leg>();
  private pick: { t: Target; leg: Leg } | null = null;
  private hits: Hit[] = [];
  private hover?: Target;
  private rows: Target[] = [];

  private cx = 0; private cz = 0; private k = 10;
  private tx = 0; private tz = 0; private tk = 10;
  private base = 10;
  private w = 1; private H = 1;
  private A = { L: 0, R: 1, T: 0, B: 1 };
  private dirty = true;
  private held = new Set<string>();
  private widths = new Map<string, number>();

  constructor(app: App, out: (at?: XZ) => void, close: () => void) {
    this.app = app; this.out = out;
    this.nav = new Nav('gc-list', app.sound); this.nav.wrap = false;
    const tool = (ic: string, name: string, run: () => void) => { const b = button('gc-iconbtn gc-tool', run, icon(ic)); b.title = name; b.setAttribute('aria-label', name); return b; };
    this.side = h('div', 'gc-side gc-surface gc-plan-side', h('div', 'gc-head', h('div', 'gc-plan-title', this.title, h('div', 'gc-plan-where', this.floor, this.sub))), this.nav.el, this.legend);
    this.upBtn = tool('floorup', 'Floor up (])', () => { app.sound(); this.step(1); });
    this.downBtn = tool('floordown', 'Floor down ([)', () => { app.sound(); this.step(-1); });
    this.floors.append(this.upBtn, this.floorList, this.downBtn);
    this.floors.setAttribute('role', 'group'); this.floors.setAttribute('aria-label', 'Floors');
    const keys = h('div', 'gc-mapkeys gc-surface', hint('Drag', 'Pan', ['LS']), hint(['+', '−'], 'Zoom', ['LT', 'RT']), this.floorKeys, hint('Tab', 'List', ['LB', 'RB']), hint('/', 'Search', null), hint(closeCap(), 'Close', ['B']));
    const zooms = h('div', 'gc-zooms gc-surface', tool('plus', 'Zoom in', () => this.zoomBy(1.5)), tool('minus', 'Zoom out', () => this.zoomBy(1 / 1.5)), tool('locate', 'Find me', () => this.findMe()), tool('expand', 'Show whole floor', () => this.fitTo(this.p!.bounds)));
    const stage = h('div', 'gc-stage', (this.swap = swapSwitch(true, () => { app.sound(); out(); })), h('div', 'gc-tools', tool('close', 'Close map', close)), this.floors, zooms, this.scaleBar, keys);
    this.stage = stage;
    this.guide = new GuideBar(app.ctx, close); stage.append(this.guide.el);
    this.tip.hidden = true;
    this.el = h('div', 'gc-floorplan', this.canvas, this.tip, h('div', 'gc-maplayout', this.side, stage));
    this.bind();
  }

  invalidate() { this.widths.clear(); this.controls = null; this.dirty = true; }

  open(I: Indoor, live: Spot[]) {
    const app = this.app, ctx = app.ctx, mine = I.plan(I.level)!;
    this.I = I; this.pick = null; this.p = null; this.guide.reset(); this.navAt = app.nav.target;
    this.hood = new Surroundings(ctx, I, union([mine.bounds, ...I.storeys.flatMap((s) => (s.rooms.length ? [boundsOf(s.rooms.flatMap((r) => r[0]))] : []))]));
    this.goals = []; this.goalKey = this.goalNow();
    try {
      const main = goalsFor(ctx, I, {
        goal: app.goal.target, goalColor: app.goal.color || MAP.objective, path: app.goal.prescribed ? app.goal.line() : undefined,
        nav: app.nav.target, navColor: MAP.waypoint, navName: app.nav.name, live, markers: app.markers,
      });
      for (const q of main) q.color = color(q.color, MAP.objective);
      this.goals = main;
      this.legs.clear();
      main.slice(0, 6).forEach((q) => { if (!q.minor) this.legs.set(q, legTo(I, mine, q)); });
      const shops = counters(ctx, I, (k, trade) => { let s = kindStyle(k); if (s.icon === 'dot') s = kindStyle(trade === 'goods' ? 'shop' : trade); return { icon: s.icon, color: s.color }; });
      for (const s of shops) s.under ||= main.some((q) => !q.minor && q.level === s.level && dist(q.at, s.at) < 3);
      this.goals = [...main, ...shops];
    } catch (e) { console.warn('[hud] floor plan goals', e); }
    this.title.textContent = I.title;
    I.here = (mine.rooms.find((r) => r.id === I.here) ?? roomAt(mine, I.me[0], I.me[1]))?.id;
    this.floors.hidden = this.floorKeys.hidden = I.storeys.length < 2;
    this.el.dataset.kind = I.kind; this.el.dataset.ms = I.ms.toFixed(1);
    this.el.dataset.goals = this.goals.filter((q) => !q.minor).map((q) => `${q.role}:${q.level ?? 'out'}`).join(',');
    nameClose(this.el);
    this.w = VW(); this.H = VH();
    this.show(I.level);
    this.snap();
  }
  get ready() { return !!this.I; }
  resume(live: Spot[]) {
    const was = this.goals.find((q) => q.role === 'waypoint'), nav = this.app.nav;
    if (this.goalKey !== this.goalNow()) { this.open(this.I!, live); return; }
    if (!!was === !!nav.target && (!was || (was.name === (nav.name || 'Waypoint') && this.navAt && dist(this.navAt, nav.target!) < 1))) { this.dirty = true; return; }
    this.open(this.I!, live);
  }
  private navAt: XZ | null = null;
  private goalKey = '';
  private goalNow() { const o = this.app.ctx.services.activities?.objective; return o ? `${o.title}|${(o.text ?? '').replace(/\d+/g, '0')}|${o.company ?? ''}|${!!o.companyLead}|${o.companyLead ? o.target : ''}` : ''; }
  close() { this.I = this.p = this.hood = null; this.goals = []; this.legs.clear(); this.hits = []; this.pick = null; this.guide.reset(); this.held.clear(); this.nav.clear(); this.rows = []; this.floorList.replaceChildren(); this.canvas.width = this.canvas.height = 1; }

  private get mine() { return this.p!.level === this.I!.level; }
  private name(l: number) { return this.I!.storeys.find((s) => s.level === l)?.name ?? (l < 0 ? 'Basement' : `Floor ${l + 1}`); }
  private rank(l: number) { const S = this.I!.storeys, i = S.findIndex((s) => s.level === l); return i >= 0 ? i : S.filter((s) => s.level < l).length - 0.5; }
  private fmt(m: number) { return m < 160 ? (this.app.settings.metric ? `${Math.max(1, Math.round(m))} m` : `${Math.max(5, Math.round((m * 3.28084) / 5) * 5)} ft`) : this.app.fmtDist(m); }
  private far(q: Goal) {
    const r = q.role === 'goal' ? this.app.goal.left : q.role === 'waypoint' ? this.app.nav.left : 0;
    return Math.max(dist(this.I!.me, q.at), r);
  }
  private exitFloor(from: number) { return this.I!.storeys.filter((s) => s.exit).sort((a, b) => Math.abs(this.rank(a.level) - this.rank(from)) - Math.abs(this.rank(b.level) - this.rank(from)))[0]; }

  private show(level: number) {
    const I = this.I!, p = I.plan(level);
    if (!p) return false;
    const old = this.p;
    this.p = p; this.hits = []; this.hover = undefined; this.tip.hidden = true; this.held.clear();
    if (this.pick && this.pick.t.goal?.level !== level) this.pick = null;
    this.el.dataset.level = String(level);
    this.el.dataset.ways = p.ways.map((w) => w.kind + (w.up ? '+' : '') + (w.down ? '-' : '')).join(',');
    const here = this.mine ? p.rooms.find((r) => r.id === I.here) : undefined;
    this.floor.textContent = p.name;
    this.sub.textContent = this.mine ? [here?.name && here.name !== I.title ? here.name : '', I.underground && !/under|base|lower/i.test(p.name) ? 'Underground' : ''].filter(Boolean).join(' · ') || 'You are here' : `You are on ${this.name(I.level)}`;
    this.el.classList.toggle('away', !this.mine);
    this.fill(); this.fillFloors();
    this.A = this.rect(); this.controls = null;
    this.base = this.fitZoom(p.bounds);
    const b = p.bounds;
    if (!old) this.frameFirst();
    else if (this.tx < b.minX || this.tx > b.maxX || this.tz < b.minZ || this.tz > b.maxZ || Math.abs(this.tk / this.fitZoom(old.bounds) - 1) < 0.05) {
      if (this.mine) this.frameFirst(); else this.fitTo(b);
    }
    this.clamp();
    return true;
  }
  private frameFirst() {
    const I = this.I!, p = this.p!, b = p.focus ?? p.bounds;
    this.fitTo(b);
    if (p.focus) return;
    const piece = p.rooms.filter((r) => r.id === I.here).slice(0, 1), seen = new Set(piece);
    for (let i = 0; i < piece.length; i++) for (const r of p.rooms) {
      const m = piece[i].box, n = r.box;
      if (n.minX < m.maxX + 8 && n.maxX > m.minX - 8 && n.minZ < m.maxZ + 8 && n.maxZ > m.minZ - 8 && !seen.has(r)) { seen.add(r); piece.push(r); }
    }
    if (piece.length && piece.length < p.rooms.length) {
      const c = union(piece.map((r) => r.box)), area = (q: Bounds) => (q.maxX - q.minX) * (q.maxZ - q.minZ);
      if (area(c) < area(b) * 0.3) { this.fitTo(union([c, around([(c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2], 14)])); return; }
    }
    const near = closeLook(b, I.me, this.A, this.tk);
    if (near) this.flyTo([near.x, near.z], near.k);
  }
  private step(d: number, cycle = false) {
    const S = this.I!.storeys, i = S.findIndex((s) => s.level === this.p!.level);
    for (let n = 1; n < S.length; n++) {
      let j = i + d * n;
      if (cycle) j %= S.length;
      if (j < 0 || j >= S.length) return false;
      if (this.show(S[j].level)) return true;
    }
    return false;
  }

  private detail(w: PlanWay) {
    if (w.kind === 'exit') return 'To the street';
    if (w.beyond && !w.up && !w.down) return 'Further into the building';
    if (w.kind === 'home') return 'Your place';
    if (!w.up && !w.down) return 'Passage';
    return climbSaid(w, this.I!.storeys, this.p!.level);
  }
  private via(w: PlanWay, to: number | null) {
    if (w.kind === 'exit') return 'Leave here';
    const how = w.kind === 'elevator' ? 'Take elevator' : w.kind === 'stairs' ? 'Take stairs' : w.kind === 'ramp' ? 'Take ramp' : 'Go';
    if (w.kind === 'door') return w.name;
    const dir = this.rank(to ?? this.exitFloor(this.I!.level)?.level ?? 0) > this.rank(this.I!.level) ? 'up' : 'down';
    return to === null ? `${how} ${dir} to leave` : `${how} ${dir} to ${bare(this.name(to))}`;
  }
  private add(t: Target, el: HTMLElement) { this.rows.push(t); this.nav.add(el, () => this.choose(t, true)); }
  private group(s: string) { this.nav.note(text('div', 'gc-group', s)); }

  private fill() {
    const I = this.I!, p = this.p!, n = this.nav, mine = this.mine;
    n.clear(); this.rows = [];
    const main = this.goals.filter((q) => !q.minor).slice(0, 6);
    if (main.length) this.group('Destinations');
    for (const q of main) {
      const leg = this.legs.get(q), what = say(q.text);
      let detail = what, trail = '';
      if (q.level === null) { detail = 'Outside'; trail = this.app.fmtDist(this.far(q)); }
      else if (q.level !== I.level) detail = this.name(q.level) + (leg?.way ? ` · ${leg.way.kind === 'elevator' ? 'take the elevator' : leg.way.kind === 'stairs' ? 'take the stairs' : leg.way.name}` : '');
      else trail = this.fmt(leg?.path.length ? pathLength(leg.path) : dist(I.me, q.at));
      const el = row(q.name, detail, chip(q.icon, q.color), trail);
      el.style.setProperty('--c', q.color); el.classList.add('gc-plan-goal'); addCompany(el, q, this.app.ctx.services.activities?.active);
      this.add(ofGoal(q), el);
    }
    const far = (a: XZ) => (mine ? dist(a, I.me) : 0), trail = (a: XZ) => (mine ? this.fmt(dist(a, I.me)) : undefined);
    const ways = (title: string, kinds: WayKind[], max: number) => {
      const cost = (w: PlanWay) => far(w.land) + (mine && !walkable(p, I.me, w.land) ? 1e4 : 0);
      const alike = new Map<string, PlanWay[]>();
      for (const w of p.ways.filter((q) => kinds.includes(q.kind)).sort((a, b) => cost(a) - cost(b))) alike.set(`${w.kind}|${w.name}`, [...(alike.get(`${w.kind}|${w.name}`) ?? []), w]);
      const list = [...alike.values()].slice(0, max);
      if (list.length) this.group(title);
      for (const [w, ...more] of list) {
        const n = more.length + 1, said = n > 1 ? `${n} on this floor${mine ? ' · nearest' : ''}` : w.kind === 'exit' && (w.name === 'Exit' || / to /.test(w.name)) ? undefined : this.detail(w);
        this.add(ofWay(w, destOf(p, w)?.at), row(n > 1 ? several(w.name) : w.name, said, chip(SIGN[w.kind].icon, SIGN[w.kind].c), trail(w.land)));
      }
      return list.length;
    };
    if (!ways('Exits', ['exit'], 4)) {
      const o = this.exitFloor(p.level);
      if (o && o.level !== p.level) { this.group('Exits'); this.add({ of: o, name: o.name, at: I.me, floor: o.level }, row(bare(o.name), this.rank(o.level) > this.rank(p.level) ? 'Go up to leave' : 'Go down to leave', chip('exit', SIGN.exit.c))); }
    }
    ways(p.ways.some((w) => w.kind === 'elevator') ? 'Stairs and elevators' : 'Stairs', ['stairs', 'elevator', 'ramp'], 5);
    ways('Other ways', ['door', 'home'], 4);
    const away = (q: Goal) => Math.abs(this.rank(q.level!) - this.rank(p.level));
    const inRooms = (q: Goal) => q.byRoom && q.spread!.length === 1 && q.level === p.level && q.name !== I.title && p.rooms.some((r) => r.listed && r.name === q.name);
    const minor = this.goals.filter((q) => q.minor && q.level !== null).map((q) => listedOn(I, q, p.level)).filter((q) => !inRooms(q)).sort((a, b) => away(a) - away(b) || far(a.at) - far(b.at));
    if (p.spots.length) this.group('At home');
    for (const s of p.spots) this.add({ of: s, name: s.name, at: s.at }, row(s.name, s.detail, chip(s.icon, s.color)));
    if (minor.length) this.group('In this building');
    for (const q of minor.slice(0, 8)) this.add(ofGoal(q), row(q.name, floorsSaid(I, q) || (q.level === p.level ? q.text : this.name(q.level!)), chip(q.icon, q.color), q.level === p.level ? trail(q.at) : undefined));
    const names = new Set(minor.map((q) => q.name)), keys = new Set(minor.map((q) => fold(q.name))), alike = new Map<string, PlanRoom[]>();
    for (const r of p.rooms.filter((q) => q.listed && q.name !== I.title && !keys.has(fold(q.name))).sort((a, b) => b.area - a.area)) alike.set(r.name, [...(alike.get(r.name) ?? []), r]);
    const rooms = [...alike.values()].slice(0, 14), owned = new Set(names);
    for (const r of p.rooms) if (r.tenant && fold(r.tenant) === fold(r.name)) owned.add(r.tenant);
    if (rooms.length) this.group('Rooms');
    for (const all of rooms) {
      const r = (mine && (all.find((q) => q.id === I.here) ?? all.slice().sort((a, b) => far(a.at) - far(b.at))[0])) || all[0];
      const many = r.tenant !== r.name && all.length > 1 && r.use !== 'way' && generic(r.name);
      const sw = h('span', 'gc-swatch'); sw.style.background = TINT[r.use];
      this.add(ofRoom(r), row(r.name, mine && r.id === I.here ? 'You are here' : many ? `${all.length} on this floor` : r.tenant && r.tenant !== r.name && r.tenant !== I.title && !owned.has(r.tenant) && !!owned.add(r.tenant) ? r.tenant : undefined, sw, trail(r.at)));
    }
    n.el.scrollTop = 0;
    const kinds = [...new Set(p.ways.map((w) => w.kind))].sort((a, b) => RANK[a] - RANK[b]);
    this.legend.replaceChildren(...kinds.map((k) => h('span', '', chip(SIGN[k].icon, SIGN[k].c), WAY_NAME[k])));
    this.legend.hidden = !kinds.length;
  }

  private fillFloors() {
    const I = this.I!, S = I.storeys;
    if (S.length < 2) { this.floorList.replaceChildren(); return; }
    const short = shortFloors(S), i = S.findIndex((s) => s.level === this.p!.level);
    this.upBtn.disabled = i >= S.length - 1; this.downBtn.disabled = i <= 0;
    const items = S.map((s, j) => {
      const b = button(`gc-floor${j === i ? ' on' : ''}${s.level === I.level ? ' here' : ''}`, () => { this.app.sound(); this.show(s.level); }, short[j]);
      const on = this.goals.filter((g) => g.level !== null && nearestLevel(I, g.level) === s.level && (!g.minor || g.icon === 'home'));
      b.title = [s.name, s.level === I.level ? 'you are here' : '', on[0]?.name ?? ''].filter(Boolean).join(' · ');
      b.setAttribute('aria-label', `${s.name}${s.level === I.level ? ', you are here' : ''}`);
      b.setAttribute('aria-current', String(j === i));
      if (on[0]) { const d = h('i'); d.style.background = on[0].color; b.append(d); }
      return b;
    });
    this.floorList.replaceChildren(...items.slice().reverse());
    const cur = items[i];
    this.floorList.scrollTop = cur.offsetTop - this.floorList.clientHeight / 2;
  }

  private choose(t: Target, fly: boolean) {
    const I = this.I!, q = t.goal, again = this.pick?.t.of === t.of;
    const go = (leg: Leg, at: XZ) => {
      this.pick = { t, leg }; this.dirty = true;
      if (!fly) return;
      const k = Math.max(this.tk, Math.min(16, this.base * 2));
      if (leg.path.length < 2) { this.flyTo(at, k); return; }
      const b = boundsOf([...leg.path, at, I.me]), fitK = Math.min(k, this.fitZoom(b) * 0.85, (this.A.B - this.A.T - BAR) / (b.maxZ - b.minZ + 2));
      const z = Math.max(fitK, Math.min(this.tk, this.base));
      this.flyTo(aboveBar([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2], z, b.maxZ, (this.A.B - this.A.T) / 2), z);
    };
    if (t.floor !== undefined) { this.show(t.floor); return; }
    if (again && fly && pressAgain(I, this.p!, t) && this.guide.run()) return;
    if (q) {
      if (q.level === null) { this.out(q.at); return; }
      if (q.level !== this.p!.level && fly && this.mine && !again) {
        const leg = this.legs.get(q) ?? legTo(I, this.p!, q);
        if (leg.end) { go(leg, leg.end); return; }
      }
      if (q.level !== this.p!.level) {
        if (!this.show(nearestLevel(I, q.level))) return;
        this.rows.forEach((r, i) => { if (r.of === q) this.nav.select(i); });
        go(this.mine ? legTo(I, this.p!, q) : { path: [], end: q.at }, q.at); return;
      }
      go(this.legs.get(q) ?? (this.mine ? legTo(I, this.p!, q) : { path: [], end: q.at }), q.at); return;
    }
    const w = t.way;
    if (w && again) {
      const now = this.p!.level, to = (w.to ?? []).filter((l) => I.storeys.some((s) => s.level === l)).sort((a, b) => Math.abs(this.rank(a) - this.rank(now)) - Math.abs(this.rank(b) - this.rank(now)) || b - a)[0];
      if (to !== undefined && this.show(to)) return;
    }
    const at = w?.land ?? t.at;
    go(this.mine ? legBeyond(I, this.p!, t.room) ?? legTo(I, this.p!, { at, level: I.level }) : { path: [], end: at }, t.at);
  }

  private rect() {
    dockSwitch(this.swap, this.side, this.stage);
    const small = narrow(), se = this.side, R = this.w - 76;
    this.swapRight = small || this.H <= 560 ? Infinity : 24 + se.offsetWidth + this.swap.offsetWidth;
    if (small) return { L: 22, R, T: se.offsetHeight + 36, B: this.H - 30 };
    return { L: 12 + se.offsetWidth + 40, R, T: 76, B: this.H - 66 };
  }
  private get ox() { return (this.A.L + this.A.R) / 2; }
  private get oy() { return (this.A.T + this.A.B) / 2; }
  private fitZoom(b: Bounds) { return clamp(Math.min(Math.max(80, this.A.R - this.A.L) / (b.maxX - b.minX + 2), Math.max(80, this.A.B - this.A.T) / (b.maxZ - b.minZ + 2)), 0.8, 72); }
  private get minZoom() { return this.base * 0.7; }
  private get maxZoom() { return Math.max(80, this.base * 2.5); }
  private clamp() { const b = this.p!.bounds; this.tx = clamp(this.tx, b.minX, b.maxX); this.tz = clamp(this.tz, b.minZ, b.maxZ); this.tk = clamp(this.tk, this.minZoom, this.maxZoom); this.dirty = true; }
  private snap() { this.clamp(); this.cx = this.tx; this.cz = this.tz; this.k = this.tk; }
  private flyTo(at: XZ, k = this.tk) { [this.tx, this.tz] = at; this.tk = k; this.clamp(); }
  private fitTo(b: Bounds) { this.tk = this.fitZoom(b); this.tx = (b.minX + b.maxX) / 2; this.tz = (b.minZ + b.maxZ) / 2; this.dirty = true; }
  private findMe() { if (!this.mine) this.show(this.I!.level); this.flyTo(this.I!.me, Math.max(this.tk, Math.min(24, this.base * 1.8), this.base)); }
  private from(x: number, y: number): XZ { return [this.cx + (x - this.ox) / this.k, this.cz + (y - this.oy) / this.k]; }
  private zoomBy(f: number, x?: number, y?: number) {
    this.tk = clamp(this.tk * f, this.minZoom, this.maxZoom);
    if (x !== undefined && y !== undefined) { this.tx = this.cx + ((x - this.ox) / this.k) - (x - this.ox) / this.tk; this.tz = this.cz + ((y - this.oy) / this.k) - (y - this.oy) / this.tk; }
    this.clamp();
  }

  private bind() {
    const c = this.canvas, pts = new Map<number, [number, number]>();
    let moved = 0;
    c.addEventListener('pointerdown', (e) => { if (e.button === 2) return; c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX / uiScale, e.clientY / uiScale]); moved = pts.size > 1 ? 99 : 0; this.tx = this.cx; this.tz = this.cz; this.tk = this.k; });
    c.addEventListener('pointermove', (e) => {
      const q = pts.get(e.pointerId), x = e.clientX / uiScale, y = e.clientY / uiScale;
      if (!q) { this.hoverAt(x, y); return; }
      const dx = x - q[0], dy = y - q[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { const o = [...pts].find(([id]) => id !== e.pointerId)![1]; this.k = this.tk = clamp(this.k * (Math.hypot(x - o[0], y - o[1]) / (Math.hypot(q[0] - o[0], y - o[1]) || 1)), this.minZoom, this.maxZoom); }
      if (moved <= 4) return;
      c.classList.add('drag'); this.tip.hidden = true;
      const s = this.k * pts.size; this.tx = this.cx - dx / s; this.tz = this.cz - dy / s; this.clamp(); this.cx = this.tx; this.cz = this.tz;
      pts.set(e.pointerId, [x, y]);
    });
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      c.classList.remove('drag');
      if (e.type === 'pointerup' && moved <= 4) this.clickAt(e.clientX / uiScale, e.clientY / uiScale);
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.hover = undefined; this.tip.hidden = true; this.dirty = true; });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); this.back(); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY; this.zoomBy(Math.exp(-clamp(d, -240, 240) * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX / uiScale, e.clientY / uiScale); }, { passive: false });
  }
  private hitAt(x: number, y: number): Target | undefined {
    for (let i = this.hits.length - 1; i >= 0; i--) { const t = this.hits[i]; if (Math.hypot(t.x - x, t.y - y) <= t.r + 4) return t; }
    const at = this.from(x, y), r = roomAt(this.p!, at[0], at[1]) ?? beyondAt(this.p!, at[0], at[1]);
    return r?.name ? ofRoom(r) : undefined;
  }
  private hoverAt(x: number, y: number) {
    if (!this.p) return;
    const t = this.hitAt(x, y);
    if (t?.of !== this.hover?.of) this.dirty = true;
    this.hover = t; this.canvas.classList.toggle('over', !!t);
    show(this.tip, !!t);
    if (!t) return;
    const l = t.goal?.level;
    set(this.tip, t.way ? `${t.way.name} · ${this.detail(t.way)}` : t.room?.num ? `${t.name} · Room ${t.room.num}` : t.goal && l !== this.p.level ? `${t.name} · ${l === null || l === undefined ? 'Outside' : this.name(l)}` : t.name);
    this.tip.style.transform = `translate(${clamp(x, 140, Math.max(140, this.w - 140)).toFixed(0)}px, ${Math.max(48, y - 18).toFixed(0)}px) translate(-50%, -100%)`;
  }
  private clickAt(x: number, y: number) {
    const t = this.hitAt(x, y);
    if (!t) { this.back(); return; }
    this.app.sound();
    this.nav.select(this.rows.findIndex((r) => r.of === t.of));
    const [ax, ay] = [this.ox + (t.at[0] - this.cx) * this.k, this.oy + (t.at[1] - this.cz) * this.k];
    this.choose(t, !!t.way && Math.hypot(ax - x, ay - y) > 90);
  }

  back() {
    if (!this.pick && this.nav.index < 0) return false;
    this.pick = null; this.nav.select(-1); this.dirty = true;
    return true;
  }
  key(c: string, rep: boolean, e?: KeyboardEvent): boolean {
    switch (c) {
      case 'PadLT': this.zoomBy(1 / 1.4); return true;
      case 'PadRT': this.zoomBy(1.4); return true;
      case 'Tab': case 'PadLB': case 'PadRB': this.nav.move(c === 'PadLB' || (c === 'Tab' && e?.shiftKey) ? -1 : 1); this.dirty = true; return true;
      case 'Equal': case 'NumpadAdd': this.zoomBy(1.4); return true;
      case 'Minus': case 'NumpadSubtract': this.zoomBy(1 / 1.4); return true;
    }
    if (/^(Arrow|Key[WASD]$)/.test(c)) { this.held.add(c); if (!rep) this.pan(this.app.ctx.config.capture ? 0.1 : 0.02); return true; }
    if (rep) return true;
    switch (c) {
      case SWAP_KEY: case 'PadY': this.app.sound(); this.out(); return true;
      case 'BracketRight': case 'PageUp': if (this.step(1)) this.app.sound(); return true;
      case 'BracketLeft': case 'PageDown': if (this.step(-1)) this.app.sound(); return true;
      case 'PadX': if (this.step(1, true)) this.app.sound(); return true;
      case 'KeyC': case 'Home': this.findMe(); return true;
      case GUIDE_KEY: this.guide.run(); return true;
      case 'KeyG': case 'Digit0': this.fitTo(this.p!.bounds); return true;
      case 'Enter': case 'NumpadEnter': case 'KeyE': case 'Space': if (this.nav.index >= 0) this.nav.activate(); else if (!(this.pick && this.guide.run())) this.nav.move(1); return true;
      case 'Backspace': case 'Delete': case 'KeyX': this.back(); return true;
    }
    return false;
  }
  keyUp(c: string) { this.held.delete(c); }
  release() { this.held.clear(); }
  private pan(dt: number) {
    const has = (...k: string[]) => (k.some((q) => this.held.has(q)) ? 1 : 0), sp = (600 * dt) / this.tk;
    const dx = has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA'), dz = has('ArrowDown', 'KeyS') - has('ArrowUp', 'KeyW');
    if (dx || dz) { this.tx += dx * sp; this.tz += dz * sp; this.clamp(); }
  }

  frame(dt: number) {
    if (!this.p) return;
    if (arrived(this.p)) { this.base = this.fitZoom(this.p.bounds); this.fill(); if (this.mine && !this.pick) { this.frameFirst(); this.snap(); } this.clamp(); }
    this.guide.sync(this.I!, this.p, this.pick);
    if (VW() !== this.w || VH() !== this.H) { this.controls = null; this.w = VW(); this.H = VH(); this.A = this.rect(); this.base = this.fitZoom(this.p.bounds); this.clamp(); }
    if (this.held.size) this.pan(dt);
    const t = this.app.ctx.config.capture ? 1 : 1 - Math.exp(-dt * 16);
    if (Math.abs(this.cx - this.tx) * this.k > 0.2 || Math.abs(this.cz - this.tz) * this.k > 0.2 || Math.abs(this.k / this.tk - 1) > 0.001) {
      this.k *= (this.tk / this.k) ** t; this.cx += (this.tx - this.cx) * t; this.cz += (this.tz - this.cz) * t; this.dirty = true;
    } else { this.cx = this.tx; this.cz = this.tz; this.k = this.tk; }
    if (this.dirty) { this.dirty = false; this.draw(); }
  }

  private width(s: string, wt: number, sz: number) {
    const key = `${wt}|${sz}|${s}`;
    let v = this.widths.get(key);
    if (v === undefined) { this.g.font = `${wt} ${sz}px ${FONT}`; v = this.g.measureText(s).width; if (this.widths.size > 3000) this.widths.clear(); this.widths.set(key, v); }
    return v;
  }

  private draw() {
    const { g, w: W, H, k, A } = this, I = this.I!, p = this.p!, S = this.app.ctx.services, mine = this.mine, pick = this.pick;
    const ox = this.ox, oy = this.oy, dpr = fit(this.canvas, W, H, uiScale);
    const to: ToScreen = (q) => [ox + (q[0] - this.cx) * k, oy + (q[1] - this.cz) * k];
    const vis = (x: number, y: number, m = 24) => x > -m && y > -m && x < W + m && y < H + m;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    backdrop(g, W, H, to([0, 0]), k);
    g.setTransform(k * dpr, 0, 0, k * dpr, (ox - this.cx * k) * dpr, (oy - this.cz * k) * dpr);
    this.hood!.draw(g, k, I.underground);
    const lit = p.rooms.length > 1 ? this.hover?.room ?? this.rows[this.nav.index]?.room ?? pick?.t.room : undefined;
    const pointed = [this.hover, this.rows[this.nav.index], pick?.t];
    drawBeyond(g, p, k, pointed);
    drawPlan(g, p, k, mine ? I.here : undefined, lit && p.rooms.includes(lit) ? lit : undefined);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = g.lineJoin = 'round';

    const ctl = (this.controls ??= controlsOf(this.stage, uiScale, W - this.swapRight > 120 ? [this.swapRight + 32, 32] : undefined));
    const bar = this.guide.box(uiScale), blocks = bar ? [...ctl, bar] : ctl;
    const boxes: number[][] = blocks.map((b) => [...b]);
    const free = (x0: number, y0: number, x1: number, y1: number) => { for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false; boxes.push([x0, y0, x1, y1]); return true; };
    const hold = (x: number, y: number, r: number) => boxes.push([x - r, y - r, x + r, y + r]);
    const hits: Hit[] = (this.hits = []), hit = (x: number, y: number, r: number, t: Target) => hits.push({ ...t, x, y, r });
    const mid: (() => void)[] = [], top: (() => void)[] = [], tags: (() => void)[] = [], notes: (() => void)[] = [], texts: (() => void)[] = [], late: (() => void)[] = [];
    const tag = (s: string, x: number, y: number, r: number, c: string, force: boolean) => {
      const hw = this.width(s, 600, 12.5) / 2 + 8, lo = Math.max(hw + 8, Math.min(A.L, W * 0.4) + hw - 20), X = (d: number) => clamp(x + d, lo, Math.max(lo, W - hw - 8));
      for (const [dx, dy] of [[0, r + 14], [0, -r - 14], [hw + r + 4, 0], [-hw - r - 4, 0]]) {
        const tx = X(dx), ty = y + dy;
        if (ty < 14 || ty > H - 14 || (dx && Math.abs(tx - x) < hw + r)) continue;
        if (free(tx - hw, ty - 11, tx + hw, ty + 11)) { tags.push(() => plate(g, s, tx, ty, c, c)); return; }
      }
      if (force) { const tx = X(0), ty = y + r + 14 > H - 14 ? y - r - 14 : y + r + 14; boxes.push([tx - hw, ty - 11, tx + hw, ty + 11]); tags.push(() => plate(g, s, tx, ty, c, c)); }
    };
    const goalTag = (q: Goal, s: string, x: number, y: number) => {
      const t = planTag(g, s, companyOf(q, this.app.ctx.services.activities?.active), x, y, [Math.max(0, Math.min(A.L, W * 0.4) - 20), A.T - 10, W - 50, A.B + 10], q.color, (l) => this.width(l, 600, 12.5));
      boxes.push(t.room); tags.push(t.draw);
    };
    const note = (s: string, x: number, y: number, r: number, wt: number, sz: number, c: string) => notes.push(() => {
      const hw = this.width(s, wt, sz) / 2 + 3;
      for (const dy of [r + 10, -r - 11]) if (free(x - hw, y + dy - 8, x + hw, y + dy + 8)) { label(g, s, x, y + dy, wt, sz, c); return; }
    });

    const me = to(I.me), now = this.rank(p.level);
    if (mine) hold(me[0], me[1], 14);

    if (mine) {
      if (pick && (!pick.t.goal || pick.t.goal.role === 'mark')) walkLine(g, pick.leg.path, to, GUIDE);
      linkBeyond(g, p, to, pick && { t: pick.t, leg: { way: pick.leg.way ?? pick.t.way } }, GUIDE);
      for (const q of this.goals) if (q.role !== 'mark') walkLine(g, this.legs.get(q)?.path ?? [], to, q.color);
    }
    const via = new Map<PlanWay, { q: Goal; c: string }>();
    if (mine) for (const q of this.goals) {
      const chosen = pick?.t.goal === q, leg = chosen ? pick!.leg : this.legs.get(q);
      if (!leg?.end || (q.level === p.level && !q.via) || (q.role === 'mark' && !chosen)) continue;
      const c = q.role === 'mark' ? GUIDE : q.color;
      if (leg.way) { if (!via.has(leg.way)) via.set(leg.way, { q, c }); }
      else { const [x, y] = to(leg.end); hold(x, y, 11); mid.push(() => pip(g, x, y, q.level === p.level ? null : this.rank(q.level!) > now, c, 10)); if (q.level !== p.level && q.level !== null) tag(`To ${this.name(q.level)}`, x, y, 12, c, true); }
    }

    for (const q of [...this.goals.filter((o) => !o.minor), ...this.goals.filter((o) => o.minor)]) {
      let [x, y] = to(q.at);
      const chosen = pick?.t.goal === q, strong = q.role !== 'mark' || chosen, t = ofGoal(q);
      if (q.under && !chosen) continue;
      const hx = (A.R - A.L) / 2 - 8, hy = (A.B - A.T) / 2 - 8, dx = x - ox, dy = y - oy;
      const s = Math.min(hx / (Math.abs(dx) || 1e-6), hy / (Math.abs(dy) || 1e-6));
      const hot = this.hover?.of === q;
      if (q.level === null || (s < 1 && strong && mine)) {
        if (!mine) continue;
        const m = Math.min(1, s), used = [...via.keys()].map((w) => to(w.at)); x = ox + dx * m; y = oy + dy * m;
        for (const [a, b] of [...used, me]) if (Math.hypot(a - x, b - y) < 50) { if (Math.abs(dx) / hx > Math.abs(dy) / hy) y = clamp(b + (y >= b ? 56 : -56), oy - hy, oy + hy); else x = clamp(a + (x >= a ? 56 : -56), ox - hx, ox + hx); }
        const X = x, Y = y;
        hold(x, y, 18);
        top.push(() => { if (s < 1) edgeMark(g, X, Y, Math.atan2(dx, -dy), q.color); disc(g, X, Y, hot ? 14 : 12, q.color, q.icon, q.glyph); hit(X, Y, 14, t); });
        if (q.role === 'goal') goalTag(q, `${q.name} · ${q.level === null ? this.app.fmtDist(this.far(q)) : q.level === p.level ? this.fmt(dist(I.me, q.at)) : this.name(q.level)}`, x, y);
        else tag(`${clip(q.name, 24)} · ${q.level === null ? this.app.fmtDist(this.far(q)) : q.level === p.level ? this.fmt(dist(I.me, q.at)) : this.name(q.level)}`, x, y, 18, q.color, true);
        continue;
      }
      if (!vis(x, y)) continue;
      if (q.level === p.level) {
        const r = q.minor && !chosen ? 9.5 : 11.5;
        if (!strong && !free(x - r, y - r, x + r, y + r)) continue;
        hold(x, y, r + 2); hit(x, y, r, t);
        (strong ? top : mid).push(() => { if (strong || hot) halo(g, x, y, 34, q.color, 0.6); if (q.role === 'goal') dest(g, x, y, 10, q.color); else if (q.role === 'waypoint') pin(g, x, y, 10, q.color); else disc(g, x, y, hot ? r + 2 : r, q.color, q.icon, q.glyph); });
        if (q.role === 'goal') goalTag(q, q.name, x, y); else if (strong || !q.minor) tag(clip(q.name, 32), x, y, r + 4, q.color, strong); else note(q.name, x, y, r, 600, 12, '#f2f5fa');
      } else if (!q.minor || chosen) {
        hold(x, y, 13); hit(x, y, 13, t);
        mid.push(() => ghost(g, x, y, hot ? 14 : 12, q.color, this.rank(q.level!) > now));
        const led = [...via.values()].some((o) => o.q === q);
        if (q.role === 'goal') goalTag(q, led ? q.name : `${q.name} · ${bare(this.name(q.level))}`, x, y);
        else tag(led ? clip(q.name, 24) : `${clip(q.name, 24)} · ${bare(this.name(q.level))}`, x, y, 14, q.color, strong && !led);
      }
    }

    const R = k < 6 ? 10.5 : 12, placed: { x: number; y: number; w: PlanWay }[] = [];
    const score = (w: PlanWay) => (via.has(w) || pick?.t.way === w ? -100 : 0) + (w.main ? -10 : 0) + RANK[w.kind];
    const exits = p.ways.filter((w) => w.kind === 'exit').length;
    for (const w of p.ways.slice().sort((a, b) => score(a) - score(b))) {
      const [ax, ay] = to(w.at);
      if (!vis(ax, ay)) continue;
      let x = ax, y = ay;
      const ux = w.kind === 'exit' && w.yaw !== undefined ? -Math.sin(w.yaw) : 0, uy = w.kind === 'exit' && w.yaw !== undefined ? -Math.cos(w.yaw) : 0;
      x += ux * 5; y += uy * 5;
      const v = via.get(w), chosen = pick?.t.way === w;
      if (mine) { const d = Math.hypot(x - me[0], y - me[1]), need = R + 19; if (d < need) { x = me[0] + (d > 1 ? (x - me[0]) / d : 0) * need; y = me[1] + (d > 1 ? (y - me[1]) / d : -1) * need; } }
      const near = placed.find((o) => Math.hypot(o.x - x, o.y - y) < R * 1.9);
      if (near) {
        if (near.w.kind === w.kind && k < 20) continue;
        const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => [near.x + i * (R * 2 + 4), near.y + j * (R * 2 + 4)]).filter(([a, b]) => placed.every((o) => Math.hypot(o.x - a, o.y - b) > R * 2) && !(mine && Math.hypot(a - me[0], b - me[1]) < R + 16));
        const best = side.sort((m, n) => Math.hypot(m[0] - ax, m[1] - ay) - Math.hypot(n[0] - ax, n[1] - ay))[0];
        if (best) [x, y] = best; else if (!v && !chosen) continue;
      }
      [x, y] = clearOf(chosen ? blocks : ctl, x, y, R + 4, A);
      placed.push({ x, y, w }); hold(x, y, R + 2); if (ux || uy) hold(x + ux * (R + 8), y + uy * (R + 8), 5); hit(x, y, R, ofWay(w));
      const X = x, Y = y, sign = SIGN[w.kind].c;
      if (Math.hypot(x - ax, y - ay) > 8) mid.unshift(() => { g.beginPath(); g.moveTo(ax, ay); g.lineTo(X, Y); g.strokeStyle = sign; g.lineWidth = 2; g.stroke(); });
      mid.push(() => { if (v) { halo(g, X, Y, 38, v.c, 0.6); ring(g, X, Y, R + 7, v.c); } else if (chosen) ring(g, X, Y, R + 6, GUIDE); waySign(g, w, X, Y, R, this.hover?.of === w); });
      if (v) tag(this.via(w, v.q.level), x, y, R + 8, v.c, true);
      else if (chosen) tag(w.name !== WAY_NAME[w.kind] ? `${clip(w.name, 30)} · ${this.detail(w)}` : this.detail(w), x, y, R + 7, '#c4e7ff', true);
      else if (w.kind === 'exit' && (w.main || exits < 3) && k > 3.5) note(clip(w.name, 26), x, y, R, 700, 12, '#ffa59d');
      else if ((w.kind === 'door' || w.kind === 'home') && k > 7 && !namedBeyond(p, w)) note(clip(w.name, 24), x, y, R, 700, 12, w.kind === 'home' ? '#9fe3bd' : '#d8ccff');
      else if ((w.kind === 'stairs' || w.kind === 'elevator') && k > 18 && p.ways.length < 10) note(clip(w.name, 28), x, y, R, 700, 12, w.kind === 'stairs' ? '#8fe6bd' : '#a6caff');
    }

    for (const s of p.spots) {
      const [ax, ay] = to(s.at), chosen = pick?.t.of === s;
      if (!vis(ax, ay)) continue;
      const spot = [[0, 0], [22, 0], [-22, 0], [0, 22], [0, -22]].map(([i, j]) => [ax + i, ay + j]).find(([a, b]) => free(a - 9, b - 9, a + 9, b + 9)) ?? (chosen ? [ax, ay] : null);
      if (!spot) continue;
      const [x, y] = spot;
      hit(x, y, 10, { of: s, name: s.name, at: s.at });
      mid.push(() => { if (chosen) ring(g, x, y, 14, GUIDE); disc(g, x, y, this.hover?.of === s ? 12 : 10, s.color, s.icon); });
      if (chosen) tag(s.name, x, y, 15, '#c4e7ff', true); else if (k > 34) late.push(() => { const hw = this.width(s.name, 600, 11.5) / 2 + 2; if (free(x - hw, y + 12, x + hw, y + 27)) label(g, s.name, x, y + 20, 600, 11.5, '#dfe7f2'); });
    }
    const C = S.police, hunters = mine ? planPursuers(C, to, me, A) : [];
    for (const s of hunters) hold(s.x, s.y, 13);
    if (mine && C?.level) for (const u of C.officers ?? []) if (u?.position && Math.abs(u.position.y - p.y) < 2.5 && roomAt(p, u.position.x, u.position.z, 2)) { const [x, y] = to([u.position.x, u.position.z]); mid.push(() => disc(g, x, y, 9, '#e5484d', 'shield')); }

    const pinned: [number, number][] = [];
    if (mine && !via.size && !placed.some((o) => (o.w.kind === 'exit' || o.w.up || o.w.down) && o.x > A.L - 30 && o.x < W && o.y > 0 && o.y < H)) {
      const o = this.exitFloor(I.level);
      const w = (o && o.level !== I.level ? climbToward(p, I.storeys, I.me, o.level, I.me) : exitToward(p, I.me, I.me)) ?? p.ways.find((q) => q.up || q.down);
      if (w) {
        const [x, y] = to(w.at), dx = x - ox, dy = y - oy, s = Math.min((A.R - A.L - 40) / 2 / (Math.abs(dx) || 1e-6), (A.B - A.T - 30) / 2 / (Math.abs(dy) || 1e-6));
        if (s < 1) {
          const X = ox + dx * s, Y = oy + dy * s, c = SIGN[w.kind].c;
          pinned.push([X, Y]); hold(X, Y, 18); hit(X, Y, 14, ofWay(w));
          mid.push(() => { edgeMark(g, X, Y, Math.atan2(dx, -dy), c); waySign(g, { ...w, yaw: undefined }, X, Y, 12, this.hover?.of === w); });
          tag(`${WAY_NAME[w.kind]} · ${this.fmt(dist(I.me, w.land))}`, X, Y, 20, c, true);
        }
      }
    }

    if (mine) for (const o of edgeExits(p.ways, I.me, to, A, (w) => via.has(w), [...pinned, me])) {
      const [X, Y] = clearOf(blocks, o.x, o.y, 16, A), c = SIGN.exit.c;
      hold(X, Y, 18); hit(X, Y, 14, ofWay(o.w));
      mid.push(() => { edgeMark(g, X, Y, o.angle, c); waySign(g, { ...o.w, yaw: undefined }, X, Y, 11, this.hover?.of === o.w); });
      note(this.fmt(dist(I.me, o.w.land)), X, Y, 18, 700, 12, '#ffa59d');
    }

    const sheet = { g, to, k, W, H, free };
    nameDests(p, sheet, texts, pointed);
    const count = new Map<string, number>(), done = new Map<string, [number, number][]>();
    for (const r of p.rooms) if (r.name) count.set(r.name, (count.get(r.name) ?? 0) + 1);
    const first = (r: PlanRoom) => r === lit || (mine && r.id === I.here);
    const rankOf = (r: PlanRoom) => (first(r) ? 1e8 : 0) + r.area * (r.listed ? 2 : 0.6) * (r.use === 'home' ? 4 : 1) * (isWay(r.kind) ? 0.1 : 1);
    let budget = Math.round(clamp((W * H) / 16000, 20, 80));
    const labelled = new Set(this.goals.filter((q) => q.level === p.level && !q.under).map((q) => q.name));
    for (const r of p.rooms.filter((q) => q.name).sort((a, b) => rankOf(b) - rankOf(a))) {
      if (budget <= 0) break;
      const own = first(r), many = count.get(r.name)!;
      if (!own && (labelled.has(r.name) || (isCore(r.kind) && k < 26) || (isWay(r.kind) && k < 22) || ((r.closed || r.use === 'service') && k < 18) || ((many > 4 || !r.listed) && k < 7 && r.area < 150))) continue;
      const [x, y] = to(r.at);
      if (!vis(x, y, 0)) continue;
      const prev = done.get(r.name);
      if (!own && prev?.some(([a, b]) => Math.hypot(a - x, b - y) < 240)) continue;
      const rw = r.w * k, rh = r.d * k, major = r.listed && r.area > 120, sz = major && k > 4 && rw > 140 ? 14 : 12, wt = own || major ? 700 : 600;
      const allow = own ? Math.max(rw, 130) : rw * (major ? 1.35 : r.listed ? 1.15 : 1.02);
      let lines = [r.name], tw = this.width(r.name, wt, sz);
      if (tw > allow) {
        const two = split(r.name), tw2 = Math.max(...two.map((q) => this.width(q, wt, sz)));
        if (two.length > 1 && (own || tw2 <= allow * 1.1)) { lines = two; tw = tw2; }
        else if (!own && !(r.listed && r.area * k * k > 3000 && tw2 < Math.max(rw * 1.6, 70))) continue;
        else if (!own) { lines = two; tw = tw2; }
      }
      const th = lines.length * (sz + 2);
      if (!own && th > Math.max(rh, 28) + 8) continue;
      const reach = own ? 70 : Math.max(rh / 2 - th / 2 + 4, major ? 36 : 0);
      const at = [0, -(th / 2 + 26), th / 2 + 26, -(th + 40), th + 40].filter((d, i) => !i || Math.abs(d) <= reach).map((d) => y + d).find((yy) => free(x - tw / 2 - 4, yy - th / 2 - 2, x + tw / 2 + 4, yy + th / 2 + 2));
      if (at === undefined) continue;
      done.set(r.name, [...(prev ?? []), [x, y]]); budget--;
      const c = own ? '#fff' : r.closed ? '#8693a8' : major ? '#f4f6fa' : r.listed ? '#dde4ee' : '#b3c0d2';
      texts.push(() => lines.forEach((q, i) => label(g, q, x, at + (i - (lines.length - 1) / 2) * (sz + 2), wt, sz, c)));
    }
    nameBeyond(p, sheet, texts, pointed);
    const [bx0, by0] = to([p.bounds.minX, p.bounds.minZ]), [bx1, by1] = to([p.bounds.maxX, p.bounds.maxZ]);
    for (const n of this.hood!.names) {
      let [x, y] = to(n.at);
      const tw = this.width(n.name.toUpperCase(), 700, 11) / 2 + 6, ux = Math.cos(n.angle), uy = Math.sin(n.angle);
      const flat = Math.abs(ux) > Math.abs(uy), along = flat ? (clamp(x, A.L + tw, Math.max(A.L + tw, A.R - tw)) - x) / ux : (clamp(y, A.T + tw, Math.max(A.T + tw, A.B - tw)) - y) / uy;
      x += along * ux; y += along * uy;
      const off = flat ? clamp(y, A.T - 8, A.B + 6) - y : clamp(x, A.L - 18, A.R + 8) - x;
      if (Math.abs(off) > 220) continue;
      if (flat) y += off; else x += off;
      if (x > bx0 - 8 && x < bx1 + 8 && y > by0 - 8 && y < by1 + 8) continue;
      const ex = Math.abs(ux) * tw + 7, ey = Math.abs(uy) * tw + 7;
      if (!free(x - ex, y - ey, x + ex, y + ey)) continue;
      texts.push(() => { g.save(); g.translate(x, y); g.rotate(n.angle); label(g, n.name.toUpperCase(), 0, 0, 700, 11, 'rgba(165,180,205,.75)'); g.restore(); });
    }

    for (const f of notes) f();
    for (const f of texts) f();
    for (const f of late) f();
    for (const f of mid) f();
    if (mine) { halo(g, me[0], me[1], 42, '#6fb4ff', 0.6); cone(g, me[0], me[1], -(S.player.cameraYaw || 0), 84); }
    for (const f of tags) f();
    for (const f of top) f();
    drawPlanPursuers(g, hunters);
    if (mine) arrow(g, me[0], me[1], -(S.player.yaw || 0), 1.6);
    if (W - this.swapRight > 120) compass(g, this.swapRight + 32, 32);

    const met = this.app.settings.metric, unit = met ? 1 : 0.3048, raw = 110 / k / unit, mag = 10 ** Math.floor(Math.log10(raw)), n = [5, 2, 1].map((q) => q * mag).find((q) => q <= raw) ?? mag;
    this.scaleBar.style.width = `${Math.round(n * unit * k)}px`;
    set(this.scaleBar, `${Math.round(n * 10) / 10} ${met ? 'm' : 'ft'}`);
  }
}

const bare = (s: string) => (s.length > 16 ? s.replace(/ · .*$/, '') || s : s);
const several = (s: string) => s.replace(/\b(exit|elevator|lift|ramp|passage|gate|door)(?=$| (?:to|by) )/i, '$1s');
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
function split(s: string) {
  const w = s.split(' ');
  if (w.length < 2 || s.length < 9) return [s];
  let best = 1, diff = Infinity, acc = 0;
  for (let i = 0; i < w.length - 1; i++) { acc += w[i].length + 1; const d = Math.abs(acc * 2 - s.length); if (d < diff) { diff = d; best = i + 1; } }
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
}
