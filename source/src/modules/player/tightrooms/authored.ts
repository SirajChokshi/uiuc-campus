
import type { Object3D } from 'three/webgpu';
import type { Polygon, Room } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { RoomInfo } from '../../interiors/api.ts';
import { Overhead, type Lid } from './ceiling.ts';
import { planOf } from './plan.ts';
import { tightness } from './scale.ts';

interface P3 { x: number; y: number; z: number }
type Cast = (from: P3, dir: P3, dist: number) => number;

const UNREAD = 2.15;
const CLOSED = /rest|toilet|bath|wc|vestibul|closet|storage|locker|practice|study|office|mail|stair|stack|bed|dorm|lift|elevator|booth|pantry|kitchen/i;
const HALL = /hall|corridor|passage|gangway/i;
const OPEN = /atrium|courtyard|patio|terrace|garden|deck|roof|yard|arena|bowl|plaza/i;
const STAIRS = /stair|ramp|escalator/i;

interface Outline { width: number; run: number; axis: number }

export function chord(p: Polygon, x: number, z: number, dx: number, dz: number) {
  let back = 0, fore = 0;
  for (const ring of p) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ex = ring[i][0] - ring[j][0], ez = ring[i][1] - ring[j][1], den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ox = ring[j][0] - x, oz = ring[j][1] - z, u = (ox * dz - oz * dx) / den;
    if (u < 0 || u >= 1) continue;
    const t = (ox * ez - oz * ex) / den;
    if (t >= 0) { if (t < fore || !fore) fore = t || 1e-6; } else if (t > back || !back) back = t;
  }
  return back && fore ? fore - back : 0;
}

export function outline(p: Polygon, at: readonly [number, number]): Outline {
  const ring = p[0];
  let axis = 0, long = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const dx = ring[i][0] - ring[j][0], dz = ring[i][1] - ring[j][1], L = dx * dx + dz * dz;
    if (L > long) { long = L; axis = Math.atan2(dz, dx); }
  }
  const c = Math.cos(axis), s = Math.sin(axis), a = chord(p, at[0], at[1], c, s), b = chord(p, at[0], at[1], -s, c);
  return { width: Math.min(a, b), run: Math.max(a, b), axis };
}

export class Authored {
  on = false;
  width = 0; run = 0;
  height = 0;
  kind = '';
  private ctx: Ctx;
  private room: Room | null = null;
  private info: Pick<RoomInfo, 'room' | 'area' | 'floorY' | 'height' | 'spot'> | null = null;
  private size: Outline | null = null;
  private from: Object3D | null = null;
  private looked = 0;
  private open = new Set<string>();
  private seen = new Map<number, Overhead>();
  private spans = [0, 0, 0, 0];
  private o: P3 = { x: 0, y: 0, z: 0 };
  private d: P3 = { x: 0, y: 0, z: 0 };

  constructor(ctx: Ctx) { this.ctx = ctx; }

  tight = false;
  private wait = 0;
  moved = 0;

  gauge(feet: P3, cast: Cast, dt: number, now: boolean) {
    const other = (this.ctx.services.interiors?.inside?.room ?? null) !== this.room;
    if (now || other || !this.on || (this.wait -= dt) <= 0) {
      this.wait = 0.15;
      if (!this.sense(feet, cast)) return null;
      this.tight = tightness(this.width, this.run, this.height, false, this.kind) > 0.2;
    }
    return this;
  }
  leave() { if (this.site) this.follow(null); this.on = this.tight = false; return null; }

  sense(feet: P3, cast: Cast) {
    const I = this.ctx.services.interiors, inside = I?.inside, floor = I?.floor;
    const maybe = !!I?.heroInteriors && !!inside && !!floor && !floor.rooms.length && !planOf(I.clearance, feet);
    if (maybe && (this.from ? this.site !== inside!.building.id : this.site !== inside!.building.id || --this.looked <= 0)) {
      const H = I!.heroInteriors!.find((h) => h.active && h.object);
      this.follow(H?.object ?? null, H?.id ?? '');
      this.site = inside!.building.id; this.looked = 6;
    } else if (!maybe && this.site) this.follow(null);
    this.on = !!this.from;
    if (!this.on) return false;
    if (inside!.room !== this.room) {
      this.room = inside!.room; this.moved++;
      this.info = this.room ? I!.room(this.room.id) ?? null : null;
      this.size = this.info ? outline(this.info.room.polygon, this.info.spot.at) : null;
    }
    this.read(feet, cast);
    return true;
  }

  readAt(at: P3, cast: Cast, r: Authored['info']) {
    const { info, size, width, run, height, kind } = this;
    if (r?.room !== info?.room) { this.info = r; this.size = r ? outline(r.room.polygon, r.spot.at) : null; }
    this.read(at, cast);
    const out = { width: this.width, run: this.run, height: this.height, kind: this.kind };
    Object.assign(this, { info, size, width, run, height, kind });
    return out;
  }

