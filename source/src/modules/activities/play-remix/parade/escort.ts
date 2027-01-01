import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { CHANT, swingNeed } from '../../njobs/paradefans.ts';
import { judged, type Part } from '../../nplay/goals.ts';
import type { Session } from '../../packs.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../packs/jobs/panel.ts';
import { tempo } from '../../packs/jobs/procession.ts';
import { at, local } from '../../packs/jobs/roads.ts';
import { clamp, hardness } from '../../packs/jobs/rules.ts';
import { inView, Shift, shuffled, type Fader, type Figure, type Setup } from '../../packs/jobs/shift.ts';
import type { ThingOpts } from '../../play-real/api.ts';
import { enrolled, held, roster } from '../../play-real/jobs/enrol.ts';
import { kit } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import type { Casting, PilotHint, Probed } from '../job.ts';
import { GOLD, MARSHAL, type Act, type Cast, type Drive, type Float, type ForkKind, type Host, type Incident, type Kind, type Result, type Spot } from './api.ts';
import { RoofGun } from './cannon.ts';
import { AMMO, Defense, type Guarded } from './defense.ts';
import { FleetHud, type FloatCell } from './hud.ts';
import { Looks, Sounds, type Sound, type FloatLook, type Look, type RideLook, type Who } from './looks.ts';
import { Scenery } from './scenery.ts';
import type { Cannon, CrowdView, Mark, Pickup, RivalFloat } from './api.ts';
import { fanIdle, fanJoy, fanLook, type Crowd } from './crowds.ts';
import { debug } from './debug.ts';
import { placeAt } from './places.ts';
import { AHEAD, remember, SPACING, together, type Leg, type ParadePlan, type Planned } from './plan.ts';
import { Body, clearance, Driver, type Ground } from './rail.ts';
import { kerbSpots, onRoute, smooth, wayBetween } from './route.ts';
import { Patience, ramp } from '../../play-patience/patience.ts';
import { BUMPS, Crowd as Nerves, FANS_SAY, MARSHAL_SAYS, severity, speak, sting, witnessed } from './temper.ts';
import { floatsBreak, incidentAllowed, PARADE_WORDS, paradeAllows, paradeFights } from '../../peaceful-missions/jobs/parade.ts';
import { awaits, beaten, FAILED, neglect, gathering, keeping, Mood, payShare, score } from './rules.ts';
import { castNameFor, driverLook, keepLook, seatDriver } from '../persona.ts';

const ROAR: [string, string][] = [['cheer', 'horn_double'], ['applause', 'horn'], ['cheer', 'whistle'], ['bowl_roar', 'horn_double']];
const LAGS = ['Where’d you go? The float misses you.', 'The parade is over here! Follow the drums.', 'An escort usually escorts something!'];
const MISSED = ['Tough crowd. Or you. Mostly you.', 'They came all this way for a wave!', 'Crickets. Actual crickets.'];
const GLORY = ['What a parade! I’m tearing up. It’s glitter.', 'Best parade ever. Don’t tell last year’s.'];
const pct = (v: number) => `${Math.round(v * 100)}%`;

class Cart implements Guarded {
  hp = 1; pranked = false; bare = false; out = false; hitAt = -9; look: FloatLook; mess?: THREE.Object3D; top?: Pickup;
  v: Vehicle; name: string; s: number; speed = 0; away = false; crew: Figure[] = [];
  body: Body; rail?: Driver; give = 0; late = false; home?: 'way' | 'route'; seats: Rider[] = [];
  constructor(body: Body, name: string, s: number, look: FloatLook) { this.body = body; this.v = body.v; this.name = name; this.s = s; this.look = look; }
  get at() { return this.body.at; }
  get yaw() { return this.body.yaw; }
  seat() {
    seat(this.seats, this.look, this.at, this.yaw, this.body.y);
  }
}

type Rider = { f: Figure; turn: number;   busy?: boolean };
function seat(list: Rider[], look: FloatLook, p: XZ, yaw: number, y: number) {
  list.forEach((c, n) => {
    const q = look.spot(n);
    c.f.p = local(p, yaw, -q.z, q.x); c.f.yaw = yaw + (q.yaw ?? c.turn);
    c.f.ch.object.position.set(c.f.p[0], y + q.y, c.f.p[1]);
    c.f.ch.object.rotation.y = c.f.yaw;
  });
}

type Role = 'trouble' | 'fork' | 'finale';
let marks = 0;

