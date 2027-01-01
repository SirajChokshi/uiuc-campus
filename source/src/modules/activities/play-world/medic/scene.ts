import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance, CharactersService } from '../../../characters/api.ts';
import { wanderOff } from '../../../pedestrians/people-pop/onward.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { prop as jobProp } from '../../packs/jobs/props.ts';
import { local, type Roads, type Stop } from '../../packs/jobs/roads.ts';
import type { Figure, Shift, Stage } from '../../packs/jobs/shift.ts';
import type { Role, Thing } from '../../play-real/api.ts';
import { enrolled, held } from '../../play-real/jobs/enrol.ts';
import { shiftProp } from '../../play-real/jobs/shift.ts';
import type { CallSpec, Dest } from '../../play-remix/medic/api.ts';
import { tentSpot } from '../../play-remix/medic/places.ts';
import type { Ahead, Body, Open } from '../../play-remix/medic/rounds.ts';
import { tentMedic } from '../../play-uniforms/uniforms.ts';
import { rngFrom } from '../../sites.ts';
import type { Keep, QuestSet, QuestWorld } from '../api.ts';
import { overlap } from '../area.ts';
import { questWorld } from '../index.ts';
import { reachOf, type Reach } from '../sight.ts';
import { callKey, isTent, spotKey, surround, tentKey, type Standing } from './memory.ts';
import { fitsLook, settledLook, shownLook, stampLook } from '../persona.ts';
import { patientRole } from '../../play-remix/medic/people.ts';
import type { Stamped } from '../../persona.ts';

const JOB_PROPS = new Set(['tent', 'box', 'balloons', 'cake', 'dishes', 'dresser', 'bookshelf', 'fishtank', 'tv', 'pallets']);
const SIZE: Record<string, number> = { tent: 3, prop_table_picnic_wood: 1.5 };
export const LINGER = 45;
const REST = 25;
const PER_FRAME = 2;
const LOUD = new Set<string>(['wave', 'cheer', 'cheer_pump', 'cheer_jump', 'clap', 'dance', 'cower', 'interact', 'run', 'walk']);

const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
const same = (a: Appearance, b: Appearance) => a.seed === b.seed && a.outfit === b.outfit && a.gender === b.gender;

export function medicLook(C: CharactersService | undefined, look: Appearance, role: Role, name?: string, place?: string, variant = ''): Stamped {
  if (settledLook(look, name)) return stampLook(look, { name, role: look.role }, C);
  const patient = role !== 'ally';
  return stampLook(look, { name, role: patient ? patientRole(variant, place, look.outfit) : look.occupation || 'medic', keepsName: true }, C);
}

export interface Crew {
  sh: Shift<unknown>;
  make(at: XZ, yaw: number, look: Appearance, pose: Anim, role: Role, name?: string): Figure | null;
  adopt(f: Figure, look: Appearance, role: Role, name?: string): void;
  wrap(f: Figure): Body;
  jumping(): boolean;
}

type Mode = 'busy' | 'wait' | 'rest' | 'post' | 'off';
interface One {
  f: Figure; look: Appearance; set: QuestSet; id: string; home: XZ; pose: Anim;
  mode: Mode; t: number; until: number;
    moved?: boolean;
}
interface Piece { o: THREE.Object3D; at: XZ; yaw: number; y: number; seated: boolean }
interface Tent { dest: Dest; at: XZ; yaw: number; set: QuestSet | null; nurse: Figure | null; up: boolean; guests: number }

class Cast {
  ctx: Ctx; w: QuestWorld; stage: Stage; wipe: () => void; reach: Reach;
  people = new Map<Figure, One>();
  live = false; n = 0;
  private clock = 0; private sweep = 0; private driven = -1;
  old: (() => boolean)[] = [];
  constructor(ctx: Ctx, stage: Stage) {
    this.ctx = ctx; this.w = questWorld(ctx); this.stage = stage; this.reach = reachOf(ctx);
    this.wipe = stage.clear.bind(stage);
    stage.clear = () => this.tidy();
  }
  get me(): XZ { const p = this.ctx.services.player.position; return [p.x, p.z]; }
  tidy() { if (!this.live && !this.stage.figs.size && this.stage.root.parent) { this.wipe(); for (const f of this.old.splice(0)) f(); casts.delete(this.ctx); } }

