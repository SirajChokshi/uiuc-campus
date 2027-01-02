import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { ActivityInfo } from '../../api.ts';
import { admits } from '../../free-roam/arrival.ts';
import { hostChosen } from '../../free-roam/arrival-hosts.ts';
import type { Person } from '../../packs/explore/outing.ts';
import { Props, type Prop, type PropKind } from '../../packs/explore/props.ts';
import type { PackHost, Session } from '../../packs.ts';
import type { Thing } from '../../play-real/api.ts';
import { behindCover } from '../../play-story/morning.ts';
import { kit, type Plan } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { adoptPerson } from '../hooks.ts';
import { questWorld, type After, type Keep, type QuestSet, type QuestWorld, type SetOpts } from '../index.ts';
import { castLook, castName, fitsLook } from '../persona.ts';
import type { Stamped } from '../../persona.ts';
import type { ActorOptions, ActorPoint } from '../../../pedestrians/api.ts';

type Make = new (ctx: Ctx, sites: Sites, name: string, at: XZ, yaw: number, look: Appearance) => Person;
type Inner = { mode: string; back: number; then?: () => void; dest: XZ };
const inner = (p: Person) => p as unknown as Inner;
let Maker: Make;
export const lendPeople = (m: Make) => { Maker = m; };

function actorCtx(ctx: Ctx, look: Stamped): Ctx {
  const P = ctx.services.pedestrians, make = P?.spawnActor;
  if (!P || !make) return ctx;
  const pedestrians = Object.create(P, { spawnActor: { value: (at: ActorPoint, yaw: number, o: ActorOptions) => make.call(P, at, yaw, { ...o, appearance: look, gender: look.gender, role: look.role }) } });
  return Object.create(ctx, { services: { value: Object.create(ctx.services, { pedestrians: { value: pedestrians } }) } });
}

const DUE = 35;
const NOTICE = 130;
const SEAT = 90;
const NEAR = 280;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const spot = (p: XZ) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

export interface PropOpts {
  now?: boolean;
  after?: After;
  firm?: boolean;
  id?: string;
}
export interface WhoOpts {
  id?: string;
  pose?: Anim;
  fixed?: boolean;
  keeper?: boolean;
}
export interface Halo { up: number; big: boolean }
export interface Stood { id: string; kind: PropKind; at: XZ; prop: Prop; shown: boolean; seated: boolean; halo?: Halo; lamp?: () => void; settle?: () => void; reseat?: () => void; o: PropOpts }
interface Folk { id: string; p: Person; home: XZ; face: XZ; pose: Anim; t: number; away: number; going: boolean; legs: number; stays: boolean; keeper: boolean; coming?: XZ }

export interface Meeting {
  key: string; activity: string; at: XZ;
  start: XZ;
  folk: number;
  hello?: string;
  stage(g: Grounds): void;
}

export interface GroundsPlan {
  key: string;
  path: XZ[];
  layout?: string;
  stage?(g: Grounds): void;
  veiled?(h: PackHost): boolean;
  covered?(h: PackHost): void;
}

interface Entry { spec: GroundsPlan; g?: Grounds; off?: () => void }
const plans = new WeakMap<object, Entry>();
const live = new Set<Grounds>();
const meetings = new Map<string, Meeting>();
const pending = new Set<() => void>();
let host: PackHost | null = null;

const optsOf = (m: Meeting): SetOpts => ({ key: m.key, area: { at: m.at, r: 6 }, layout: spot(m.at) });

export function meeting(h: PackHost, m: Meeting) {
  host = h; meetings.set(m.activity, m);
  const w = questWorld(h.ctx);
  const open = () => {
    if (w.find(m.key)) { admits(h.ctx, 'set', m.key, 0); return true; }
    const wp = h.ctx.state?.waypoint;
    return admits(h.ctx, 'set', m.key, Math.max(0, gap(m.at, h.here) - 6), wp && hostChosen(h.ctx, m.start, m.at) ? wp : m.at);
  };
  return w.fixture({ ...optsOf(m), activity: m.activity, open, stage: (set) => Grounds.on(w, h, set).gather(m) });
}
export function forgetMeetings(h: PackHost) { host = h; meetings.clear(); pending.clear(); }