class Live implements Host {
  e: Escort; id: string; spot: Spot; role: Role; inc!: Incident; start: number; limit: number; kind?: Kind;
  state: 'staged' | 'on' | 'over' = 'staged'; age = 0; k = 1; stop: number | null = null; free = false; marked = false;
  figs: Figure[] = []; private props: THREE.Object3D[] = []; private offs: (() => void)[] = [];
  borrowed: Cart[] = []; cars: Vehicle[] = []; rails: Driver[] = [];
  constructor(e: Escort, id: string, spot: Spot, role: Role, start: number, limit: number, kind?: Kind) { this.e = e; this.id = id; this.spot = spot; this.role = role; this.start = start; this.limit = limit; this.kind = kind; }
  get sh() { return this.e as unknown as Shift<unknown>; }
  get roads() { return this.e.c.roads; }
  get rng() { return this.e.rng; }
  get level() { return this.e.level; }
  get hard() { return hardness(this.e.level); }
  get path() { return this.e.path; }
  get here() { return this.e.here; }
  get pos() { return this.e.pos; }
  get floats(): Float[] { return this.e.carts.filter((c) => !c.out); }
  get lead(): Float { return this.e.lead; }
  get spirit() { return this.e.spirit.value; }
  get near() { return this.e.off <= 0; }
  get tags() { return this.e.tags; }
  get history() { return this.e.history; }
  on(s: number, side = 0) { return onRoute(this.e.path, s, side); }
  place(p: XZ) { return placeAt(this.e.s.sites, p); }
  kerb(s: number, n: number) { return kerbSpots(this.e.s.sites, this.e.path, s, n); }
  way(a: XZ, b: XZ) { return wayBetween(this.e.s.sites, a, b); }
  along(s: number, path?: Path) { return this.e.along(s, path); }
  drive(goal: XZ, o?: Drive) { return this.e.drive(goal, o); }
  seen(p: XZ) { return dist(p, this.here) < 60 || inView(this.e.s.ctx, p, 200); }
  mood(d: number) { if (this.state !== 'over') this.e.spirit.add(d); }
  pace(k: number) { this.k = k; }
  get looks() { return this.e.looks; }
  sfx(s: Sound, volume = 1, p?: XZ) { this.e.snd.play(s, volume, p && this.e.s.ground(p, 1.5)); }
  get healthy(): Float[] { return this.e.healthy; }
  get bite() { return this.e.L.t.bite; }
  private gunFor?: Cannon;
  get cannon(): Cannon {
    const g = this.e.gun, offs = this.offs;
    return (this.gunFor ??= {
      get ammo() { return g.ammo; }, get max() { return g.max; }, get range() { return g.range; }, get aim() { return g.aim; },
      target: (m: Mark) => { const off = g.target(m); offs.push(off); return off; },
      refill: (n?: number) => g.refill(n), keys: (m?: Mark) => g.keys(m),
    });
  }
  dealt = 0;
  hurt(f: Float, a: number, why?: string) { if (this.state !== 'over' && floatsBreak()) { this.dealt += a * this.bite; this.e.guard.hurt(f as Cart, a, why); } }
  repair(f: Float, a: number) { this.e.guard.repair(f as Cart, a); }
  prank(f: Float, on = true) { if ((this.state !== 'over' && floatsBreak()) || !on) this.e.guard.prank(f as Cart, on); }
  knock(f: Float, to?: XZ) { if (!floatsBreak()) return null; const c = f as Cart; return this.e.guard.knock(c, to ?? local(c.at, c.yaw, -9, 3)); }
  pickup(look: Look, p: XZ, take: () => void, o: { color?: string; r?: number; label?: string; keep?: boolean } = {}) {
    let off = () => {};
    const it = this.e.guard.pickup(look, p, () => { off(); take(); }, { ...o, owner: o.keep ? undefined : this });
    if (o.label) {
      off = this.mark(p, o.label, o.color);
      const rm = it.remove; it.remove = () => { off(); rm(); };
    }
    return it;
  }
  crate(p: XZ) { return this.e.crate(p, this.role === 'finale' ? this : undefined); }
  get crowds() { return this.e.views(); }
  sway(c: CrowdView, k: number) { this.e.sway(c, k); }
  claim(c: CrowdView) { const q = this.e.crowdOf(c); if (q) { q.claimed = true; this.offs.push(() => { q.claimed = false; if (!q.done && this.state === 'over' && q.sway !== undefined) q.done = 'passed'; }); } }
  get forking() { return !!this.e.L.fork && this.e.chosen < 0; }
  get halt() { return this.forking ? this.e.L.fork!.s - 165 : (this.e.leg.finale?.spot.s ?? this.e.path.length - 160) - 5; }
  get busy() { return this.e.live.some((l) => l !== this && l.state === 'on'); }
  get held() { return this.e.live.some((l) => l !== this && l.state === 'on' && l.stop !== null && l.stop - this.e.lead.s < 25); }
  get standing() { return this.e.standing; }
  shift(d: number) { this.e.standing = clamp(this.e.standing + d, -1, 1); }
  dress(look: Look, p: XZ, yaw = 0, thing?: ThingOpts, spare?: string) {
    const fixed = (look === 'arch' || look === 'bunting') && this.e.looks.own(look);
    const enrol = () => { if (fixed) this.e.looks.span(o, this.e.path.sample(this.e.path.project(p).s).width); else if (this.state !== 'over') roster(this.e.s.ctx)?.prop(o, { kind: 'scenery', what: look, activity: this.e.s.activity, ...thing }); };
    let placed = false;
    const o = this.e.looks.make(look, Math.abs(p[0] * 13 + p[1]), () => { if (placed) enrol(); }, spare);
    this.e.scene.place(o, p, yaw); this.props.push(o); placed = true;
    if (look === 'foam') this.e.looks.lay(o, (x, z) => this.e.s.ground([x, z]).y);
    if (o.children.length) enrol();
    return o;
  }
  wear(look: Look, on: THREE.Object3D, x = 0, y = 0, z = 0) { const o = this.e.looks.make(look); o.position.set(x, y, z); on.add(o); return o; }
  cast(who: Who, p: XZ, yaw: number, anim: Anim = 'idle', c?: Cast) {
    if (who === 'prankster' && !paradeAllows('raider')) return null;
    const f = this.person(p, yaw, this.e.looks.person(who, Math.floor(this.rng() * 1e6), c?.name), anim, c ?? (who === 'prankster' ? { role: 'foe', name: 'Kazoo prankster', judge: () => true } : undefined));
    if (f) this.e.looks.equip(who, f.ch);
    return f;
  }
  raider(r: RideLook, path: Path, cruise: number) {
    if (!paradeAllows('raider')) return null;
    const q = this.e.looks.ride(r), d = this.rail(q.kind, path, cruise, q.o), sit = d && this.e.looks.cover(r, d.v);
    if (d && sit) {
      const f = this.cast('prankster', d.at, d.v.yaw);
      if (f) { f.carried = true; const put = sit(f.ch); d.after = () => { put(); f.p = d.at; }; put(); }
    }
    return d;
  }
  rivalFloat(path: Path, cruise: number, riders = 2): RivalFloat | null {
    if (!paradeAllows('rival-float')) return null;
    const r = this.rail('pickup', path, cruise, { color: '#7b3fe4' });
    if (!r) return null;
    r.v.unoccupied = true; const l = this.e.looks.float('rival', r.v);
    if (l.real) this.e.looks.mount('trailBanner', r.v);
    const crew = this.e.riders('rival', r.at, r.v.yaw, riders); r.after = () => seat(crew, l, r.at, r.body.yaw, r.body.y); r.after();
    return Object.defineProperties(r, { deck: { get: () => l.deck }, riders: { value: crew.map((c) => c.f) }, shell: { value: l.root }, spot: { value: (n: number) => l.spot(n) }, battered: { value: (on: boolean) => l.setPranked(on) } }) as unknown as RivalFloat;
  }
  unseen(p: XZ, fn: () => void) { this.offs.push(this.e.scene.unseen(p, () => { if (this.state !== 'over') fn(); })); }
  stretch(a: number, b: number) { const L = this.e.path.length, lo = clamp(Math.min(a, b), 0, L - 5), hi = clamp(Math.max(a, b), lo + 5, L), p = kit.trim(this.e.path, lo, hi); return b < a ? new Path([...p.points].reverse()) : p; }
  hold(s: number | null) { this.stop = s; }
  excused(on: boolean) { this.free = on; }
  borrow(f: Float, path: Path) {
    const c = f as Cart;
    if (c.away && !c.rail && this.borrowed.includes(c)) return this.take(c, path);
    if (c.away || c.out || this.e.line.length < 2) return null;
    return this.take(c, path);
  }
  private take(c: Cart, path: Path) {
    c.away = true; c.home = undefined;
    const r = (c.rail = new Driver(c.body, this.e.ground, path, 0));
    r.speed = c.speed; r.after = () => { c.speed = r.speed; c.seat(); };
    if (!this.borrowed.includes(c)) this.borrowed.push(c);
    return r;
  }
  rejoin(f: Float) { this.borrowed = this.borrowed.filter((c) => c !== f); this.e.rejoin(f as Cart); }
  stray(p: XZ, yaw: number) {
    const c = this.e.makeCart(p, yaw, this.e.lead.s, this.e.carts.length);
    if (c) { c.away = c.late = true; this.borrowed.push(c); }
    return c;
  }
  cheer(f: Float = this.e.lead) { this.e.cheerCrew(f); }
  person(p: XZ, yaw: number, look: Appearance, anim: Anim = 'idle', cast?: Cast) {
    if (cast?.role === 'foe' && !paradeAllows('raider')) return null;
    const f = this.e.cast(p, yaw, look, anim, 'idle', cast);
    if (f) this.figs.push(f);
    return f;
  }
  lost(f: Figure | null | undefined) { return !f || !this.e.stage.figs.has(f) || held(f.ch); }
  car(kind: VehicleKind, p: XZ, yaw: number, o: SpawnOpts = {}) {
    const v = this.e.car(kind === 'taxi' ? 'sedan' : kind, p, yaw, o);
    if (v) this.cars.push(v);
    return v;
  }
  rail(kind: VehicleKind, path: Path, cruise: number, o: SpawnOpts = {}) {
    const q = onRoute(path, 0), v = this.car(kind, q.at, q.yaw, { driver: 'ai', ...o, kinematic: true });
    if (!v) return null;
    const r = new Driver(new Body(v, this.e.ground), this.e.ground, path, cruise);
    this.rails.push(r); this.e.rails.push(r);
    return r;
  }
  prop(name: string, p: XZ, yaw = 0, thing?: ThingOpts) {
    const l = this.e.looks.named(name);
    if (l && this.e.looks.ids(l).length) return this.dress(l, p, yaw, thing);
    const o = this.e.put(name, p, yaw); this.props.push(o);
    if (thing) roster(this.e.s.ctx)?.prop(o, { activity: this.e.s.activity, ...thing });
    return o;
  }
  model(id: string, p: XZ, yaw = 0, o: { spare?: string; thing?: ThingOpts } = {}) {
    const l = this.e.looks.named(id);
    return l ? this.dress(l, p, yaw, o.thing, o.spare) : this.e.scene.place(new THREE.Group(), p, yaw);
  }
  mark(p: XZ | (() => XZ), label: string, color = WARN, _icon?: Icon) {
    const off = this.e.s.marker({ id: `jobs-parade-${++marks}`, at: p, kind: 'target', icon: 'target', label, color });
    let on = true;
    const f = () => { if (on) { on = false; off(); } };
    this.offs.push(f);
    return f;
  }
  later(t: number, fn: () => void) { this.e.later(t, () => { if (this.state !== 'over') fn(); }); }
  done(r: Result) { if (this.state === 'on') this.e.settle1(this, r); }

  close(r: Result | null) {
    if (this.state === 'over') return;
    this.state = 'over';
    try { this.inc.end?.(r); } catch (err) { console.warn('[parade] end', this.id, err); }
    for (const f of this.offs) f();
    this.e.guard.clear(this);
    this.k = 1; this.stop = null;
    if (!r) return;
    for (const c of this.borrowed) if (!c.out && !c.late || (r.score >= FAILED)) this.e.rejoin(c);
    this.borrowed = [];
    if (this.role === 'finale') return;
    for (const f of this.figs) if (this.e.stage.figs.has(f)) { if (!f.carried && !f.each && !f.goal) this.e.dismiss(f, r.score >= FAILED ? 'wave' : 'idle'); else this.e.scene.leave({ kind: 'person', f }); }
    for (const v of this.cars) this.e.scene.leave({ kind: 'car', v });
    for (const o of this.props) if (o.parent) this.e.scene.leaveProp(o);
  }
}

export class Escort extends Shift<ParadePlan> implements Probed {
  spirit: Mood; carts: Cart[] = []; rails: Driver[] = []; ground: Ground;
  leg: Leg; path: Path; speeds: number[] = []; crowds: Crowd[] = [];
  pos: number; off = 0; chosen = -1; cheered = 0;
    met = 0; lined = 0;
  tags = new Set<string>(); history: { id: string; variant: string; score: number }[] = [];
  live: Live[] = []; pending?: Casting;
  looks: Looks; scene: Scenery; gun: RoofGun; guard: Defense; standing = 0; hud: FleetHud; snd: Sounds;
  private queue: Planned[] = []; private forkKind?: ForkKind; private forkLive?: Live; private finale?: Live; private finaleScore = 1; private over = false;
  private drums?: Fader; private murmur?: Fader; private astray = 0; private sinking = false; private bumpAt = -9; private sweep = 0; private redraw = 0; private ticks = 0; private focus?: Live; private waited = 0; private grace = 0; private told = false; private doomed = false; private gained = 0; private surge = 0; private after?: { mine: Vehicle[]; until: number };

