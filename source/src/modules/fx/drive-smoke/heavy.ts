import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { awaitingDriver } from '../../vehicles/nsound/ignition.ts';
import type { Car as Body } from '../../vehicles/vehicle.ts';
import type { Blow, DamageReport } from '../../vehicles/wreck/api.ts';
import { chaseOf } from '../../vehicles/wreck/limp/chase.ts';
import { heavyStrength, heavyWorks, worksFor, type Works } from '../../vehicles/wreck/smoke/heavy.ts';
import type { Wreck } from '../../vehicles/wreck/state.ts';
import { readAnchors } from '../anchors.ts';
import type { Car, Run } from '../driving/drive.ts';
import { clamp01, fireStrength, ramp } from '../driving/model.ts';
import { C, type RGB } from '../effects.ts';
import { HIT, MODE, TILE, type Spawn } from '../pool.ts';
import type { Fx } from '../system.ts';
import type { Mark, Marks } from './leaks.ts';
import { COOL, STAGE, burstOf, shareOf, vent, ventOf, warmth, type Vent } from './model.ts';

const STEAM: RGB = [0.86, 0.87, 0.89], VAPOUR: RGB = [0.7, 0.72, 0.76], ARC: RGB = [0.55, 0.7, 1];
const COOLANT: RGB = [0.02, 0.05, 0.03], OIL: RGB = [0.006, 0.005, 0.004], DIESEL: RGB = [0.03, 0.022, 0.012];
const DROP_COOLANT: RGB = [0.12, 0.3, 0.14], DROP_OIL: RGB = [0.05, 0.04, 0.03], DROP_DIESEL: RGB = [0.32, 0.24, 0.1];
const BURST = 1.8, LEAK_NEAR = 36;
const MOST = 4;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export interface HeavyBay {
  k: Works;
  end: number;
  face: number; low: number; high: number;
  grille: number; flank: number;
  inner: number; top: number;
  roof: number; sill: number;
  nose: number; tail: number;
  scale: number;
}

export const heavyScale = (l: number, h: number, mass: number) => clamp(1.15 + 0.35 * ramp(4000, 14000, mass) + 0.3 * ramp(6.5, 13, l) + 0.1 * ramp(2.6, 3.6, h), 1.15, 1.9);

export function heavyBay(v: Body, k: Works): HeavyBay {
  const s = v.spec, hl = s.l / 2, w = Math.min(s.w, 2.6), hip = v.seat?.y || s.seat?.[1] || 1.4;
  const head = v.model?.head, lamp = v.model?.tail;
  const scale = heavyScale(s.l, s.h, s.mass ?? 6000), roof = Math.min(s.h, 3.1), sill = clamp((s.r ?? 0.48) * 1.05, 0.35, 0.6);
  const nose = k.rear ? -hl : k.face, tail = lamp && lamp[2] > 0 ? clamp(lamp[2] + 0.1, hl - 1, hl) : hl;
  const common = { k, roof, sill, nose, tail, scale };
  if (k.rear) return { ...common, end: 1, face: tail, low: 0.75, high: 1.75, grille: w * 0.36, flank: w / 2, inner: Math.max(k.back + 0.7, tail - 2.2), top: Math.min(s.h, 3) };
  const cowlY = clamp(hip + 0.35, 1.3, 2.1), lampY = clamp(head?.[1] ?? 1.1, 0.9, cowlY - 0.5);
  if (k.cabOver) return { ...common, end: -1, face: nose, low: lampY - 0.25, high: cowlY - 0.15, grille: w * 0.26, flank: w / 2, inner: k.front + 0.9, top: Math.min(s.h, 2.9) };
  const seat = v.seat?.z ?? s.seat?.[2] ?? nose + 2.4;
  return { ...common, end: -1, face: nose, low: lampY - 0.2, high: cowlY - 0.3, grille: w * 0.22, flank: w * 0.44, inner: Math.max(nose + 0.8, seat - 0.9), top: cowlY - 0.12 };
}

export function dieselVent(e: number, electric: boolean, wrecked: boolean, out: Vent): Vent {
  ventOf(e, electric, wrecked, out);
  if (electric || wrecked || e < STAGE.steam) return out;
  out.steam = Math.max(out.steam, 0.35 * ramp(STAGE.grey, STAGE.grey + 0.05, e) * (1 - ramp(0.6, 0.75, e)));
  out.pipe = 0.3 * ramp(0.3, STAGE.grey, e) + 0.7 * ramp(STAGE.grey, 0.8, e);
  out.shade *= 0.75;
  return out;
}

class Leak { pool: Mark | null = null; born = 0; still = 0; grown = 0; grow = 0; drip = 0; gone = 0; left = 1 }

export interface Slot { seen: number; gain: number; rank: number; hurt: number; burn: number }
export interface Lender { pools: Marks; drops: Marks; tally: { bursts: number }; hold(e: Slot, r: Run): boolean; free(e: Slot): void; count(): number }

