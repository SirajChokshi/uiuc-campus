
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Level } from '../../../core/hillclimb/walkin-budget.ts';
import { refreshQueries, type V3 } from '../../../core/physics.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import { startupFor } from '../../../core/startup.ts';
import type { Ctx } from '../../../core/types.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { isShut } from '../fix/access-garagedoors.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { frontsOf } from '../gameplay/front-doors.ts';
import { polyArea } from '../geom.ts';
import type { Part, Threshold, WalkIn } from '../hillclimb/walkin-api.ts';
import { Kept } from '../hillclimb/walkin-reentry.ts';
import { BigFloors, type Hosted, type Large } from '../hillclimb/walkin-big.ts';
import { catchUp, recessed } from '../hillclimb/walkin-quick-catch.ts';
import { Quicken } from '../hillclimb/walkin-quick.ts';
import { Fitter, anyHeight, lowerFloor, type Left } from '../hillclimb/walkin-fit.ts';
import { guideSteps } from '../hillclimb/walkin-fit-steps.ts';
import { Kinds } from '../hillclimb/walkin-kinds.ts';
import { Shells } from '../hillclimb/walkin-shells.ts';
import { HomeSteps, reachFromStep } from '../hillclimb/walkin-homes.ts';
import type { Exit } from '../plan.ts';
import { FAR } from '../seamless/doors-approach.ts';
import { doorHeight } from './cause-seat-heights.ts';
import { sillOf } from './cause-seat.ts';
import { useBudget } from './inslice-cap.ts';
import { Soften } from './inwalk-blend.ts';
import { Budget } from './inwalk-budget.ts';
import { doorsKnown, doorway, faceOf, fitOutside, innerHalf, walkable, type Doorway, type Probe } from './inwalk-door.ts';
import { GlAhead, quiet } from './inwalk-draw.ts';
import { apart } from './inwalk-engine.ts';
import { Held, type Host, type Live, type Maker, type Owner } from './inwalk-hold.ts';
import { sink } from './inwalk-level.ts';
import { fieldLater } from './inwalk-light.ts';
import { Intent, aim, labelOf, pick, thresholdOfPrompt } from './inwalk-intent.ts';
import { Choice, bound, type Gate, type Mover } from './inwalk-pick.ts';
import { followSteps } from './raised-steps-way.ts';
import { fixesFor, safely } from '../hillclimb/walkin-rest.ts';
import { restFitted } from '../hillclimb/walkin-rest-run.ts';
import { Lane, aside, depth, middle, onWay, pointOn, skip, type Walker as Carried, type Way } from './inwalk-way.ts';

const OPENS = 3.4, SHUTS = 6;
const LINGER = 2.5;
const MEANT = 0.25;
const LOOK = 0.2, FAST = 10, LEAD = 2.6, NEAR = 12;
const WARNING = 7;

interface Walker {
  position: V3; velocity: V3; yaw: number; wishX: number; wishZ: number; wishSpeed: number; strafe: number;
  active: boolean; moving?: number; swing?: number; safe?: V3; lent?: { driver: unknown } | null;
  body: Probe & { feet: V3; vel: V3; grounded: boolean; underground?: boolean; place(x: number, y: number, z: number): void };
  through?: { steer(dt: number): void };
  prev?: V3;
}
interface Wait { t: Threshold; wait: number; pushed: number; idle: number; old?: () => void }

const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
const same = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;

export class InWalk implements Part, Host {
  readonly stats = { started: 0, ready: 0, entered: 0, left: 0, fallbacks: 0, refused: {} as Record<string, number>, buildMs: 0, worstMs: 0, readyS: 0, crossMs: 0 };
  readonly budget: Budget;
  readonly soft: Soften | null;
  readonly quick: Quicken;
  readonly fitter: Fitter;
  readonly shells: Shells;
  maker?: Maker;
  large?: Large;
  held: Held | null = null;
  now: Doorway | null = null;
  private ctx: Ctx; private O: Owner;
  private lane: Lane;
  private kinds: Kinds;
  private doors: Doorway[] = [];
  private fits = new Map<Threshold, boolean>();
  private unfit = new Set<string>();
  private later = new Map<string, number>();
  private choice = new Choice<Threshold>();
  private steps: HomeSteps;
  private mover: Mover = { x: 0, z: 0, vx: 0, vz: 0, lx: 0, lz: -1 };
  private intent = new Intent<Doorway>();
  private wish = { x: 0, z: 0, speed: 0, seen: false };
  private level: Level = 'ahead';
  private look = 0; private idle = -1; private still = 0; private cool = 0;
  private lead = 0; private leadFor = 0; private leadBest = Infinity; private leadStuck = 0;
  private asked: Wait | null = null;
  private busy: 'in' | 'out' | null = null;
  private lent = false;
  private kept!: Kept;
  private base!: Pick<Owner, 'go' | 'serial' | 'load' | 'put' | 'unload' | 'warm' | 'setFurniture'> & { use: Owner['lib']['use'] };

