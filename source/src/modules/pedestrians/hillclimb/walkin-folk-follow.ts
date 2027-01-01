import { yawFromDir } from '../../../core/geo.ts';
import { depthOf, sideOf, spotOf, type Passage } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { ActorPoint } from '../actors/api.ts';
import type { ActorBody, Cast } from '../actors/cast.ts';
import { toPt } from '../actors/host.ts';
import { simOf } from './walkin-folk-bodies.ts';

interface Order { kind: string; who?: () => ActorPoint; gap?: number; catchUp?: boolean; mark?: boolean; top?: number; run?: boolean; rest?: boolean; replan?: number; lost?: number }
type Body = Pick<ActorBody, 'body' | 'position' | 'alive'> & {
  cast: Cast; order: Order; inside: string | null; path: unknown; job: unknown; noWay: boolean; hidden: boolean; awayT: number; fails: number; retry: number;
  waiting: boolean; moving: boolean; gait: string; ride: unknown; loan: unknown; going: unknown; hurtKind: unknown; passage: unknown; lurk: number; veiled: boolean; lastEdge: unknown;
  track: { seen: boolean; trail: number[]; update(p: V3, dt: number, v?: { vx: number; vz: number }): void };
  tick(dt: number): void; setPath(r: unknown): void; travel(to: V3, speed: number, within: number, dt: number): boolean | null; stand(dt: number, look?: V3): void; turn(dt: number, rate: number): void;
};

const FAR = 30;
const GIVE_UP = 12;
const THROUGH = 1.2;

interface Trip { b: Body; d: Passage; inward: boolean;   stays: boolean; leg: 'to' | 'through' | 'wait'; t: number; n: number; crumbs: number[]; tick: (dt: number) => void; own: boolean }

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const keyOf = (d: Passage) => `${d.building}/${d.level}`;

export class Escort {
  private ctx: Ctx;
  private trips = new Map<Body, Trip>();
  private d: Passage | null = null;
  private inside = false;
  private look = 0;
  private crumbs: number[] = [];
  constructor(ctx: Ctx) { this.ctx = ctx; }

  get busy() { return this.trips.size; }

  private cast(): Cast | null {
    const sim = simOf(this.ctx);
    if (!sim) return null;
    for (const a of sim.npcs) { const c = (a.npc?.actor as unknown as Body | undefined)?.cast; if (c?.list) return c; }
    return null;
  }

  crossed(d: Passage, inside: boolean) {
    if (inside || this.d?.hero !== d.hero) this.crumbs = [d.in.x, d.in.z];
    this.d = d; this.inside = inside; this.look = 0;
    for (const t of [...this.trips.values()]) if (t.stays) { if (!inside) this.end(t); }
    else if (t.inward !== inside) { t.inward = inside; t.t = 0; if (t.leg !== 'through') { t.leg = 'to'; t.crumbs = []; t.b.setPath(null); } }
    this.enlist();
  }
  reset() { for (const t of [...this.trips.values()]) this.end(t); this.d = null; this.crumbs = []; }

  private follows(b: Body, within = 1.5) {
    const o = b.order;
    if (o.kind !== 'follow' || !o.who) return false;
    let p; try { p = toPt(o.who()); } catch { return false; }
    return !!p && flat(p, b.cast.sim.focus) < within;
  }