  drive(dt: number) {
    if (this.live || this.driven === this.ctx.time) return;
    this.driven = this.ctx.time;
    this.stage.tick(dt);
    this.tend(dt);
  }

  tend(dt: number) {
    this.clock += dt;
    if ((this.sweep -= dt) > 0) return;
    const step = 0.4 - this.sweep;
    this.sweep = 0.4;
    if (this.old.length) this.old = this.old.filter((f) => f());
    const me = this.me;
    for (const [f, o] of this.people) {
      if (!this.stage.figs.has(f)) { this.people.delete(f); continue; }
      if (o.mode === 'busy' || o.mode === 'post') continue;
      o.t += step;
      if (f.carried || f.each || held(f.ch)) continue;
      const d = dist(f.p, me);
      if (o.mode !== 'off') {
        if (o.t > o.until) this.sendOff(o, 'idle', 0.5);
        else if (d > this.reach.unload) this.drop(o);
        continue;
      }
      if (d > this.reach.far || (o.t > 4 && (d > 40 || o.t > 20) && !this.w.seen(f.p, 1))) this.drop(o);
    }
  }

  drop(o: One) {
    this.people.delete(o.f);
    if (o.set.get(o.id) === o) o.set.release(o.id, 'now');
    this.stage.unfig(o.f);
    this.tidy();
  }

  sendOff(o: One, bye: Anim = 'wave', wait = 2) {
    const f = o.f;
    if (o.mode === 'off') return;
    o.mode = 'off'; o.t = 0;
    if (f.carried || f.each) { f.after(0.5, () => { o.mode = 'busy'; this.sendOff(o, bye, wait); }); return; }
    if (!f.callOff()) return;
    f.goal = undefined;
    const me = this.me;
    if (bye !== 'idle' || LOUD.has(f.anim)) f.play(bye, bye === 'idle' ? 'idle' : 'wave');
    if (bye !== 'idle') f.face(me);
    f.after(wait, () => {
      f.watch(null); f.play('idle');
      const sites = this.stage.host.sites, n = this.n++;
      f.after(0.4, () => wanderOff(f, sites, this.ctx.services.player.position, 1.3 + (n % 4) * 0.1, () => {
        const v = this.ctx.services.player.vehicle;
        if (v && dist(f.p, [v.position.x, v.position.z]) < 12) f.around(v);
      }, n));
    });
  }
}
const casts = new WeakMap<Ctx, Cast>();

export function acquaint(ctx: Ctx | undefined, roads: Roads) {
  if (!ctx?.services?.questWorld) return;
  const w = questWorld(ctx);
  surround(roads, {
    tents: () => w.sets.filter((s) => s.key.startsWith('medic:tent:') && s.get('tent')).map((s) => s.data.tent as Standing).filter(Boolean),
    seen: (p) => w.seen(p, 2),
  });
}

export class Scene implements Ahead {
  cast: Cast; w: QuestWorld;
  private crew: Crew; private sh: Shift<unknown>; private roads: Roads;
  private sets = new Map<CallSpec, QuestSet>();
  private tents: Tent[] = [];
  private budget = 99; private age = 0; private beat = 0;
  private pieces: Piece[] = [];
  closed = false;

  static join(sh: Shift<unknown>) {
    const ctx = sh.s.ctx;
    let c = casts.get(ctx);
    if (c && c.stage.root.parent) { sh.stage.clear(); sh.stage = c.stage; sh.root = c.stage.root; c.stage.host = sh.s; }
    else casts.set(ctx, (c = new Cast(ctx, sh.stage)));
    c.live = true;
    return c;
  }

  constructor(crew: Crew, cast: Cast, care: readonly Dest[]) {
    this.crew = crew; this.sh = crew.sh; this.cast = cast; this.w = cast.w; this.roads = crew.sh.c.roads;
    for (const d of care) {
      if (!isTent(d)) continue;
      const at = tentSpot(this.roads, d.stop);
      if (!at) continue;
      this.tents.push({ dest: d, at, yaw: yawTo(d.stop.lane, at), set: null, nurse: null, up: false, guests: 0 });
      this.uniform(d);
    }
  }

  private uniform(d: Dest) { const C = this.sh.s.ctx.services.characters; return stampLook(tentMedic(C, d.kind === 'tent' ? 5120 : 7311), { role: 'medic' }, C); }