class Rig implements Slot {
  readonly out = vent();
  readonly sump = new Leak();
  readonly fuel = new Leak();
  bay: HeavyBay; pipe: V3 | null = null; model: string | undefined;
  warm: number; seen: number; hurt = 0; burn = 0; scorched = false; known = false;
  load = 0; gain = 0; rank = 0; lean = 1; bias = 0; sense = 0; look = 0; flooded = false;
  steam = 0; smoke = 0; tail = 0; flame = 0; arc = 1; blip = 0;
  burst = 0; burstT = 0; burstX = 0; burstAt = -9;
  spray = 0; spraySide = 0; sprayT = 0;
  constructor(v: Body, k: Works, now: number) { this.warm = this.seen = now; this.bay = heavyBay(v, k); this.fit(v); }
  fit(v: Body) { this.model = v.modelId; this.bay = heavyBay(v, this.bay.k); this.pipe = readAnchors(v).exhaust; }
}

const running = (v: Vehicle) => v.driver !== 'none' && !awaitingDriver(v);
const fuelOf = (k: Works) => Math.max(k.split[0], k.split[1]);

export class HeavyVents {
  private s: Fx;
  private lend: Lender;
  private rigs = new WeakMap<DamageReport, Rig>();
  private idle = {} as Run;
  private p: V3 = { x: 0, y: 0, z: 0 };
  private tint: [number, number, number] = [0, 0, 0];
  private rx = 1; private ry = 0; private rz = 0;
  private ux = 0; private uy = 1; private uz = 0;
  private bx = 0; private by = 0; private bz = 1;
  private v!: Vehicle;
  private rear: Vehicle['object'] | null = null;
  private ox = 0; private oz = 0;

  constructor(s: Fx, lend: Lender) { this.s = s; this.lend = lend; }

  takes(v: Vehicle) { return heavyWorks(v) && !chaseOf(this.s.ctx, v); }

  private rig(v: Vehicle, r: DamageReport) {
    let e = this.rigs.get(r);
    if (!e) {
      this.rigs.set(r, (e = new Rig(v as Body, worksFor(r as Wreck), this.s.fx.now)));
      let last = -Infinity;
      for (const b of r.blows) last = Math.max(last, b.time);
      if (last > -Infinity && last < e.warm) e.warm = last;
    }
    return e;
  }

  blow(b: Blow, r: DamageReport) {
    const v = b.vehicle, e = this.rig(v, r), now = this.s.fx.now, k = e.bay.k;
    if (b.cost > 0) e.warm = now;
    if (k.splitAt === b.time && k.splitSide) { e.sprayT = 1.2; e.spraySide = k.splitSide; e.fuel.left = 1; e.warm = now; }
    const near = Math.abs(b.nx) > 0.5 ? 1 - ramp(1, 2.5, Math.abs(b.z - k.engine)) : b.nz * e.bay.end;
    const a = burstOf(heavyStrength((v as Body).spec, b.amount), near);
    if (a <= 0 || (now - e.burstAt < 1 && a <= e.burst * 1.5)) return;
    e.burst = a; e.burstT = BURST; e.burstAt = now; e.warm = now;
    e.burstX = clamp(b.x / (v.size.x / 2), -1, 1);
    this.lend.tally.bursts++;
  }

  private quiet(r: DamageReport) { return r.engine < STAGE.steam && !((r as Wreck).own?.heavyWorks && fuelOf((r as Wreck).own.heavyWorks) > 0); }

  wake(c: Car, dt: number, r: DamageReport) {
    const v = c.v, s = this.s, now = s.fx.now;
    let e = this.rigs.get(r);
    if (!e) { if (this.quiet(r)) return; e = this.rig(v, r); }
    if (e.burstT <= 0 && e.sprayT <= 0) {
      if (this.quiet(r) || (now - e.warm > COOL[1] && !(e.known && r.engine > e.hurt + 0.01))) { e.hurt = r.engine; e.known = true; return; }
    }
    const i = this.idle, dist = Math.hypot(v.position.x - s.cam.x, v.position.z - s.cam.z);
    if ((e.look -= dt) <= 0) { e.look = 1; c.surf = s.surface(v.position.x, v.position.z, undefined, v.position.y); }
    i.dt = dt; i.g = s.ground(v.position.x, v.position.z, v.position.y); i.grounded = Math.abs(v.position.y - i.g) < 0.8;
    i.speed = i.fwd = 0; i.fx = -Math.sin(v.yaw); i.fz = -Math.cos(v.yaw); i.dist = dist; i.mine = false; i.dynamic = false; i.hp = v.health / 100;
    i.lod = clamp01(1.3 - dist / s.q.range) * 0.7 * s.fx.density * s.fx.load; i.heavy = true;
    this.run(c, i, r);
  }