export function keeperAt(x: number, z: number) {
  for (const g of live) {
    const m = g.meet;
    if (!m || g.set.held || m.start[0] !== x || m.start[1] !== z) continue;
    const p = g.keeper?.p;
    if (p && !p.gone) return { x: p.at[0], y: p.y, z: p.at[1], there: true };
  }
  return undefined;
}

function take(w: QuestWorld, h: PackHost, spec: GroundsPlan) {
  const at = host?.ctx === h.ctx ? host : h, id = h.active?.id ?? '';
  const path = spec.path.length > 1 ? spec.path : [spec.path[0], spec.path[0]];
  const g = Grounds.on(w, at, w.take({ key: spec.key, area: { path, r: 10 }, layout: spec.layout ?? spot(spec.path[0]) }));
  const m = meetings.get(id);
  if (m) { w.vacate({ at: m.at, r: 4 }); g.also = Grounds.on(w, at, w.take(optsOf(m))); g.also.meet = m; m.stage(g.also); }
  return g;
}

export const grounded = (plan: Plan) => plans.has(plan.steps);

export function inWorld(plan: Plan, spec: GroundsPlan): Plan {
  const e: Entry = { spec };
  plans.set(plan.steps, e);
  const script = (plan.script ??= {}), begin = script.begin, end = script.end;
  script.stage = (w, h, ahead) => {
    const raise = () => { e.off = undefined; e.g = take(w, h, spec); spec.stage?.(e.g); };
    if (ahead && spec.covered) behindCover(plan, () => spec.covered!(h));
    if (spec.veiled?.(h)) return;
    if (ahead || gap(h.here, spec.path[0]) < NEAR) { raise(); return; }
    const a = h.active, check = () => {
      if (h.active !== a) pending.delete(check);
      else if (gap(h.here, spec.path[0]) < NEAR) { pending.delete(check); raise(); }
    };
    pending.add(check);
    e.off = () => { pending.delete(check); };
  };
  script.begin = (s) => {
    e.off?.(); e.off = undefined;
    if (!e.g?.set.held) e.g = take(questWorld(s.ctx), s, spec);
    const g = e.g;
    g.begun = true; if (g.also) g.also.begun = true;
    if (spec.veiled?.(s)) g.veil(() => spec.stage?.(g)); else spec.stage?.(g);
    begin?.(s);
    g.settleIn(s);
  };
  script.end = (s, won) => { if (e.g) e.g.won = won; end?.(s, won); };
  return plan;
}

export function tendGrounds(dt: number) {
  if (pending.size) for (const f of [...pending]) f();
  if (live.size) for (const g of live) g.tend(dt);
}

export class Grounds {
  readonly set: QuestSet;
  readonly w: QuestWorld;
  readonly h: PackHost;
  readonly ctx: Ctx;
  readonly props: Props;
  readonly stood = new Map<string, Stood>();
  private folk = new Map<string, Folk>();
  private byProp = new Map<Prop, Stood>();
  private held = new Set<string>();
  private clock = 0;
  private veiled?: () => void;
  private forced = false;
  private glowing = false;
  private over = false;
  private gathering = false;
  private refill = 0;
  private hailed = false;
  begun = false;
  won = false;
  also?: Grounds;
  meet?: Meeting;
  joined?: (s: Session) => void;