  constructor(s: Session, c: Setup<ParadePlan>, v: Vehicle, fork?: ForkKind, models: string[] = [], looks: Look[] = []) {
    super(s, c, v);
    this.verb = 'escort car'; this.spirit = new Mood(c.plan.t); this.pos = c.plan.seat; this.forkKind = fork;
    this.leg = c.plan.legs[0]; this.path = this.leg.path;
    this.ground = { y: (p) => this.s.ground(p).y, player: () => this.ride };
    s.cleanup(() => this.shut());
    for (const id of models) if (s.ctx.assets?.get?.(id)) s.ctx.assets.gltf(id, 1).catch(() => null);
    const me = this as unknown as Shift<unknown>;
    this.looks = new Looks(s.ctx, !this.low); this.looks.preload(['crate', 'repair', 'balloons', 'flag', 'bunting', 'snackCart', 'barrier', 'archStart', 'stage', 'signpost', ...looks]);
    this.scene = new Scenery(me, c.plan.legs.map((l) => l.path));
    this.snd = new Sounds(s.ctx.services.audio, () => this.ride.position); s.cleanup(() => this.snd.close());
    this.gun = new RoofGun(me, c.plan.t.ammo, this.looks, this.snd);
    this.guard = new Defense(me, this.looks, this.scene, c.plan.t.bite, this.snd);
    this.guard.onLost = (f) => this.wreck(f as Cart);
    this.hud = new FleetHud(s.ctx);
    this.scene.keepAlive(this.looks);
    this.S.vehicles.setDamageRules?.(this.ride, { floor: 80, scale: 0.2 });
  }
  get line() { return this.carts.filter((c) => !c.away); }
  get healthy() { return this.carts.filter((c) => !c.out && !(c.late && c.away && !c.rail)); }
  crate(p: XZ, owner?: object) { return this.guard.pickup('crate', p, () => { this.gun.refill(Math.ceil(this.gun.max * 0.6)); this.snd.play('refill', 0.7); this.panel.callout('Confetti refilled', AMMO, `${this.gun.ammo}/${this.gun.max}`, true); }, { color: AMMO, owner, may: () => this.gun.ammo < this.gun.max }); }
  private stocked = new Set<number>();
  private stock() {
    if (!paradeFights()) return;
    const from = Math.max(this.lead.s, this.pos);
    for (let s = Math.ceil((from + 150) / 160) * 160; s < from + 320 && s < this.path.length - 60; s += 160) {
      if (this.stocked.has(s) || (this.L.fork && this.chosen < 0 && s > this.L.fork.s - 20)) continue;
      this.stocked.add(s);
      const u = this.leg.incidents.some((i) => !i.kind.raid && Math.abs(i.spot.s - s) < 45) ? s + 70 : s;
      const q = onRoute(this.path, u), side = clamp(q.width / 2 - 2, 1.5, 3) * ((s / 160) % 2 ? 1 : -1);
      this.crate(local(q.at, q.yaw, 0, side));
      if ((s / 160) % 3 === 0) this.guard.pickup('repair', local(q.at, q.yaw, 25, -side), () => {
        const weak = [...this.healthy].sort((a, b) => a.hp - b.hp)[0];
        if (weak) { this.guard.repair(weak, 0.35); this.snd.play('repair'); this.panel.callout('Float patched up', COOL, `${weak.name} · ${pct(weak.hp)}`, true); }
      }, { color: COOL, may: () => this.healthy.some((c) => c.hp < 0.98) });
    }
  }
  private wreck(c: Cart) {
    c.away = true; c.home = undefined; c.pranked = false;
    const r = (c.rail = new Driver(c.body, this.ground, this.path, 4));
    r.speed = c.speed; r.side = 3.2; r.limit = r.s + 14; r.after = () => { c.speed = r.speed; c.seat(); };
    this.spirit.add(-0.15);
    if (beaten(this.guard.lost, this.L.t, 1) || !this.healthy.length) this.s.fail('Too many floats were wrecked');
  }
  private shown = new Map<Crowd, CrowdView>();
  views(): CrowdView[] {
    return this.crowds.map((c) => {
      let v = this.shown.get(c);
      if (!v) { v = { get s() { return c.s; }, get at() { return c.at; }, name: c.fans.name, get people() { return c.people ?? []; }, get sway() { return c.sway ?? 0; }, get done() { return !!c.done; } }; this.shown.set(c, v); this.back.set(v, c); }
      return v;
    });
  }
  private back = new Map<CrowdView, Crowd>();
  crowdOf(v: CrowdView) { return this.back.get(v); }
  sway(v: CrowdView, k: number) {
    const c = this.back.get(v); if (!c) return;
    const was = (c.sway ?? 0) >= 0.5; c.sway = clamp(k);
    if (was !== c.sway >= 0.5) c.people?.forEach((f, i) => f.play(c.sway! >= 0.5 ? 'dance' : fanIdle(c, i), 'wave'));
  }
  private messy() { return this.carts.find((c) => c.pranked && !c.out && dist(c.at, this.here) < 11); }
  get lead() { return this.carts.find((c) => !c.away) ?? this.carts[0]; }
  get active() { return this.live.filter((l) => l.state === 'on'); }
  place(s: number, side = 0): XZ { return onRoute(this.path, s, side).at; }

  private adopt(i: number) {
    this.leg = this.L.legs[i]; this.path = this.leg.path;
    const br = this.L.fork?.branches[i], cut = this.L.fork && this.chosen < 0 ? this.L.fork.s : Infinity;
    const done = this.chosen >= 0 ? this.L.fork!.s : -1;
    this.crowds = [...this.crowds, ...this.leg.crowds.filter((c) => c.s < cut && c.s >= done).map((c) => ({ ...c }))];
    const t = this.L.t;
    this.speeds = tempo(this.path, (s) => {
      const k = br && this.chosen >= 0 && s > br.from && s < br.to ? br.offer.pace : 1;
      return (this.crowds.some((c) => Math.abs(c.s - s) < 25) ? t.speed * 0.75 : t.speed) * k;
    });
    this.queue = this.leg.incidents.filter((q) => q.spot.s < cut && q.spot.s >= done && incidentAllowed(q.kind, q.spot));
    if (this.leg.finale && !incidentAllowed(this.leg.finale.kind, this.leg.finale.spot)) this.leg = { ...this.leg, finale: null };
  }

  makeCart(p: XZ, yaw: number, s: number, i: number): Cart | null {
    const v = this.car('pickup', p, yaw, { driver: 'ai', kinematic: true, color: '#1c3f7a' });
    if (!v) return null;
    v.unoccupied = true;
    const fleet = shuffled(this.looks.fleet, rngFrom(`${this.L.looks.join()}`)), look = fleet[i % fleet.length], shell = this.looks.float(look, v);
    const c = new Cart(new Body(v, this.ground), this.looks.floatName(look), s, shell);
    c.seats = this.riders(look, p, yaw, this.low ? (i < 2 ? 2 : 1) : i % 2 ? 2 : 3);
    c.crew = c.seats.map((q) => q.f);
    c.seat(); this.carts.push(c); this.inline(c);
    return c;
  }
  riders(look: number | 'rival', p: XZ, yaw: number, n: number): Rider[] {
    const out: Rider[] = [];
    this.looks.riders(look).slice(0, n).forEach((who, k) => {
      const f = this.person(p, yaw, this.looks.person(who, Math.floor(this.rng() * 1e6), undefined, this.looks.riderRole(look, who, k)), 'wave');
      if (!f) return;
      f.carried = true;
      const act = this.looks.act(who);
      this.looks.equip(who, f.ch); f.play(act, 'cheer');
      out.push({ f, busy: who !== 'prankster' && act !== 'wave' && act !== this.looks.anim('wave'), turn: (k % 2 ? -1 : 1) * (Math.PI * 0.6 + k * 0.3) });
    });
    return out;
  }
  private inline(c: Cart) { c.body.onBack = () => { c.s = this.path.project(at(c.v.position), Math.max(0, c.s - 20), c.s + 30).s; }; }

  rejoin(c: Cart) {
    if (!c.away || c.home || c.out) return;
    const pr = this.path.project(c.at);
    const go = (path: Path, home: 'way' | 'route') => {
      const r = (c.rail = new Driver(c.body, this.ground, path, this.L.t.speed * 1.4));
      r.speed = c.speed; r.yields = true; r.gap = 6; r.after = () => { c.speed = r.speed; c.seat(); }; c.home = home;
    };
    if (pr.d < 6) { c.body.side = 0; go(this.path, 'route'); return; }
    const join = clamp(Math.max(pr.s + 15, 10), 0, this.path.length - 5);
    const w = wayBetween(this.s.sites, c.at, this.place(join));
    if (w) go(w, 'way'); else go(smooth(new Path([{ at: c.at, width: 8 }, { at: this.place(join), width: 8 }])), 'way');
  }
  private homeward(c: Cart, dt: number) {
    const r = c.rail!;
    if (c.home === 'way') {
      r.tick(dt);
      if (r.s > r.path.length - 4 || (this.path.project(c.at).d < 4 && r.s > 10)) {
        const n = (c.rail = new Driver(c.body, this.ground, this.path, this.L.t.speed * 1.6));
        n.speed = r.speed; n.gap = 6; n.after = r.after; c.home = 'route';
      }
      return;
    }
    if (r.path !== this.path) { r.path = this.path; r.s = this.path.project(c.at).s; }
    const line = this.line, tail = line[line.length - 1];
    if (r.s < tail.s - SPACING + 1) {
      r.limit = tail.s - SPACING + 2;
      if (tail.s - r.s < SPACING + 12) { this.enterLine(c, r.s); return; }
      r.tick(dt); return;
    }
    const w = this.path.sample(r.s).width;
    r.side = clamp(w / 2 - 1.3, 2.6, 3.6); r.limit = Infinity;
    r.cruise = Math.abs(c.body.side) < r.side - 0.3 ? 4 : 0;
    r.tick(dt);
  }
  private enterLine(c: Cart, s: number) { c.away = false; c.home = undefined; c.rail = undefined; c.s = s; this.inline(c); c.body.blend(); this.carts.sort((a, b) => Number(a.away) - Number(b.away) || b.s - a.s); }