  constructor(w: WalkIn, budget?: Budget) {
    this.ctx = w.ctx; this.O = w.owner as unknown as Owner;
    this.steps = new HomeSteps(this.ctx, this.O.walkIns);
    this.budget = budget ?? Budget.of(this.ctx);
    useBudget(this.ctx, this.budget.shared);
    this.large = new BigFloors(this.ctx, this as unknown as Hosted, this.O);
    this.lane = new Lane(this.ctx.physics, this.P.body as unknown as Carried);
    this.soft = Soften.of(w);
    this.quick = new Quicken(this.ctx, this.O, {
      offers: (t) => this.offers(t), held: () => this.held,
      open: () => !this.now?.way.held && !this.lead && this.cool <= 0 && this.mayWarm && this.budget.mayPlan('near'),
      begin: (t) => this.start(t, 'near'),
    });
    this.kinds = new Kinds(w, { unfit: this.unfit, later: this.later });
    this.fitter = new Fitter(this.ctx, this.O, this.kinds);
    this.shells = new Shells(this.ctx, this.O, this.kinds, this.fitter);
    this.hook();
    if (this.O.memory) this.O.memory.holder = () => (!this.held || this.inside ? null : this.busy || this.lent || this.asked || this.now?.way.held ? 'entering' : 'held');
    GlAhead.watch(this.ctx);
    this.ctx.events.on('player:teleport', () => { this.quick.moved(); if (!this.busy) { this.asked = null; if (this.now) this.now.way.held = false; this.close(); } });
  }

  private get P() { return this.ctx.services.player as unknown as Walker; }
  private get inside() { return this.held?.state === 'inside'; }
  private terrain = (x: number, z: number) => this.ctx.geo?.height(x, z) ?? -Infinity;

  private hook() {
    const O = this.O;
    const B = (this.base = { go: O.go.bind(O), serial: O.serial.bind(O), load: O.load.bind(O), put: O.put.bind(O), unload: O.unload.bind(O), warm: O.warm.bind(O), setFurniture: O.setFurniture.bind(O), use: O.lib.use.bind(O.lib) });
    O.go = (fn, sound) => {
      if (!sound && !this.busy && !this.elsewhere()) {
        let took = false;
        try { took = this.press(() => B.go(fn, sound)); } catch (e) { console.warn('[inwalk]', e); }
        if (took) return;
      }
      B.go(fn, sound);
    };
    O.serial = (fn) => { if (!this.busy && !this.lent) this.release(); return B.serial(fn); };
    this.kept = new Kept(O.lib, B.use);
    O.lib.use = (keys, first, gently) => {
      const h = this.held;
      if (this.busy === 'out' && h?.state === 'ready' && this.now) return this.kept.keep(h.build, h.inside(this.now.exit));
      if (this.held && !this.inside && !this.busy && !this.lent) this.release(); return B.use(keys, first, gently); };
    O.warm = (id, via) => { if (!this.held) B.warm(id, via); };
    O.load = (R, f, at, prev, door) => {
      const h = this.held;
      if (this.busy === 'in' && h?.state === 'ready' && h.R === R && h.f === f && !at && !prev) return Promise.resolve(h.take());
      if (this.lent && h && h.R === R && h.f === f && !at && !prev && (!h.st || !door || this.O.exitFor(h.st.plan, door) === h.exit)) return this.lend(h).then((l) => l ?? B.load(R, f, at, prev, door));
      if (h) this.release();
      return B.load(R, f, at, prev, door);
    };
    O.put = (at, yaw, y, out) => { if (!this.busy || !this.held) return B.put(at, yaw, y, out); this.shells.arrive(); if (this.now) this.fitter.swap(this.now, this.busy === 'in'); return Promise.resolve(); };
    O.unload = () => {
      const h = this.held;
      if (this.busy === 'out' && h?.state === 'inside' && O.live === h.live) { h.park(); return; }
      if (h?.state === 'inside') this.release();
      B.unload();
    };
    O.setFurniture = (id, items) => { if (this.inside) this.release(); B.setFurniture(id, items); };
  }

  private async lend(h: Held): Promise<Live | null> {
    this.budget.rank('now');
    const ok = await h.rush();
    if (this.held !== h) return null;
    if (!ok) { this.release(); return null; }
    const live = h.take();
    this.release();
    return live;
  }
  private fade(t: Threshold, old?: () => void) {
    const h = this.held, go = old ?? (() => this.base.go(() => this.O.enterVia(t.b.id, {}, t.e)));
    this.stats.fallbacks++;
    if (h?.id === t.b.id && h.f && !h.over) { this.lent = true; this.kinds.lend(h, h.door); } else this.release();
    go();
    if (!this.O.fading && this.lent) { this.lent = false; this.release(); }
  }