  private enlist() {
    const d = this.d, cast = d && this.cast();
    if (!d || !cast) return;
    const want = this.inside ? keyOf(d) : null;
    for (const c of cast.list) {
      const b = c as unknown as Body;
      if (this.trips.has(b) || b.inside === want || b.order.kind !== 'follow') continue;
      const stays = !b.order.catchUp || !!b.order.mark;
      if (stays ? !this.inside || !this.follows(b, 8) : !this.follows(b)) continue;
      if (b.inside !== (this.inside ? null : keyOf(d))) continue;
      if (b.ride || b.loan || b.going || b.hurtKind || b.passage || b.lurk > 0 || b.veiled || flat(b.position, d.at) > FAR || Math.abs(b.position.y - d.at.y) > 2.5) continue;
      const own = Object.prototype.hasOwnProperty.call(b, 'tick'), tick = b.tick;
      const t: Trip = { b, d, inward: this.inside, stays, leg: 'to', t: 0, n: 0, crumbs: this.inside ? [] : this.back(b.position), tick, own };
        if (stays) t.n = [...this.trips.values()].filter((q) => q.stays).length;
      b.hidden = false; b.awayT = 0; b.setPath(null);
      b.tick = (dt) => { try { if (this.step(t, dt)) return; } catch (e) { console.warn('[walkin]', e); this.end(t); } tick.call(b, dt); };
      this.trips.set(b, t);
    }
  }

  private back(p: V3) {
    const c = this.crumbs;
    let k = -2, best = 8;
    for (let i = 0; i < c.length; i += 2) { const r = Math.hypot(c[i] - p.x, c[i + 1] - p.z); if (r < best) { best = r; k = i; } }
    return c.slice(0, k + 2);
  }

  tick(dt: number) {
    const d = this.d;
    if (!d) return;
    const st = this.ctx.services.interiors?.inside, p = this.ctx.services.player.position;
    if (!!st !== this.inside || (st && (st.building.id !== d.building || st.level !== d.level))) { this.reset(); return; }
    if (st) {
      const c = this.crumbs, n = c.length;
      if (n < 2 || Math.hypot(p.x - c[n - 2], p.z - c[n - 1]) > 1) { c.push(p.x, p.z); if (c.length > 400) c.splice(2, 2); }
    } else if (!this.trips.size && flat(p, d.at) > FAR) { this.d = null; return; }
    if ((this.look -= dt) <= 0) { this.look = 0.5; if (this.inside) this.enlist(); }
  }

  private side(b: Body, room: string | null) {
    b.inside = room; b.hidden = false; b.awayT = 0; b.fails = 0; b.lastEdge = null;
    b.body.npc!.indoor = !!room; b.body.npc!.building = room ? this.d?.building : undefined;
  }

  private end(t: Trip) {
    const b = t.b;
    if (!this.trips.delete(b)) return;
    if (t.own) b.tick = t.tick; else delete (b as Partial<Body>).tick;
    if (!b.alive) return;
    b.setPath(null); b.waiting = false; b.moving = false;
    const o = b.order;
    if (o.kind === 'follow') { o.rest = false; o.replan = 0; o.lost = 0; }
    b.retry = 0;
    const f = b.cast.sim.focus;
    if (b.track.seen) b.track.trail = [b.position.x, b.position.z, f.x, f.z];
  }

