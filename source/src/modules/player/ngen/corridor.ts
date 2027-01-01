import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const ROOM = 0.7;

interface Walker { position: V3; velocity: V3; state: string; alive?: boolean; anim?: string; npc?: { indoor?: boolean; hidden?: boolean; actor?: { readonly state?: string; readonly hidden?: boolean } } | null }

export class Corridor {
  dx = 0; dz = 0;
  private physics: Physics;
  private self: RAPIER.Collider;
  private near: (x: number, z: number, r: number) => readonly Walker[] | undefined;
  private shape = new RAPIER.Capsule(0.32, 0.28);
  private p = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private seen: Walker[] = [];
  private gather = 0;
  private look = 0;
  private who: Walker | null = null;
  private side = 0;
  private gap = ROOM;
  private bend = 0;

  constructor(physics: Physics, self: RAPIER.Collider, near: (x: number, z: number, r: number) => readonly unknown[] | undefined) {
    this.physics = physics; this.self = self; this.near = near as (x: number, z: number, r: number) => readonly Walker[] | undefined;
  }

  reset() { this.seen.length = 0; this.who = null; this.side = this.bend = this.gather = this.look = 0; }

  private free(x: number, z: number, dx: number, dz: number, max: number) {
    if (max < 1e-3) return max;
    this.p.x = x; this.p.z = z; this.d.x = dx; this.d.z = dz;
    return this.physics.world.castShape(this.p, ID, this.d, this.shape, 0, max, false, NS, MASK, this.self)?.time_of_impact ?? max;
  }

  private collect(f: V3) {
    const seen = this.seen; seen.length = 0;
    const list = this.near(f.x, f.z, 5);
    if (list) for (const q of list) {
      const n = q.npc;
      if (q.state !== 'walk' || !n?.indoor || n.hidden || n.actor?.hidden || Math.abs(q.position.y - f.y) > 1.2) continue;
      if (n.actor?.state === 'follow' || n.actor?.state === 'lead' || q.anim === 'down') continue;
      seen.push(q);
      if (seen.length >= 6) break;
    }
  }

  step(f: V3, dx: number, dz: number, dt: number) {
    this.dx = dx; this.dz = dz;
    const len = Math.hypot(dx, dz), speed = len / dt;
    if (speed < 0.5) { this.bend = 0; return; }
    if ((this.gather -= dt) <= 0) { this.gather = 0.1; this.collect(f); }
    if (!this.seen.length && !this.bend) { this.who = null; this.side = 0; return; }
    const ux = dx / len, uz = dz / len, sx = -uz, sz = ux, horizon = clamp(0.8 + speed * 0.55, 1.5, 3.2) / speed;
    this.p.y = f.y + 1.08;

    let who: Walker | null = null, fore = 0, lat = 0, soon = Infinity, pace = 0;
    for (const q of this.seen) {
      if (q.alive === false || q.state !== 'walk') continue;
      const ox = q.position.x - f.x, oz = q.position.z - f.z, a = ox * ux + oz * uz, l = ox * sx + oz * sz;
      const kept = q === this.who;
      if (a <= 0.05 || Math.abs(l) >= ROOM + (kept ? 0.25 : 0.05)) continue;
      const along = q.velocity.x * ux + q.velocity.z * uz, across = q.velocity.x * sx + q.velocity.z * sz, closing = speed - along;
      if (closing < 0.3 || (!kept && Math.abs(across) > Math.max(0.8, Math.abs(along)))) continue;
      const due = a / closing;
      if (due >= soon || (due > horizon && a > (kept ? 4 : 1.8))) continue;
      who = q; soon = due; lat = l; pace = along; fore = clamp(a + along * Math.min(due, 1.5), 0.3, Math.max(0.3, Math.min(2.5, a + 0.8)));
    }

    let want = 0;
    if (who) {
      if (who !== this.who || (this.look -= dt) <= 0) { this.look = 0.1; this.choose(f, who, ux, uz, fore, lat, pace); }
      const off = lat * this.side + this.gap;
      if (this.side && off > 0) want = this.side * Math.min(1.2, off / Math.max(0.35, fore - 0.3));
    } else { this.who = null; this.side = 0; }

    this.bend += clamp(want - this.bend, -7 * dt, 7 * dt);
    if (!this.bend) return;
    const m = len / Math.hypot(1, this.bend);
    this.dx = (ux + sx * this.bend) * m; this.dz = (uz + sz * this.bend) * m;
  }

  private choose(f: V3, q: Walker, ux: number, uz: number, fore: number, lat: number, pace: number) {
    const sx = -uz, sz = ux, kept = q === this.who ? this.side : 0;
    this.who = q;
    const ox = q.position.x - f.x, oz = q.position.z - f.z, d = Math.hypot(ox, oz);
    if (!kept && d > 0.8 && this.free(f.x, f.z, ox / d, oz / d, d - 0.4) < d - 0.45) { this.side = 0; return; }
    const first = kept || (pace < 0 && Math.abs(lat) < 0.2 ? 1 : lat > 0 ? -1 : 1);
    const back = this.free(f.x, f.z, ux, uz, Math.min(fore, 4)), x = f.x + ux * back, z = f.z + uz * back;
    let best = first, gap = 0, top = -Infinity;
    for (let i = 0; i < 2; i++) {
      const s = i ? -first : first, l = lat * s, need = l + ROOM;
      let room = need <= 0 ? ROOM : Math.min(ROOM, this.free(x, z, sx * s, sz * s, need + 0.02) - 0.02 - l);
      const off = l + room, len = Math.hypot(back, off);
      if (off > 0.05 && this.free(f.x, f.z, (ux * back + sx * s * off) / len, (uz * back + sz * s * off) / len, len) < len - 0.1) room -= 0.2;
      const score = room + (i ? 0 : kept ? 0.25 : 0.1);
      if (score > top) { top = score; best = s; gap = room; }
    }
    this.side = best; this.gap = gap < 0.3 ? 0 : gap;
  }
}
