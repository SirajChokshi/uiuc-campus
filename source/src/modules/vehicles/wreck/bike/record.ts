
import type { Ctx } from '../../../../core/types.ts';
import { Dents } from '../../dents.ts';
import { meet, type Slab } from '../../impact/boxes.ts';
import { PLUNGE } from '../../nride/plunge.ts';
import { roughness } from '../../twowheel/profile.ts';
import type { Car } from '../../vehicle.ts';
import type { StrikeOpts } from '../api.ts';
import { allowed, fleetOf, link, type Watcher } from './link.ts';
import { clamp01, crashMark, landMark, overMark, slideMark, type Cause, type Met } from './rules.ts';

export interface BikeHost {
  hit(v: Car, d: Dents, by: Car | undefined, e: { force: number; x: number; y: number; z: number }, amount: number, cost: number, x: number, z: number, nx: number, nz: number, spread: number): unknown;
  worn(v: Car, d: Dents, k: number): void;
  hurt(v: Car, n: number): void;
}

interface Crash { force: number; x: number; y: number; z: number }
interface Felt { struck?: { kind?: string; ref?: unknown } | null; touchdown?: number }

interface Down {
  v: Car; force: number; t: number; down: boolean;
  under: Car | null; rest: number;
}

const SAME = 0.6;
const LYING = 1.0;
const WEAR = 6;
const MOST_DOWN = 16;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const isRide = (v: Car | undefined): v is Car => !!v?.spec?.two && v.alive !== false;

const slab = (): Slab => ({ x: 0, z: 0, fx: 0, fz: -1, hw: 0, hl: 0 });
const A = slab(), B = slab();
function slabOf(s: Slab, v: Car) {
  s.x = v.position.x; s.z = v.position.z; s.fx = -Math.sin(v.yaw); s.fz = -Math.cos(v.yaw); s.hw = v.spec.w / 2; s.hl = v.spec.l / 2;
  return s;
}
const localX = (v: Car, dx: number, dz: number) => dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw);
const localZ = (v: Car, dx: number, dz: number) => dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw);

const vel = (v: Car, out: { x: number; z: number }) => {
  const u = v.chassis?.preVel;
  if (u) { out.x = u.x; out.z = u.z; } else { const s = v.speed || 0; out.x = -Math.sin(v.yaw) * s; out.z = -Math.cos(v.yaw) * s; }
  return out;
};
const U = { x: 0, z: 0 }, W = { x: 0, z: 0 };

export class BikeBook implements Watcher {
  private book = new Map<Car, Dents>();
  private seen = new WeakMap<Car, number>();
  private last = new WeakMap<Car, { t: number; amount: number; by?: Car }>();
  private downs: Down[] = [];
  private ctx: Ctx;
  private host: BikeHost;
  private clock = 0;
  private scan = 0;

  constructor(ctx: Ctx, host: BikeHost) {
    this.ctx = ctx; this.host = host;
    link.book = this;
    const ev = ctx.events;
    ev.on('vehicle:crash', (e) => {
      this.crash(e.vehicle as Car, e.other as Car | undefined, e);
      if (e.other) this.crash(e.other as Car, e.vehicle as Car, e);
    });
    ev.on('vehicle:fall', (e) => {
      const v = e.vehicle as Car;
      if (!isRide(v)) return;
      if (e.up) { this.forget(v); return; }
      this.fell(v, e.force);
    });
    ev.on('vehicle:bailout', (e) => { const v = e.vehicle as Car; if (isRide(v)) this.tip(v, e.speed, null); });
    ev.on('traffic:handover', (e) => { const v = e.vehicle as Car; if (e.reason === 'hit' && isRide(v) && !this.find(v)) this.tip(v, Math.max(0, v.speed || 0), null); });
    ev.on('vehicle:enter', (e) => this.forget(e.vehicle as Car));
    ev.on('vehicle:repaired', (e) => {
      const v = e.vehicle as Car;
      if (!v?.spec?.two) return;
      this.seen.set(v, e.health); this.last.delete(v);
      const d = this.book.get(v);
      if (!d) return;
      if (e.health >= 99.5) { d.changed = undefined; this.book.delete(v); }
      else d.follow(e.health);
    });
  }

  peek(v: Car) { return this.book.get(v); }