  run(c: Car, r: Run, rep: DamageReport) {
    const v = c.v, s = this.s, fx = s.fx, now = fx.now, dt = r.dt, wrecked = v.health <= 0, dmg = wrecked ? 1 : rep.engine;
    let e = this.rigs.get(rep);
    if (!e) { if (this.quiet(rep)) return; e = this.rig(v, rep); }
    if (this.quiet(rep) && e.burstT <= 0) { e.hurt = dmg; e.seen = now; e.known = true; if (running(v)) e.warm = now; return; }
    const away = now - e.seen, on = running(v) && !wrecked;
    e.seen = now;
    if (on) e.warm = now;
    if (dmg > e.hurt + 0.01) { e.sump.left = e.fuel.left = 1; if (e.known) e.warm = now; }
    e.known = true; e.hurt = dmg;
    if (e.model !== v.modelId) e.fit(v as Body);
    if (wrecked) {
      if (away > 0.5 && e.burn > 0) c.burn = Math.max(c.burn, e.burn + away);
      if (c.burn <= 0) c.burn = dt;
      e.burn = c.burn; c.scorched ||= e.scorched;
    } else { e.burn = c.burn = 0; e.scorched = c.scorched = false; }

    const b = e.bay, k = b.k;
    if ((e.sense -= dt) <= 0) {
      e.sense = 0.5;
      e.flooded = c.surf.kind === 'water' && s.ctx.services.vehicles?.status?.(v).condition === 'flooded';
      const z = rep.zones, f = b.end < 0 ? 0 : 2;
      e.bias = clamp((z[f + 1] - z[f]) * 2 + (z[6 + f / 2] - z[4 + f / 2]), -1, 1);
    }
    if (e.flooded) { e.burstT = e.sprayT = 0; this.lend.free(e); return; }

    const ev = k.electric, o = dieselVent(dmg, ev, wrecked, e.out), warm = wrecked ? 1 : warmth(now - e.warm);
    const fire = wrecked ? fireStrength(e.burn) : 0, spent = wrecked ? ramp(40, 110, e.burn) : 0, fuel = fuelOf(k);
    if ((warm <= 0 || spent >= 1 || o.steam + o.smoke + o.pipe + fuel <= 0) && e.burstT <= 0 && e.sprayT <= 0) { e.gain = 0; this.lend.free(e); return; }

    this.frame(v);
    const side = e.bias < -0.1 ? -1 : e.bias > 0.1 ? 1 : v.id & 1 ? 1 : -1;
    const tankSide = k.split[1] > k.split[0] ? 1 : k.split[0] > k.split[1] ? -1 : side;
    if (warm > 0 && (r.mine || r.dist < LEAK_NEAR) && r.grounded && c.surf.kind !== 'water') {
      if (o.leak > 0) {
        const oil = dmg >= STAGE.grey + 0.06;
        if (oil) this.leak(c, r, e.sump, o.leak * warm, side * b.flank * 0.5, b.sill, k.engine, side * b.flank, k.engine, 0, OIL, DROP_OIL, (1.2 + 1.2 * o.leak) * b.scale);
        else if (b.end > 0) this.leak(c, r, e.sump, o.leak * warm, -b.flank * 0.8, b.sill, b.face - 0.8, -b.flank, b.face - 0.8, 0, COOLANT, DROP_COOLANT, (1.2 + 1.2 * o.leak) * b.scale);
        else this.leak(c, r, e.sump, o.leak * warm, side * b.grille * 0.6, b.sill, b.face + 0.3, side * b.grille * 0.6, b.face + 0.1, 0, COOLANT, DROP_COOLANT, (1.2 + 1.2 * o.leak) * b.scale);
      }
      if (fuel > 0) {
        const x = tankSide * k.tankX;
        this.leak(c, r, e.fuel, (0.3 + 0.7 * fuel) * warm, x, b.sill + 0.1, k.tank, x + tankSide * 0.5, k.tank, tankSide * (0.4 + fuel), DIESEL, DROP_DIESEL, (1.6 + 2 * fuel) * b.scale);
      }
    }
    if (e.sprayT > 0) {
      e.sprayT -= dt;
      if (r.dist < LEAK_NEAR) for (let i = Math.min(MOST, fx.n(60 * dt * fx.density)); i > 0; i--) this.drop(c, r, this.at(e.spraySide * k.tankX, b.sill + 0.25, k.tank + fx.sym(0.3)), DROP_DIESEL, e.spraySide * fx.r(1, 3.2), fx.r(0, 1.5));
    }
    if (o.steam + o.smoke + o.pipe <= 0 && e.burstT <= 0) return;

    const held = this.lend.hold(e, r);
    e.gain = clamp01(e.gain + (held ? dt * 2.5 : -dt * 1.5));
    if (away > 0.5 && held) e.gain = 1;
    if (e.gain <= 0) { e.burstT = 0; return; }

    const who = s.ctx.services?.player;
    const seen = who?.wipingOut && Math.hypot(who.position.x - v.position.x, who.position.z - v.position.z) < 18 ? 0.25 : 1;
    const crowd = shareOf(this.lend.count()), lod = Math.max(r.lod, 0.3) * seen * e.gain * (r.mine ? 1 : crowd);
    const speed = r.speed, move = ramp(2, 16, speed), K = b.scale;
    const pedal = on ? Math.max(Math.abs(v.throttle ?? 0), r.dynamic ? 0 : clamp01(c.acc / 2) * 0.8) : 0;
    if (pedal > 0.6 && e.load < 0.3) e.blip = 1;
    e.blip = Math.max(0, e.blip - dt * 1.2);
    e.load += (clamp01(pedal) - e.load) * (1 - Math.exp(-dt * (pedal > e.load ? 6 : 2)));
    const chase = r.mine && !wrecked && !who?.cameraShotActive && r.dist < 10 + v.size.z && (s.cam.x - v.position.x) * this.bx + (s.cam.z - v.position.z) * this.bz > r.dist * 0.5;
    if (chase) {
      const across = s.wind.x * this.rx + s.wind.z * this.rz;
      if (Math.abs(across) > 0.4) e.lean = Math.sign(across); else if (Math.abs(e.bias) > 0.3) e.lean = Math.sign(e.bias);
    }
    const fill = 1 + Math.min(1.2, speed / 14) * (chase ? 0.5 : 1), more = (0.7 + 0.25 * K) * (chase && b.end > 0 ? 0.6 : 1);

    if (e.burstT > 0) this.burst(c, r, e, dmg, Math.max(lod, 0.5 * fx.density), chase);

    const level = warm * (1 - spent);
    if (level > 0) {
      const surge = 0.8 + 0.3 * Math.sin(now * 1.7 + v.id) * Math.sin(now * 0.7 + v.id);
      if (o.steam > 0) for (e.steam = Math.min(MOST, e.steam + (5 + o.steam * 10) * more * surge * (0.9 + 0.35 * e.load) * fill * lod * level * dt); e.steam >= 1; e.steam--) this.steam(c, r, e, move, chase);
      if (o.smoke > 0) {
        const rate = (wrecked ? 15 : (6 + 7 * o.smoke) * (ev ? 1 : 0.8 + 0.6 * e.load)) * more * fill * lod * (wrecked ? 1 - spent * 0.75 : level);
        for (e.smoke = Math.min(MOST, e.smoke + rate * dt); e.smoke >= 1; e.smoke--) this.smoke(c, r, e, move, chase, fire, spent, tankSide);
      }
      if (o.pipe > 0 && on && e.pipe && (r.mine || r.dist < 60)) {
        for (e.tail = Math.min(MOST, e.tail + o.pipe * (3 + 10 * e.load + 10 * e.blip) * (chase ? 0.5 : 1) * lod * dt); e.tail >= 1; e.tail--) this.exhaust(c, r, e, chase);
      }
      if (o.arc > 0 && (e.arc -= dt * o.arc) <= 0) { e.arc = fx.r(0.7, 2.2); this.arc(c, this.spot(e, 0.5, chase), 6 + 6 * o.arc, lod); }
      if (o.lick > 0 && Math.sin(now * 1.7 + v.id) + 0.5 * Math.sin(now * 4.3) > 0.7 - o.lick * 1.6) {
        for (e.flame = Math.min(MOST, e.flame + (6 + 12 * o.lick) * lod * level * dt); e.flame >= 1; e.flame--) this.flame(c, r, e, (0.32 + 0.2 * o.lick) * K, 0.4, tankSide, fuel);
      }
    }
    if (fire <= 0.02) return;
    const grow = 0.4 + 0.6 * ramp(1, 10, e.burn);
    for (e.flame = Math.min(MOST, e.flame + (12 + 24 * fire) * more * Math.max(r.lod, 0.4) * e.gain * crowd * dt); e.flame >= 1; e.flame--) this.flame(c, r, e, (0.45 + 0.75 * fire) * K * fx.r(0.75, 1.2), grow, tankSide, fuel);
    if (!c.scorched && speed < 1 && r.grounded && e.burn > 2) {
      const p = this.at(0, 0, (b.nose + b.tail) / 2);
      c.scorched = e.scorched = true;
      s.decal('scorch', { x: p.x, y: v.position.y, z: p.z }, { size: v.size.x * 1.7, length: (b.tail - b.nose) * 0.95, yaw: v.yaw });
    }
  }