  cheerCrew(f: Float) {
    const free = (f as Cart).seats.filter((q) => !q.busy);
    for (const q of free) q.f.play('cheer');
    this.later(3, () => { if (!(f as Cart).out) for (const q of free) q.f.play(this.looks.anim('wave'), 'wave'); });
  }
  casting(_f: Figure, _look: Appearance) { return this.pending; }
  nerves = new Nerves(); private dents = new Patience(); private fretted = -99;
  private gathered = 0; private awaiting = false; private scouting = false;
  override person(p: XZ, yaw: number, look: Appearance, anim: Anim = 'idle', or?: Anim): Figure | null {
    return super.person(p, yaw, keepLook(look, { role: 'spectator', name: this.pending?.name }, this.S.characters), anim, or);
  }
  override car(...a: Parameters<Shift<ParadePlan>['car']>) {
    const v = super.car(...a);
    if (v && a[3]?.driver === 'ai') seatDriver(this.S.characters, v, driverLook(Math.round(Math.abs(a[1][0] * 31 + a[1][1])), 'parade driver'));
    return v;
  }
  cast(p: XZ, yaw: number, look: Appearance, anim: Anim, or?: Anim, c?: Cast) {
    const wearer = keepLook(look, { role: c?.role === 'foe' ? 'prankster' : 'spectator', name: c?.name }, this.S.characters);
    this.pending = c?.name ? { ...c, name: castNameFor(wearer.gender, wearer.seed ?? 0, c.name) } : c;
    const f = this.person(p, yaw, wearer, anim, or);
    this.pending = undefined;
    const who = f && enrolled(f.ch);
    if (who) who.opts.judge = c?.judge ? (o) => c.judge!(o) : (o) => {
      if (!o.byPlayer || o.cause !== 'vehicle') return false;
      if (this.over) return true;
      const now = this.s.elapsed, lead = this.lead;
      const q = this.nerves.knock(o, now, witnessed(lead.at, lead.yaw, o.at, severity(o)));
      if (!q) return true;
      if (q.mood === 'done') { this.s.fail(speak(MARSHAL_SAYS, 'done')); return true; }
      const lost = sting(q.k, 0.08);
      this.spirit.add(-lost);
      if (q.k > 0.3) this.combo.hit(false);
      this.panel.callout(q.mood === 'easy' ? 'Oops!' : q.mood === 'sore' ? 'Hey!' : 'Outrage!', q.mood === 'easy' ? WARN : BAD, `−${Math.max(1, Math.round(lost * 100))}% spirit`, q.mood === 'easy');
      this.sound('ooh', 0.3 + q.k * 0.6);
      if (q.mood === 'easy') this.chat('Parade fan', speak(FANS_SAY, 'easy'), 1);
      else if (now - this.fretted > 10) { this.fretted = now; this.say('Parade fan', speak(FANS_SAY, q.mood)); this.also(MARSHAL, speak(MARSHAL_SAYS, q.mood)); }
    };
    return f;
  }

  start() {
    this.adopt(0);
    this.clearRoad(true);
    const p0 = this.s.ground(this.c.start.lane, 0.1);
    if (dist(this.here, this.c.start.lane) > 1.5) this.ride.place(p0.x, p0.y, p0.z, this.c.start.yaw, 0);
    for (let i = 0; i < this.L.t.floats; i++) {
      const s = this.L.seat - AHEAD - i * SPACING, q = onRoute(this.path, s);
      const c = this.makeCart(q.at, q.yaw, s, i);
      if (!c) { if (!i) { this.s.fail('The floats couldn’t line up'); return; } break; }
      c.body.pose(this.path, s, 0, 0); c.seat();
    }
    remember(this.leg.incidents.map((q) => q.kind.id));
    this.drums = this.loop(this.snd.name('drums'), 1.4, this.lead.v.position, undefined, 0.8); this.murmur = this.loop(this.snd.name('crowd'), 0, undefined, undefined, 0.8);
    this.say(MARSHAL, this.s.retried ? 'Take two! Pretend that last one was rehearsal.' : `Lead ${this.lead.name} to ${this.leg.finish}. ${paradeFights() ? 'The Kazoo Collective is coming for our floats. Blast them with confetti!' : PARADE_WORDS.open}`);
    this.action({ label: () => this.offer()?.label ?? 'Cheer for the crowd', ready: () => !!this.offer(), run: () => this.offer()?.run(), buffer: 0.5,
      refusal: () => (this.novice && !this.active.length ? 'Cheer when you’re beside a crowd' : '') });
    this.s.on('vehicle:horn', (e) => {
      if (e.vehicle !== this.ride || this.closing) return;
      for (const l of this.active) if (l.inc.honk?.()) return;
      if (this.gun.onHorn) return;
      const c = this.inWindow();
      if (c) this.cheerCrowd(c, true);
    });
    this.s.marker({ id: 'jobs-parade-lead', at: () => this.lead.at, kind: 'target', icon: 'target', label: 'The parade', color: '#f26a1b' });
    if (this.looks.own('archStart')) { const q = onRoute(this.path, this.L.seat + 30); this.looks.span(this.scene.place(this.looks.make('archStart'), q.at, q.yaw), q.width); }
    this.seeOff();
    this.stageUp();
    this.goal(`Lead ${this.L.theme} to ${this.leg.finish}`);
    this.target = this.place(this.lead.s + AHEAD);
    this.show();
  }

  private offer(): Act | undefined {
    const m = this.messy();
    if (m) return { label: 'Clean off the float', run: () => this.guard.prank(m, false) };
    for (const l of this.ordered()) { const a = l.inc.act?.(); if (a) return a; }
    const c = this.inWindow();
    return c && { label: this.askOf(c) === 'chant' ? (c.beats ? 'Keep chanting' : 'Start a chant') : 'Cheer for the crowd', run: () => this.cheerCrowd(c) };
  }
  private ordered() { const a = this.active; return this.focus && a.includes(this.focus) ? [this.focus, ...a.filter((l) => l !== this.focus)] : a; }

  private clearBuses() {
    const buses = this.S.transit?.buses;
    if (buses?.length) for (const { vehicle: b } of [...buses]) if (b !== this.ride && b.driver !== 'player' && this.S.vehicles.all.includes(b)) this.S.vehicles.remove(b);
  }
  override lineup() { this.clearBuses(); }
  override parkedOff() { this.clearBuses(); }
  private clearRoad(all = false) {
    this.clearBuses();
    const q = this.place(this.pos + (all ? 120 : 300));
    if (all || (this.S.traffic?.count ?? 0) > 0) this.S.traffic?.clear?.(q[0], q[1], all ? 80 : 60);
  }


  private open(l: Live, make: (h: Host) => Incident) {
    if (l.role !== 'fork' && !incidentAllowed(l.kind ?? { id: l.id }, l.spot)) return undefined;
    try { l.inc = make(l); l.inc.prepare?.(); this.live.push(l); return l; }
    catch (err) { console.warn('[parade] skipped', l.id, err); l.inc ??= { begin() {}, tick() {}, goal: () => '' }; l.close(null); return undefined; }
  }
  private stageUp() {
    const s = this.lead.s;
    for (const q of [...this.queue]) {
      const lead = q.kind.lead ?? 110;
      if (q.spot.s - Math.max(q.kind.stage ?? 320, lead + 60) > s) continue;
      this.queue.splice(this.queue.indexOf(q), 1);
      this.open(new Live(this, q.kind.id, q.spot, 'trouble', Math.max(q.spot.s - lead, Math.min(q.spot.s - 40, this.L.seat - AHEAD + 20)), q.kind.limit ?? q.spot.seconds * 2.5 + 15, q.kind), (h) => q.kind.make(h, q.spot));
    }
    const f = this.L.fork;
    if (f && this.forkKind && !this.forkLive && f.s - Math.max(s, this.pos) < 420) {
      const spot: Spot = { s: f.s, at: this.place(f.s), place: f.branches[0].place, variant: 'fork', seconds: 15, data: null };
      const l = new Live(this, 'fork', spot, 'fork', f.s - 160, 90);
      l.free = true;
      this.forkLive = this.open(l, (h) => this.forkKind!.make(h, f, (i) => this.choose(i)));
      if (!this.forkLive) this.choose(0);
    }
    const fin = this.leg.finale;
    if (fin && !this.finale && (!f || this.chosen >= 0) && fin.spot.s - Math.max(s, this.pos) < 380) {
      const l = new Live(this, fin.kind.id, fin.spot, 'finale', fin.spot.s, fin.spot.seconds * 3 + 30);
      l.free = true;
      this.finale = this.open(l, (h) => fin.kind.make(h, fin.spot));
    }
  }

  choose(i: number) {
    const f = this.L.fork;
    if (!f || this.chosen >= 0) return;
    this.chosen = i ? 1 : 0;
    const o = f.branches[this.chosen].offer;
    this.adopt(this.chosen);
    for (const t of o.tags ?? []) this.tags.add(t);
    if (o.time) this.addTime(o.time);
    this.forkLive?.close({ score: 1, title: o.title });
    this.live = this.live.filter((l) => l.state !== 'over');
    this.panel.callout(o.title, o.color, o.note); this.sound('checkpoint', 0.7); this.feel(0.3, 150);
    this.grace = 10;
  }