  private constructor(w: QuestWorld, h: PackHost, set: QuestSet) {
    this.w = w; this.set = set; this.ctx = h.ctx; this.h = h;
    this.props = new Props(this.ctx.config?.quality ?? 'high');
    set.root.add(this.props.root);
    live.add(this);
  }
  static on(w: QuestWorld, h: PackHost, set: QuestSet): Grounds {
    const had = set.data.grounds as Grounds | undefined;
    return had && !had.over ? had : (set.data.grounds = new Grounds(w, h, set));
  }
  static of(s: Session | undefined): Grounds | undefined { return s?.plan?.steps ? plans.get(s.plan.steps)?.g : undefined; }

  get claims() { for (const id of this.stood.keys()) if (this.held.has(id)) return true; return false; }
  get here(): XZ { return this.h.here; }
  get sites() { return this.h.sites; }
  get keeper() { for (const q of this.folk.values()) if (q.keeper) return q; return undefined; }
  get people() { return [...this.folk.values()].map((q) => q.p); }

  gather(m: Meeting) {
    this.meet = m; this.gathering = true;
    try { m.stage(this); this.set.done(false); } finally { this.gathering = false; }
  }
  settleIn(s: Session) {
    if (this.veiled) return;
    this.joined?.(s);
    const m = this.also;
    if (m) for (const q of [...m.folk.values()]) if (!m.held.has(q.id) && !q.keeper) m.excuse(q);
  }

  veil(fn: () => void) { this.veiled = fn; }
  unveil() {
    const fn = this.veiled;
    if (!fn) return;
    this.veiled = undefined; this.forced = true;
    try { fn(); for (const s of this.stood.values()) this.show(s); } finally { this.forced = false; }
  }
  private seen(p: XZ, r = 1.5) { return !this.forced && this.w.seen(p, r); }

  prop(kind: PropKind, at: XZ, yaw = 0, color?: number, o: PropOpts = {}): Prop {
    const id = o.id ?? `${kind}@${spot(at)}`;
    if (this.also?.stood.has(id)) return this.also.prop(kind, at, yaw, color, o);
    const mine = this.stood.get(id);
    if (mine && this.held.has(id)) return mine.prop;
    const k: Keep<Stood> = {
      at, size: 1.5, after: o.after ?? 'stay',
      build: () => {
        const prop = this.props.make(kind, this.h.ground(at), yaw, color), d = gap(at, this.here);
        const s: Stood = { id, kind, at: [at[0], at[1]], prop, shown: true, seated: d < SEAT, o };
        this.stood.set(id, s); this.byProp.set(prop, s);
        if (o.firm) Object.defineProperty(prop.o, 'visible', { configurable: true, get: () => s.shown, set() {} });
        if (!o.now && d > DUE && d < NOTICE && this.seen(at)) { s.shown = false; prop.o.visible = false; }
        return s;
      },
      reuse: (s) => {
        s.o = o; s.settle?.(); s.settle = undefined;
        this.unlight(s);
        s.prop.o.visible = true;
        if (s.prop.lamp) { s.prop.lamp.emissiveIntensity = 0; if (color !== undefined) s.prop.lamp.emissive.set(color); }
        const real = this.ctx.services.real, t = real?.find(s.prop.o) as (Thing & { activity: ActivityInfo | null }) | null | undefined;
        if (t && 'object' in t) t.activity = real!.activity();
      },
      rest: (s) => {
        this.held.delete(id);
        s.settle?.(); s.settle = undefined;
        if (!s.shown || !s.prop.o.visible) this.set.release(id, 'now');
      },
      drop: (s) => this.drop(s),
    };
    const s = this.set.keep(id, k);
    this.held.add(id);
    return s.prop;
  }
  private show(s: Stood) { if (!s.shown) { s.shown = true; s.prop.o.visible = true; } }
  private drop(s: Stood) {
    this.unlight(s);
    this.ctx.services.real?.find(s.prop.o)?.remove();
    s.prop.o.removeFromParent();
    this.stood.delete(s.id); this.byProp.delete(s.prop); this.held.delete(s.id);
  }
  remove(p: Prop | undefined) { const s = p && this.byProp.get(p); if (s) this.set.release(s.id, 'now'); }
   