  entry(v: Car) {
    let d = this.book.get(v);
    if (!d) {
      const made = (d = new Dents(v.id));
      d.follow(this.seen.get(v) ?? 100);
      d.changed = (k) => this.host.worn(v, made, k);
      this.book.set(v, d);
    }
    return d;
  }

  private owed(v: Car) {
    const d = this.book.get(v);
    return d ? d.owed(v.health) : (this.seen.get(v) ?? 100) - v.health;
  }

  private settle(v: Car) {
    this.seen.set(v, v.health);
    const d = this.book.get(v);
    if (d && d.owed(v.health) > 0) d.follow(v.health);
  }

  private deal(v: Car, cause: Cause, by: Car | undefined, e: Crash, amount: number, cost: number, x: number, z: number, nx: number, nz: number, spread: number) {
    const d = this.entry(v), { w, l } = v.spec;
    this.settle(v);
    d.hit(Math.abs(nz) > 0.7 ? 0 : x, z, nx, nz, Math.max(spread, Math.abs(nz) > 0.7 ? w / 2 : 0.2), amount, w, l);
    link.cause = cause;
    try { return this.host.hit(v, d, by, e, amount, cost, x, z, nx, nz, spread); } finally { link.cause = 'crash'; }
  }

  private dealAt(v: Car, cause: Cause, by: Car | undefined, force: number, amount: number, x: number, y: number, z: number, nx: number, nz: number, spread: number, cost = 0) {
    const s = Math.sin(v.yaw), k = Math.cos(v.yaw), p = v.position;
    return this.deal(v, cause, by, { force, x: p.x + x * k + z * s, y: p.y + y, z: p.z - x * s + z * k }, amount, cost, x, z, nx, nz, spread);
  }

  private crash(v: Car, by: Car | undefined, e: Crash) {
    if (!isRide(v)) return;
    if (by && !by.spec) by = undefined;
    const cost = Math.max(0, this.owed(v));
    this.settle(v);
    const ok = allowed(this.ctx, v);
    if (ok <= 0 || v.depth) return;

    let force = e.force, met: Met = 'fixed';
    vel(v, U);
    if (by) {
      vel(by, W);
      const theirs = Math.hypot(W.x, W.z), closing = Math.hypot(U.x - W.x, U.z - W.z);
      if (by.spec.two) {
        met = 'ride';
        if (by.driver === 'none' && v.driver === 'player') force *= 0.6;
      } else if (theirs > 3 || v.driver === 'none') {
        met = 'car';
        force = Math.max(force, Math.min(closing, force * 1.6));
      }
    }

    const D = this.find(v);
    if (by && met === 'car' && Math.abs(v.roll) > LYING) {
      if (D && (D.under === by || D.rest > 0)) return;
      const d = D ?? this.tip(v, 0, null);
      d.down = true;
      this.roll(d, by, force, cost);
      return;
    }
    if (v.driver !== 'player' && force >= 4) this.tip(v, met === 'ride' ? force * 0.8 : force, met === 'car' ? by! : null);

    let amount = crashMark(force, met) * ok;
    const prev = this.last.get(v), again = !!prev && this.clock - prev.t < SAME;
    if (amount <= 0) { if (!again) this.last.set(v, { t: this.clock, amount: 0, by }); return; }
    if (prev && again) {
      const more = amount - prev.amount;
      if (more < 0.1) return;
      prev.amount = amount; prev.by ??= by; amount = more;
    } else this.last.set(v, { t: this.clock, amount, by });

    const hw = v.spec.w / 2, hl = v.spec.l / 2;
    let x = localX(v, e.x - v.position.x, e.z - v.position.z), z = localZ(v, e.x - v.position.x, e.z - v.position.z);
    let nx: number, nz: number, spread = 0.15;
    if (by) {
      const m = meet(slabOf(A, v), slabOf(B, by), W.x - U.x, W.z - U.z);
      nx = -localX(v, m.nx, m.nz); nz = -localZ(v, m.nx, m.nz);
      x = localX(v, m.x - v.position.x, m.z - v.position.z); z = localZ(v, m.x - v.position.x, m.z - v.position.z);
      if (!by.spec.two) spread = Math.abs(nx) > 0.7 ? 0.45 : 0.3;
      if (Math.abs(nx) > Math.abs(nz)) { nx = Math.sign(nx) || 1; nz = 0; } else { nz = Math.sign(nz) || -1; nx = 0; }
    } else if (Math.abs(z) / hl >= Math.abs(x) / hw || (!x && !z)) { nx = 0; nz = z > 0 ? 1 : -1; }
    else { nx = Math.sign(x); nz = 0; }
    if (nz) { z = nz * hl; x = clamp(x, -hw, hw); } else { x = nx * hw; z = clamp(z, -hl * 0.85, hl * 0.85); }
    this.deal(v, 'crash', by, { force, x: e.x, y: e.y, z: e.z }, amount, cost, x, z, nx, nz, spread);
  }