  private run(dt: number) {
    const s = this.lead.s;
    this.awaiting = false;
    for (const l of [...this.live]) {
      if (l.state === 'staged') {
        if (s < l.start) continue;
        const on = this.active.filter((q) => q.role === 'trouble');
        if (l.role === 'trouble') {
          if (on.length >= 2 || (on.length && !together(l.kind!, on[0].kind!))) { if (!l.kind!.raid || l.kind!.solo) l.stop = Math.max(s, l.spot.s - (l.kind!.solo ? 100 : 40)); else if (s > l.spot.s + 120) l.close({ score: 0, title: '', skip: true }); continue; }
          if (l.start > 0 && !(l.kind!.raid && on.length) && !this.scouting && awaits(this.off, Math.min(dist(this.here, l.spot.at), dist(this.here, this.place(l.spot.s))))) {
            l.stop = Math.max(s, l.spot.s - 40); this.awaiting = true; continue;
          }
          l.stop = null;
        }
        if (l.role !== 'trouble' && on.length) { l.stop = Math.max(s, l.start - 5); continue; }
        if (l.role === 'finale' && gathering(this.off, this.gathered)) { this.gathered += dt; l.stop = Math.max(s, l.start - 5); continue; }
        l.stop = null;
        l.state = 'on'; l.inc.begin();
        if (l.role === 'finale') this.lined = l.figs.length;
      }
      if (l.state !== 'on') continue;
      if (l.role === 'trouble' && !l.marked && !l.inc.veiled?.()) { l.marked = true; l.mark(() => l.inc.target?.() ?? l.spot.at, l.inc.goal()); }
      l.age += dt; l.inc.tick(dt);
      if (l.state === 'on' && l.age > l.limit) {
        if (l.role === 'fork') this.choose(0);
        else this.settle1(l, { score: l.role === 'finale' ? 0.4 : 0, title: l.role === 'finale' ? 'That’s a wrap' : 'Too late!', note: l.role === 'finale' ? '' : 'The parade moved on without you' });
      }
    }
    this.live = this.live.filter((l) => l.state !== 'over');
    const f = this.L.fork;
    if (f && this.chosen < 0 && this.forkLive?.state === 'on') {
      this.forkLive.stop = f.s - 14;
      if (s > f.s - 20 && (this.waited += dist(this.here, this.place(f.s)) < 60 ? dt : dt / 3) > 12) this.choose(dist(this.here, f.branches[1].gate.at) < dist(this.here, f.branches[0].gate.at) ? 1 : 0);
    }
  }

  settle1(l: Live, r: Result) {
    if (l.state === 'over') return;
    const mine = [...l.cars, ...l.borrowed.map((c) => c.v)];
    l.close(r);
    if (r.skip) return;
    if (l.role === 'trouble') this.after = { mine, until: this.s.elapsed + 6 };
    for (const t of r.tags ?? []) this.tags.add(t);
    const ok = r.score >= FAILED;
    if (l.role === 'finale') { this.finaleScore = r.score; this.arrive(r); return; }
    if (l.role === 'fork') return;
    this.history.push({ id: l.id, variant: l.spot.variant, score: r.score });
    const d = ok ? r.spirit ?? 0.1 * r.score : Math.min(-0.18, r.spirit ?? -0.2);
    const owed = ok || !floatsBreak() ? 0 : neglect(r.score, l.dealt);
    if (owed > 0.05 && this.healthy.length) {
      const hit = [...this.healthy].sort((a, b) => b.hp - a.hp).slice(0, 2);
      for (const c of hit) this.guard.hurt(c, owed / hit.length / this.L.t.bite, 'The floats took a beating');
      if (!this.s.live) return;
    }
    this.spirit.add(d);
    if (!ok) this.spirit.letDown(); else this.nerves.calm(10 * r.score, this.s.elapsed);
    this.grace = 14;
    if (r.rush) { this.gained += r.rush; this.addTime(r.rush); this.surge = 12; }
    this.combo.hit(ok);
    if (ok) {
      const pay = (r.pay ?? 0.05 * r.score) * this.c.pay;
      if (pay > 0) this.award(pay, r.title, r.score > 0.8 ? GOLD : GOOD, r.note); else this.cheerUp(r.title, r.note);
      this.sound('applause', 0.7); this.accent(3); this.cheerCrew(this.lead);
    } else {
      this.panel.callout(r.title, BAD, r.note ?? `−${Math.round(-d * 100)}% spirit`); this.sound('ooh', 0.7); this.feel(0.3, 150);
    }
    if (r.say) this.say(r.say[0], r.say[1]);
  }

  private shut() { for (const l of this.live) l.close(null); this.live = []; this.guard.clear(); }
  override retire(won = true) { this.shut(); this.looks.end(); super.retire(won); }
  override settle(dt: number) { this.looks.update(dt); }