  reseats(p: Prop, fn: () => void) { const s = this.byProp.get(p); if (s) s.reseat = fn; }
  settles(p: Prop, fn: () => void) { const s = this.byProp.get(p); if (s) s.settle = fn; }
  retain(ok: (s: Stood) => boolean) {
    for (const s of [...this.stood.values()]) if (!this.held.has(s.id) && ok(s)) this.prop(s.kind, s.at, 0, undefined, s.o);
  }
  sweep() { for (const s of [...this.stood.values()]) if (!this.held.has(s.id)) this.set.release(s.id, 'leave'); }

   
  light(p: Prop, power: number, halo?: Halo, lamp?: { up: number; power: number; range: number }) {
    const s = this.byProp.get(p);
    if (p.lamp) p.lamp.emissiveIntensity = power;
    if (!s) return;
    this.show(s);
    this.unlight(s);
    s.halo = halo;
    if (lamp) {
      for (const q of this.stood.values()) if (q.lamp) { q.lamp(); q.lamp = undefined; }
      s.lamp = this.ctx.services.env?.addLamp(this.h.ground(s.at, lamp.up), '#ffa94d', lamp.power, lamp.range);
    }
  }
  private unlight(s: Stood) { s.halo = undefined; s.lamp?.(); s.lamp = undefined; }

  private paint() {
    const cam = this.ctx.camera, G = this.props.glow;
    if (!cam) return;
    let any = false;
    for (const s of this.stood.values()) if (s.halo) { any = true; break; }
    if (!any && !this.glowing) return;
    G.begin(cam);
    const night = this.set.held ? 1 : Math.min(1, Math.max(0, this.ctx.services.env?.night ?? 1));
    if (any && night > 0.02) for (const s of this.stood.values()) {
      const l = s.halo, o = s.prop.o.position;
      if (!l || Math.abs(o.x - cam.position.x) + Math.abs(o.z - cam.position.z) > 160) continue;
      const y = o.y + l.up;
      G.add(o.x, y, o.z, l.big ? 2.4 : 1.2, 0xffa94d, 0.5 * night);
      if (l.big) G.add(o.x, y - 1.45, o.z, s.lamp ? 7 : 10, 0xff8a3a, (s.lamp ? 0.3 : 0.42) * night, true);
      else G.add(o.x, o.y + 0.15, o.z, 4.5, 0xff8a3a, 0.3 * night, true);
    }
    G.end();
    this.glowing = any;
  }

   
  slot(name: string, n: number) { return n ? `${name}#${n}` : name; }
  person(name: string, at: XZ, asked: Appearance, face: XZ = this.here, o: WhoOpts = {}): Person {
    const look = castLook(asked, { name, role: o.keeper ? 'host' : 'client' }, this.ctx.services.characters), id = `who:${o.id ?? name}`;
    if (this.also?.folk.has(id)) return this.also.person(name, at, look, face, o);
    const had = this.folk.get(id);
    if (had && this.held.has(id)) return had.p;
    const home = this.sites.blocked(at, 0.5) ? this.sites.open(at, 12, 0.6) : at;
    const f = this.set.keep<Folk>(id, {
      size: 1, at: (q) => q.p.at, after: 'stay', blocks: false,
      alive: (q) => !q.p.gone && q.p.actor?.state !== 'removed',
      build: () => {
        const from = o.fixed || this.gathering ? null : this.cover(home);
        const p = new Maker(actorCtx(this.ctx, look), this.sites, castName(name, look), from ?? home, kit.yawTo(from ?? home, from ? home : face), look);
        (p as unknown as { ctx: Ctx }).ctx = this.ctx;
        const q: Folk = { id, p, home, face, pose: o.pose ?? 'idle', t: 0, away: 0, going: false, legs: 0, stays: false, keeper: !!o.keeper };
        this.steer(q);
        if (from) q.coming = home;
        p.stand(face, q.pose);
        return q;
      },
      reuse: (q) => {
        if (!fitsLook(q.p.actor ?? q.p.body ?? {}, look)) { this.part(q); return false; }
        q.p.update(0);
        const d = gap(q.p.at, q.home);
        if (d > 4 && !q.coming) {
          if (!this.seen(q.p.at, 1) && !this.seen(q.home, 1)) q.p.jump(q.home);
          else if (d < 45 && !o.fixed) q.coming = q.home;
          else { this.part(q); return false; }
        }
        q.going = false; q.t = 0;
        if (!this.gathering) q.p.stand(face, o.pose ?? q.pose);
      },
      rest: (q, won) => {
        this.held.delete(id);
        q.stays = q.keeper || this.gathering;
        if (q.stays) { if (!this.gathering) { q.coming = gap(q.p.at, q.home) > 3 ? q.home : undefined; q.p.stand(q.face, q.pose); this.own(q, null); } return; }
        q.t = won ? 3 + Math.random() : 0.8; q.away = 0; q.going = false; q.legs = 0;
        this.halt(q);
        const i = inner(q.p);
        if (i.mode !== 'stand' || !i.back) q.p.stand(won ? this.here : undefined);
      },
      idle: (q, dt) => this.idle(q, dt),
      drop: (q) => { if (q.id !== id) return; this.forget(q); q.p.remove(); },
    });
    this.folk.set(id, f); this.held.add(id);
    return f.p;
  }
  private own(q: Folk, a: ActivityInfo | null) {
    const who = q.p.actor ?? q.p.body;
    if (who) this.ctx.services.real?.person(who, { role: 'host', activity: a });
  }
  private forget(q: Folk) { if (this.folk.get(q.id) === q) { this.folk.delete(q.id); this.held.delete(q.id); } }