  rng(spec: CallSpec) { return rngFrom(`${callKey(spec)}:${spec.variant}`); }
  far(p: XZ) { return dist(p, this.cast.me) > this.cast.reach.unload; }
  private loaded(p: XZ) { return dist(p, this.cast.me) < this.cast.reach.load && this.w.areas.loaded(p, false); }

  private setOf(c: Open): QuestSet {
    let s = this.sets.get(c.spec);
    if (s?.held) return s;
    const spec = c.spec, at = spec.stop.curb;
    const spots = [...c.patients.map((p) => p.spot), ...c.extras.map((e) => e.at), ...c.props.map((q) => q.at)];
    const r = Math.min(60, Math.max(8, ...spots.filter((p) => dist(p, at) < 90).map((p) => dist(p, at) + 3)));
    const layout = [spec.variant, ...c.props.map((q) => `${q.id}@${spotKey(q.at)}`)].join('|');
    s = this.take({ key: callKey(spec), area: { at, r }, layout });
    this.sets.set(spec, s);
    return s;
  }

  private take(o: { key: string; area: { at: XZ; r: number }; layout?: string }) {
    const was = this.w.find(o.key);
    if (was?.held && (was.data.layout ?? '') !== (o.layout ?? '')) for (const q of [...this.cast.people.values()]) if (q.set === was) this.rehome(q);
    if (!was?.held) for (const q of [...this.cast.people.values()]) {
      if (q.set.held) continue;
      const other = q.set.key === o.key ? (q.set.data.layout ?? '') !== (o.layout ?? '') : overlap(q.set.area, o.area);
      if (!other) continue;
      if (q.set.key.startsWith('medic:tent:') && q.set.key !== o.key) this.hold(q.set);
      else this.rehome(q);
    }
    const s = this.w.take(o);
    s.data.layout = o.layout ?? '';
    for (const q of this.cast.people.values()) if (q.set === s && q.mode !== 'busy') {
      s.keep(q.id, this.keep(q));
      if (q.mode === 'wait') { q.t = 0; q.until = 3; }
    }
    return s;
  }

  private hold(s: QuestSet) {
    this.w.take({ key: s.key, area: s.area, layout: s.data.layout });
    for (const q of this.cast.people.values()) if (q.set === s) s.keep(q.id, this.keep(q));
    for (const [id, k] of (s.data.pieces ?? []) as [string, Keep<Piece>][]) if (s.get(id)) s.keep(id, k);
    if (s.data.bay) s.clear({ parked: true }, s.data.bay);
  }

  private keep(o: One): Keep<One> {
    const cast = this.cast;
    return {
      build: () => o, at: (q) => q.f.p, size: 1, after: 'stay', blocks: false,
      alive: (q) => cast.stage.figs.has(q.f),
      drop: (q) => { if (q.moved) return; cast.people.delete(q.f); cast.stage.unfig(q.f); cast.tidy(); },
      idle: (_q, dt) => cast.drive(dt),
    };
  }

  private enrol(f: Figure, look: Appearance, set: QuestSet, id: string, home: XZ, pose: Anim): One {
    const o: One = { f, look: look.gender && look.role ? look : shownLook(f.ch, look, { role: 'patient' }, this.sh.s.ctx.services.characters), set, id, home: [home[0], home[1]], pose, mode: 'busy', t: 0, until: 0 };
    const was = set.get<One>(id);
    if (was) { this.rehome(was); if (set.get(id) !== undefined) o.id = `${id}#${++this.cast.n}`; }
    this.cast.people.set(f, o);
    set.keep(o.id, this.keep(o));
    return o;
  }

  private spare(set: QuestSet | undefined, id: string): One | undefined {
    const o = set?.get<One>(id);
    return o && o.f && o.mode !== 'busy' && !o.f.carried && !o.f.each && dist(o.f.p, o.home) < 30 ? o : undefined;
  }