  private frame(v: Vehicle) {
    this.v = v;
    const q = v.object.quaternion, co = Math.cos(v.yaw), si = Math.sin(v.yaw);
    this.rear = null;
    if (v.trailer) for (const o of v.object.children) if (o.name === 'body_rear') { this.rear = o; break; }
    if (q && (q.x !== 0 || q.z !== 0)) {
      const { x, y, z, w } = q;
      this.rx = 1 - 2 * (y * y + z * z); this.ry = 2 * (x * y + z * w); this.rz = 2 * (x * z - y * w);
      this.ux = 2 * (x * y - z * w); this.uy = 1 - 2 * (x * x + z * z); this.uz = 2 * (y * z + x * w);
      this.bx = 2 * (x * z + y * w); this.by = 2 * (y * z - x * w); this.bz = 1 - 2 * (x * x + y * y);
    } else { this.rx = co; this.ry = 0; this.rz = -si; this.ux = 0; this.uy = 1; this.uz = 0; this.bx = si; this.by = 0; this.bz = co; }
  }

  private at(x: number, y: number, z: number) {
    const p = this.p, o = this.v.position, t = this.rear;
    if (t && z > this.v.trailer!.joint.z) {
      const a = 2 * Math.atan2(t.quaternion.y, t.quaternion.w), c = Math.cos(a), s = Math.sin(a);
      const tx = x * c + z * s + t.position.x; z = -x * s + z * c + t.position.z; x = tx;
    }
    p.x = o.x + this.rx * x + this.ux * y + this.bx * z;
    p.y = o.y + this.ry * x + this.uy * y + this.by * z;
    p.z = o.z + this.rz * x + this.uz * y + this.bz * z;
    return p;
  }

