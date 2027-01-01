import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);
const FLOORS = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const BERTH = 0.72;
const EDGE = 0.2;
const ON = 1.2;
const MOST = 1.1;
const EASE = 7;
const TOGETHER = 1.6;
const DETOUR = 2.1;
const SNUG = 0.6;

const stands = (q: Bystander) => q.state === 'npc' && q.alive !== false && !q.anim?.startsWith('sit');

export interface Bystander { position: V3; state: string; velocity?: V3; anim?: string; alive?: boolean; npc?: { indoor?: boolean; hidden?: boolean; actor?: { readonly state?: string } } | null }

export class Passing {
  private physics: Physics;
  private self: RAPIER.Collider;
  private near: (x: number, z: number, r: number) => readonly Bystander[] | undefined;
  private shape = new RAPIER.Capsule(0.32, 0.29);
  private p = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private seen: Bystander[] = [];
  private gather = 0;
  private who: Bystander | null = null;
  private side = 0;
  private gap = BERTH;
  private bend = 0;
  private look = 0;
  private ahead = 0;
  private group: Bystander[] = [];
  private trial: Bystander[] = [];
  private edge = 0;
  private ahead0 = 0;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private hx = 0; private hz = 0; private hu = 0; private hv = 0; private home = 0; private blocked = false;

  constructor(physics: Physics, self: RAPIER.Collider, near: (x: number, z: number, r: number) => readonly Bystander[] | undefined) {
    this.physics = physics; this.self = self; this.near = near;
  }

  reset() { this.seen.length = this.group.length = 0; this.home = 0; this.who = null; this.side = this.bend = this.gather = this.look = 0; }

  private free(x: number, z: number, dx: number, dz: number, max: number) {
    if (max < 1e-3) return max;
    this.p.x = x; this.p.z = z; this.d.x = dx; this.d.z = dz;
    return this.physics.world.castShape(this.p, ID, this.d, this.shape, 0, max, false, NS, MASK, this.self)?.time_of_impact ?? max;
  }

  private collect(f: V3) {
    const seen = this.seen; seen.length = 0;
    const list = this.near(f.x, f.z, 5.5);
    if (list) for (const q of list) {
      if ((q.state !== 'npc' && q.state !== 'sit' && !(q.state === 'walk' && q.npc?.indoor)) || q.npc?.indoor === false || q.npc?.hidden || Math.abs(q.position.y - f.y) > 1.2) continue;
      if (q.anim === 'down' || q.anim === 'drive' || q.anim === 'ride') continue;
      if (q.state === 'walk' && (q.npc?.actor?.state === 'follow' || q.npc?.actor?.state === 'lead')) continue;
      seen.push(q);
      if (seen.length >= 16) break;
    }
  }