  private elsewhere() { const O = this.O, S = this.ctx.services; return !!O.fading || !!O.transit || !!O.moving || !!S.homes?.busy || inTransit(this.ctx); }

   
  offers(t: Pick<Threshold, 'b' | 'e'>, asked = false) {
    let ok = this.fits.get(t as Threshold);
    if (ok === undefined) {
      const { b, e } = t, O = this.O;
      ok = this.shells.admits(b, e) && this.budget.fitsBuilding(polyArea(b.polygon)) && !O.homesIn.has(b.id) && !O.walkIns.has(b.id)
        && O.layable(b.id) && !O.passage(b, e) && this.kinds.leads(b, e);
      this.fits.set(t as Threshold, ok);
    }
    if (!ok || this.unfit.has(t.b.id) || (!asked && (this.later.get(t.b.id) ?? 0) > this.ctx.time)) return false;
    const O = this.O;
    if (O.editors.has(t.b.id) || O.site.closed(t.b.id, t.e) || isShut(t.b.id, t.e) || !this.kinds.may(t, asked)) return false;
    for (const r of O.requests.values()) if (r.buildingId === t.b.id) return false;
    return true;
  }

  private known(b: Building, e: Entrance) { return (this.ctx.services.buildings?.drawsDoor ? frontsOf(this.ctx, this.O, b) : undefined)?.find((q) => q.to === e)?.e ?? e; }

  private gate(t: Threshold): Gate { const [nx, nz] = yawForward(t.e.yaw); return { x: t.at.x, z: t.at.z, nx, nz }; }

  private start(t: Threshold, level: Level) {
    this.release();
    this.level = level; this.choice.set(t);
    this.stats.started++; this.idle = -1;
    this.soft?.warm();
    const h = (this.held = new Held(this.ctx, this.O, this, t.b.id, this.known(t.b, t.e), this.budget.limits.slice, this.base.use));
    this.large?.began(h, t);
    h.near(gap(this.P.position, t.at) / 4);
    if (level === 'now') h.hurry();
    const t0 = performance.now();
    void h.done.then((ok) => {
      if (this.held !== h || this.lent) return;
      this.stats.buildMs += h.slicer.stats.ms; this.stats.worstMs = Math.max(this.stats.worstMs, h.slicer.stats.worst);
      if (ok) {
        this.doors = this.doors.filter((d) => this.fit(d));
        if (!this.doors.length) { this.refuse('street'); this.kinds.refuse(h, 'street', t.e); this.release(); return; }
        this.stats.ready++; this.stats.readyS = (performance.now() - t0) / 1000;
        return;
      }
      this.refuse(h.why);
      if (h.why === 'budget' || h.why === 'unknown') this.later.set(h.id, this.ctx.time + 3); else if (!this.kinds.refuse(h, h.why, t.e)) this.unfit.add(h.id);
      this.release();
      if (!this.asked && h.why !== 'failed') h.handBack();
    });
  }
  private refuse(why: string) { this.stats.refused[why] = (this.stats.refused[why] ?? 0) + 1; }

  release() {
    const h = this.held;
    this.lent = false; this.kinds.release();
    if (!h) return;
    this.close();
    this.shells.drop();
    this.soft?.rooms([]);
    this.held = null; this.doors = []; this.idle = -1; this.choice.set(null);
    this.budget.release(); this.kept.end();
    h.dispose();
  }

   
  private get mayWarm() { return this.O.memory?.mayWarm !== false; }

  admit(h: Held) {
    if (this.asked) this.level = 'now';
    else if (!this.mayWarm) return false;
    const ok = this.budget.reserve(h.id, polyArea(h.R.b.polygon), this.level, () => {
      if (this.held !== h) return;
      if (this.busy || this.now?.way.held || this.asked) return false;
      this.later.set(h.id, this.ctx.time + 10); this.release();
    }, this.large?.size(h));
    if (ok) this.large?.admitted(h);
    return ok;
  }
  settled(h: Held) {
    const l = h.live!, geo = h.build?.geometry ?? 0, px = (t?: { image?: { width?: number; height?: number } | null }) => (t?.image?.width ?? 0) * (t?.image?.height ?? 0);
    this.budget.settle(h.id, geo + (l.plan.grid?.n ?? 0) * 8, geo + px(l.atlas.tex) * 5.33 + px(l.built.group.userData.light) * 4 + (this.O.lib.resident || 0) * 1048576);
  }

  knows(h: Held) { if (this.shells.has(h.R.b)) return this.shells.knows(h); return !apart(this.ctx) || doorsKnown(this.ctx, h.R.b, h.door); }

  lower(h: Held) { return this.shells.has(h.R.b) ? this.shells.below(h) : lowerFloor(h.R, h.f, h.door, (x, z) => this.O.ground(x, z)); }

  doorHeight(d: Doorway) {
    if (d.sill === undefined) { const s = sillOf(this.ctx, d.b, d.door, d.e); if (s.drawn) d.sill = s.y; }
    return doorHeight(d);
  }

  usable(h: Held) {
    h.exit = this.kinds.exit(h, h.door);
    this.doors = this.pair(h);
    return this.doors.some((d) => d.exit === h.exit && (!this.shells.owns(d) || same(d.e.at, h.door.at)));
  }

