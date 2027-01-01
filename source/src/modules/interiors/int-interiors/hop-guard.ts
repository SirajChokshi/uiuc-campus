
import { yawForward } from '../../../core/geo.ts';
import { GROUP, RAPIER, groups, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { heldOn } from '../climb/walkstair-parts.ts';
import { gap, home, levelOf, locate, type HeroLevel, type HeroSpec, type Place } from '../hero-spec.ts';
import { stepsOf } from '../hero-stacked.ts';

const FALL = 1;
const PLUNGE = 2.5;
const PATIENCE = 0.3;
const EVERY = 0.2;
const MASK = groups(GROUP.all, GROUP.static);
const RING = [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]];

function byDoor(spec: HeroSpec, x: number, y: number, z: number) {
  for (const e of spec.exits) {
    if (y < Math.min(e.at.y, e.inside.y) - 3.5 || y > Math.max(e.at.y, e.inside.y) + 1.5) continue;
    const dx = x - e.at.at[0], dz = z - e.at.at[1];
    if (Math.hypot(dx, dz) < e.width / 2 + 2 || gap(e.inside.at, [x, z]) < 2) return true;
    const [fx, fz] = yawForward(e.at.yaw), out = dx * fx + dz * fz;
    if (out > -1 && out < 10 && Math.abs(dz * fx - dx * fz) < e.width / 2 + 2 + Math.max(0, out)) return true;
  }
  return false;
}

function authored(spec: HeroSpec, p: V3) {
  const near = (q: Place) => Math.abs(q.y - p.y) < 0.6 && gap(q.at, [p.x, p.z]) < 1.5;
  return near(spec.spawn) || spec.hops.some((k) => near(k.at) || (!k.leave && near(k.to))) || [...spec.stairs, ...stepsOf(spec)].some((k) => near(k.at) || near(k.to))
    || !!spec.behind?.ways.some((w) => near(w.at)) || spec.levels.some((l) => l.rooms.some((r) => near(r.spot)));
}

interface Hosted { readonly spec: HeroSpec; readonly here: { l: HeroLevel } | null }

class Watch {
  private ctx: Ctx; private h: Hosted;
  private from: V3 | null = null;
  private back: Place | null = null;
  private last: V3 | null = null;
  private wait = 0; private lost = 0; private rest = 0;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private mine = (c: RAPIER.Collider) => { const t = this.ctx.physics.tagOf(c); return t?.kind === 'interior' && t.id === this.h.spec.b.id; };

  constructor(ctx: Ctx, h: Hosted) { this.ctx = ctx; this.h = h; }

  private floored(x: number, y: number, z: number, down = 0.6) {
    const o = this.ray.origin; o.x = x; o.y = y + 0.5; o.z = z;
    return !!this.ctx.physics.world.castRay(this.ray, 0.5 + down, true, undefined, MASK, undefined, undefined, this.mine);
  }
  private beside(p: V3, k: number, down = 0.6) { return RING.some(([a, b]) => this.floored(p.x + a * k, p.y, p.z + b * k, down)); }

  reset() { this.from = this.back = this.last = null; this.wait = this.lost = 0; }

  step(dt: number, p: V3, safe: Place): Place | null {
    const pl = this.ctx.services.player, here = this.h.here;
    if (!here) return null;
    const L = this.last;
    if (L && (Math.hypot(p.x - L.x, p.z - L.z) > 1.5 + 20 * dt || Math.abs(p.y - L.y) > 1.5 + 60 * dt)) this.reset();
    this.last ??= { x: 0, y: 0, z: 0 };
    this.last.x = p.x; this.last.y = p.y; this.last.z = p.z;
    if (this.rest > 0) { this.rest -= dt; return null; }
    if (pl.mode !== 'foot' || pl.dead) { this.from = null; this.lost = 0; return null; }

    const F = this.from, fell = F ? F.y - p.y : 0;
    this.wait -= dt;
    if (pl.grounded === false) {
      this.lost = 0;
      if (!F || fell < PLUNGE || this.wait > 0) return null;
      this.wait = 0.1;
      if (this.floored(p.x, p.y, p.z, 80) || this.beside(p, 1, 80)) return null;
      return this.stray(F, p, here.l) ? this.rescue(F, safe, here.l) : null;
    }
    if (this.wait > 0 && fell < FALL) return null;
    this.wait = EVERY;
    if (this.floored(p.x, p.y, p.z)) {
      this.from = { x: p.x, y: p.y, z: p.z }; this.lost = 0;
      if (RING.every(([a, b]) => this.floored(p.x + a, p.y, p.z + b))) {
        const now = locate(this.h.spec, p.x, p.y, p.z, here.l);
        if (now.r) this.back = { at: [p.x, p.z], y: p.y, yaw: pl.yaw, level: now.l.level };
      }
      return null;
    }
    if (!F) return null;
    if (this.beside(p, 0.8)) { this.from = { x: p.x, y: p.y, z: p.z }; this.lost = 0; return null; }
    if (fell < FALL) {
      this.lost = 0;
      if (Math.hypot(p.x - F.x, p.z - F.z) > 2.5) this.from = null;
      return null;
    }
    if (!this.stray(F, p, here.l)) { this.from = null; this.lost = 0; return null; }
    return (this.lost += dt) < PATIENCE ? null : this.rescue(F, safe, here.l);
  }

  private stray(F: V3, p: V3, l: HeroLevel) {
    const spec = this.h.spec;
    if (heldOn(spec, l.level, p)) return false;
    if (Math.hypot(p.x - F.x, p.z - F.z) > 6 + 1.5 * (F.y - p.y) || byDoor(spec, F.x, F.y, F.z) || byDoor(spec, p.x, p.y, p.z) || authored(spec, p)) return false;
    const r = locate(spec, p.x, p.y, p.z, l).r;
    return !r || this.floored(r.spot.at[0], r.spot.y, r.spot.at[1]);
  }

  private rescue(F: V3, safe: Place, l: HeroLevel) {
    const to = [this.back, safe, home(this.h.spec, levelOf(this.h.spec, safe.level) ?? l, [F.x, F.z])].find((q) => q && this.floored(q.at[0], q.y, q.at[1])) ?? null;
    this.reset(); this.rest = 1;
    return to;
  }
}

const watching = new WeakMap<Hosted, Watch>();

export function catchFall(ctx: Ctx, h: Hosted, dt: number, p: V3, safe: Place, free: () => boolean, move: (to: Place) => unknown): boolean {
  let w = watching.get(h);
  if (!w) watching.set(h, (w = new Watch(ctx, h)));
  const to = w.step(dt, p, safe);
  if (!to || !free()) return false;
  void move(to);
  return true;
}