  step(f: V3, v: V3, dt: number) {
    const speed = Math.hypot(v.x, v.z);
    if (speed < 0.5) { this.bend = 0; this.who = null; this.side = 0; this.group.length = this.home = 0; return; }
    if ((this.gather -= dt) <= 0) { this.gather = 0.1; this.collect(f); }
    if (!this.seen.length && !this.bend && this.home <= 0) return;
    const ux = v.x / speed, uz = v.z / speed, sx = -uz, sz = ux, reach = clamp(0.8 + speed * 0.55, 1.4, 3.4);
    this.p.y = f.y + 1.08;

    let who: Bystander | null = null, fore = reach, lat = 0, soon = Infinity;
    if (this.group.length) {
      for (const q of this.group) {
        if (!stands(q)) continue;
        const ox = q.position.x - f.x, oz = q.position.z - f.z, a = ox * ux + oz * uz, l = ox * sx + oz * sz;
        if (a <= 0.05 || a / speed >= soon || l * this.side > 0.9 || l * this.side < -DETOUR - 1) continue;
        who = q; fore = a; lat = l; soon = a / speed;
      }
      if (who) this.who = who; else { this.group.length = 0; this.who = null; this.side = 0; this.home = 2; this.look = 0; }
    }
    if (!who) for (const q of this.seen) {
      if (q.alive === false) continue;
      const ox = q.position.x - f.x, oz = q.position.z - f.z, a = ox * ux + oz * uz, l = ox * sx + oz * sz;
      const kept = q === this.who && this.side !== 0;
      if (a <= 0.05 || Math.abs(l) >= BERTH + (kept ? 0.15 : 0)) continue;
      let at = a, due = a / speed;
      if (q.state === 'walk' && q.velocity) {
        const along = q.velocity.x * ux + q.velocity.z * uz, across = q.velocity.x * sx + q.velocity.z * sz, closing = speed - along;
        if (closing < 0.6 || (!kept && Math.abs(across) > Math.max(0.8, Math.abs(along)))) continue;
        due = a / closing;
        if (due > reach / speed) continue;
        at = Math.max(0.3, a + along * due);
      } else if (a >= reach && (a >= reach + 1.2 || !stands(q) || !this.company(q))) continue;
      if (due >= soon) continue;
      who = q; fore = at; lat = l; soon = due;
    }

    let want = 0;
    if (who) {
      if (who !== this.who || (this.look -= dt) <= 0) { this.look = 0.1; this.choose(f, who, ux, uz, fore, lat); }
      if (this.side && this.group.length) {
        let most = 0;
        for (const q of this.group) {
          if (!stands(q)) continue;
          const ox = q.position.x - f.x, oz = q.position.z - f.z, a = ox * ux + oz * uz, off = (ox * sx + oz * sz) * this.side + this.gap;
          if (a > 0.05 && off > 0) most = Math.max(most, off / Math.max(0.3, a - 0.3));
        }
        want = this.side * Math.min(1.5, most);
      } else if (this.side) {
        const off = lat + this.side * this.gap;
        if (off * this.side > 0) want = clamp(off / Math.max(0.3, fore - 0.25), -MOST, MOST);
      }
      if (this.side && !this.group.length) this.home = 0;
    } else {
      this.who = null; this.side = 0;
      if (this.home > 0) {
        this.home -= dt;
        const off = (this.hx - f.x) * sx + (this.hz - f.z) * sz, w = Math.abs(off), s = Math.sign(off);
        if (w < 0.15 || w > DETOUR + 0.5 || ux * this.hu + uz * this.hv < 0.95) this.home = 0;
        else {
          if ((this.look -= dt) <= 0) {
            this.look = 0.1;
            const on = this.free(f.x, f.z, ux, uz, 2.5), bx = f.x - ux * 0.1, bz = f.z - uz * 0.1;
            this.blocked = on < 2.4 && this.free(bx, bz, sx * s, sz * s, w) >= w - 0.15 && this.free(bx + sx * off, bz + sz * off, ux, uz, 2.6) > on + 0.7;
            if (this.blocked) for (const q of this.seen) {
              const ox = q.position.x - f.x, oz = q.position.z - f.z, a = ox * ux + oz * uz, l = (ox * sx + oz * sz) * s;
              if (a > 0.2 && a < 2 && l > 0 && l < w + 0.5) { this.blocked = false; break; }
            }
          }
          if (this.blocked) want = s * Math.min(2.5, w / 0.4);
        }
      }
    }

    this.bend += clamp(want - this.bend, -EASE * dt, EASE * dt);
    if (!this.bend) return;
    const k = speed / Math.hypot(1, this.bend);
    v.x = (ux + sx * this.bend) * k; v.z = (uz + sz * this.bend) * k;
  }

  private choose(f: V3, q: Bystander, ux: number, uz: number, fore: number, lat: number) {
    const sx = -uz, sz = ux, kept = q === this.who ? this.side : 0;
    this.who = q;
    const first = kept || (q.state === 'walk' && Math.abs(lat) < 0.15 ? 1 : lat > 0 ? -1 : 1);
    const ox = q.position.x - f.x, oz = q.position.z - f.z, d = Math.hypot(ox, oz);
    if (!kept && d > 0.8 && this.free(f.x, f.z, ox / d, oz / d, d - 0.4) < d - 0.45) { this.side = 0; return; }
    const on = this.free(f.x, f.z, ux, uz, fore + ON) - fore;
    let best = 0, gap = 0, top = -Infinity;
    const was = this.group.length > 0;
    this.group.length = 0;
    if (stands(q) && (was || (!kept && this.company(q)))) {
      this.ahead0 = this.free(f.x, f.z, ux, uz, fore + 4.5);
      for (let i = 0; i < 2; i++) {
        const s = i ? -first : first, room = this.round(f, q, ux, uz, sx * s, sz * s, fore, lat * s, kept === s);
        if (!room) continue;
        const score = room * 3 + Math.min(this.ahead, Math.max(on, 0.3) + 1) * 0.5 - Math.max(0, this.edge) * 0.8 - (kept && i ? 1.5 : 0);
        if (score > top) { top = score; best = s; gap = room; this.group.length = 0; for (const o of this.trial) this.group.push(o); }
      }
      if (best) {
        if (!was) { this.hx = f.x; this.hz = f.z; this.hu = ux; this.hv = uz; }
        this.home = 0; this.side = best; this.gap = gap; return;
      }
    }
    for (let i = 0; i < 2; i++) {
      const s = i ? -first : first, room = this.room(f, q, ux, uz, sx * s, sz * s, fore, lat * s);
      if (room < EDGE) continue;
      const score = Math.min(room, BERTH) * 3 + Math.min(this.ahead, Math.max(on, 0.3)) * 0.5 - (i ? (kept ? 0.8 : 0.25) : 0);
      if (score > top) { top = score; best = s; gap = room; }
    }
    this.side = best; this.gap = Math.min(BERTH, gap);
  }

