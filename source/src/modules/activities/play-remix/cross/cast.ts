import type { XZ } from '../../../../core/data.ts';
import { type Anim, type Appearance, roleGender } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import type { PackHost, Session } from '../../packs.ts';
import { Rover, Stage, xz } from '../../packs/encounters/stage.ts';
import { questWorld, type QuestSet } from '../../play-world/index.ts';
import { noticed, remember, sendOff, walker } from '../../play-world/veo/keep.ts';
import { onward } from '../../play-world/veo/cross.ts';
import { enrol, forget, held } from '../../play-real/jobs/enrol.ts';
import { postBeside } from '../../play-real/hard-play-realsweep/rules.ts';
import { notice } from '../../play-patience/patience.ts';
import { kit } from '../../plan.ts';
import { breadth, paceAt, type Way } from './courses.ts';
import type { Blow } from './temper.ts';
import { actorOf, bodyFits, castLook, castNameFor, keepLook, seatDriver, wore } from '../persona.ts';
import { robinLook } from '../veo/robin.ts';
import { LEAD } from '../veo/api.ts';

export const side = (p: Path, s: number, r: number): XZ => { const q = p.sample(s); return [q.at[0] - q.dz * r, q.at[1] + q.dx * r]; };
export const offset = (p: Path, s: number, at: XZ) => { const q = p.sample(s); return (at[0] - q.at[0]) * -q.dz + (at[1] - q.at[1]) * q.dx; };

export function room(s: PackHost, p: Path, at: number, r: number): XZ | null {
  const c = p.sample(at).at, q = side(p, at, r);
  return !s.sites.blocked(q, 0.5) && s.sites.clearLine(c, q) && !s.sites.fenced(c, q) ? q : null;
}

const judges = new WeakMap<Actor, (b: Blow) => void>();

export class Folk {
  readonly a: Actor;
  gone = false;
  constructor(a: Actor) { this.a = a; }
  get at(): XZ { return [this.a.position.x, this.a.position.z]; }
  get hurt() { return held(this.a) || this.a.state === 'hurt' || this.a.state === 'down'; }
  static make(s: Session, at: XZ, yaw: number, plain: Appearance, anim: Anim, o: { name?: string; onHit?: (b: Blow) => void; set?: QuestSet; id?: string } = {}): Folk | null {
    const C = s.ctx.services.characters, look = o.name === LEAD ? robinLook(plain, C) : keepLook(plain, { role: o.name ? 'friend' : 'passerby', name: o.name }, C);
    if (o.name) o = { ...o, name: castNameFor(look.gender, look.seed ?? 0, o.name) };
    const spawn = () => {
      let a: Actor | null = null;
      try { a = s.ctx.services.pedestrians?.spawnActor?.(at, yaw, { ...actorOf(look), gender: look.gender, role: look.role, anim, name: o.name, indoor: false, greet: false, crime: false, unseen: !!o.set && noticed(s, at), onHit: (h) => { if (h.byPlayer && h.cause === 'vehicle') judges.get(a!)?.({ speed: h.speed }); } }) ?? null; } catch (e) { console.warn('[activities] cross person', e); }
      if (!a) return null;
      wore(a, look);
      const p = enrol(s.ctx, a, { role: 'extra', name: o.name, look, activity: s.activity ?? null, judge: (e) => { if (e.cause !== 'vehicle' && e.cause !== 'knock') return false; if (e.byPlayer) judges.get(a!)?.({ speed: e.speed ?? Math.abs(s.car?.speed ?? 0), force: e.force, down: e.down || e.ko }); return true; } });
      if (p) postBeside(p);
      return a;
    };
    if (o.set) remember(s.ctx, s.sites);
    const id = o.id ?? o.name ?? 'folk', was = o.set?.get<Actor>(id);
    if (was && (!bodyFits(was, look, C) || (roleGender(look.role) && was.role && was.role !== look.role))) o.set!.release(id, 'now');
    const a = o.set ? walker(s.ctx, o.set, id, at, spawn, { drop: forget, back: (q) => q.play(anim) }) : spawn();
    if (!a) return null;
    if (o.onHit) judges.set(a, o.onHit);
    return new Folk(a);
  }
  leave(s: Session, delay = 0) {
    if (this.gone) return;
    this.gone = true;
    judges.delete(this.a);
    if (sendOff(this.a, delay)) return;
    if (dist(this.at, s.here) < 120 && this.a.dismiss) void this.a.dismiss({ delay });
    else { forget(this.a); this.a.remove(); }
  }
}