  pair(h: Pick<Held, 'R' | 'f' | 'st' | 'door'>): Doorway[] {
    let list = this.pairs(h);
    for (const f of fixesFor(h.R.b.id)) if (f.paired) list = safely(() => f.paired!(h, list)) || list;
    return list;
  }

  private pairs(h: Pick<Held, 'R' | 'f' | 'st' | 'door'>): Doorway[] {
    if (this.shells.has(h.R.b)) return this.shells.pair(h);
    const O = this.O, { plan, y, ways } = h.st, b = h.R.b, shell = new Shell(plan), out: Doorway[] = [], left: Left[] = [];
    const shut = O.walled.exits(b, plan, (e) => ways.some((w) => w.exit === e));
    const offered = [...O.shown.keys()].filter((t) => t.b.id === b.id);
    const list: { e: Entrance; at: XZ }[] = offered.length ? offered.map((t) => ({ e: t.e, at: [t.at.x, t.at.z] })) : h.R.ents.map((e) => ({ e, at: e.at }));
    list.sort((p, q) => +same(q.e.at, h.door.at) - +same(p.e.at, h.door.at));
    this.kinds.order(h, list);
    for (const { e, at } of list) {
      const door = this.known(b, e);
      if (!anyHeight(door, walkable) || O.passage(b, door) || !this.kinds.pairs(h, door) || O.site.closed(b.id, door) || O.floorBehind(h.R, door) !== h.f) continue;
      const x: Exit | undefined = this.kinds.exit(h, door);
      if (!x || shut.has(x) || ways.some((w) => w.exit === x)) continue;
      if (out.some((d) => d.exit === x) || !walkable(door) || h.f.basement || h.f.level < 0) { left.push({ e, door, at, exit: x, inn: null }); continue; }
      learnDoorstep(this.ctx, b, e);
      const inn = innerHalf(plan, x, y, shell);
      const d = inn && doorway(b, e, door, x, this.kinds.face(b, e, at, faceOf(this.ctx, b, e, at), inn), inn, O.ground(at[0], at[1]));
      if (d) out.push(d); else left.push({ e, door, at, exit: x, inn });
    }
    return this.kinds.paired(h, list, (e) => this.known(b, e), this.fitter.more(h, left, out, shell));
  }

  private fit(d: Doorway) {
    const plain = () => {
      if (!fitOutside(d, this.P.body, this.ctx.physics, (x, z) => this.O.ground(x, z))) return false;
      if (this.held?.st) try { followSteps(d, this.held.st.plan, this.P.body); } catch (e) { console.warn('[inwalk] steps', e); }
      return true;
    };
    if (!(this.shells.owns(d) ? this.shells.fit(d, this.held) : this.fitter.fit(d, plain, this.held))) return this.kinds.drop(d);
    if (d.way.guide && this.held?.st) try { guideSteps(d, this.held.st.plan, this.held.st.y); } catch (e) { console.warn('[inwalk] steps', e); }
    if (this.held?.st) restFitted(d, this.held.st);
    return this.kinds.walled(d);
  }

  private score(d: Doorway, inside: boolean, range: number) {
    const p = this.P.position, W = this.wish, w = d.way, end = inside ? -w.in : w.out, k = d === this.now ? 0.3 : 0;
    if (!inside && !k && this.kinds.astray(d, p, W.x, W.z, this.doors)) return Infinity;
    if (w.guide) return this.fitter.score(d, inside, range, W, k);
    return aim({ at: { x: w.m.x, y: inside ? d.in.y : w.levels ? w.a.y : d.out.y, z: w.m.z }, nx: w.nx, nz: w.nz, width: d.width }, { reach: Math.abs(end), side: middle(w, end), span: !inside && w.span }, p, W.x, W.z, inside ? -1 : 1, range, k) - k;
  }

  private nearest(inside: boolean, within: number) {
    const p = this.P.position;
    let best: Doorway | null = null, low = within;
    for (const d of this.doors) {
      if (d.way.guide) { const r = this.fitter.gap(d, inside); if (r < low) { low = r; best = d; } continue; }
      const h = inside ? d.in : d.out, r = Math.hypot(h.x - p.x, h.z - p.z);
      if (r < low && Math.abs(h.y - p.y) < 2) { low = r; best = d; }
    }
    return best;
  }

  private open(d: Doorway, inside: boolean) {
    if (this.now === d) return true;
    if (!inside && !this.kinds.open(d)) return false;
    if (!inside && !this.held!.covers(d.exit)) { this.held!.need(d.exit); return false; }
    if (!inside && this.held!.engine?.on) { this.held!.engine.near(0); if (this.held!.engine.pending) return false; }
    this.close();
    if (!this.lane.take(d.way, inside)) return false;
    this.now = d; this.still = 0; this.fitter.opened(d);
    const l = this.held!.live;
    if (l) this.soft?.rooms([l.built.group, l.info.group]);
    this.soft?.open(d, inside, this.P.position);
    return true;
  }