  private inWindow() {
    if (this.finale?.state === 'on') return undefined;
    const w = this.L.t.window;
    return this.crowds.find((c) => !c.done && !c.claimed && Math.abs(c.s - this.pos) <= w && dist(c.at, this.here) < w + 8);
  }
  private askOf(c: Crowd) { return c.ask === 'chant' && this.active.length ? 'honk' : c.ask; }
  private across(c: { at: XZ; yaw: number }) { return (this.here[0] - c.at[0]) * Math.cos(c.yaw) - (this.here[1] - c.at[1]) * Math.sin(c.yaw); }
  private cheerCrowd(c: Crowd, horn = false, shot = false) {
    const ask = this.askOf(c);
    if ((c.sway ?? 0) > 0) { c.sway = clamp((c.sway ?? 0) - (shot ? 0.5 : 0.25)); if (c.sway > 0.2) { this.sound('cheer', 0.5); this.panel.callout('Winning them back', GOLD, '', true); return; } c.sway = 0; }
    if (ask === 'chant' && !shot && (c.beats = (c.beats ?? 0) + 1) < CHANT) {
      this.sound('cheer', 0.5, undefined, 0.9 + c.beats * 0.12); this.feel(0.25, 120);
      this.panel.callout(c.beats === 1 ? 'Hey!' : 'Hey hey!', GOLD, `${c.beats}/${CHANT} · keep chanting`);
      return;
    }
    const met = shot || ask === 'chant' || (ask === 'honk' && horn) || (ask === 'swing' && this.across(c) * (c.side ?? 1) > swingNeed(c.width));
    c.done = 'cheered'; this.cheered++;
    const together = Math.abs(this.lead.s - c.s) < 70;
    this.spirit.add(((together ? 0.07 : 0.04) + (met ? 0.04 : 0)) * c.hype);
    const flag = this.looks.anim('waveFlag', 'idle'), waving = (f: Figure) => flag !== 'idle' && f.anim === flag;
    if (met) { this.met++; this.sound('checkpoint', 0.5, undefined, 1.2); for (const f of c.people ?? []) if (!waving(f)) f.act('cheer_jump', 1.5); }
    const [roar, toot] = this.any(ROAR);
    this.sound(roar, 1); this.sound(toot, 0.5); this.feel(0.3, 200);
    const v = this.ride, vel = { x: -Math.sin(v.yaw) * v.speed, y: 0, z: -Math.cos(v.yaw) * v.speed };
    for (const side of [-1, 1]) this.burst('confetti', this.s.ground(local(this.here, v.yaw, 4, side), v.size.y + 0.4), { count: 90, scale: 1.6, velocity: vel, dir: { x: Math.cos(v.yaw) * side * 0.8, y: 1, z: -Math.sin(v.yaw) * side * 0.8 } });
    this.pop(this.here, GOLD);
    c.people?.forEach((f, n) => { if (waving(f)) return; f.after(n * 0.07, () => f.play(fanJoy(c, n), 'cheer')); f.after(5 + n * 0.1, () => f.play('idle')); });
    this.cheerCrew(this.lead);
    const n = this.combo.hit(true);
    const won = met && ask ? { chant: 'Chant complete!', honk: 'Honk heard!', swing: 'Front-row pass!', cheer: '' }[ask] : '';
    if (!this.active.length || n >= 3) this.award(this.c.pay * (met ? 0.025 : 0.015) * c.hype, won || (n >= 2 ? `Crowd roar ×${n}` : 'The crowd cheers!'), GOLD);
    this.chat(c.fans.short, c.fans.line, 0);
  }
  private festoon(c: Crowd, props: THREE.Object3D[]) {
    const S = this.s.sites, free = (p: XZ) => !S.blocked(p, 0.5) && !S.onRoadway(p);
    const put = (l: Look, u: number, side: number, turn = 0) => {
      if (!this.looks.own(l)) return;
      const p = local(c.at, c.yaw, u, side * (c.width / 2 + 0.9));
      if (free(p)) props.push(this.scene.place(this.looks.make(l, u), p, c.yaw + turn));
    };
    for (const side of [-1, 1]) {
      for (const u of [-2.5, 0, 2.5]) put('barrier', u, side, side * Math.PI / 2);
      put('flag', -9, side);
    }
    if (this.looks.own('bunting') && this.crowds.indexOf(c) % 2 === 0) { const o = this.scene.place(this.looks.make('bunting'), c.at, c.yaw); this.looks.span(o, c.width); props.push(o); }
    if (paradeFights() && this.looks.own('cannon')) put('cannon', 7, 1, Math.PI / 2);
    if (this.looks.own('snackCart') && this.crowds.indexOf(c) % 2 === 1) {
      const p = local(c.at, c.yaw, -14, c.width / 2 + 3);
      if (free(p) && !S.blocked(p, 1.5)) props.push(this.scene.place(this.looks.make('snackCart'), p, c.yaw + Math.PI / 2));
    }
  }
  private perform(c: Crowd, props: THREE.Object3D[]) {
    const S = this.s.sites, deck = this.looks.deck('stage'), acts = (c.acts = [] as Figure[]);
    let spots: { p: XZ; y: number; yaw: number }[] = [];
    const end = this.L.fork && this.chosen < 0 ? this.L.fork.s - 45 : (this.leg.finale?.spot.s ?? this.path.length) - 20;
    const quiet = (s: number) => s > 10 && s < end && !this.leg.incidents.some((i) => !i.kind.raid && Math.abs(i.spot.s - s) < 35);
    find: if (deck.length) for (const u of [15, -17, 22, -24]) for (const side of [1, -1]) {
      if (!quiet(c.s + u)) continue;
      const r = onRoute(this.path, c.s + u), o = local(r.at, r.yaw, 0, side * (r.width / 2 + 3)), yaw = r.yaw + side * Math.PI / 2;
      if ([-3, 0, 3].some((x) => [-1.6, 1.6].some((w) => { const q = local(o, yaw, w, x); return S.blocked(q, 0.5) || S.onRoadway(q); })) || S.fenced(r.at, o)) continue;
      const g = this.scene.place(this.looks.make('stage'), o, yaw); this.looks.solid(g); props.push(g);
      spots = deck.map((d) => ({ p: local(o, yaw, -d.z, d.x), y: d.y, yaw: yaw + (d.yaw ?? 0) }));
      break find;
    }
    if (!spots.length) spots = kerbSpots(S, this.path, c.s + 14, 3).map((p) => ({ p, y: 0, yaw: kit.yawTo(p, c.at) }));
    spots.slice(0, 3).forEach((q, i) => {
      const who: Who = i ? 'cheerleader' : 'band', f = this.cast(q.p, q.yaw, this.looks.person(who, Math.floor(this.rng() * 1e6)), 'idle');
      if (!f) return;
      f.lift = q.y; f.place(); this.looks.equip(who, f.ch); f.play(this.looks.anim(i ? 'cheer' : 'drum'), 'cheer'); acts.push(f);
    });
  }
  private seeOff() {
    const q = onRoute(this.path, this.L.seat + 18), p = kerbSpots(this.s.sites, this.path, q.s, 1)[0];
    if (!p) return;
    const f = this.cast(p, kit.yawTo(p, this.here), this.looks.person('marshal', 7, MARSHAL), 'idle', 'idle', { role: 'extra', name: MARSHAL });
    if (f) { f.play(this.looks.anim('megaphone', 'wave'), 'wave'); f.watch(this.ride); this.scene.leave({ kind: 'person', f }); }
  }
  private tendCrowds() {
    const s = this.lead.s, w = this.L.t.window, busy = this.active.length > 0;
    for (const c of this.crowds) {
      if (!c.people && c.s - Math.max(s, this.pos) < 230) {
        c.people = [];
        this.gun.target({ at: () => c.at, r: 6, up: 2, weight: -3, label: 'Hype the crowd', live: () => !c.done && !c.claimed && !this.finaleOn, hit: () => { if (!c.done) this.cheerCrowd(c, false, true); } });
        const show = this.crowds.indexOf(c) % 3 === 0;
        const props = (c.props = [] as THREE.Object3D[]);
        if (show) this.perform(c, props);
        shuffled(c.spots, this.rng).slice(0, this.low ? 5 : 10).forEach((p, i) => {
          const f = this.cast(p, kit.yawTo(p, c.at), fanLook(c, i, this.rng), 'idle');
          if (f) { f.play(i % 4 === 3 ? this.looks.anim('waveFlag', fanIdle(c, i)) : fanIdle(c, i), 'wave'); f.watch(this.lead.v); c.people!.push(f); }
        });
        this.festoon(c, props);
        for (const side of [-1, 1]) {
          const p = local(c.at, c.yaw, 9, side * (c.width / 2 + 1.4));
          if (!this.s.sites.blocked(p, 0.4) && !this.s.sites.onRoadway(p)) { const o = this.scene.place(this.looks.make('balloons', side), p, side); o.scale.setScalar(1.2); props.push(o); }
        }
      }
      if (!c.done && c.beats && (this.pos > c.s + w || this.active.length)) { c.ask = 'cheer'; this.cheerCrowd(c); }
      if (!c.done && s > c.s + w + 25 && !(Math.abs(c.s - this.pos) < w + 10 && this.off <= 0 && s < c.s + 80)) {
        if (busy || this.grace > 0) c.done = 'passed';
        else {
          c.done = 'missed'; this.combo.hit(false); this.spirit.add(-0.04);
          this.panel.callout('Missed a crowd', BAD, '−4% spirit', true); this.sound('ooh', 0.4);
          this.remark('missed', MARSHAL, MISSED, 20);
        }
      }
      if (c.people && !c.gone && s - c.s > 80) {
        c.gone = true;
        for (const f of [...c.people, ...(c.acts ?? [])]) this.scene.leave({ kind: 'person', f });
        for (const o of c.props ?? []) this.scene.leaveProp(o);
      }
    }
  }

  override crashed(force: number, other?: Vehicle) {
    if (this.closing) return;
    for (const l of this.active) if (l.inc.crashed?.(force, other)) return;
    if (this.after && this.s.elapsed < this.after.until && other && this.after.mine.includes(other)) return;
    if (other && Math.abs(this.ride.speed) < 3 && this.carts.some((c) => c.v === other)) return;
    if (this.s.elapsed - this.bumpAt < 2) return;
    const lost = this.spirit.crash(force);
    if (lost <= 0) return;
    this.bumpAt = this.s.elapsed; this.combo.hit(false);
    this.sound('ooh', clamp(force / 12, 0.5, 1)); this.panel.callout('Bump!', BAD, `−${Math.max(1, Math.round(lost * 100))}% spirit`, true);
    this.feel(clamp(force / 14, 0.4, 0.8), 200);
    for (const q of this.lead.crew) q.act('startle');
    const felt = this.dents.note(ramp(force, 4, 16, 8, 35), this.s.elapsed, 1, 90);
    if (!this.active.length) this.remark('bump', MARSHAL, speak(BUMPS, felt.mood), 12);
  }


  private roll(dt: number, halt = false) {
    const line = this.line, lead = line[0], end = this.path.length - 2;
    let want = halt ? 0 : Math.max(2.5, this.speeds[Math.min(this.speeds.length - 1, Math.round(lead.s / 5))]);
    let stop = end;
    for (const l of this.live) { want *= l.k; if (l.stop !== null) stop = Math.min(stop, l.stop); }
    if (line.some((c) => c.pranked)) want *= 0.7;
    const behind = this.pos < lead.s;
    if (!halt && !this.finaleOn) {
      if (this.active.length) { if (this.off > 0) want *= 0.85; }
      else if (behind && this.grace > 0 && lead.s - this.pos > 40) want *= 0.6;
      else if (this.surge > 0 && this.off <= 0) want *= 1.3;
      else if (!behind && this.pos - lead.s > this.L.t.zone) want *= 1.35;
      else if (this.off <= 0 && this.lull(lead.s)) want *= 1.2;
      else if (this.off > 0 && behind) want *= this.off > 80 ? 0 : 0.6;
    }
    want = Math.min(want, Math.sqrt(Math.max(0, 6 * (stop - lead.s))));
    line.forEach((c, i) => {
      let w = i ? clamp(line[i - 1].speed + (line[i - 1].s - SPACING - c.s) * 0.8, 0, this.L.t.speed * 1.5) : want;
      w = Math.min(w, Math.sqrt(Math.max(0, 8 * (clearance(c.v, c.at, c.yaw, this.ride) - 3))));
      for (const o of this.carts) if (o.away && o.home !== 'route') w = Math.min(w, Math.sqrt(Math.max(0, 8 * (clearance(c.v, c.at, c.yaw, o.v) - 2))));
      if (c.body.reeling) { c.speed = 0; c.body.pose(this.path, c.s, 0, dt); c.seat(); return; }
      c.speed = Math.max(0, clamp(w, c.speed - 5 * dt, c.speed + 2.2 * dt));
      c.s = Math.min(this.path.length, c.s + c.speed * dt);
      c.body.pose(this.path, c.s, c.speed, dt, this.room(c)); c.seat();
    });
    for (const c of this.carts) if (c.away && c.rail) { if (c.home) this.homeward(c, dt); else c.rail.tick(dt); }
    for (const r of this.rails) if (this.stage.cars.has(r.v)) r.tick(dt);
  }
  private lull(s: number) { return !this.live.some((l) => l.start - s < 120) && !this.crowds.some((c) => !c.done && c.s - s < 100); }
  private room(c: Cart) {
    const q = onRoute(this.path, c.s), gap = c.s - this.pos;
    const mine = onRoute(this.path, this.pos);
    if (gap < -12 || gap > 45 || dist(mine.at, this.here) > mine.width / 2 + 2) { c.give = 0; return 0; }
    c.give ||= this.across(mine) > 0.8 ? -1 : 1;
    return c.give * clamp(q.width / 2 - 3.4, 0.8, 1.5);
  }
  private get finaleOn() { return this.finale?.state === 'on'; }

