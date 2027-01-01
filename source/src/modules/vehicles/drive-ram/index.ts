
import type { Ctx } from '../../../core/types.ts';
import type { DamageOpts } from '../api.ts';
import type { Dents } from '../dents.ts';
import type { Car } from '../vehicle.ts';
import type { Blow } from '../wreck/api.ts';
import { locate as locateBent } from '../wreck/bendy/contact.ts';
import { locate, place } from '../wreck/dents/contact.ts';
import { isHeavy } from '../wreck/kinds.ts';
import { chaseOf } from '../wreck/limp/chase.ts';
import { colourOf } from '../wreck/paint/scrape.ts';
import { engineDamage, WORN } from '../wreck/smoke/engine.ts';
import { slice as smoke } from '../wreck/smoke/index.ts';
import type { Stage, Wreck } from '../wreck/state.ts';
import { along, deepen, finish, forget, isEnd, lay, rammedOf, strikeLamp, type Mark, type Rammed } from './marks.ts';
import type { RamBlow } from './tag.ts';
import { again, clamp, DEPTH, depthFor, ENGINE, hardness, LIGHTER, LIGHTEST, MOST, SAME, sameSpot, spreadFor, square } from './rules.ts';

interface Host { life?: { lives?: { get(v: Car): { rules: DamageOpts | null } | undefined } } }

export function pairs(v: Car, by: Car | undefined): by is Car {
  if (!by?.spec || !v.spec || by === v || by.spec.two || !isHeavy(v) || isHeavy(by)) return false;
  const m = by.spec.mass ?? 1500;
  return m >= LIGHTEST && m <= LIGHTER * (v.spec.mass ?? 0);
}

const vel = (v: Car, out: { x: number; z: number }) => {
  const p = v.chassis?.preVel;
  if (p) { out.x = p.x; out.z = p.z; } else { const s = v.speed ?? 0; out.x = -Math.sin(v.yaw) * s; out.z = -Math.cos(v.yaw) * s; }
  return out;
};
const A = { x: 0, z: 0 }, B = { x: 0, z: 0 };
function joltOf(v: Car) {
  const p = v.chassis?.preVel, b = v.body;
  if (!p || !b || b.isValid?.() === false) return -1;
  const l = b.linvel();
  return Math.hypot(l.x - p.x, l.z - p.z);
}

interface Last { by: Car; at: number; speed: number }

export class Rams {
  private ctx: Ctx;
  private stage: Stage;
  private of: (v: Car, d: Dents) => Wreck;
  private last = new WeakMap<Car, Last>();

  constructor(ctx: Ctx, stage: Stage, of: (v: Car, d: Dents) => Wreck) { this.ctx = ctx; this.stage = stage; this.of = of; }
  get now() { return this.ctx.time ?? 0; }
  pairs(v: Car, by: Car) { return pairs(v, by); }

  private allowed(v: Car) {
    const r = (this.ctx.services?.vehicles as unknown as Host | undefined)?.life?.lives?.get(v)?.rules;
    if (!r) return 1;
    return (r.floor ?? 0) >= 99.5 ? 0 : clamp(r.scale ?? 1, 0, 1);
  }