  private fell(v: Car, force: number) {
    const ok = allowed(this.ctx, v);
    if (ok <= 0 || v.depth) return;
    const prev = this.last.get(v), hl = v.spec.l / 2, fresh = !!prev && this.clock - prev.t < SAME;
    if (!fresh || prev.amount <= 0) {
      const c = v.chassis as Felt | null | undefined;
      const hit = fresh ? prev.by : c?.struck?.kind === 'vehicle' ? (c.struck.ref as Car | undefined) : undefined;
      const o = hit?.spec && Math.hypot(hit.position.x - v.position.x, hit.position.z - v.position.z) < hit.spec.l / 2 + 3 ? hit : undefined;
      if (!fresh && !o && (c?.touchdown ?? 0) >= PLUNGE && force >= PLUNGE) {
        const amount = landMark(force) * ok;
        this.last.set(v, { t: this.clock, amount });
        this.dealAt(v, 'land', undefined, force, amount, 0, 0.2, -hl * 0.6, 0, -1, 0.3);
      } else {
        const amount = Math.max(0.25, crashMark(force, o && !o.spec.two ? 'car' : 'fixed')) * ok;
        this.last.set(v, { t: this.clock, amount, by: o });
        const ox = o ? localX(v, o.position.x - v.position.x, o.position.z - v.position.z) : 0, oz = o ? localZ(v, o.position.x - v.position.x, o.position.z - v.position.z) : -1;
        if (Math.abs(ox) > Math.abs(oz)) this.dealAt(v, 'crash', o, force, amount, (Math.sign(ox) * v.spec.w) / 2, 0.5, clamp(oz, -hl, hl), Math.sign(ox), 0, 0.4);
        else this.dealAt(v, 'crash', o, force, amount, 0, 0.5, (oz > 0 ? 1 : -1) * hl, 0, oz > 0 ? 1 : -1, 0.2);
      }
    }
    const by = this.last.get(v)?.by;
    this.tip(v, force, by && !by.spec.two ? by : null);
  }

  private find(v: Car) { for (let i = 0; i < this.downs.length; i++) if (this.downs[i].v === v) return this.downs[i]; return undefined; }
  private forget(v: Car) { const i = this.downs.findIndex((d) => d.v === v); if (i >= 0) this.downs.splice(i, 1); }

  private tip(v: Car, force: number, by: Car | null) {
    let d = this.find(v);
    if (!d) {
      if (this.downs.length >= MOST_DOWN) this.downs.shift();
      this.downs.push((d = { v, force, t: 0, down: false, under: null, rest: 0 }));
    }
    d.force = Math.max(d.force, force);
    if (by) { d.under = by; d.rest = 1.5; }
    return d;
  }

  private roll(d: Down, by: Car, speed: number, cost = 0) {
    const v = d.v, amount = overMark(speed) * allowed(this.ctx, v);
    d.under = by; d.rest = 1.5;
    if (amount <= 0) return;
    const hl = v.spec.l / 2, dx = by.position.x - v.position.x, dz = by.position.z - v.position.z;
    const x0 = localX(v, dx, dz), z0 = localZ(v, dx, dz), hx = localX(v, -Math.sin(by.yaw), -Math.cos(by.yaw)), hz = localZ(v, -Math.sin(by.yaw), -Math.cos(by.yaw));
    const z = clamp(Math.abs(hx) > 0.4 ? z0 - (x0 / hx) * hz : 0, -hl * 0.7, hl * 0.7);
    const up = v.roll > 0 ? 1 : -1;
    this.last.set(v, { t: this.clock, amount, by });
    this.dealAt(v, 'over', by, speed, amount, 0, 0.5, z, up, 0, 0.5, cost);
  }