  tick(dt: number) {
    if (this.over || !this.carts.length) return;
    this.ticks++;
    const me = this.here, t = this.L.t;
    let pr = this.path.project(me, Math.max(0, this.pos - 60), this.pos + 80);
    if (pr.d > 20) { const far = this.path.project(me); if (far.d < pr.d - 8) pr = far; }
    this.pos = pr.s;
    this.carts = this.carts.filter((c) => this.stage.cars.has(c.v));
    if (!this.line.length) { this.s.fail('The floats are gone'); return; }
    const ahead = pr.d < 15 && this.pos > this.lead.s ? this.pos - this.lead.s : -1;
    this.scouting = ahead >= 0;
    this.off = Math.max(0, ahead >= 0 ? ahead - t.zone * 3 : Math.min(...this.line.map((c) => dist(c.at, me))) - t.zone);

    if (this.doomed || this.spirit.value <= 0) { this.s.fail('The crowd went home'); return; }
    this.stageUp(); this.stock();
    this.run(dt);
    if (this.over || !this.s.live) return;
    this.gun.tick(dt); this.guard.tick();
    if (this.over || !this.s.live) return;
    this.roll(dt);
    this.grace -= dt; this.surge -= dt;
    const on = this.active;
    this.spirit.tick(dt, this.off, on.some((l) => l.free) || this.gathered > 0 ? 2 : on.length || this.grace > 0 ? 1 : 0);
    if (!on.length && this.grace <= 0 && !this.gathered) {
      if (this.astray < 0.5 && this.off > 0 && this.astray + dt >= 0.5) this.sound('back', 0.7);
      if (this.off <= 0 && this.astray > 3) { this.panel.callout('Back with the parade', GOOD, '', true); this.sound('select', 0.6); }
      if (this.astray > 4) this.remark('lag', MARSHAL, LAGS, 15);
    }
    this.astray = this.off > 0 ? this.astray + dt : 0;
    if (!this.told && this.novice && this.s.elapsed > 6) this.told = this.chat(MARSHAL, `Press ${this.useKey} by each crowd to lift their spirits.`, 1);
    if (!this.sinking && this.spirit.value < 0.25) { this.sinking = true; this.alarm('The crowd is losing interest', 'Get back to the parade'); }
    else if (this.spirit.value > 0.4) this.sinking = false;
    if (this.spirit.value <= 0) { this.s.fail('The crowd went home'); return; }
    if (this.guard.taken > 1 && beaten(this.guard.lost, t, this.fleet())) { this.s.fail('The floats are too battered to go on'); return; }
    this.tendCrowds();
    this.music(on.length ? 0.7 : 0.4, on.length ? 'drive' : 'quest');

    this.drums?.move(this.lead.v.position);
    const c = this.crowds.reduce((m, q) => Math.min(m, dist(q.at, me)), 999);
    this.murmur?.set(clamp(1.3 - c / 50, 0.2, 1.2));
    this.clearBuses();
    if ((this.sweep -= dt) <= 0) { this.sweep = 1.5; this.clearRoad(); }

    const aim = (l: Live) => { if (l.inc.lingering?.()) return 2e4; const p = l.inc.target?.(); return p ? dist(p, me) : 1e4; };
    const best = [...on].sort((a, b) => (a.role === 'trouble' ? 0 : -5000) + aim(a) - ((b.role === 'trouble' ? 0 : -5000) + aim(b)))[0];
    if (!this.focus || this.focus.state !== 'on' || (best && best !== this.focus && (best.role !== 'trouble' || aim(best) < aim(this.focus) - 40))) this.focus = best;

    if (this.lead.s >= this.path.length - 6 && !this.finale && (!this.L.fork || this.chosen >= 0)) { this.arrive(); return; }
    const goal = this.focus?.inc.target?.();
    const text = this.focus ? this.focus.inc.goal() : this.off > 0 ? (this.gathered > 0 ? 'Catch up for the finale' : 'Get back to the parade') : `Lead ${this.L.theme} to ${this.leg.finish}`;
    if (this.s.step.text !== text) this.s.step.text = text;
    if (goal) { this.target = goal; this.hidden = !!this.focus?.inc.veiled?.(); }
    else { this.target = this.place(this.lead.s + AHEAD); this.hidden = this.off < (this.hidden ? 15 : 5) || this.finaleOn; }
    if ((this.redraw -= dt) <= 0) { this.redraw = 0.1; this.show(); }
  }

  private show() {
    const bars: Bar[] = [{ label: 'Crowd spirit', value: this.spirit.value, urgent: this.spirit.value < 0.28 }];
    const now = this.s.elapsed, aim = this.gun.aim;
    const cells: FloatCell[] = this.carts.filter((c) => c.out || this.healthy.includes(c)).sort((a, b) => a.v.id - b.v.id)
      .map((c) => ({ name: c.name, hp: c.hp, state: c.out ? 'out' : now - c.hitAt < 2 ? 'hit' : c.bare ? 'bare' : c.pranked ? 'pranked' : '' }));
    if (paradeFights()) this.hud.show(cells, this.gun.ammo, this.gun.max, this.gun.label, aim ? `Target: ${aim.label ?? 'raider'}` : '');
    for (const l of this.ordered()) { const b = l.inc.bar?.(); if (b) bars.push(b); if (bars.length >= 3) break; }
    this.panel.bars(bars);
    this.s.step.progress = `${Math.round(clamp(this.lead.s / this.path.length) * 100)}% of route`;
    const own = this.focus?.inc.hint?.();
    const others = this.active.length - 1;
    const c = this.inWindow() ?? this.crowds.find((q) => !q.done && !q.claimed && q.s > this.pos && q.s - this.pos < 60);
    const want = c && this.askOf(c);
    const ask = !c ? '' : want === 'chant' ? (c.beats ? `Keep chanting! [E] ${c.beats}/${CHANT}` : 'Chant along: press [E] three times') : want === 'honk' ? 'Honk [H] for this crowd' : c.ask === 'swing' ? `Swing ${(c.side ?? 1) > 0 ? 'right' : 'left'} toward the crowd, then cheer [E]` : this.inWindow() ? 'Press [E] to cheer!' : '';
    const g = this.focus?.inc.target?.(), passing = this.focus?.role === 'trouble' && !!c && c === this.inWindow() && Math.abs(c.s - this.pos) < 14 && !!g && dist(g, this.here) > 60;
    const dirty = this.carts.find((c) => c.pranked && !c.out), care = dirty ? (this.messy() ? 'Press [E] to clean off the float' : 'Pull alongside the pranked float to clean it') : paradeFights() && this.gun.ammo <= 2 ? 'Low on confetti · grab a green crate' : '';
    if (care && (!own || this.messy())) { this.panel.say(care); return; }
    this.panel.say(this.gun.say(own && passing ? ask : own ? own + (others > 0 ? (paradeFights() ? ' · More trouble on the map' : ' · More errands on the map') : '') : ask && this.off <= 0 ? ask : this.off > 0 ? `${this.gathered > 0 ? 'The finale is waiting' : this.awaiting ? (paradeFights() ? 'Trouble is waiting' : 'An errand is waiting') : this.grace > 0 ? 'Head back' : 'Spirit is dropping'} · ${Math.round(dist(this.here, this.lead.at))} m from the parade` : (paradeFights() ? 'Guard the floats · [Fire] hypes crowds' : PARADE_WORDS.idle)));
  }

  fleet() { const all = this.carts.filter((c) => c.out || this.healthy.includes(c)); return all.length ? all.reduce((a, c) => a + c.hp, 0) / all.length : 1; }
  private arrive(r?: Result) {
    if (this.over) return;
    this.over = true; this.shut();
    const handled = this.history.length ? this.history.reduce((a, h) => a + h.score, 0) / this.history.length : 1;
    const spirit = this.spirit.average, fin = this.finaleScore, pace = keeping(this.s.elapsed - this.gained, this.leg.par), fleet = this.fleet(), total = score(handled, spirit, fin, pace, fleet);
    const part = (label: string, v: number): Part => ({ label, v, best: 1, step: 0.05, show: pct, aim: (k) => `${pct(k)}+` });
    if (floatsBreak()) judged(this.s, [part('Trouble handled', handled), part('Crowd spirit', spirit), part('Finale', fin), part('On schedule', pace), part('Floats', fleet)], ([a, b, c, d, e]) => score(a, b, c, d, e));
    else judged(this.s, [part(PARADE_WORDS.handled, handled), part('Crowd spirit', spirit), part('Finale', fin), part('On schedule', pace)], ([a, b, c, d]) => score(a, b, c, d, 1));
    this.murmur?.end(0.6); this.drums?.end(0.6);
    this.snd.play('applause'); this.snd.play('win'); this.snd.play('honk');
    for (const f of this.carts.slice(0, 3)) { this.burst('confetti', this.s.ground(f.at, 4.5), { count: 160, scale: 1.8 }); for (const q of f.seats) if (!q.busy) q.f.play('cheer'); }
    const won = this.history.filter((h) => h.score >= FAILED).length, note = this.history.length ? `${won}/${this.history.length} ${paradeFights() ? 'problems handled' : PARADE_WORDS.done}` : `${this.cheered} crowds cheered`;
    this.panel.callout(r?.title ?? (total > 0.8 ? 'What a parade!' : 'Parade complete'), GOLD, note);
    this.finish(note, r?.say ?? [MARSHAL, total > 0.8 ? this.any(GLORY) : 'We made it! Most of the float did too.'], total, payShare(total), 2.5);
  }
  override rest(dt: number) { if (this.line.length) this.roll(dt, true); }

