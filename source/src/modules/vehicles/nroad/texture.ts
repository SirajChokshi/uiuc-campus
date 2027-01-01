import type { Ctx } from '../../../core/types.ts';
import type { RoadMark, RoadMarkKind } from '../../world/api.ts';
import type { Chassis } from '../chassis.ts';
import { mix, ramp } from '../drive/tune.ts';
import { halfTrack, type Spec } from '../specs.ts';
import type { Car } from '../vehicle.ts';

interface Feel {
  both: boolean;
  sound: string; volume: number; pitch: number;
}

export const FEELS: Record<RoadMarkKind, Feel> = {
  patch: { both: true, sound: 'road_joint', volume: 0.8, pitch: 0.85 },
  cover: { both: false, sound: 'road_joint', volume: 1.1, pitch: 1.5 },
  grate: { both: false, sound: 'road_joint', volume: 1, pitch: 1.7 },
  hole: { both: false, sound: 'bump_suspension', volume: 0.3, pitch: 1.1 },
  deck: { both: false, sound: 'road_joint', volume: 1.2, pitch: 0.75 },
  rail: { both: false, sound: 'bump_suspension', volume: 0.28, pitch: 1.25 },
  apron: { both: false, sound: 'road_joint', volume: 1, pitch: 0.7 },
};

export function touches(m: RoadMark, ax: number, az: number, bx: number, bz: number, pad = 0.1) {
  const u0 = (ax - m.x) * m.dx + (az - m.z) * m.dz, w0 = -(ax - m.x) * m.dz + (az - m.z) * m.dx;
  const du = (bx - ax) * m.dx + (bz - az) * m.dz, dw = -(bx - ax) * m.dz + (bz - az) * m.dx;
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 2; i++) {
    const p = i ? w0 : u0, d = i ? dw : du, h = (i ? m.hw : m.hl) + pad;
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return false; continue; }
    const a = (-h - p) / d, b = (h - p) / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    if (t0 > t1) return false;
  }
  return true;
}
const inside = (m: RoadMark, x: number, z: number) => touches(m, x, z, x, z);
const keyOf = (m: RoadMark) => `${m.kind}${Math.round(m.x * 4)},${Math.round(m.z * 4)}`;

export class Texture {
  private marks: { m: RoadMark; key: string }[] = [];
  private on: Set<string>[] = [new Set(), new Set(), new Set(), new Set()];
  private last = new Float64Array(8); private fresh = true;
  private cx = 1e9; private cz = 1e9; private age = 0; private quiet = 0;
  readonly met: Partial<Record<RoadMarkKind, number>> = {};
  private wheels: [number, number][]; private deep: number;

  constructor(s: Spec) {
    const x = halfTrack(s), z0 = s.axles[0], z1 = s.axles[s.axles.length - 1];
    this.wheels = [[-x, z0], [x, z0], [-x, z1], [x, z1]];
    this.deep = s.mass > 4000 ? 0.8 : 1;
  }

  reset() { this.fresh = true; for (const o of this.on) o.clear(); }

  step(ctx: Ctx, v: Car, c: Chassis, dt: number) {
    const W = ctx.services.world;
    if (!W?.roadMarksNear || dt <= 0) return;
    const sp = Math.abs(c.speed), { x, y, z } = v.cur;
    this.quiet -= dt; this.age += dt;
    if (c.grounded < 3 || sp < 1.5 || c.state.sinceLanding < 0.6) { this.reset(); return; }
    if (Math.hypot(x - this.cx, z - this.cz) > 12 || this.age > 2) {
      this.cx = x; this.cz = z; this.age = 0;
      this.marks = W.roadMarksNear(x, z, 24).filter((m) => Math.abs(m.y - y) < 4).map((m) => ({ m, key: keyOf(m) }));
      const live = new Set(this.marks.map((e) => e.key));
      for (const o of this.on) for (const key of o) if (!live.has(key)) o.delete(key);
    }
    const q = v.curQ, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), l = Math.hypot(fx, fz) || 1;
    const hx = fx / l, hz = fz / l;
    const pace = ramp(sp, 1.5, 9) * mix(1, 0.75, ramp(sp, 25, 45));
    for (let i = 0; i < 4; i++) {
      const [wx, wz] = this.wheels[i], px = x - hz * wx - hx * wz, pz = z + hx * wx - hz * wz;
      const ax = this.last[i * 2], az = this.last[i * 2 + 1], on = this.on[i];
      this.last[i * 2] = px; this.last[i * 2 + 1] = pz;
      if (this.fresh || Math.hypot(px - ax, pz - az) > 6) { on.clear(); for (const { m, key } of this.marks) if (inside(m, px, pz)) on.add(key); continue; }
      for (const { m, key } of this.marks) {
        if (Math.abs(m.x - px) > m.hw + m.hl + 7 || Math.abs(m.z - pz) > m.hw + m.hl + 7) continue;
        const was = on.has(key), now = inside(m, px, pz);
        if (now !== was) { if (now) on.add(key); else on.delete(key); }
        if (Math.abs(m.y - y) > 2) continue;
        if (!was && (now || touches(m, ax, az, px, pz))) this.strike(ctx, m.kind, i, pace, 1);
        else if (was && !now && FEELS[m.kind].both) this.strike(ctx, m.kind, i, pace, 0.7);
      }
    }
    this.fresh = false;
  }

  private strike(ctx: Ctx, kind: RoadMarkKind, i: number, pace: number, share: number) {
    const f = FEELS[kind];
    this.met[kind] = (this.met[kind] ?? 0) + 1;
    if (this.quiet > 0 || pace <= 0.15) return;
    this.quiet = 0.07;
    ctx.services.audio?.play(f.sound, { volume: f.volume * (0.4 + 0.6 * pace) * share * (i < 2 ? 1 : 0.8), pitch: f.pitch * this.deep });
  }
}

const textures = new WeakMap<Chassis, Texture>();
export function texture(ctx: Ctx, v: Car, c: Chassis, dt: number) {
  let t = textures.get(c);
  if (!t) textures.set(c, (t = new Texture(v.spec)));
  t.step(ctx, v, c, dt);
  return t;
}