  private step(t: Trip, dt: number): boolean {
    const b = t.b, a = b.body, p = a.position, f = b.cast.sim.focus, d = t.d, want = t.inward ? keyOf(d) : null;
    if (!b.alive || b.order.kind !== 'follow' || b.loan || b.hurtKind || b.ride || !f.onFoot) { if (t.leg === 'through') this.side(b, depthOf(d, p.x, p.z) < 0 ? keyOf(d) : null); this.end(t); return false; }
    a.dist = flat(p, f); t.t += dt;
    if (t.stays) {
      b.moving = false; b.waiting = true;
      const spot = spotOf(d, 2.2 + Math.floor(t.n / 2) * 1.2, (t.n % 2 ? -1 : 1) * (d.width / 2 + 0.9));
      if (t.leg === 'to') {
        const r = flat(p, spot) < 0.6 ? true : b.travel(spot, 3, 0.5, dt);
        if (r !== false || t.t > GIVE_UP) { b.setPath(null); t.leg = 'wait'; }
      } else b.stand(dt, f);
      a.state = b.moving ? 'walk' : 'npc';
      b.turn(dt, 7);
      return true;
    }
    b.track.update(f, dt, f);
    if (t.leg !== 'through' && b.inside === want) { this.end(t); return false; }
    if (t.t > GIVE_UP) { if (t.leg === 'through') this.side(b, depthOf(d, p.x, p.z) < 0 ? keyOf(d) : null); this.end(t); return false; }
    b.hidden = false; b.moving = false; b.waiting = false;
    const from = t.inward ? d.out : d.in, to = t.inward ? d.in : d.out;
    const pace = Math.min(b.order.top ?? 7, Math.max(2.2, Math.min(6, Math.hypot(f.vx, f.vz) + flat(p, f) * 0.4)));

    if (t.leg === 'to') {
      const near = flat(p, from) < 0.7 || (Math.abs(sideOf(d, p.x, p.z)) < 0.6 && Math.abs(depthOf(d, p.x, p.z)) < Math.abs(depthOf(d, from.x, from.z)) + 0.5);
      if (near) { b.setPath(null); t.leg = 'wait'; }
      else if (!t.inward) {
        const q = t.crumbs, n = q.length;
        const goal = n >= 2 ? { x: q[n - 2], y: p.y, z: q[n - 1] } : from;
        if (this.walk(b, goal, pace, dt) < 0.3 && n >= 2) q.length = n - 2;
      } else {
        const r = flat(p, from) < 6 ? (this.walk(b, from, pace, dt), false) : b.travel(from, pace, 0.5, dt);
        if (r === null) { if (flat(p, from) < 12) this.walk(b, from, pace, dt); else { this.end(t); return false; } }
        else if (r === true) { b.setPath(null); t.leg = 'wait'; }
      }
    }
    if (t.leg === 'wait') {
      const through = depthOf(d, f.x, f.z) * (t.inward ? -1 : 1);
      let ahead = false;
      for (const o of this.trips.values()) if (o !== t && o.leg === 'through' && flat(o.b.position, p) < 1) ahead = true;
      if ((through > THROUGH || flat(f, d.at) > 3) && !ahead && flat(f, p) > 0.9) t.leg = 'through';
      else { b.waiting = true; b.stand(dt, f); }
    }
    if (t.leg === 'through') {
      if (this.walk(b, to, Math.min(pace, d.floor ? 3.4 : 4.5), dt) < 0.15) {
        this.side(b, want);
        const s = spotOf(d, depthOf(d, to.x, to.z)); p.y = s.y;
        this.end(t);
        return true;
      }
      this.side(b, depthOf(d, p.x, p.z) < 0 ? keyOf(d) : null);
    }
    a.state = b.moving ? 'walk' : 'npc';
    b.turn(dt, 9);
    return true;
  }

  private walk(b: Body, to: V3, pace: number, dt: number) {
    const a = b.body, p = a.position, dx = to.x - p.x, dz = to.z - p.z, l = Math.hypot(dx, dz);
    if (l < 1e-3) return 0;
    const v = Math.min(pace, Math.max(a.speed, 1) + 10 * dt), m = Math.min(l, v * dt);
    p.x += (dx / l) * m; p.z += (dz / l) * m;
    const d = this.d!, k = depthOf(d, p.x, p.z);
    const y = Math.abs(sideOf(d, p.x, p.z)) < 1.5 && (Math.abs(k) < 3 || (d.floor && Math.abs(k) < Math.abs(depthOf(d, (k > 0 ? d.out : d.in).x, (k > 0 ? d.out : d.in).z)) + 0.5)) ? spotOf(d, k).y : b.inside ? p.y : b.cast.sim.obs.lift(p.x, p.z, b.cast.world.groundY(p.x, p.z, p.y));
    p.y += (y - p.y) * Math.min(1, dt * (d.floor && Math.abs(y - p.y) < 0.25 ? 30 : 12));
    a.velocity.x = (dx / l) * v; a.velocity.z = (dz / l) * v; a.speed = v;
    a.anim = v > 2.8 ? 'run' : 'walk'; b.gait = a.anim; b.moving = true;
    a.face = yawFromDir(dx, dz);
    return l - m;
  }
}