  take(v: Car, d: Dents, by: Car | undefined, force: number, x: number, y: number, z: number, cost: number | null) {
    if (!pairs(v, by) || v.alive === false || chaseOf(this.ctx, v)) return false;
    if (cost !== null && cost > 3) return false;
    if (!(v.health > 0)) return false;
    const owed = d.owed(v.health);
    if (owed < 0) d.follow(v.health);
    const paid = cost ?? Math.max(0, owed);
    const share = this.allowed(v);
    if (share <= 0) { if (owed > 0) d.follow(v.health); return true; }

    const physics = this.ctx.physics?.world ? this.ctx.physics : undefined;
    let F = v.trailer?.joint ? locateBent(physics, v, by, x, z, 0.2) : physics ? locate(physics, v, by, 0.5) : null;
    if (!F) {
      const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.position.x, dz = z - v.position.z;
      F = place(dx * c - dz * s, dx * s + dz * c, v.spec.w, v.spec.l, by.spec.w * 0.45);
    }
    const end = isEnd(F), nx = end ? 0 : Math.sign(F.nx), nz = end ? Math.sign(F.nz) : 0;

    const yaw = v.yaw + (v.trailer && F.z > v.trailer.joint.z ? v.trailer.bend : 0), c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = nx * c + nz * s, wz = -nx * s + nz * c;
    vel(v, A); vel(by, B);
    const rx = B.x - A.x, rz = B.z - A.z;
    const speed = this.speed(v, by, force, -(rx * wx + rz * wz), Math.hypot(rx, rz)), slide = rx * s + rz * c;
    const k0 = hardness(speed, by.spec.mass);

    if (owed > 0) d.follow(v.health);
    const now = this.ctx.time ?? 0, prev = this.last.get(v);
    const echo = !!prev && prev.by === by && now >= prev.at && now - prev.at < SAME && speed < prev.speed * 1.5;
    if (k0 < 0 || echo) { if (paid > 0 && d.wreck) this.wear(d.wreck, paid); return true; }
    this.last.set(v, { by, at: now, speed });

    const k = k0 * (0.5 + 0.5 * share), amount = depthFor(k), wide = clamp(F.spread, 0.5, 1.2);
    const trail = end ? 0 : (slide < -1 ? -1 : 1) * clamp(0.5 + 0.5 * k + Math.abs(slide) * 0.15, 0.5, 2.5);
    const colour = colourOf(by);
    const w = this.of(v, d);
    if (paid > 0) this.wear(w, paid);

    const R = rammedOf(w);
    if (R) for (let i = R.marks.length - 1; i >= 0; i--) if (!w.blows.includes(R.marks[i].b)) R.marks.splice(i, 1);
    const at = end ? F.x : F.z;
    let m: Mark | undefined = R?.marks.find((q) => q.b.nx === nx && q.b.nz === nz && sameSpot(along(q.b) - at, q.b.spread));
    if (m) {
      m.b.force = Math.max(m.b.force, speed); m.b.cost += paid; m.b.time = now;
      deepen(w, m, again(m.b.amount, amount), colour, trail);
    } else {
      if (R && R.marks.length >= MOST) {
        let least = R.marks[0];
        for (const q of R.marks) if (q.b.amount < least.b.amount) least = q;
        if (amount <= least.b.amount) { least.b.cost += paid; strikeLamp(w, least.b, F.x, F.z, nx, nz, wide, k, this.stage); return true; }
        forget(w, R, least);
      }
      const hw = v.spec.w / 2, hl = v.spec.l / 2;
      const b: RamBlow = { vehicle: v, by, x: end ? clamp(F.x, -hw, hw) : nx * hw, y: 0.6, z: end ? nz * hl : clamp(F.z, -hl, hl), nx, nz, spread: spreadFor(wide), amount, force: speed, cost: paid,
        at: { x, y: Number.isFinite(y) ? y : v.position.y + 0.6, z }, time: now, ram: colour };
      m = lay(w, b, trail);
    }
    strikeLamp(w, m.b, F.x, F.z, nx, nz, wide, k, this.stage);
    this.ctx.events.emit('vehicle:blow', m.b);
    return true;
  }

  private speed(v: Car, by: Car, force: number, into: number, all: number) {
    const jb = joltOf(by), jv = joltOf(v);
    if (all < 0.5) return jb < 0 && jv < 0 ? force : 0;
    const total = v.spec.mass + by.spec.mass;
    const felt = jb >= 0 ? (jb * total) / v.spec.mass : jv >= 0 ? Math.max(force, (jv * total) / by.spec.mass) : force;
    const stopped = jb > all * 0.6;
    const part = stopped ? 1 : square(into, Math.sqrt(Math.max(0, all * all - into * into)));
    return Math.min(stopped ? Math.max(into, jb) : Math.max(0, into), felt * 1.25 + 2) * part;
  }

  private wear(w: Wreck, paid: number) {
    const h = clamp(w.car.health, 0, 100);
    if (h >= 99.5) return;
    const t = w.own.smoke as { raw: number; weighed: number; health: number; wrote: number } | undefined;
    if (t && t.wrote === w.engine) {
      const before = Math.max(0, t.health - h - paid);
      t.raw += before + paid; t.weighed += before * WORN + paid * ENGINE;
      t.health = h; w.engine = t.wrote = engineDamage(1 - h / 100, t.weighed / t.raw);
      return;
    }
    const before = Math.max(0, 100 - h - paid), was = w.engine > 0 ? w.engine : engineDamage(before / 100, WORN);
    w.engine = Math.max(1e-4, Math.min(0.999, was + engineDamage((before + paid) / 100, ENGINE) - engineDamage(before / 100, ENGINE)));
    smoke.worn!(w, 1);
  }

  packed(w: Wreck) { const R: Rammed | undefined = w.own.ram; if (R) finish(w, R); }
}

export function replay(w: Wreck, b: Blow, code: number) {
  const end = isEnd(b);
  const m = Object.assign(b, { ram: code - 1, amount: Math.min(b.amount, DEPTH.most), nx: end ? 0 : Math.sign(b.nx), nz: end ? Math.sign(b.nz) : 0 });
  lay(w, m, end ? 0 : 0.8);
}