  paint(fx: Markers) {
    if (!this.carts.length || this.closing) return;
    const goal = this.focus?.inc.target?.();
    if (!goal && this.hidden && !this.finaleOn && this.focus?.role !== 'fork') {
      const pts: XZ[] = [], from = Math.ceil((this.pos + 8) / 4) * 4;
      for (let u = from; u < Math.min(this.path.length, this.pos + 70); u += 4) pts.push(this.place(u));
      if (pts.length > 1) fx.guide(pts, GOOD, 1.8, from);
    }
    const c = this.crowds.find((q) => !q.done && !q.claimed && q.s > this.pos - 10);
    if (c && !this.finaleOn && c.s - this.pos < 150) {
      if (c.ask === 'swing') this.beacon(c, local(c.at, c.yaw, 0, (c.side ?? 1) * (swingNeed(c.width) + 0.5)), 2.4, GOLD, 'check', false);
      else this.beacon(c, c.at, 4.5, GOLD, 'intro', false);
    }
    this.guard.paint(fx);
    const aim = this.gun.aim;
    if (aim && (aim.weight ?? 0) >= 0) this.icon(aim, this.s.ground(aim.at(), (aim.up ?? 1.5) + 2.2), 1.1, 'bolt');
    for (const c of this.carts) if (c.pranked && !c.out) this.cue(c, c.at, '#b07cff', 'check');
    for (const l of this.active) {
      if (l.inc.paint) l.inc.paint(fx);
      else { const p = l.inc.target?.(); if (p) this.beacon(l, p, 6, l === this.focus ? WARN : COOL, 'bolt', true); }
    }
    if (this.path.length - this.pos < 300 && !this.leg.finale && (!this.L.fork || this.chosen >= 0)) { const e = onRoute(this.path, this.path.length - 4); fx.gate(e.at[0], e.at[1], e.yaw, Math.max(8, e.width), '#ffffff', 'finish', 0); }
  }


  along(s: number, path = this.path): XZ[] {
    const pts: XZ[] = [], dir = s >= this.pos ? 1 : -1;
    const swing = this.crowds.find((c) => !c.done && c.ask === 'swing' && c.s > this.pos - 10 && c.s < this.pos + 80);
    for (let u = this.pos + dir * 8; dir * (s - u) > 0 && Math.abs(u - this.pos) < 160; u += 6) {
      const block = this.line.find((c) => Math.abs(c.s - u) < 16);
      const lean = block ? this.pass(block) : swing && Math.abs(swing.s - u) < 14 ? (swing.side ?? 1) * (swingNeed(swing.width) + 0.4) : 0;
      pts.push(onRoute(path, u, lean).at);
    }
    if (Math.abs(s - this.pos) < 160) pts.push(path.sample(s).at);
    return pts.length ? pts : [path.sample(s).at];
  }
  private pass(c: Cart) { return c.body.side + (c.give < 0 ? 2.8 : -2.8); }
  private nav?: { goal: XZ; path: Path; s: number; t: number };
  private wedge = { at: [0, 0] as XZ, t: 0, seen: -1 };
  private unstick(n: { path: Path; s: number }) {
    const w = this.wedge, now = this.s.elapsed;
    if (now - w.seen > 0.5 || dist(w.at, this.here) > 8) { w.at = this.here; w.t = now; }
    w.seen = now;
    if (now - w.t < 6) return;
    const q = onRoute(n.path, Math.min(n.path.length - 2, n.s + 15)), g = this.s.ground(q.at, 0.3);
    this.ride.place(g.x, g.y, g.z, q.yaw, 0); w.t = now; this.nav = undefined;
  }
  drive(goal: XZ, o: Drive = {}): PilotHint {
    const me = this.here, d = dist(me, goal), cruise = o.cruise ?? 16, keys = o.keys ?? [];
    if (o.keep && d < o.keep) return { goal: me, stop: true, keys };
    if (o.stop !== false && !o.keep && d < 8) return { goal, stop: true, keys };
    let n = this.nav;
    const age = n ? this.s.elapsed - n.t : 0;
    if (!n || (dist(n.goal, goal) > 15 && age > 1.5) || age > 12 || (age > 1 && n.path.project(me, Math.max(0, n.s - 10), n.s + 40).d > 12)) {
      let path: Path | null = null;
      const g = this.path.project(goal), mine = this.path.project(me, Math.max(0, this.pos - 5), this.pos + 5);
      if (d < 25) path = new Path([{ at: me, width: 8 }, { at: goal, width: 8 }]);
      else if (g.d < 8 && mine.d < 10 && Math.abs(g.s - this.pos) < d * 1.6 + 40) {
        const dir = g.s > this.pos ? 1 : -1, pts = [{ at: me, width: 9 }];
        for (let u = this.pos + dir * 6; dir * (g.s - u) > 4; u += dir * 6) pts.push({ at: this.place(u), width: 9 });
        path = new Path([...pts, { at: goal, width: 9 }]);
      } else path = wayBetween(this.s.sites, me, goal);
      if (!path) return { goal, cruise, stop: o.stop ?? true, keys };
      n = this.nav = { goal, path, s: 0, t: this.s.elapsed };
    }
    n.s = n.path.project(me, Math.max(0, n.s - 10), n.s + 40).s;
    const pts: XZ[] = [], blocks = this.carts.filter((c) => dist(c.at, goal) > 6).map((c) => ({ ...n!.path.project(c.at, n!.s - 10, n!.s + 100), c })).filter((q) => q.d < 3);
    const end = Math.min(n.path.length - (o.keep ? o.keep * 0.6 : 0), n.s + 90);
    for (let u = n.s + 7; u < end; u += 5) {
      const q = onRoute(n.path, u);
      const b = blocks.find((k) => Math.abs(k.s - u) < 14);
      if (!b) { pts.push(q.at); continue; }
      const r = (b.c.at[0] - q.at[0]) * Math.cos(q.yaw) - (b.c.at[1] - q.at[1]) * Math.sin(q.yaw);
      pts.push(local(q.at, q.yaw, 0, r + (r < -0.3 ? 2.9 : -2.9)));
    }
    pts.push(n.path.sample(Math.max(end, n.s + 4)).at);
    this.unstick(n);
    const rolling = !!o.keep && d > o.keep + 6;
    return { goal, path: pts, cruise: o.keep && !rolling ? Math.min(cruise, 8) : cruise, stop: rolling ? false : o.stop ?? true, keys };
  }
  pilot(): PilotHint {
    const keys: string[] = [], tap = this.ticks % 10 < 3;
    const c = this.inWindow();
    if (c && c.s - this.pos < 14 && tap && !debug.careless) keys.push(this.askOf(c) === 'honk' ? 'KeyH' : 'KeyE');
    const l = this.focus?.state === 'on' ? this.focus : undefined;
    const idle = (q?: Live) => debug.careless || debug.ignore || (debug.half && !!q && this.leg.incidents.findIndex((i) => i.spot === q.spot) % 2 === 0);
    if (!idle(l)) {
      const aim = this.gun.aim;
      if (aim && ((aim.weight ?? 0) >= 0 || this.gun.ammo > this.gun.max / 2)) keys.push(...this.gun.keys());
      if (this.messy() && tap) keys.push('KeyE');
      const top = this.carts.find((c) => c.top && !c.top.carried)?.top, box = this.gun.ammo <= 2 ? this.guard.nearest(AMMO) : undefined, want = top ?? (box && dist(box.at, this.here) < 150 ? box : undefined);
      if (want && (!l || l.kind?.raid)) return this.drive(want.at, { stop: false, cruise: 14, keys });
    }
    if (l && !(idle(l) && l.role === 'trouble')) {
      const own = l.inc.pilot?.();
      const moment = l.age > 3 ? l.id : undefined;
      if (own) return { moment, ...own, keys: debug.careless ? [] : [...(own.keys ?? []), ...keys] };
      const g = l.inc.target?.();
      if (g) {
        const a = l.inc.act?.();
        return { ...this.drive(g, { cruise: 16, keys: a && tap ? ['KeyE'] : keys }), moment };
      }
    }
    const lead = this.lead, gap = this.pos - lead.s;
    if (this.path.project(this.here, Math.max(0, this.pos - 5), this.pos + 5).d > 12 || gap < -150) return this.drive(this.place(lead.s + 30), { stop: false, keys });
    const want = clamp(lead.speed + (AHEAD + 4 - gap) * 0.6, 0, 16);
    if (want < 1.5) return { goal: this.here, stop: true, keys };
    return { goal: this.place(this.pos + 60), path: this.along(Math.min(this.path.length, this.pos + 80)), cruise: want, stop: false, keys };
  }
  probe() {
    const l = this.live.find((q) => q.state === 'staged' && q.role === 'trouble');
    if (l) l.start = 0;
  }
  probeFail() { this.doomed = true; this.spirit.value = 0; }
}