  strike(v: Car, o: StrikeOpts) {
    const ok = allowed(this.ctx, v), was = v.health;
    if (o.cost && o.cost > 0) this.host.hurt(v, o.cost);
    if (ok <= 0) { this.settle(v); return null; }
    const amount = clamp01(o.amount), e = { force: 5 + 12 * amount * amount, x: o.x, y: o.y ?? v.position.y + 0.6, z: o.z };
    const hw = v.spec.w / 2, hl = v.spec.l / 2;
    const x = localX(v, o.x - v.position.x, o.z - v.position.z), z = localZ(v, o.x - v.position.x, o.z - v.position.z);
    const end = Math.abs(z) / hl >= Math.abs(x) / hw;
    const nx = end ? 0 : Math.sign(x), nz = end ? (z > 0 ? 1 : -1) : 0;
    return this.deal(v, 'crash', o.by as Car | undefined, e, amount, Math.max(0, was - v.health), clamp(x, -hw, hw), clamp(z, -hl, hl), nx, nz, o.spread ?? 0.2);
  }

  frame() {
    if (!this.book.size) return;
    for (const [v, d] of this.book) {
      if (v.alive === false) { if (d.wreck) this.host.worn(v, d, 0); this.book.delete(v); continue; }
      const owed = d.owed(v.health);
      if (owed < 0) { d.follow(v.health); this.seen.set(v, v.health); }
      else if (owed > 0) this.wear(v, owed);
      if (!d.wreck) this.book.delete(v);
    }
  }

  private wear(v: Car, owed: number) {
    if (v.depth || v.flooded) { this.settle(v); return; }
    if (owed < WEAR) return;
    const d = this.entry(v);
    this.seen.set(v, v.health);
    d.follow(v.health, true);
  }

  watch(dt: number, cars: readonly Car[]) {
    this.clock += dt;
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.25;
      for (let i = 0; i < cars.length; i++) {
        const v = cars[i];
        if (v.health < 99.5 && v.spec.two && !this.book.has(v)) { const owed = this.owed(v); if (owed >= WEAR) this.wear(v, owed); else if (owed < 0) this.seen.set(v, v.health); }
        else if (v.health >= 99.5 && v.spec.two && this.seen.has(v)) this.seen.delete(v);
      }
    }
    for (let i = this.downs.length - 1; i >= 0; i--) {
      const d = this.downs[i], v = d.v;
      d.t += dt; d.rest -= dt;
      const lying = Math.abs(v.roll) > LYING;
      if (v.alive === false || (d.down ? Math.abs(v.roll) < 0.6 : d.t > 2)) { this.downs.splice(i, 1); continue; }
      if (!d.down) {
        if (!lying) continue;
        d.down = true;
        const side = v.roll > 0 ? -1 : 1, p = v.position;
        const ground = this.ctx.services?.world?.surfaceAt?.(p.x, p.z, p.y) ?? '';
        const amount = slideMark(d.force) * (roughness(ground) > 0.45 ? 0.5 : 1) * allowed(this.ctx, v);
        if (amount > 0) this.dealAt(v, 'slide', undefined, d.force, amount, side * v.spec.w / 2, 0.5, 0, side, 0, v.spec.l / 2);
      }
      this.passes(d, cars);
    }
  }

  private passes(d: Down, cars: readonly Car[]) {
    const v = d.v, p = v.position;
    if (d.under) {
      const o = d.under, far = !o.alive || Math.hypot(o.position.x - p.x, o.position.z - p.z) > o.spec.l / 2 + 2;
      if (far && d.rest <= 0) d.under = null;
      return;
    }
    if (d.rest > 0) return;
    const mine = fleetOf(this.ctx)?.current;
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (o.spec.two || Math.abs(o.speed) < 2.5 || (o !== mine && !o.chassis && o.driver === 'none')) continue;
      const dx = p.x - o.position.x, dz = p.z - o.position.z;
      if (Math.abs(dx) > 9 || Math.abs(dz) > 9 || Math.abs(o.position.y - p.y) > 1.5) continue;
      const off = v.roll > 0 ? -0.4 : 0.4, mx = dx + off * Math.cos(v.yaw), mz = dz - off * Math.sin(v.yaw);
      if (Math.abs(localX(o, mx, mz)) < o.spec.w / 2 + 0.2 && Math.abs(localZ(o, mx, mz)) < o.spec.l / 2 + 0.2) { this.roll(d, o, Math.abs(o.speed)); return; }
    }
  }
}