  private push(q: Spawn, c: Car, keep: number, x: number, y: number, z: number) {
    q.vx = c.vx * keep + this.rx * x + this.bx * z; q.vy = y; q.vz = c.vz * keep + this.rz * x + this.bz * z;
    return q;
  }

  private spot(e: Rig, flanks: number, chase: boolean, spread = 1) {
    const fx = this.s.fx, b = e.bay;
    if (fx.rand() < (chase && b.end > 0 ? 0.9 : flanks)) {
      const side = chase ? e.lean : Math.abs(e.bias) > 0.3 && fx.rand() < 0.75 ? Math.sign(e.bias) : fx.rand() < 0.5 ? -1 : 1;
      this.ox = side; this.oz = 0;
      const z = b.face + (b.inner - b.face) * fx.r(0.15, 0.15 + 0.8 * spread);
      return this.at(side * (b.flank + 0.08), b.k.cabOver ? b.sill + fx.r(0.3, 0.8) : fx.r(b.low, b.high), z);
    }
    this.ox = 0; this.oz = b.end;
    return this.at((e.bias * 0.4 + fx.sym(0.8)) * b.grille * spread, fx.r(b.low, b.high), b.face + b.end * 0.1);
  }

  private along(e: Rig, reach: number) {
    const fx = this.s.fx, b = e.bay;
    const bus = this.v.kind === 'bus', len = bus ? b.tail - b.nose - 1.6 : Math.min(3.5, b.tail - b.nose - 1.6), roof = bus ? b.roof : Math.min(b.roof, b.top + (b.k.cabOver ? 0 : 0.7));
    const z = b.face - b.end * (0.8 + fx.rand() * reach * len);
    if (fx.rand() < 0.4) { this.ox = this.oz = 0; return this.at(fx.sym(b.flank * 0.7), roof - 0.2, z); }
    const side = fx.rand() < 0.5 ? -1 : 1;
    this.ox = side; this.oz = 0;
    return this.at(side * (Math.min(this.v.size.x, 2.6) / 2 + 0.1), roof * fx.r(0.45, 0.65), z);
  }

  private tank(e: Rig, side: number, ground: boolean) {
    const fx = this.s.fx, b = e.bay, k = b.k;
    this.ox = side; this.oz = 0;
    return ground ? this.at(side * (k.tankX + fx.r(0.1, 1.4)), 0.1, k.tank + fx.sym(1.3)) : this.at(side * (k.tankX + 0.2), b.sill + 0.3, k.tank + fx.sym(k.tankHalf));
  }

  private puff(c: Car, r: Run, p: V3, tint: RGB, a: number, chase: boolean) {
    const fx = this.s.fx, lag = fx.rand() * r.dt, cam = this.s.cam, x = p.x - c.vx * lag, z = p.z - c.vz * lag;
    const d = Math.hypot(x - cam.x, p.y - cam.y, z - cam.z);
    return fx.puff(x, p.y, z, Math.min(r.g, this.v.position.y) + 0.15, tint, a * (0.25 + 0.75 * ramp(1.5, 6, d)) * (chase ? 0.7 : 1));
  }

  private carry(q: Spawn, c: Car, r: Run, e: Rig, move: number, chase: boolean, out: number, up: number) {
    const fx = this.s.fx, keep = 0.6 + (chase ? 0.15 : 0.05) * move + fx.sym(0.04), lean = chase ? e.lean * (1.8 + move) : 0;
    this.push(q, c, keep, this.ox * out + fx.sym(0.25) + lean, up * (1 - 0.4 * move) + (chase ? 0.5 * move : 0), this.oz * out);
    q.drag = 1.1 + 0.4 * move; q.wind = 0.8; q.size0 *= 1 + 0.8 * move;
    if (chase) { const tail = e.bay.end > 0 ? 0.75 : 1; q.life *= (0.7 - 0.3 * move) * tail; q.size0 *= tail; q.size1 *= (0.8 - 0.25 * move) * tail; q.fadeOut = 0.3; }
    else { q.life *= 1 - 0.4 * move; q.size1 *= 1 - 0.2 * move; }
    if (r.speed > 8 && fx.rand() < (chase ? 0.4 : 0.7)) { q.mode = MODE.sheet; q.stretch = 1.5 + move; q.rot = fx.rand() < 0.5 ? 0 : Math.PI; q.spin = 0; }
    return q;
  }