  private read(feet: P3, cast: Cast) {
    const r = this.info, z = this.size, o = this.o, d = this.d;
    this.kind = r?.room.kind ?? '';
    o.x = feet.x; o.y = feet.y + 1.6; o.z = feet.z;
    const ray = (t: number, max: number) => { d.x = Math.cos(t); d.y = 0; d.z = Math.sin(t); return cast(o, d, max); };
    const axis = z?.axis ?? 0;
    const across = (i: number) => axis + (i * Math.PI) / 4;
    for (let i = 0; i < 4; i++) this.spans[i] = ray(across(i), 12) + ray(across(i) + Math.PI, 12);
    let lo = 0, hi = 0;
    for (let i = 1; i < 4; i++) { if (this.spans[i] < this.spans[lo]) lo = i; if (this.spans[i] > this.spans[hi]) hi = i; }
    this.width = this.spans[lo]; this.run = this.spans[hi];
    if (this.width > 1.7 && this.run - this.width > 1) {
      const along = across(lo + 2);
      for (const sg of [1, -1]) {
        o.x = feet.x; o.z = feet.z;
        const t = along + (sg < 0 ? Math.PI : 0);
        if (ray(t, 1) < 1) continue;
        o.x += Math.cos(t) * 0.8; o.z += Math.sin(t) * 0.8;
        this.width = Math.min(this.width, ray(across(lo), 4) + ray(across(lo) + Math.PI, 4));
      }
      o.x = feet.x; o.z = feet.z;
    }
    if (r && z && z.width > 0.6) {
      if (CLOSED.test(this.kind) && r.area < 40) { this.width = Math.min(this.width, z.width); this.run = Math.min(this.run, z.run); }
      else if (HALL.test(this.kind) && inPolygon(r.room.polygon, feet.x, feet.z)) {
        const c = Math.cos(z.axis), s = Math.sin(z.axis), P = r.room.polygon, a = chord(P, feet.x, feet.z, c, s), b = chord(P, feet.x, feet.z, -s, c);
        if (a > 0.8 && b > 0.8) { this.width = Math.min(this.width, Math.max(1, Math.min(a, b))); this.run = Math.min(this.run, Math.max(a, b)); }
      }
    }
    d.x = d.z = 0; d.y = 1;
    const hit = cast(o, d, 5);
    let top = hit < 5 ? feet.y + 1.6 + hit : Infinity;
    const lid = this.top(feet);
    if (lid < top && (hit >= 5 || lid > feet.y + 2.2)) top = lid;
    this.height = top === Infinity ? 6.6 : top - feet.y;
  }

  top(feet: P3) {
    const r = this.info;
    if (!r || this.open.has(r.room.id) || OPEN.test(r.room.kind) || (STAIRS.test(r.room.kind) && Math.abs(feet.y - r.floorY) > 0.4)) return Infinity;
    const top = r.floorY + r.height;
    return top - feet.y < 2 ? Infinity : top;
  }

  overhead(feet: P3, now: boolean) {
    const r = this.info;
    if (!this.on || !this.from) return null;
    this.lid = null; this.cap = this.top(feet);
    if (r && Math.abs(feet.y - r.floorY) < 0.5) {
      const key = Math.round(r.floorY * 2);
      let s = this.seen.get(key);
      if (!s) { s = new Overhead(this.from, r.floorY, true); this.seen.set(key, s); }
      if (!s.done) s.work(now ? 20 : 1.5);
      if (s.done && s.lid) { this.lid = s.lid; this.cap = Infinity; }
      else if (this.cap < Infinity) this.cap = Math.min(this.cap, r.floorY + UNREAD);
    }
    return this;
  }
  at(x: number, z: number) { return this.lid ? this.lid.at(x, z) : this.cap; }
  private lid: Lid | null = null;
  private cap = Infinity;

  exit = (from: P3, dir: P3, dist: number) => {
    const r = this.info, z = this.size;
    if (!r || !z || !CLOSED.test(this.kind) || z.width > 4 || r.area > 24) return Infinity;
    const p = r.room.polygon;
    if (!inPolygon(p, from.x, from.z) || inPolygon(p, from.x + dir.x * dist, from.z + dir.z * dist)) return Infinity;
    for (let t = 0.2; t <= dist; t += 0.2) if (!inPolygon(p, from.x + dir.x * t, from.z + dir.z * t)) return t;
    return Infinity;
  };

  private site = '';
  private follow(H: Object3D | null, id = '') {
    this.from = H; this.site = ''; this.room = this.info = null; this.size = null; this.seen.clear(); this.open.clear();
    const spec = H && (this.ctx.assets?.entries.get(id)?.extra as { interior?: { fit?: { allow?: { kind?: string; rooms?: string[] }[] } } } | undefined)?.interior;
    for (const a of spec?.fit?.allow ?? []) if (a?.kind === 'open' && Array.isArray(a.rooms)) for (const id of a.rooms) this.open.add(String(id));
  }
}
