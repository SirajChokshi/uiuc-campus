import { yawFromDir } from '../../../core/geo.ts';
import { keptLook } from '../people-pdata9/persona.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';
import { mindOf } from '../reactions/mind.ts';
import type { Spot } from '../spots.ts';
import { angleDiff, clamp } from '../util.ts';

interface P { x: number; z: number }
type Goal = NonNullable<Agent['goal']>;

const RANGE = 60;
const OPENS = 0.8, GAP = 0.75;
const PACE = 1.7;
const PATIENCE = 9;

interface Call {
  bus: Vehicle; spot: Spot;
  x: number; y: number; z: number; c: number; s: number;
  side: number; at: number; floor: number;
  way: P[]; len: number; reach: number;
  out: P; ground: number;
  t: number; next: number;
  left: number;
  queue: Agent[];
  open: boolean;
}

interface Pass {
  call: Call; goal: Goal; off: boolean;
  d: number;
  waiting: boolean; stand: P; took: number;
}

export class BusDoors {
  private c: Crowd;
  private calls: Call[] = [];
  private passes = new Map<Agent, Pass>();
  private now: Call | null = null;

  constructor(c: Crowd) { this.c = c; }

  reset() { for (const k of this.calls) this.shut(k); this.calls = []; this.passes.clear(); this.now = null; }

  private world(k: Call, x: number, z: number): P { return { x: k.x + x * k.c + z * k.s, z: k.z - x * k.s + z * k.c }; }
  private outside(k: Call, p: P) { return (p.x - k.x) * k.c - (p.z - k.z) * k.s - k.side; }

  arrive(bus: Vehicle | undefined, spot: Spot, x: number, z: number) {
    this.now = null;
    const sim = this.c.sim, f = sim.focus;
    if (!bus || (x === spot.x && z === spot.z) || Math.hypot(x - f.x, z - f.z) > RANGE || f.inside) return;
    const had = this.calls.find((k) => k.bus === bus && k.open);
    if (had) { this.now = had; return; }
    const door = bus.doorFor?.('driver');
    const side = (bus.size?.x || 2.6) / 2, at = (door?.id === 'bus' ? door.center.z : -(bus.size?.z || 12) / 2 + 1) + 0.1;
    const cushion = bus.cabin?.seats[1]?.at.y;
    const k: Call = {
      bus, spot, x: bus.position.x, y: bus.position.y, z: bus.position.z, c: Math.cos(bus.yaw), s: Math.sin(bus.yaw),
      side, at, floor: cushion ? clamp(cushion - 0.45, 0.3, 0.8) : 0.4,
      way: [], len: 0, reach: 0, out: { x, z }, ground: 0, t: 0, next: 0, left: 0, queue: [], open: true,
    };
    const obs = sim.obs, face = this.world(k, side, at);
    let out: P | null = null, reach = 0;
    for (const r of [0.75, 0.55, 1.0]) {
      const q = this.world(k, side + r, at);
      if (obs.free(q.x, q.z, 0.3) && obs.clearLine(face.x, face.z, q.x, q.z, 0.2)) { out = q; reach = r; break; }
    }
    if (!out) return;
    k.out = out; k.reach = reach; k.ground = sim.classChange.doors.ground(out.x, out.z);
    if (Math.abs(k.ground - k.y) > 1) k.ground = k.y;
    k.way = [{ x: 0.05, z: at + 2.4 }, { x: 0.1, z: at + 0.35 }, { x: 0.45, z: at }, { x: side + reach, z: at }];
    for (let i = 1; i < k.way.length; i++) k.len += Math.hypot(k.way[i].x - k.way[i - 1].x, k.way[i].z - k.way[i - 1].z);
    this.calls.push(k);
    this.now = k;
  }

  aim(x: number, z: number): P { return this.now?.out ?? { x, z }; }

  keep(n: number) {
    const k = this.now;
    this.now = null;
    if (!k) return 0;
    k.left = Math.min(5, k.left + n);
    return n;
  }

  busy(bus: Vehicle) {
    for (const k of this.calls) {
      if (k.bus !== bus || !k.open || k.t > PATIENCE) continue;
      if (k.left > 0) return true;
      for (const [a, p] of this.passes) if (p.call === k && a.alive && (p.off ? this.outside(k, a.position) < 0.4 : p.waiting || this.outside(k, a.position) > -0.3)) return true;
      return this.c.riders.coming(bus);
    }
    return false;
  }

  get any() { return this.passes.size > 0; }
  each(fn: (a: Agent, off: boolean, left: number) => void) {
    for (const [a, p] of this.passes) if (!p.waiting && a.alive) fn(a, p.off, p.off ? Infinity : (p.d - 0.6) / PACE);
  }