  private steam(c: Car, r: Run, e: Rig, move: number, chase: boolean) {
    const fx = this.s.fx, b = e.bay, k = e.out.steam, K = b.scale;
    let p: V3;
    if (b.end > 0 && fx.rand() < 0.6) {
      const side = chase ? e.lean : -1;
      this.ox = side; this.oz = 0.2;
      p = this.at(side * (b.flank + 0.08), fx.r(1, 1.9), b.face - fx.r(0.3, 1.3));
    } else if (!b.k.cabOver && b.end < 0 && fx.rand() < 0.25) {
      this.ox = this.oz = 0;
      p = this.at(fx.sym(b.grille), b.top, b.face + 0.35);
    } else p = this.spot(e, 0.1, chase);
    const q = this.puff(c, r, p, STEAM, 0.26 + 0.26 * k, chase);
    fx.spawned.steam++;
    q.size(0.28 * K, (1 + 1.1 * k) * K * fx.r(0.8, 1.25));
    q.life = fx.r(1.7, 2.7); q.gravity = -1.6; q.fadeIn = 0.08; q.fadeOut = 0.2; q.erode = 0.85; q.swirl = 0.4;
    this.carry(q, c, r, e, move, chase, fx.r(0.6, 1.3), fx.r(1, 1.8));
    fx.loosen(q, k < 0.7 ? 0.5 : 0.35);
  }

  private smoke(c: Car, r: Run, e: Rig, move: number, chase: boolean, fire: number, spent: number, tankSide: number) {
    const fx = this.s.fx, b = e.bay, o = e.out, k = o.smoke, K = b.scale, t = this.tint, ev = b.k.electric;
    const g = o.shade + spent * 0.22;
    t[0] = g * (ev ? 1 : 1.05); t[1] = g * 0.98; t[2] = g * (ev ? 1.06 : 0.92);
    let p: V3;
    const pick = fx.rand(), spread = ramp(6, 30, e.burn);
    if (ev && b.end > 0 && pick < 0.4) {
      this.ox = this.oz = 0; p = this.at(fx.sym(b.flank * 0.6), b.roof, b.nose + (b.tail - b.nose) * fx.r(0.2, 0.45));
    } else if (e.burn > 0 && pick < 0.15 && !ev && (fuelOf(b.k) > 0 || e.burn > 8)) p = this.tank(e, tankSide, false);
    else if (spread > 0 && pick > 1 - 0.45 * spread) p = this.along(e, spread);
    else if (!b.k.cabOver && b.end < 0 && pick < 0.55 + fire * 0.3) {
      const f = fx.r(0.1, 0.8);
      this.ox = chase ? e.lean : 0; this.oz = 0;
      p = this.at(chase ? e.lean * b.flank * 0.8 : (e.bias * 0.3 + fx.sym(0.7)) * b.flank * 0.8, b.top + 0.1 * f, b.face + (b.inner - b.face) * f);
    } else p = this.spot(e, b.end > 0 ? 0.4 : b.k.cabOver ? 0.45 : 0.6, chase);
    p.y += fire * 0.7 * K;
    const q = this.puff(c, r, p, t, (0.4 + 0.4 * k) * (ev ? 0.9 : 0.9 + 0.25 * e.load) * (1 - spent * 0.5), chase);
    fx.spawned.smoke++;
    q.size((0.35 + 0.35 * k + fire * 0.3) * K * fx.r(0.8, 1.2), (1.5 + 1.7 * k + fire * 1 - spent) * K * fx.r(0.8, 1.25));
    q.life = fx.r(2.5, 3.8) * (0.75 + 0.25 * k) + fire * 1.6; q.gravity = -1.9 - fire * 0.6; q.swirl = 0.6; q.spin *= 0.7; q.fadeIn = 0.04; q.fadeOut = 0.4; q.erode = 0.45;
    q.to(1.3, 1.3, 1.3);
    this.carry(q, c, r, e, move, chase, fx.r(0.3, 0.7), fx.r(1.5, 2.4) + fire);
    fx.loosen(q, k < 0.6 ? 0.4 : 0.12);
  }

  private exhaust(c: Car, r: Run, e: Rig, chase: boolean) {
    const fx = this.s.fx, a = e.pipe!, o = e.out, t = this.tint, K = e.bay.scale, b = e.bay;
    const g = 0.03 + o.shade * 0.4;
    t[0] = g; t[1] = g; t[2] = g * 1.05;
    const stack = a.y > 2, aside = !stack && a.z < b.tail - 0.8, side = a.x < 0 ? -1 : 1;
    const p = this.at(a.x + (aside ? side * 0.1 : 0), a.y + (stack ? 0.1 : 0), a.z + (stack || aside ? 0 : 0.1));
    const q = this.puff(c, r, p, t, (0.2 + 0.4 * o.pipe) * (0.45 + 0.55 * Math.max(e.load, e.blip)), chase);
    fx.spawned.smoke++;
    const out = 1 + 2.4 * e.load + 1.5 * e.blip;
    this.push(q, c, 0.6, (aside ? side * out : fx.sym(0.2)) + (chase ? e.lean : 0), stack ? out * 1.3 : 0.3, stack ? 0.3 : aside ? 0.4 : out);
    q.size(0.14 * K, (0.6 + 0.9 * o.pipe + 0.5 * e.blip) * K * (chase ? 0.75 : 1));
    q.life = fx.r(1, 1.8) * (chase ? 0.7 : 1); q.drag = 2.2; q.gravity = -0.9; q.fadeIn = 0.05; q.fadeOut = 0.3; q.wind = 0.8;
    fx.loosen(q, 0.2);
  }