  private floored(x: number, y: number, z: number) {
    const o = this.ray.origin; o.x = x; o.y = y + 0.45; o.z = z;
    return !!this.physics.world.castRay(this.ray, 0.9, true, NS, FLOORS, this.self);
  }

  private company(q: Bystander) {
    for (const o of this.seen) if (o !== q && stands(o) && Math.hypot(o.position.x - q.position.x, o.position.z - q.position.z) < TOGETHER) return true;
    return false;
  }

  private round(f: V3, q: Bystander, ux: number, uz: number, ax: number, az: number, fore: number, lat: number, kept: boolean) {
    const T = this.trial; T.length = 0; T.push(q);
    let edge = lat, far = fore;
    for (let i = 0; i < T.length; i++) {
      const m = T[i].position;
      for (const o of this.seen) {
        if (!stands(o) || T.includes(o) || Math.hypot(o.position.x - m.x, o.position.z - m.z) >= TOGETHER) continue;
        const ox = o.position.x - f.x, oz = o.position.z - f.z, a = ox * ux + oz * uz, l = ox * ax + oz * az;
        if (a <= 0.05 || a > fore + 2.6) continue;
        T.push(o);
        if (l > edge) edge = l;
        if (a > far) far = a;
      }
    }
    this.edge = edge;
    const need = edge + BERTH;
    if (need > DETOUR + (kept ? 0.3 : 0) || (!kept && need > fore * 1.3 + 0.5)) return 0;
    const back = Math.min(fore, this.free(f.x, f.z, ux, uz, fore)), x = f.x + ux * back, z = f.z + uz * back;
    const gap = need <= 0 ? BERTH : Math.min(BERTH, this.free(x, z, ax, az, need + 0.03) - 0.03 - edge);
    if (gap < SNUG) return 0;
    const off = Math.max(0, edge + gap), px = x + ax * off, pz = z + az * off, len = Math.hypot(back, off);
    if (len > 0.05 && this.free(f.x, f.z, (px - f.x) / len, (pz - f.z) / len, len) < len - 0.05) return 0;
    const run = Math.max(far - back + ON, Math.min(this.ahead0, far + 2.2) - back);
    const clear = this.free(px, pz, ux, uz, run);
    this.ahead = clear - (far - back);
    if (this.ahead < (kept ? 0.2 : 0.5)) return 0;
    if (!kept && clear < run - 0.4) {
      const t = Math.max(far - back, clear - 0.3);
      if (this.free(px + ux * t, pz + uz * t, -ax, -az, off) < off - 0.1) return 0;
    }
    if (!kept && this.floored(f.x, f.y, f.z) && (!this.floored(px, f.y, pz) || !this.floored(px + ux * clear, f.y, pz + uz * clear))) return 0;
    for (const o of this.seen) {
      if (o.alive === false || T.includes(o)) continue;
      const ox = o.position.x - f.x, oz = o.position.z - f.z, a = ox * ux + oz * uz;
      if (a > 0 && a < far + 0.8 && Math.abs(ox * ax + oz * az - off) < SNUG) return 0;
    }
    return gap;
  }

  private room(f: V3, q: Bystander, ux: number, uz: number, ax: number, az: number, fore: number, lat: number) {
    const need = lat + BERTH;
    const back = Math.min(fore, this.free(f.x, f.z, ux, uz, fore)), x = f.x + ux * back, z = f.z + uz * back;
    let gap = need <= 0 ? BERTH : Math.min(BERTH, this.free(x, z, ax, az, need + 0.03) - 0.03 - lat);
    for (const o of this.seen) {
      if (o === q || o.alive === false) continue;
      const ox = o.position.x - q.position.x, oz = o.position.z - q.position.z, along = ox * ux + oz * uz, across = ox * ax + oz * az;
      if (Math.abs(along) > 0.7 || across <= 0) continue;
      gap = Math.min(gap, across / 2);
    }
    if (gap < EDGE) return 0;
    const off = Math.max(0, lat + gap), px = x + ax * off, pz = z + az * off, len = Math.hypot(back, off);
    if (len > 0.05 && this.free(f.x, f.z, (px - f.x) / len, (pz - f.z) / len, len) < len - 0.05) return 0;
    this.ahead = this.free(px, pz, ux, uz, ON);
    return gap;
  }
}