  private steer(q: Folk) {
    const p = q.p, stand = p.stand.bind(p), walk = p.walk.bind(p), follow = p.follow.bind(p), jump = p.jump.bind(p);
    p.walk = (...a) => { q.coming = undefined; walk(...a); };
    p.follow = (...a) => { q.coming = undefined; follow(...a); };
    p.jump = (to) => { const c = q.coming; q.coming = undefined; jump(to); if (c) stand(q.face, q.pose); };
    p.stand = (face, pose) => {
      const to = q.coming;
      if (!to) { stand(face, pose); return; }
      const arrive = () => { if (q.coming === to) { q.coming = undefined; stand(face, pose); } };
      if (inner(p).mode === 'walk' && inner(p).dest === to) inner(p).then = arrive;
      else walk(to, 2.6, arrive);
    };
  }
  private halt(q: Folk) { if (q.coming) { q.coming = undefined; q.p.stand(); } }

  private cover(at: XZ): XZ | null {
    if (!this.ctx.services.pedestrians?.spawnActor || gap(at, this.here) > 100 || !this.seen(at, 1)) return null;
    const me = this.here;
    for (const r of [12, 16, 22, 28]) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, q: XZ = [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r];
      if (gap(q, me) < 10 || this.seen(q, 1.5) || this.sites.blocked(q, 0.6) || this.sites.onRoadway(q)) continue;
      if (this.sites.clearLine(q, at) && !this.sites.fenced(q, at)) return q;
    }
    return null;
  }
  private part(q: Folk) {
    this.forget(q);
    const a = q.p.actor;
    if (a && this.adopts) { this.halt(q); inner(q.p).then = undefined; q.p.actor = null; q.p.gone = true; this.w.letGo(a); return; }
    const id = `${q.id}~${++this.parted}`;
    q.id = id; q.keeper = false;
    this.folk.set(id, this.set.keep<Folk>(id, { ...this.leaving(), build: () => q }));
    this.set.release(id);
  }
  private parted = 0;
  private leaving(): Omit<Keep<Folk>, 'build'> {
    return {
      size: 1, at: (f) => f.p.at, after: 'stay', blocks: false,
      alive: (f) => !f.p.gone && f.p.actor?.state !== 'removed',
      rest: (f) => { f.stays = false; f.t = 0.5; f.away = 0; f.going = false; f.legs = 0; this.halt(f); },
      idle: (f, dt) => this.idle(f, dt),
      drop: (f) => { this.forget(f); f.p.remove(); },
    };
  }
  private excuse(q: Folk) { this.set.release(q.id); }
  private get adopts() { return !!(this.ctx.services.pedestrians as { adopt?: unknown } | undefined)?.adopt; }
  private gone(q: Folk) { this.forget(q); q.p.remove(); }

  private idle(q: Folk, dt: number) {
    const p = q.p;
    p.update(dt);
    if (q.stays) return;
    if ((q.away += dt) > 1.5 && (q.going || !this.adopts) && gap(p.at, this.here) > 15 && !this.seen(p.at, 3)) { this.gone(q); return; }
    if ((q.t -= dt) > 0) return;
    if (!q.going) {
      q.going = true;
      const a = p.actor;
      if (a && this.adopts && adoptPerson(this.ctx, a)) { p.actor = null; this.gone(q); return; }
    }
    q.t = 25; q.legs++;
    const me = this.here, d = gap(p.at, me) || 1, turn = (q.legs % 2 ? 0.5 : -0.5) * (q.legs > 1 ? 1 + (q.legs % 3) * 0.6 : 0.6);
    const dx = (p.at[0] - me[0]) / d, dz = (p.at[1] - me[1]) / d, c = Math.cos(turn), s = Math.sin(turn);
    const to = this.sites.open([p.at[0] + (dx * c - dz * s) * 45, p.at[1] + (dx * s + dz * c) * 45], 15, 0.5);
    p.walk(to, 1.5, () => { q.t = gap(p.at, to) > 5 ? 4 : 0.5; });
  }

  tend(dt: number) {
    if (!this.set.root.parent && this.ctx.scene) { this.dispose(); return; }
    this.paint();
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.25;
    const me = this.here;
    for (const s of this.stood.values()) {
      const d = gap(s.at, me);
      if (!s.shown && (d < DUE || d > NOTICE + 20 || !this.seen(s.at))) this.show(s);
      if (!s.seated && d < SEAT) {
        s.seated = true;
        const o = s.prop.o, y = this.h.ground(s.at).y, off = Math.abs(y - o.position.y);
        if (off > 0.02 && off < 6) o.position.y = y;
        s.reseat?.();
      }
    }
    if (this.set.held && !this.begun) for (const q of this.folk.values()) q.p.update(0.25);
    if (this.meet && !this.set.held) this.host(this.meet, me);
  }
  private host(m: Meeting, me: XZ) {
    const d = gap(m.at, me), k = this.keeper;
    if (d > 30) this.hailed = false;
    else if (k && m.hello && !this.hailed && d < 11 && !this.h.active && !this.h.car) {
      this.hailed = true;
      k.p.face(me); k.p.gesture('wave', 2); k.p.say(m.hello);
    }
    if ((this.refill -= 0.25) > 0) return;
    this.refill = 2;
    let n = 0; for (const q of this.folk.values()) if (q.stays) n++;
    if (n < m.folk && !this.h.active && d > 30 && !this.seen(m.at, 4)) { this.w.take(optsOf(m)); this.gather(m); }
  }
  done() {
    this.begun = false; this.veiled = undefined; this.joined = undefined;
    if (this.also) { this.also.begun = false; this.also.hailed = true; }
    if (!this.ctx.services.questWorld) { this.set.done(this.won); this.also?.set.done(this.won); }
  }
  private dispose() {
    this.over = true; live.delete(this);
    for (const s of [...this.stood.values()]) this.drop(s);
    this.props.dispose();
  }
}