  private burst(c: Car, r: Run, e: Rig, dmg: number, lod: number, chase: boolean) {
    const fx = this.s.fx, b = e.bay, K = b.scale, ev = b.k.electric, first = e.burstT === BURST, k = e.burst, left = e.burstT / BURST;
    e.burstT -= r.dt;
    const sooty = !ev && dmg >= STAGE.grey + 0.08, t = this.tint;
    t[0] = t[1] = t[2] = Math.max(0.08, e.out.shade);
    const n = first ? Math.min(16, Math.max(4, fx.n((7 + 8 * k) * lod))) : Math.min(MOST, fx.n(16 * k * left * left * lod * r.dt));
    fx.spawned[sooty || ev ? 'smoke' : 'steam'] += n;
    if (ev && first) this.arc(c, this.spot(e, 0.5, chase), 12 + 10 * k, lod);
    for (let i = 0; i < n; i++) {
      const q = this.puff(c, r, this.spot(e, 0.3, chase), sooty ? t : ev ? VAPOUR : STEAM, (0.32 + 0.2 * k) * (0.5 + 0.5 * left), chase);
      const jet = (2 + 3 * k) * (0.4 + 0.6 * left) * fx.r(0.7, 1.3);
      this.push(q, c, 0.7, this.ox * jet + e.burstX * jet * 0.4 + fx.sym(0.8) + (chase ? e.lean : 0), jet * fx.r(0.4, 0.9), this.oz * jet * 0.8);
      q.size(0.28 * K, (1.1 + 1.2 * k) * K * fx.r(0.8, 1.2) * (chase ? 0.8 : 1));
      q.life = fx.r(1, 1.8) * (chase ? 0.8 : 1); q.drag = 2.6; q.gravity = -1.4; q.fadeIn = 0.05; q.fadeOut = 0.25; q.erode = 0.8;
      fx.loosen(q, 0.4);
    }
  }

  private arc(c: Car, p: V3, count: number, lod: number) {
    const fx = this.s.fx, n = fx.n(count * lod), floor = this.v.position.y;
    fx.spawned.sparks += n;
    for (let i = 0; i < n; i++) {
      const q = fx.s.reset().at(p.x, p.y, p.z).color(ARC[0], ARC[1], ARC[2]).to(1, 0.6, 0.4).size(0.035, 0.015);
      const j = fx.r(1, 4);
      this.push(q, c, 0.8, this.ox * j + fx.sym(1.5), fx.r(0, 3), this.oz * j + fx.sym(1.5));
      q.mode = MODE.streak; q.tile = TILE.streak; q.stretch = 0.025; q.life = fx.r(0.15, 0.45); q.delay = fx.r(0, 0.15);
      q.gravity = 9.8; q.drag = 1; q.glow = 5 + fx.dark * 4; q.fadeIn = 0; q.fadeOut = 0.5; q.floor = floor + 0.02; q.hit = HIT.bounce; q.bounce = 0.4;
      fx.soft.spawn(q);
    }
    if (n) fx.glow(p.x, p.y, p.z, ARC, 0.9, 0.08, 2);
  }