  private close() {
    const d = this.now;
    if (!d) return;
    if (d.way.guide) { if (!this.busy && !this.P.moving) this.fitter.drop(d, !!this.O.inside); }
    else if (d.way.held && !this.busy && !this.P.moving) {
      const b = this.P.body, f = b.feet, t = depth(d.in, f.x, f.z);
      if (t < d.way.out - 0.3 && t > -d.way.in + 0.3) {
        const p = this.O.inside ? d.way.b : d.way.a;
        b.place(p.x, p.y, p.z);
        this.P.position.x = p.x; this.P.position.y = p.y; this.P.position.z = p.z;
      }
    }
    this.soft?.close();
    this.lane.drop(); this.now = null; this.lead = 0;
  }

  private startLead(dir: number) { this.lead = dir; this.leadFor = 0; this.leadBest = Infinity; this.leadStuck = 0; this.asked = null; this.still = 0; this.now!.way.armed = true; }

  private press(old: () => void): boolean {
    const O = this.O, I = this.ctx.interactions, used = I.active.find((q) => this.ctx.input.pressed(q.action))?.item;
    if (!used || !/^(Enter|Leave)\b/.test(labelOf(used)) || !this.walking()) return false;
    if (this.lead && this.now) return true;
    const h = this.held;
    if (O.inside) {
      if (h?.state !== 'inside' || O.live !== h.live) return false;
      const d = this.nearest(true, 4.5);
      if (!d || !this.open(d, true)) return false;
      this.startLead(1);
      return true;
    }
    const t = thresholdOfPrompt(O.shown.keys(), used, (at) => I.at?.(at));
    if (!t || !this.offers(t, true)) return false;
    if (h?.id !== t.b.id || (h.f && O.floorBehind(h.R, this.known(t.b, t.e)) !== h.f) || this.kinds.apart(h, t)) { if (!this.mayWarm) return false; this.start(t, 'now'); }
    if (this.held!.state === 'ready') {
      const d = this.doorOf(t);
      if (!d) return false;
      if (this.open(d, false)) { this.startLead(-1); if (recessed(d.way, this.P.position.x, this.P.position.z)) catchUp(d.way, this.P.position.x, this.P.position.z); return true; }
    }
    this.asked = { t, wait: 0, pushed: 0, idle: 0, old };
    return true;
  }

  private doorOf(t: Threshold) {
    const x = this.kinds.exit(this.held!, this.known(t.b, t.e));
    return this.doors.find((q) => q.e === t.e) ?? this.doors.find((q) => q.exit === x && Math.hypot(q.out.x - t.at.x, q.out.z - t.at.z) < 3 && (!this.shells.owns(q) || this.shells.shares(q, t)));
  }

  private pass(d: Doorway, into: boolean): V3 {
    const P = this.P, w = d.way, b = P.body as unknown as Carried, t = onWay(w, b.feet.x, b.feet.z).t;
    if (w.guide) return { x: 0, y: 0, z: 0 };
    const to = into ? Math.min(t, d.turn.in) : Math.max(t, d.turn.out);
    if (to === t) return { x: 0, y: 0, z: 0 };
    const by = skip(w, b, to);
    for (const p of [P.position, P.prev]) if (p) { p.x += by.x; p.y += by.y; p.z += by.z; }
    return by;
  }

  private through(d: Doorway, t: number, inside: boolean) {
    const w = d.way, v = this.P.body.vel, W = this.wish, dir = inside ? 1 : -1;
    if (w.guide) return w.guide.due;
    if ((t - (inside ? d.turn.out : d.turn.in)) * dir > 0) return true;
    if ((t - (inside ? d.turn.leave : d.turn.enter)) * dir <= 0 || w.limp) return false;
    return !!this.lead || ((v.x * w.nx + v.z * w.nz) * dir > 0.3 && W.speed > 0.3 && (W.x * w.nx + W.z * w.nz) * dir > 0.3);
  }