  due(c: Open, id: string, p: XZ, open: boolean, need: boolean) {
    if (!this.loaded(p)) return false;
    const had = this.sets.get(c.spec) ?? this.w.find(callKey(c.spec));
    if (id.startsWith('s:')) {
      if (had?.get(id)) return true;
      return this.crew.jumping() || !this.w.seen(p, 2);
    }
    if (this.spare(had, id)) return true;
    if (this.crew.jumping()) return true;
    if (this.budget <= 0) return false;
    if (!this.w.seen(p, 1)) { this.budget--; return true; }
    if (!open || !need) return false;
    const d = dist(p, this.cast.me);
    if (c.t < 1 && d > 60) return false;
    if (this.age >= (this.sought.get(p) ?? 0)) {
      const from = this.hidden(p);
      if (from) { this.entry = from; this.budget--; return true; }
      this.sought.set(p, this.age + 1);
    }
    if (d < 70) { this.budget--; return true; }
    return false;
  }
  private entry: XZ | null = null;
  private sought = new Map<XZ, number>();

  private hidden(p: XZ): XZ | null {
    const sites = this.roads.sites, me = this.cast.me, away = yawTo(me, p);
    for (const len of [14, 22, 32, 45]) for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
      const q = local(p, away + turn, len);
      if (this.w.seen(q, 1.5) || dist(q, me) < 10 || sites.blocked(q, 0.6) || sites.onRoadway(q)) continue;
      if (sites.clearLine(q, p) && !sites.fenced(q, p)) return q;
    }
    return null;
  }

  body(c: Open, id: string, at: XZ, yaw: number, asked: Appearance, pose: Anim, role: Role, name?: string): Body | null {
    const from = this.entry; this.entry = null;
    const look = medicLook(this.sh.s.ctx.services.characters, asked, role, name, c.spec.stop?.name, c.spec.variant);
    const set = this.setOf(c), old = this.spare(set, id);
    let o: One;
    if (old && same(old.look, look) && fitsLook(old.f.ch, look)) {
      o = old;
      this.crew.adopt(o.f, look, role, name);
      o.look = look; o.mode = 'busy'; o.t = 0; o.home = [at[0], at[1]]; o.pose = pose;
      this.settle(o.f, at, yaw, pose);
    } else {
      if (old) this.cast.sendOff(old, 'idle', 0.5);
      const f = this.crew.make(from ?? at, from ? yawTo(from, at) : yaw, look, from ? 'idle' : pose, role, name);
      if (!f) return null;
      o = this.enrol(f, look, set, id, at, pose);
      if (from) this.settle(f, at, yaw, pose);
    }
    return this.crew.wrap(o.f);
  }

  private settle(f: Figure, at: XZ, yaw: number, pose: Anim) {
    f.callOff(); f.goal = undefined; f.watch(null);
    const face: XZ = local(at, yaw, 5), d = dist(f.p, at);
    if (d < 0.8) { f.play(pose, 'idle'); f.face(face); return; }
    if (!this.w.seen(f.p, 1) && !this.w.seen(at, 1)) { f.p = [at[0], at[1]]; f.yaw = yaw; f.place(); f.play(pose, 'idle'); return; }
    f.walk(() => at, d > 15 ? 2.4 : 1.6, () => f.face(face), pose);
  }

  stow(b: Body) { const o = b.fig && this.cast.people.get(b.fig); if (o) this.cast.drop(o); }

  prop(c: Open, id: string, what: string, at: XZ, yaw: number) {
    const A = this.sh.s.ctx.assets;
    if (!JOB_PROPS.has(what) && !A?.get?.(what)) return;
    this.piece(this.setOf(c), id, what, at, yaw);
  }

  private piece(set: QuestSet, id: string, what: string, at: XZ, yaw: number) {
    const sh = this.sh, ctx = sh.s.ctx, thing = (o: THREE.Object3D) => { const t = ctx.services.real?.find(o); return t && 'object' in t ? (t as Thing) : null; };
    const how: Keep<Piece> = {
      at, size: SIZE[what] ?? 1,
      build: () => {
        const g = sh.s.ground(at);
        let o: THREE.Object3D;
        if (JOB_PROPS.has(what)) {
          o = jobProp(what, !sh.low);
          o.position.set(g.x, g.y, g.z); o.rotation.y = yaw; set.root.add(o);
          shiftProp(sh, o, what);
        } else {
          o = new THREE.Group();
          o.name = 'jobs-medic-prop'; o.position.set(g.x, g.y, g.z); o.rotation.y = yaw; set.root.add(o);
          const mine = o;
          ctx.assets.model(what, 1).then((m) => { if (m && mine.parent) mine.add(m); }, () => {});
        }
        return { o, at, yaw, y: g.y, seated: dist(at, this.cast.me) < 150 };
      },
      reuse: (q) => {
        const t = thing(q.o);
        if (t?.down) { if (!this.w.seen(at, 2) && !this.w.seen([t.position.x, t.position.z], 2)) return false; }
        return !!q.o.parent;
      },
      drop: (q) => { thing(q.o)?.remove(); q.o.removeFromParent(); },
    };
    const k = set.keep<Piece>(id, how);
    (set.data.pieces ??= new Map()).set(id, how);
    if (!k.seated) this.pieces.push(k);
    return k;
  }

  shut(c: Open) {
    for (const p of c.patients) { const o = p.actor?.fig && this.cast.people.get(p.actor.fig); if (o && o.mode === 'busy' && p.state !== 'boarding') this.cast.sendOff(o, 'idle', 1); }
  }

  dismiss(f: Figure, bye: Anim = 'wave', wait = 2.5) {
    if (!this.cast.stage.figs.has(f)) return;
    const o = this.cast.people.get(f) ?? this.stray(f);
    this.cast.sendOff(o, bye, wait);
  }

  private rehome(o: One) {
    const { f, look, home, pose } = o;
    o.moved = true;
    o.set.release(o.id, 'now');
    this.cast.people.delete(f);
    const q = this.stray(f, f.p, o.set);
    q.look = look; q.home = home; q.pose = pose;
    this.cast.sendOff(q, 'idle', 1);
  }

  private stray(f: Figure, at: XZ = f.p, not?: QuestSet): One {
    const near = this.w.sets.find((s) => s !== not && s.key.startsWith('medic:') && s.held && 'at' in s.area && dist([s.area.at[0], s.area.at[1]], at) < 60);
    let set = near;
    const late: QuestSet[] = [];
    if (!set) {
      const area = { at: [at[0], at[1]] as XZ, r: 1 };
      for (const s of this.w.sets) if (s !== not && !s.held && s.key.startsWith('medic:') && overlap(s.area, area)) { this.hold(s); late.push(s); }
      set = this.w.sets.find((s) => s !== not && s.held && s.key.startsWith('medic:') && overlap(s.area, area));
      if (!set) late.push((set = this.w.take({ key: `medic:drop:${spotKey(at)}`, area })));
    }
    const o = this.enrol(f, shownLook(f.ch, undefined, { role: 'patient' }, this.sh.s.ctx.services.characters), set, `g${++this.cast.n}`, at, 'idle');
    if (this.closed) for (const s of late) s.done(true);
    return o;
  }

  arrived(f: Figure, to: Stop, i: number, ride: Vehicle) {
    const tent = this.tents.find((t) => t.dest.stop === to || dist(t.dest.stop.lane, to.lane) < 2);
    const sites = this.roads.sites;
    const o = tent?.set?.held ? this.enrol(f, shownLook(f.ch, undefined, { role: 'patient' }, this.sh.s.ctx.services.characters), tent.set, `g${++this.cast.n}`, tent.at, 'idle') : this.stray(f, to.curb);
    o.mode = 'rest'; o.t = 0; o.until = 60;
    const spot = local(to.curb, to.yaw, i * 1.6 - 1.6);
    const onward = () => {
      f.play('wave', 'idle'); f.face([ride.position.x, ride.position.z]);
      f.after(2 + i, () => {
        if (o.mode !== 'rest') return;
        if (tent?.up) {
          const k = tent.guests++ % 4, seat = local(tent.at, tent.yaw, -2.6 - (k >> 1) * 1.2, k % 2 ? 1.3 : -0.9);
          if (!sites.blocked(seat, 0.4) && !sites.onRoadway(seat) && sites.clearLine(f.p, seat)) {
            o.t = 0; o.until = REST + k * 6;
            f.walk(() => seat, 1.3, () => f.face(tent.at), 'idle');
            return;
          }
        } else {
          const door = this.door(f.p);
          if (door) {
            o.mode = 'off'; o.t = 0;
            f.walk(() => door, 1.4, () => { o.mode = 'rest'; this.cast.sendOff(o, 'idle', 1.5); });
            return;
          }
        }
        this.cast.sendOff(o, 'idle', 0.3);
      });
    };
    f.walk(() => spot, 1.6, onward);
    f.around(ride);
  }

  private door(p: XZ): XZ | null {
    const sites = this.roads.sites;
    let best: XZ | null = null, low = 45;
    for (const b of sites.geo.buildingsNear(p[0], p[1], 45)) for (const e of sites.entrances(b)) {
      const d = dist(p, e.at);
      if (d >= low || d < 4 || e.door === 'overhead') continue;
      const q = local(e.at, e.yaw, 1.5);
      if (sites.onRoadway(q) || !sites.clearLine(p, q) || sites.fenced(p, q)) continue;
      low = d; best = q;
    }
    return best;
  }

  nurse(name: string) { return this.tents.find((t) => t.dest.name === name)?.nurse ?? undefined; }

  private pitch(t: Tent) {
    if (t.up || !this.loaded(t.at)) return;
    const key = tentKey(t.dest.stop), had = !!this.w.find(key)?.get('tent');
    if (!had && !this.crew.jumping() && this.w.seen(t.at, 3)) return;
    t.up = true;
    const set = (t.set = this.take({ key, area: { at: t.at, r: 6 }, layout: t.dest.id }));
    set.data.tent = { id: t.dest.id, stop: { ...t.dest.stop } } satisfies Standing;
    this.piece(set, 'tent', 'tent', t.at, t.yaw);
    set.data.bay = { at: t.dest.stop.lane, r: 7 };
    set.clear({ parked: true }, set.data.bay);
    const post = local(t.at, t.yaw, -2.2, 2.5), look = this.uniform(t.dest);
    let o = this.spare(set, 'nurse');
    if (o && !fitsLook(o.f.ch, look)) { this.cast.sendOff(o, 'idle', 0.5); o = undefined; }
    if (o) { this.crew.adopt(o.f, look, 'ally', 'Nurse'); this.settle(o.f, post, t.yaw + Math.PI, 'idle'); }
    else {
      const f = this.crew.make(post, t.yaw + Math.PI, look, 'idle', 'ally', 'Nurse');
      if (f) o = this.enrol(f, look, set, 'nurse', post, 'idle');
    }
    if (o) { o.mode = 'post'; t.nurse = o.f; }
  }

  open(stage: () => void) {
    this.budget = 99;
    for (const t of this.tents) this.pitch(t);
    stage();
    this.budget = PER_FRAME;
  }

  tick(dt: number, stage: () => void) {
    this.age += dt;
    this.cast.tend(dt);
    this.budget = this.age < 0.5 ? 4 : PER_FRAME;
    if ((this.beat -= dt) > 0 && !this.crew.jumping()) return;
    this.beat = 0.1;
    for (const t of this.tents) this.pitch(t);
    stage();
    if (this.pieces.length) {
      const me = this.cast.me;
      this.pieces = this.pieces.filter((q) => {
        if (!q.o.parent) return false;
        if (dist(q.at, me) > 150) return true;
        q.seated = true;
        const y = this.sh.s.ground(q.at).y, t = this.sh.s.ctx.services.real?.find(q.o) as Thing | null | undefined;
        if (Math.abs(y - q.y) > 0.05 && !t?.down) { q.o.position.y += y - q.y; if (t) t.home.y = y; q.y = y; }
        return false;
      });
    }
  }

  close(won: boolean, after?: () => boolean) {
    if (this.closed) return;
    this.closed = true;
    const cast = this.cast, ctx = cast.ctx;
    let n = 0;
    for (const f of [...cast.stage.figs]) {
      const o = cast.people.get(f) ?? this.stray(f);
      const p = enrolled(f.ch);
      if (p?.alive) { p.opts.judge = undefined; ctx.services.real?.person(f.ch, { activity: null }); }
      if (o.mode !== 'busy') continue;
      if (!won && !f.carried && !f.each && f.callOff()) {
        o.mode = 'wait'; o.t = 0; o.until = LINGER + (n++ % 6) * 2.5;
        f.goal = undefined; f.watch(null);
        if (dist(f.p, o.home) > 1.5 && dist(f.p, o.home) < 40 && this.roads.sites.clearLine(f.p, o.home)) f.walk(() => o.home, 1.4, undefined, o.pose);
        else f.play(o.pose, 'idle');
      } else cast.sendOff(o, 'idle', 1 + (n++ % 5) * 0.6);
    }
    if (after) cast.old.push(after);
    cast.live = false;
    cast.tidy();
  }
}