interface Walker { f: Folk; s: number; home: XZ; to: XZ; walks: boolean; aside: boolean; brushed: boolean; back: boolean }

export class Crowd {
  readonly from: number; readonly to: number;
  folk: Walker[] = [];
  out = false; done = false; clean = true; told = false;
  private s: Session; private path: Path; private rng: () => number; private lines: string[];
  private said = -9;
  private set?: QuestSet;
  constructor(s: Session, path: Path, [from, to]: [number, number], lines: string[], rng: () => number, set?: QuestSet) { this.s = s; this.path = path; this.from = from; this.to = to; this.lines = lines; this.rng = rng; this.set = set; }

  gather(onHit: (b: Blow) => void) {
    if (this.out) return;
    this.out = true;
    const { s, path, rng } = this, n = Math.max(5, Math.min(8, Math.round((this.to - this.from) / 9)));
    let lane = rng() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const at = this.from + 6 + ((this.to - this.from - 12) * i) / (n - 1);
      lane = -lane;
      const half = Math.max(1.3, Math.min(2.5, breadth(s.sites, path.sample(at).at).half));
      const r = lane * Math.max(0.8, half * (i % 2 ? 0.8 : 0.45)), home = room(s, path, at, r) ?? room(s, path, at, -r);
      if (!home) continue;
      const walks = i % 3 !== 1, dir = rng() < 0.5 ? 1 : -1, to = room(s, path, at + dir * 14, i % 3 === 2 ? -r : r) ?? home;
      const yaw = kit.yawTo(home, walks ? to : path.sample(at).at);
      const f = Folk.make(s, home, yaw, castLook(kit.student(rng), { role: 'passerby' }), walks ? 'idle' : i % 2 ? 'phone' : 'talk', { set: this.set, id: `crowd@${Math.round(path.sample(this.from).at[0])},${Math.round(path.sample(this.from).at[1])}:${i}`, onHit: (b) => { if (Math.abs(b.speed) < 2.5 || !f) return; this.clean = false; onHit({ ...b, seen: this.witnesses(f) }); } });
      if (!f) continue;
      const w: Walker = { f, s: at, home, to, walks: walks && to !== home, aside: false, brushed: false, back: false };
      if (w.walks) this.stroll(w);
      this.folk.push(w);
    }
  }
  private witnesses(f: Folk) {
    let n = 0;
    for (const w of this.folk) if (w.f !== f && !w.f.gone) n += notice(w.f.a.position, w.f.a.yaw, f.a.position, 0.6);
    return n;
  }
  private stroll(w: Walker) {
    void w.f.a.walkTo(w.back ? w.home : w.to, { speed: 1.1 + this.rng() * 0.4, within: 0.8, direct: dist(w.f.at, w.home) < 20 }).then((ok) => {
      if (!ok || w.f.gone || w.aside) return;
      w.back = !w.back; this.stroll(w);
    });
  }

  bell(at: number, lane: number) {
    let n = 0;
    for (const w of this.folk) {
      if (w.aside || w.f.gone || w.f.hurt) continue;
      const q = this.path.project(w.f.at, this.from - 30, this.to + 30);
      if (q.s < at - 2 || q.s > at + 25) continue;
      const o = offset(this.path, q.s, w.f.at), d = o >= lane ? 1 : -1;
      const spot = room(this.s, this.path, q.s, lane + d * 2.8) ?? room(this.s, this.path, q.s, lane - d * 2.8);
      if (!spot || Math.abs(o - lane) > 2) continue;
      w.aside = true; n++;
      void w.f.a.walkTo(spot, { speed: 2.6, within: 0.6, direct: true }).then(() => { if (!w.f.gone) w.f.a.face(this.s.here); });
    }
    return n;
  }

  blocks(me: XZ, yaw: number, reach: number) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (const w of this.folk) {
      if (w.f.gone || w.aside) continue;
      const p = w.f.a.position, dx = p.x - me[0], dz = p.z - me[1], f = dx * fx + dz * fz;
      if (f > 0 && f < reach && Math.abs(dx * -fz + dz * fx) < 1.3) return true;
    }
    return false;
  }

  tick(me: XZ, fast: boolean, t: number) {
    let n = 0;
    for (const w of this.folk) {
      if (w.brushed || w.f.gone || w.aside) continue;
      const p = w.f.a.position, d = Math.hypot(p.x - me[0], p.z - me[1]);
      if (d > 1.5 || !fast) continue;
      w.brushed = true; n++; this.clean = false;
      if (t - this.said > 2.5 && !w.f.hurt) { this.said = t; w.f.a.say(this.lines[Math.floor(this.rng() * this.lines.length)]); }
    }
    return n;
  }
  ahead() { return this.folk.filter((w) => !w.f.gone).map((w) => w.f.at); }
  leave() { this.done = true; for (const w of this.folk) w.f.leave(this.s); this.folk = []; }
}