  private async cross(into: boolean) {
    const h = this.held!, d = this.now!, O = this.O, t0 = performance.now();
    if (into && !this.kinds.open(d)) { this.cool = 1.5; this.close(); return; }
    this.busy = into ? 'in' : 'out';
    this.shells.before(d, into);
    const by = this.pass(d, into);
    this.soft?.pass(by);
    try {
      if (into) { this.budget.rank('now'); this.kinds.lend(h, d.door); await O.enterVia(h.id, {}, d.e); }
      else await this.base.serial(() => O.leave(d.exit));
    } catch (e) { console.warn('[inwalk]', e); }
    this.kinds.unlend();
    this.stats.crossMs = performance.now() - t0;
    const live: Live | null = O.live, ok = this.held === h && (into ? !!live && live === h.live : !live && h.state === 'ready');
    if (!ok) {
      this.shells.failed();
      this.stats.fallbacks++;
      this.unfit.add(h.id);
      this.release(); this.close();
      this.busy = null;
      const p = O.inside ? d.way.b : d.way.a;
      if (d.way.guide ? this.fitter.lost(d) : gap(this.P.position, d.way.m) < Math.max(1.5, d.way.out)) void this.ctx.services.player.teleport(p.x, p.z, undefined, p.y);
      return;
    }
    this.busy = null;
    refreshQueries(this.ctx.physics);
    d.way.side = into ? -1 : 1;
    this.shells.arrive();
    const up = this.lane.settle();
    if (up) { this.P.position.y += up; if (this.P.prev) this.P.prev.y += up; this.soft?.lift(up); }
    if (into) sink(this.P.body, d.in.y, this.terrain, d.way.b);
    this.P.safe = { ...(into ? d.way.b : d.way.a) };
    this.still = -1;
    if (into) { this.kept.end(); h.arrived(); this.stats.entered++; this.idle = -1; }
    else {
      this.stats.left++; this.idle = 0; this.level = 'near';
      this.P.body.underground = false;
      this.settled(h); this.budget.rank('near');
      this.kept.judge(this.budget.fitsKept());
    }
    if (d.way.guide) { this.fitter.crossed(d, into); if (into) this.fitter.offer(this.doors, h.live?.off); this.leadBest = Infinity; this.leadStuck = 0; this.soft?.shift(this.fitter.shift); }
    this.soft?.crossed(into, this.P.position);
    if (this.soft?.fading) { quiet(this.ctx.renderer); fieldLater(this.ctx) }
  }

  steer(dt: number) {
    const P = this.P, W = this.wish, d = this.now;
    W.x = P.wishX; W.z = P.wishZ; W.speed = P.wishSpeed; W.seen = true;
    if (!d) return;
    if (d.way.guide) { const l = this.fitter.steer(d, W, this.lead, dt); if (l === null && (this.lead < 0) !== this.inside) { this.lead = 0; this.handOver(d); } else this.lead = l ?? 0; return; }
    const w = d.way, q = onWay(w, P.position.x, P.position.z);
    if (!this.lead) {
      if (!w.armed || w.held || W.speed <= 0) return;
      const side = this.inside ? -1 : 1, end = this.inside ? -w.in : w.out;
      if (-(W.x * w.nx + W.z * w.nz) * side < 0.4 || (side > 0 && w.span)) return;
      const off = q.s - middle(w, end);
      if (Math.abs(off) <= d.half) return;
      const run = Math.max(0.3, (q.t - end) * side), e = pointOn(w, end - side * 0.3, middle(w, end) + Math.sign(off) * d.half * 0.5);
      const dx = e.x - P.position.x, dz = e.z - P.position.z, n = Math.hypot(dx, dz) || 1, k = Math.max(0, Math.min(1, 1.4 - run / 2));
      const x = W.x + (dx / n - W.x) * k, z = W.z + (dz / n - W.z) * k, m = Math.hypot(x, z) || 1;
      P.wishX = x / m; P.wishZ = z / m;
      return;
    }
    if (w.deep && w.held && w.side > 0 && this.lead < 0) { P.wishX = -w.nx; P.wishZ = -w.nz; P.wishSpeed = LEAD; P.strafe = 0; return; }
    const dir = this.lead, left = (dir < 0 ? w.in : w.out) + 0.35 - q.t * dir;
    this.leadFor += dt;
    if (left <= 0) { this.lead = 0; if (!W.speed) P.wishSpeed = 0; return; }
    if (left < this.leadBest - 0.05) { this.leadBest = left; this.leadStuck = 0; } else this.leadStuck += dt;
    if (this.leadStuck > 0.8 || this.leadFor > 5) {
      this.lead = 0; P.wishSpeed = 0;
      if ((dir < 0) !== this.inside) this.handOver(d);
      return;
    }
    const near = dir < 0 ? w.out : -w.in, t = (q.t - near) * -dir > 0.4 ? near : q.t + dir;
    const to = pointOn(w, t, middle(w, t) + (w.held ? (q.s - middle(w, q.t)) * 0.5 : 0));
    const dx = to.x - P.position.x, dz = to.z - P.position.z, n = Math.hypot(dx, dz) || 1;
    P.wishX = dx / n; P.wishZ = dz / n; P.wishSpeed = Math.max(Math.min(W.speed, 4.3), LEAD); P.strafe = 0;
    w.armed = true;
  }

  private handOver(d: Doorway) {
    const O = this.O, inside = this.inside;
    this.stats.fallbacks++; this.cool = 1.5;
    this.close();
    this.base.go(() => (inside ? O.serial(() => O.leave(d.exit)) : O.enterVia(d.b.id, {}, d.e)));
  }

  private walking() {
    const pl = this.ctx.services.player, P = this.P;
    return pl.mode === 'foot' && !pl.vehicle && !pl.dead && !P.lent?.driver && !this.ctx.services.homes?.current;
  }