  close(bus: Vehicle) { for (const k of this.calls) if (k.bus === bus) this.shut(k); }

  private shut(k: Call) {
    if (!k.open) return;
    k.open = false; k.left = 0;
    for (const [a, p] of this.passes) {
      if (p.call !== k || !a.alive) continue;
      const o = this.outside(k, a.position);
      if (p.waiting) this.release(a, p);
      else if (p.off ? o < -0.1 : o < 0.3) { this.passes.delete(a); this.c.sim.remove(a); }
      else if (!p.off) this.release(a, p);
    }
  }


  update(dt: number) {
    if (!this.calls.length) return;
    for (const [a, p] of this.passes) {
      if (!a.alive) { this.passes.delete(a); continue; }
      if (a.goal === p.goal && a.state === 'walk' && !a.mind?.act) continue;
      if (!p.waiting && this.outside(p.call, a.position) < 0.1 && a.state !== 'hit' && a.state !== 'down') { this.passes.delete(a); this.c.sim.remove(a); }
      else this.release(a, p);
    }
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const k = this.calls[i];
      k.t += dt;
      if (k.open && (Math.hypot(k.bus.position.x - k.x, k.bus.position.z - k.z) > 1 || Math.abs(k.bus.speed || 0) >= 1 || k.t > 40)) this.c.riders.depart(k.bus);
      if (k.open) {
        if (k.t >= k.next) this.admit(k);
      }
      if (k.open && (k.left > 0 || this.c.riders.coming(k.bus))) continue;
      let any = false;
      for (const p of this.passes.values()) if (p.call === k) { any = true; break; }
      if (!any && k.t > 1) { this.shut(k); this.calls.splice(i, 1); }
    }
  }

  private admit(k: Call) {
    const c = this.c, sim = c.sim;
    if (k.left > 0) {
      k.left--;
      if (!c.riders.space(k.out.x, k.out.z)) { k.left = 0; return; }
      const m = sim.demand.mix(k.out.x, k.out.z), a = c.host.make(k.out.x, k.out.z, sim.demand.dominant(m), m);
      c.riders.alighted(a);
      const p = this.take(a, k, true, k.t < 0.1 ? Math.max(0, k.len - k.reach - k.side - OPENS * PACE) : 0);
      this.place(a, p, 0);
      a.yaw = a.face;
      k.next = k.t + GAP;
      return;
    }
    if (k.t < OPENS) return;
    k.queue = k.queue.filter((a) => this.passes.get(a)?.waiting);
    const a = k.queue[0];
    if (!a) return;
    for (const p of this.passes.values()) if (p.call === k && p.off && p.d < k.len - k.reach + 0.2) return;
    k.queue.shift();
    const p = this.passes.get(a)!;
    p.waiting = false; p.d = k.len + Math.hypot(a.position.x - k.out.x, a.position.z - k.out.z); p.took = 0;
    k.next = k.t + GAP;
  }

  private take(a: Agent, k: Call, off: boolean, d: number): Pass {
    const goal: Goal = { x: k.out.x, z: k.out.z, then: 'door' };
    const p: Pass = { call: k, goal, off, d, waiting: !off, stand: { x: a.position.x, z: a.position.z }, took: 0 };
    a.goal = goal; a.edge = null; a.next = null; a.state = 'walk'; a.stuck = 0;
    keptLook(a);
    const m = mindOf(a); m.pending++; m.rider = 'on';
    this.passes.set(a, p);
    return p;
  }

  private release(a: Agent, p: Pass) {
    this.passes.delete(a);
    const m = mindOf(a), k = p.call;
    m.pending = Math.max(0, m.pending - 1);
    if (p.off) m.rider = 'off';
    a.ground = k.ground; a.gx = 1e9; a.checkX = a.position.x; a.checkZ = a.position.z; a.checkT = 0; a.stuck = 0;
    if (a.goal !== p.goal) return;
    if (!p.off && !k.open) return;
    a.goal = null;
    if (a.state !== 'walk' || m.act) return;
    if (p.off) a.goal = { x: k.spot.ax, z: k.spot.az, then: 'route' };
    else this.c.host.rejoin(a);
  }

  private beside(a: Agent, k: Call): P {
    const obs = this.c.sim.obs, here = a.position;
    const along = (here.x - k.x) * k.s + (here.z - k.z) * k.c - k.at, dir = along < 0 ? -1 : 1;
    for (let i = 0; i < 8; i++) {
      const s = i < 6 ? dir : -dir, n = i < 6 ? i : i - 6;
      const q = this.world(k, k.side + 0.7 + (n % 2) * 0.7, k.at + s * (1.1 + Math.floor(n / 2) * 0.8));
      if (!obs.free(q.x, q.z, 0.3) || !obs.clearLine(here.x, here.z, q.x, q.z, 0.2) || !obs.clearLine(q.x, q.z, k.out.x, k.out.z, 0.2)) continue;
      let taken = false;
      for (const p of this.passes.values()) if (p.waiting && Math.hypot(p.stand.x - q.x, p.stand.z - q.z) < 0.6) { taken = true; break; }
      if (!taken) return q;
    }
    return { x: here.x, z: here.z };
  }

  tick(a: Agent, dt: number): boolean {
    if (!this.calls.length) return false;
    let p = this.passes.get(a);
    if (!p) {
      if (a.mind?.rider !== 'on' || a.goal?.then !== 'door' || a.state !== 'walk' || a.mind.act) return false;
      const g = a.goal, k = this.calls.find((q) => q.open && q.out.x === g.x && q.out.z === g.z);
      if (!k || Math.hypot(g.x - a.position.x, g.z - a.position.z) > 2.2 || !this.c.sim.obs.clearLine(a.position.x, a.position.z, g.x, g.z, 0.2)) return false;
      const stand = this.beside(a, k);
      p = this.take(a, k, false, k.len);
      p.stand = stand; k.queue.push(a);
    }
    const k = p.call, pos = a.position, host = this.c.host;
    if (a.goal !== p.goal || a.state !== 'walk' || a.mind?.act) return false;
    p.took += dt;
    if (p.waiting) {
      const d = Math.hypot(p.stand.x - pos.x, p.stand.z - pos.z);
      if (d > 0.3 && p.took < 3) host.steer(a, p.stand.x, p.stand.z, Math.min(1.6, 0.6 + d), dt);
      else {
        p.took = 3; host.halt(a, dt); a.anim = 'idle';
        const f = this.world(k, k.side, k.at); a.face = yawFromDir(f.x - pos.x, f.z - pos.z);
      }
      this.turn(a, dt);
      return true;
    }
    const f = this.c.f;
    if (p.off && f.onFoot && this.outside(k, pos) > -0.8 && Math.hypot(f.x - k.out.x, f.z - k.out.z) < 0.7 && p.took < 4) {
      a.velocity.x = a.velocity.z = a.speed = 0; a.anim = 'idle';
      return true;
    }
    this.place(a, p, PACE * dt);
    this.turn(a, dt);
    if (p.off ? p.d >= k.len : p.d <= 0.6) {
      if (p.off) this.release(a, p);
      else { this.passes.delete(a); this.c.sim.remove(a); }
    }
    return true;
  }

  private turn(a: Agent, dt: number) { a.yaw += clamp(angleDiff(a.yaw, a.face), -8 * dt, 8 * dt); }

  private place(a: Agent, p: Pass, step: number) {
    const k = p.call, pos = a.position;
    let x: number, z: number, dx: number, dz: number, y = k.ground;
    if (p.d > k.len) {
      const l = Math.hypot(k.out.x - pos.x, k.out.z - pos.z) || 1e-6, m = Math.min(l, step);
      dx = (k.out.x - pos.x) / l; dz = (k.out.z - pos.z) / l;
      x = pos.x + dx * m; z = pos.z + dz * m;
      p.d = k.len + (l - m < 0.02 ? 0 : l - m);
      y = pos.y + (k.ground - pos.y) * 0.2;
    } else {
      p.d = clamp(p.d + (p.off ? step : -step), 0, k.len);
      let i = 1, rest = p.d, l = 0;
      for (; ; i++) {
        l = Math.hypot(k.way[i].x - k.way[i - 1].x, k.way[i].z - k.way[i - 1].z);
        if (rest <= l || i === k.way.length - 1) break;
        rest -= l;
      }
      const u = k.way[i - 1], v = k.way[i], t = clamp(rest / l, 0, 1), lx = u.x + (v.x - u.x) * t, lz = u.z + (v.z - u.z) * t;
      const w = this.world(k, lx, lz), s = p.off ? 1 : -1, ex = ((v.x - u.x) / l) * s, ez = ((v.z - u.z) / l) * s;
      x = w.x; z = w.z; dx = ex * k.c + ez * k.s; dz = -ex * k.s + ez * k.c;
      const up = clamp((k.side + 0.35 - lx) / 0.6, 0, 1);
      y = k.ground + (k.y + k.floor - k.ground) * up;
    }
    pos.x = x; pos.y = a.ground = y; pos.z = z; a.gx = 1e9;
    a.velocity.x = dx * PACE; a.velocity.z = dz * PACE; a.speed = PACE; a.anim = 'walk';
    a.face = yawFromDir(dx, dz);
  }
}