export class Rival {
  readonly r: Rover; readonly v: Vehicle; readonly way: Way;
  private stage: Stage;
  private set?: QuestSet; private id = 'rival';
  private constructor(stage: Stage, r: Rover, way: Way) { this.stage = stage; this.r = r; this.v = r.v; this.way = way; }
  static make(s: PackHost, way: Way, color: string, plain: Appearance, set?: QuestSet, wait = false): Rival | null {
    const look = keepLook(plain, { role: 'rival rider' }, s.ctx.services.characters);
    const p = way.path, k = 16, lane = room(s, p, k, 1.2) ? 1.2 : room(s, p, k, -1.2) ? -1.2 : 0;
    const at = side(p, k, lane), yaw = kit.yawTo(at, p.sample(k + 8).at);
    const build = () => {
      const stage = new Stage(s), v = stage.car('bike', at, yaw, { driver: 'ai', color });
      if (!v) { stage.clear(); return null; }
      seatDriver(s.ctx.services.characters, v, look);
      const r = stage.drive(v, p, k);
      r.accel = 3.5; r.brake = 7;
      return new Rival(stage, r, way);
    };
    const seat = (q: Rival) => { const r = q.r; r.path = p; r.s = k; r.speed = r.want = 0; r.lane = r.laneTo = lane; r.stopAt = p.length - 4; r.put(); return q; };
    if (!set) { const q = build(); return q && seat(q); }
    const w = questWorld(s.ctx), name = `rival${color}`, old = set.get<Rival>(name);
    const id = old && dist(old.at, at) > 3 && (w.seen(old.at, 2) || w.seen(at, 2)) ? `${name}#${Math.round(s.ctx.time * 10)}` : name;
    let turns = 0;
    const q = set.keep<Rival | null>(id, {
      at: (f) => f!.at, size: 2, after: wait ? 'stay' : 'leave',
      build: () => { const f = build(); return f && seat(f); },
      alive: (f) => !!f && f.alive,
      reuse: (f) => { (f as { way: Way }).way = way; seatDriver(s.ctx.services.characters, f!.v, look); seat(f!); turns = 0; },
      rest: (f) => { if (wait) return; f!.r.want = 8; f!.r.stopAt = f!.r.path.length; },
      idle: (f, dt) => {
        const r = f!.r;
        if (wait) return;
        if (r.path.length - r.s < 15 && turns < 6) { turns++; const on = onward(s.sites, f!.at, f!.v.yaw); if (on) { r.reroute(on); r.laneTo = 0; } }
        f!.stage.update(dt);
      },
      drop: (f) => f!.stage.clear(),
    });
    if (q) { q.set = set; q.id = id; }
    return q;
  }
  get at() { return xz(this.v); }
  get done() { return this.r.arrived; }
  get alive() { return this.stage.alive(this.v); }
  ride(dt: number, k: number, slow: boolean, me: XZ, mine: number, speed: number) {
    const r = this.r, p = this.way.path;
    r.want = Math.max(5, paceAt(this.way, r.s + 5)) * k * (slow ? 0.7 : 1);
    if (dist(me, this.at) < 14) {
      const o = offset(p, mine, me), lead = r.s - mine;
      if (Math.abs(o - r.laneTo) < 1.5) r.laneTo = o > 0 ? Math.max(-2, o - 1.8) : Math.min(2, o + 1.8);
      if (lead < 0 && lead > -6 && Math.abs(o - r.lane) < 1.1) r.want = Math.min(r.want, Math.max(2, speed - 1.5));
      else if (lead > 0 && lead < 5 && Math.abs(o - r.lane) < 1 && speed > r.speed) r.want = Math.min(r.want, speed * 0.8);
    }
    this.stage.update(dt);
  }
  wait(dt: number) { this.r.want = 0; this.stage.update(dt); }
  clear() { if (this.set) this.set.release(this.id, 'leave'); else this.stage.clear(); }
}

export const seen = (s: Session, p: XZ) => noticed(s, p, 4);

export function ease(v: Vehicle, cap: number, dt: number) {
  const b = v.body;
  if (!b?.isValid() || !b.isDynamic()) return;
  const l = b.linvel(), sp = Math.hypot(l.x, l.z);
  if (sp <= cap) return;
  const k = Math.max(cap, sp - 11 * dt) / sp;
  b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
}