  private flame(c: Car, r: Run, e: Rig, k: number, grow: number, tankSide: number, fuel: number) {
    const fx = this.s.fx, b = e.bay, fast = r.speed > 4, pick = fx.rand(), spread = ramp(6, 30, e.burn);
    const tank = b.k.electric || e.burn <= 0 ? 0 : fuel > 0 ? 0.3 : 0.18 * ramp(8, 16, e.burn);
    let p: V3;
    if (pick < tank) { p = this.tank(e, tankSide, fuel > 0 && fx.rand() < 0.5); k *= 0.9; }
    else if (pick < tank + 0.5 * spread) { p = this.along(e, spread); k *= 0.85; }
    else if (!b.k.cabOver && b.end < 0 && fx.rand() < 0.75) {
      const f = 0.45 + fx.sym(0.4) * grow;
      this.ox = this.oz = 0;
      p = this.at((e.bias * 0.3 * (1 - grow) + fx.sym(grow)) * b.flank * 0.75, b.top - 0.15 * k, b.face + (b.inner - b.face) * f);
    } else {
      p = this.spot(e, 0.45, false, grow);
      if (b.end < 0) k *= 0.75;
      p.y -= 0.1 * k;
    }
    fx.onFire(p, k);
    fx.spawned.fire++;
    const x = p.x, y = p.y, z = p.z;
    const q = fx.s.reset().at(x, y, z).color(C.fire[0], C.fire[1], C.fire[2], 0.8).to(0.9, 0.4, 0.25);
    q.tile = TILE.flame + ((fx.rand() * 2) | 0);
    q.size(0.8 * k * fx.r(0.7, 1.3) * Math.sqrt(fx.boost), 0.5 * k);
    this.push(q, c, 1, this.ox * 0.5 + fx.sym(0.2), 0.8 * fx.r(0.6, 1.4) * Math.sqrt(k), this.oz * 0.4 + fx.sym(0.2));
    q.mode = MODE.upright; q.stretch = 1.7; q.rot = fx.sym(0.25); q.spin = fx.sym(0.6);
    q.life = fast ? fx.r(0.15, 0.3) : fx.r(0.45, 0.9); q.drag = fast ? 0.05 : 1.2; q.wind = fast ? 0 : 0.35;
    q.glow = 2.6; q.gravity = -1.8; q.fadeIn = 0.1; q.fadeOut = 0.4; q.erode = 0.6; q.flutter = 0.25;
    fx.soft.spawn(q);
    if (fx.rand() < 0.2) {
      const m = fx.s.reset().at(x, y + 0.3 * k, z).color(1, 0.45, 0.1).size(0.04 * k, 0.02);
      m.tile = TILE.glow; m.vel(fx.sym(1) + c.vx * 0.7, fx.r(1.5, 4), fx.sym(1) + c.vz * 0.7); m.life = fx.r(0.8, 1.8);
      m.glow = 6; m.flutter = 0.8; m.wind = 0.8; m.drag = 0.8; m.gravity = -1.5; m.fadeOut = 0.5;
      fx.soft.spawn(m);
    }
    if (fx.rand() < 0.1) {
      const h = fx.s.reset().at(x, y + 0.4 * k, z).color(C.fire[0], C.fire[1] * 0.8, C.fire[2], 0.25).size(2.6 * k).vel(c.vx, 0, c.vz);
      h.tile = TILE.glow; h.glow = 1.5; h.life = fast ? 0.2 : 0.5; h.fadeIn = 0.4; h.fadeOut = 0.4;
      fx.soft.spawn(h);
    }
  }

  private drop(c: Car, r: Run, p: V3, col: RGB, out: number, up: number) {
    const fx = this.s.fx, q = fx.s.reset().at(p.x + fx.sym(0.05), Math.max(p.y, r.g + 0.15), p.z + fx.sym(0.05)).color(col[0], col[1], col[2], 0.85).size(0.045);
    this.push(q, c, 0.9, out, up, fx.sym(0.1));
    q.mode = MODE.streak; q.tile = TILE.drop; q.stretch = 0.06; q.gravity = 9.8; q.life = 0.7; q.floor = r.g; q.hit = HIT.die; q.fadeIn = 0; q.fadeOut = 0.9; q.sheen = 0.6;
    fx.soft.spawn(q);
  }

  private leak(c: Car, r: Run, L: Leak, k: number, x: number, y: number, z: number, px: number, pz: number, out: number, tint: RGB, col: RGB, most: number) {
    const fx = this.s.fx, dt = r.dt, soft = c.surf.kind === 'hard' ? 1 : 0.5, pools = this.lend.pools;
    if (r.dist < 26 || r.mine) for (L.drip = Math.min(MOST, L.drip + (3 + (out ? 22 : 9) * k) * Math.max(0.5, fx.density) * dt); L.drip >= 1; L.drip--) this.drop(c, r, this.at(x, y, z), col, out, -0.3);
    if (r.speed < 0.6) {
      if ((L.still += dt) < 0.6) return;
      const o = this.at(px, 0, pz);
      if (!L.pool || L.pool.born !== L.born || !pools.owns(L.pool) || Math.hypot(L.pool.x - o.x, L.pool.z - o.z) > 1.5) {
        const a = fx.r(0, 6.28);
        L.grown = 0.15; L.grow = 0;
        L.pool = pools.lay(o.x, r.g, o.z, Math.cos(a), Math.sin(a), most * Math.sqrt(L.grown), fx.r(1.1, 1.4), 1.3 * soft, tint, fx.now, 90);
        L.born = L.pool.born;
      }
      if (L.grown < 1 && (L.grow += dt) > 0.1) {
        L.grown = Math.min(1, L.grown + L.grow * (0.04 + 0.08 * k) * (1.3 - L.grown));
        L.grow = 0;
        pools.spread(L.pool, most * Math.sqrt(L.grown), 1.3 * soft);
      }
      return;
    }
    L.still = 0; L.pool = null;
    if (L.left <= 0) return;
    const step = r.speed * dt, gap = 2.2 - 0.8 * k;
    L.gone += step; L.left -= step / 500;
    if (L.gone < gap) return;
    L.gone = -fx.r(0, gap * 0.6);
    const p = this.at(x, 0, z);
    this.lend.drops.lay(p.x, r.g, p.z, c.vx / r.speed, c.vz / r.speed, fx.r(0.3, 0.45) * (0.8 + 0.6 * k), 2 + Math.min(4, r.speed / 5), (0.6 + 0.5 * k) * soft * (0.4 + 0.6 * L.left) * (1 - this.s.wet * 0.5), tint, fx.now, 30);
  }
}