  tick(dt: number) {
    const pl = this.ctx.services.player, O = this.O, W = this.wish;
    if (!pl) return;
    if (!W.seen) W.speed = 0;
    W.seen = false;
    if (this.busy) return;
    const h = this.held;
    if (this.lent) { if (this.O.fading) return; this.release(); return; }
    if (!this.walking()) {
      this.asked = null; this.quick.rest();
      if (h && h.state !== 'inside') this.release(); else if (this.now) this.close();
      return;
    }
    this.cool -= dt;
    if (h) {
      h.tick(dt);
      if (h.state === 'ready' && this.kept.tend(dt, () => this.settled(h), !!this.now?.way.held || !!this.soft?.fading) === 'drop') { this.later.set(h.id, this.ctx.time + 10); this.release(); return; }
      if (h.state === 'inside' ? O.live !== h.live : !!O.inside) { this.release(); return; }
    }
    if (this.elsewhere()) { this.asked = null; this.lead = 0; if (this.now) this.now.way.armed = false; return; }
    if (!this.asked) this.quick.tick(dt, W.x, W.z, W.speed);
    if ((this.look -= dt) <= 0) { this.look = LOOK; this.tend(LOOK); }
    this.await(dt);
    const A = this.asked;
    if (A && A.wait > 0.15 && !this.now) this.soft?.await({ ...this.gate(A.t), y: A.t.at.y }, this.P.position);
    else if (!A && this.soft?.waiting) this.soft.close();
    if (this.held) this.follow(dt);
  }

  private await(dt: number) {
    const p = this.P.position, W = this.wish, moving = W.speed > 0.3;
    let A = this.asked;
    const c = this.choice.now;
    const atDoor = (t: Threshold) => { const g = this.gate(t), h = { ...g, y: 0, reach: 0 }, a = depth(h, p.x, p.z); return a < 1.8 && a > -1 && Math.abs(aside(h, p.x, p.z)) < (t.e.width ?? 1.4) / 2 + 0.6; };
    if (!A) {
      const h = this.held;
      if (!c || !h || (h.state === 'ready' && !h.engine?.pending) || h.state === 'inside' || !moving || this.cool > 0 || !atDoor(c)) return;
      const g = this.gate(c);
      if (-(W.x * g.nx + W.z * g.nz) < 0.6) return;
      A = this.asked = { t: c, wait: 0, pushed: 0, idle: 0 };
    }
    const h = this.held?.id === A.t.b.id ? this.held : null;
    A.wait += dt;
    if (A.old) { if (gap(p, A.t.at) > 7) { this.asked = null; return; } }
    else {
      const g = this.gate(A.t), toward = moving ? -(W.x * g.nx + W.z * g.nz) : 0;
      if (toward > 0.4) { A.pushed += dt; A.idle = 0; } else A.idle += dt;
      if (!atDoor(A.t) || (moving && toward < 0.2 && A.idle > 0.1) || (!moving && A.pushed < MEANT && A.idle > 0.15)) { this.asked = null; return; }
    }
    let hopeless = !h;
    if (h?.state === 'ready') {
      const d = this.doorOf(A.t);
      if (d && this.open(d, false)) {
        this.asked = null;
        if (A.old || !moving) this.startLead(-1); else { this.intent.set(d); d.way.armed = true; }
        catchUp(d.way, p.x, p.z);
        return;
      }
      hopeless = !d;
      if (h.engine?.pending) h.engine.hurry();
    } else h?.hurry();
    if (!hopeless && !h!.quick.givesUp(A.wait, h!.engine?.left)) return;
    this.asked = null; this.cool = 1.5;
    if (!A.old && hopeless) return;
    this.fade(A.t, A.old);
  }

