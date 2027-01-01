import { yawForward } from '../../../core/geo.ts';
import { GROUP, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import { AwaitFooting, type Footing } from '../entry-cover/footing.ts';
import { coverMayWalk } from '../../vehicles/peaceful-cover/wheel.ts';

const GROUND = GROUP.ground | GROUP.static;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const SETTLE = 0.08;
const PATIENCE = 2.5;

interface Hop { from: V3; to: V3; t: number; time: number; edge: number; lift: number }

const carUnder = (c: RAPIER.Collider | null, y: number) => !!c?.isValid() && (c.collisionGroups() >>> 16) === GROUP.vehicle && y - (c.parent()?.translation().y ?? Infinity) > 0.6;

export function hopAt(h: Pick<Hop, 'from' | 'to' | 'edge' | 'lift'>, k: number, out: V3) {
  const u = clamp(k, 0, 1), s = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
  out.x = mix(h.from.x, h.to.x, s); out.z = mix(h.from.z, h.to.z, s);
  const fall = clamp((s - h.edge) / (1 - h.edge), 0, 1), up = clamp(s / Math.max(0.1, h.edge * 0.6), 0, 1);
  out.y = mix(h.from.y + h.lift * up * (2 - up), h.to.y, fall * fall);
  return out;
}

export class Descent {
  private body: Body;
  private car: Vehicle | null = null;
  private then: (() => void) | null = null;
  private hop: Hop | null = null;
  private waited = 0;
  private stood = 0;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private held = new AwaitFooting();

  constructor(body: Body) { this.body = body; }

  get active() { return !!this.then || this.held.active; }

  private get aloft() { const b = this.body; return b.grounded && carUnder(b.floor, b.feet.y); }
  private get falling() {
    const b = this.body, f = b.feet;
    if (b.grounded) return false;
    if (b.vel.y > 0.5) return true;
    const g = b.floorAt(f.x, f.y + 0.2, f.z, 6);
    return !!g && f.y - g.y > 0.12;
  }

  begin(car: Vehicle, then: () => void) {
    if (!coverMayWalk(car)) return false;
    if (this.active) { this.drop(); return true; }
    if (this.aloft) { if (!this.plan(car)) return false; }
    else if (!this.falling) return false;
    this.car = car; this.then = then; this.waited = this.stood = 0;
    return true;
  }

  ask(car: Vehicle, then: () => void, footing: () => Footing, climb: { from: V3; to: V3 } | null) {
    if (!coverMayWalk(car)) return false;
    const f = footing();
    if (f === 'free') return this.begin(car, then);
    if (f === 'lost') return false;
    if (this.active) { this.drop(); return true; }
    if (!climb) {
      if (this.aloft) { if (!this.plan(car)) return false; this.hop = null; }
      else if (!this.falling) return false;
    }
    this.held.hold(car, then, footing, climb);
    return true;
  }

  drop() { this.car = this.then = this.hop = null; this.held.drop(); }
  placed() { this.car = this.then = this.hop = null; this.held.placed(this.body.feet); }

  tick(dt: number, free: boolean) {
    if (this.held.active) { this.held.tick(dt, (car, then) => { if (!this.begin(car, then)) then(); }); return; }
    const car = this.car;
    if (!car || !this.then) return;
    if (!free || Math.abs(car.speed) > 3) { this.drop(); return; }
    this.waited += dt;
    const b = this.body;
    if (!this.hop && b.grounded) {
      if (this.aloft) {
        if (this.plan(car)) return;
        this.stood = SETTLE;
      }
      this.stood += dt;
      if (this.stood < SETTLE) return;
    } else if (this.waited < PATIENCE) { this.stood = 0; return; }
    const go = this.then;
    this.drop();
    go();
  }

  step(dt: number) {
    const h = this.hop, b = this.body;
    if (!h) {
      if (this.then) { const k = Math.max(0, 1 - (b.grounded ? 20 : 6) * dt); b.vel.x *= k; b.vel.z *= k; }
      return false;
    }
    h.t += dt;
    const k = h.t / h.time;
    if (k >= 1) {
      const { car, then, waited } = this;
      b.place(h.to.x, h.to.y, h.to.z);
      this.car = car; this.then = then; this.waited = waited;
      b.landed = 4;
      return true;
    }
    const p = hopAt(h, k, this.at);
    b.vel.x = (p.x - b.feet.x) / dt; b.vel.y = (p.y - b.feet.y) / dt; b.vel.z = (p.z - b.feet.z) / dt;
    b.carry(p);
    return true;
  }

  private plan(car: Vehicle) {
    const b = this.body, f = b.feet, o = car.position, [fx, fz] = yawForward(car.yaw), hw = car.size.x / 2, hl = car.size.z / 2;
    const world = (lx: number, lz: number) => ({ x: o.x - fz * lx - fx * lz, z: o.z + fx * lx - fz * lz });
    const dx = f.x - o.x, dz = f.z - o.z, lx = dz * fx - dx * fz, lz = -(dx * fx + dz * fz);
    const door = (car.seat?.x ?? -1) > 0.1 ? 1 : -1, dz0 = car.seat?.z ?? 0, out = 0.5;
    const along = clamp(lz, -hl + 0.4, hl - 0.4), across = clamp(lx, -hw + 0.3, hw - 0.3);
    const spots: [number, number, number][] = [
      [door * (hw + out), dz0, -0.8], [door * (hw + out), along, -0.5], [-door * (hw + out), along, 0.3],
      [across, hl + out, 0.8], [across, -hl - out, 0.8],
      [door * (hw + out), hl - 0.4, 0], [door * (hw + out), -hl + 0.4, 0], [-door * (hw + out), hl - 0.4, 0.5], [-door * (hw + out), -hl + 0.4, 0.5],
    ];
    let best: Hop | null = null, score = Infinity;
    for (const [sx, sz, bias] of spots) {
      const w = world(sx, sz), len = Math.hypot(w.x - f.x, w.z - f.z);
      if (len > 4.5 || len + bias >= score) continue;
      const g = b.floorAt(w.x, o.y + 0.7, w.z, 1.5, GROUND);
      if (!g || g.ny < 0.7 || !b.free(w.x, g.y, w.z)) continue;
      const to = { x: w.x, y: g.y, z: w.z };
      let top = f.y, edge = 0;
      for (let s = 0.1; s < 1; s += 0.1) {
        const q = b.floorAt(mix(f.x, to.x, s), f.y + 1.2, mix(f.z, to.z, s), 4, GROUP.vehicle | GROUP.static | GROUP.prop);
        if (q && q.y > g.y + 0.4) { top = Math.max(top, q.y); edge = s; }
      }
      if (top - f.y > 0.9) continue;
      const high = top + 0.6;
      if (!b.clearLine({ x: f.x, y: high, z: f.z }, { x: to.x, y: high, z: to.z }) || !b.clearLine({ x: to.x, y: high, z: to.z }, { x: to.x, y: g.y + 0.3, z: to.z })) continue;
      if (len + bias + (top - f.y) * 2 >= score) continue;
      score = len + bias + (top - f.y) * 2;
      best = { from: { ...f }, to, t: 0, time: clamp(0.3 + len * 0.12 + (f.y - g.y) * 0.12, 0.45, 0.85), edge: clamp(edge - 0.05, 0.1, 0.7), lift: 0.12 + (top - f.y) };
    }
    if (!best) return false;
    this.hop = best;
    return true;
  }
}