  private tend(dt: number) {
    const O = this.O, pl = this.ctx.services.player, p = pl.position, L = this.budget.limits, m = this.mover;
    if (O.inside || this.asked) return;
    const speed = Math.hypot(pl.velocity.x, pl.velocity.z);
    if (speed > FAST || startupFor(this.ctx.assets).pending) return;
    const e = this.ctx.camera.matrixWorld.elements, n = Math.hypot(e[8], e[10]) || 1, k = Math.min(1, dt / 0.3);
    m.x = p.x; m.z = p.z; m.vx += (pl.velocity.x - m.vx) * k; m.vz += (pl.velocity.z - m.vz) * k; m.lx = -e[8] / n; m.lz = -e[10] / n;
    let h = this.held;
    const cur = this.choice.now;
    if (h) {
      let d = cur ? gap(p, cur.at) : Infinity;
      for (const q of this.doors) d = Math.min(d, Math.hypot(q.out.x - p.x, q.out.z - p.z));
      if (this.idle >= 0) this.idle += dt;
      if (d > (this.large?.keep(h, L.keep) ?? L.keep) || (this.idle > L.linger && d > 10) || (h.R && !O.cache.has(h.id))) { this.release(); h = null; }
      else {
        this.level = this.idle >= 0 && d > NEAR + 4 ? 'idle' : 'near';
        this.budget.rank(this.level);
        if (this.idle < 0) h.near(d / Math.max(2.5, speed));
        else if (!this.now) h.engine?.off(this.idle, d);
        if (this.now) return;
      }
    }
    let best: Threshold | null = null, low = Infinity;
    const most = Math.max(L.far, Math.min(FAR, L.keep - 6)), far = reachFromStep(this.steps, p.x, p.z, Math.max(L.far, Math.min(most, speed * WARNING)));
    const wide = Math.max(far, reachFromStep(this.steps, p.x, p.z, this.large?.reach ?? 0));
    for (const t of O.shown.keys()) {
      if (Math.abs(t.at.x - p.x) > wide || Math.abs(t.at.z - p.z) > wide) continue;
      const s = bound(m, this.gate(t), this.large && wide > far ? this.large.far(t, far, m) : far, this.choice.still);
      if (s < low && (t.b.id === h?.id ? !this.kinds.lacks(h, t) && (!this.kinds.apart(h, t) || this.offers(t)) : this.offers(t) && !this.kinds.elsewhere(t, s, m, far, this.choice.still))) { low = s; best = t; }
    }
    if (!best) best = this.quick.marked(most);
    const keeps = !cur || this.idle >= 0 || bound(m, this.gate(cur), this.large ? this.large.holds(cur, most, m) : most, this.choice.still, true) < Infinity || this.quick.holds(cur);
    const next = this.choice.step(dt, speed, best, keeps, (a, b) => a.b.id === b.b.id && (a === b || (!this.kinds.apart(h, a) && !this.kinds.apart(h, b))));
    if (!next) { if (h) this.release(); return; }
    if (next.b.id === h?.id && !this.kinds.apart(h, next)) return;
    const level: Level = 'near';
    if (this.mayWarm && this.budget.mayPlan(level)) this.start(next, level); else { this.choice.set(null); if (h) this.release(); }
  }

  private follow(dt: number) {
    const h = this.held!, P = this.P, W = this.wish, inside = h.state === 'inside';
    if (!inside && h.state !== 'ready') return;
    if (inside && !P.body.underground && !this.now?.way.held) sink(P.body, P.body.feet.y - h.st.y < 1.5 ? Math.min(P.body.feet.y, h.st.y) : P.body.feet.y, this.terrain);
    const moving = W.speed > 0.3 && !((P.swing ?? -1) >= 0);
    if (!this.lead && !this.now?.way.held) {
      const range = OPENS + Math.max(0, W.speed - 4) * 0.4;
      const seen = moving && (inside || this.O.free()) ? pick(this.doors, (d) => this.score(d, inside, range)) : null;
      const close = !!seen && (seen.way.guide ? this.fitter.near(seen, inside) : Math.abs(depth(seen.in, P.position.x, P.position.z)) < (inside ? seen.way.in : seen.way.out) + 0.8);
      const meant = this.intent.step(seen, moving, dt, close);
      if (meant && meant !== this.now && this.cool <= 0 && !this.asked) this.open(meant, inside);
      const d = this.now;
      if (d) {
        const on = meant === d;
        if (on) this.still = Math.min(this.still, 0); else this.still += moving ? dt * 2 : dt;
        d.way.armed = on || (!moving && this.still < LINGER && Math.hypot(P.velocity.x, P.velocity.z) > 0.5 && d.way.armed === true);
      }
    }
    const d = this.now;
    if (!d) return;
    if (this.lane.taken) { this.close(); return; }
    this.lane.keep();
    const w: Way = d.way, f = P.body.feet, t = w.guide ? 0 : depth(d.in, f.x, f.z);
    w.limp = !P.active && !!w.held;
    if (w.held && this.through(d, t, inside)) { if (!(w.guide && this.soft?.blend.awaits())) void this.cross(!inside); return; }
    if (w.held && (inside ? t > d.turn.out : t < d.turn.in)) { void this.cross(!inside); return; }
    if (!this.lead && !w.held && ((w.guide ? this.fitter.gone(d, inside, SHUTS) : gap(f, w.m) > SHUTS + Math.max(w.in, w.out)) || this.still > LINGER + 1.5)) { this.close(); return; }
    this.soft?.update(P.position);
  }

  status() { const h = this.held; return { id: h?.id ?? null, state: h?.state ?? 'none', doors: this.doors.length, open: !!this.now?.way.held, mb: this.budget.stats.mb, blend: this.soft?.stats }; }
}

export default function inwalk(w: WalkIn): Part | null {
  const O = w.owner as unknown as Owner;
  if (w.ctx.config.capture || typeof O.stage !== 'function' || typeof O.load !== 'function') return null;
  const part = new InWalk(w), P = w.ctx.services.player as unknown as Walker, through = P.through;
  if (through) { const steer = through.steer.bind(through); through.steer = (dt) => { steer(dt); if (P.active) part.steer(dt); }; }
  (globalThis as { __inwalk?: InWalk }).__inwalk = part;
  return part;
}
