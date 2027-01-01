
import { GROUP, type RayHit, type Tag, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Touch } from '../driving/contact.ts';
import type { Crash } from '../driving/crash.ts';
import { METAL, ramp, type Matter } from '../driving/model.ts';
import type { RGB } from '../effects.ts';
import { rgbOf, type Fx } from '../system.ts';
import { Marks } from './marks.ts';
import { Openings } from './openings.ts';

const PIECE = 0.8;
const SCUFFS = 0.12, CHIPS = 0.3;
const TRIM: RGB = [0.08, 0.08, 0.085];
const WALLS = /^(building|landmark|home|wall|curbwall|infra|bridge)$/;

export function holdsMarks(tag: Tag | undefined) {
  if (!tag) return false;
  return WALLS.test(tag.kind) || (tag.kind === 'asset' && /wall|barrier/.test(tag.id ?? ''));
}

interface Streak { x: number; y: number; z: number; nx: number; nz: number; run: number; last: number; born: number; seen: number; on: boolean }

export class WallMarks {
  readonly marks: Marks;
  private s: Fx;
  private gaps: Openings;
  private streaks = new WeakMap<Vehicle, Streak>();
  private paints = new WeakMap<Vehicle, RGB>();
  private from: V3 = { x: 0, y: 0, z: 0 };
  private dir: V3 = { x: 0, y: 0, z: 0 };
  private turn = 0;
  private recent = { x: 0, z: 0, t: -9 };

  constructor(s: Fx) {
    this.s = s;
    this.marks = new Marks(s.q.density < 0.5 ? 64 : 128);
    this.gaps = new Openings(s.ctx);
  }

  private paint(v: Vehicle): RGB {
    let p = this.paints.get(v);
    if (!p) {
      const c = v.object?.userData?.paint;
      p = typeof c === 'string' ? rgbOf(c) : TRIM;
      this.paints.set(v, p);
    }
    return p;
  }

  private cast(x: number, y: number, z: number, dx: number, dz: number, reach: number): RayHit | null {
    const o = this.from, d = this.dir;
    o.x = x; o.y = y; o.z = z; d.x = dx; d.z = dz;
    const h = this.s.ctx.physics.raycast(o, d, reach, GROUP.static);
    return h && Math.abs(h.normal.y) < 0.4 && holdsMarks(h.tag) ? h : null;
  }

  private sound(x: number, y: number, z: number, nx: number, nz: number, along: number) {
    const px = x + nz * along, pz = z - nx * along;
    const h = this.cast(px + nx * 0.5, y, pz + nz * 0.5, -nx, -nz, 0.8);
    return !!h && Math.abs(h.dist - 0.5) < 0.15 && h.normal.x * nx + h.normal.z * nz > 0.95 && !this.gaps.at(h.tag!, h.point.x, y, h.point.z, nx, nz);
  }

  private matter(tag: Tag, m: Matter): { bare: RGB; hard: number } {
    const facade = tag.kind === 'building' && tag.id ? this.s.ctx.geo.buildings?.get(tag.id)?.facade?.material ?? '' : '';
    if (/glass|curtain/.test(facade)) return { bare: m.chips, hard: -1 };
    const c = m.chips;
    return { bare: [Math.min(0.7, c[0] * 1.3 + 0.08), Math.min(0.7, c[1] * 1.3 + 0.07), Math.min(0.7, c[2] * 1.3 + 0.06)], hard: m === METAL ? 0 : m.dust >= 1 ? 1 : 0.3 };
  }

  scrape(v: Vehicle, t: Touch, m: Matter, x: number, y: number, z: number, k: number) {
    if (m.leafy || (t.tag && !holdsMarks(t.tag))) return;
    const now = this.s.fx.now;
    let st = this.streaks.get(v);
    if (!st) this.streaks.set(v, (st = { x: 0, y: 0, z: 0, nx: 0, nz: 0, run: 0, last: -1, born: 0, seen: -9, on: false }));
    const gone = Math.hypot(x - st.x, z - st.z);
    const fresh = !st.on || now - st.seen > 0.4 || gone > 6 || t.nx * st.nx + t.nz * st.nz < 0.95;
    st.seen = now;
    if (!fresh && gone < PIECE) return;
    const h = this.cast(x + t.nx * 0.4, y, z + t.nz * 0.4, -t.nx, -t.nz, 1.6);
    if (!h) { st.on = false; return; }
    const l = Math.hypot(h.normal.x, h.normal.z) || 1, nx = h.normal.x / l, nz = h.normal.z / l, px = h.point.x, pz = h.point.z;
    const tag = h.tag!;
    if (fresh) { Object.assign(st, { x: px, y, z: pz, nx, nz, run: Math.abs(px * 0.37 + pz * 0.61) % 50 + 500, last: -1, on: true }); return; }
    const len = (px - st.x) * nz - (pz - st.z) * nx, off = (px - st.x) * nx + (pz - st.z) * nz, half = Math.abs(len) / 2;
    if (half < 0.2) return;
    const cx = (px + st.x) / 2, cz = (pz + st.z) / 2, cy = (y + st.y) / 2;
    const { bare, hard } = this.matter(tag, m);
    if (Math.abs(off) > 0.15 || hard < 0 || !this.sound(cx, cy, cz, nx, nz, 0) || !this.sound(cx, cy, cz, nx, nz, -half) || !this.sound(cx, cy, cz, nx, nz, half)) st.last = -1;
    else {
      const back = st.last >= 0 ? 1 : 0, right = len > 0;
      this.marks.join(st.last, st.born, right);
      st.last = this.marks.add({
        x: cx, y: cy, z: cz, nx, nz, hl: half, hh: v.size.y > 2.4 ? 0.3 : 0.22, kind: 0, paint: this.paint(v), bare,
        alpha: 0.8 + 0.2 * k, from: right ? st.run : st.run + len, a0: right ? back : 0, a1: right ? 0 : back, harm: 0.6 * hard,
      }, now);
      st.born = now;
    }
    st.run += len;
    st.x = px; st.y = y; st.z = pz; st.nx = nx; st.nz = nz;
  }

  crash({ v, other, paint, at, sev, ox, oz, vx, vz, floor }: Crash, m: Matter) {
    if (other || sev < SCUFFS || m.leafy || v.kind === 'bike' || v.kind === 'scooter') return;
    const now = this.s.fx.now, r = this.recent;
    if (now - r.t < 1 && Math.hypot(at.x - r.x, at.z - r.z) < 1.5) return;
    const heavy = v.size.y > 2.4, y = floor + (heavy ? 0.8 : 0.55);
    const h = this.cast(at.x - ox * 0.8, y, at.z - oz * 0.8, ox, oz, 2) ?? this.cast(v.position.x, y, v.position.z, ox, oz, Math.hypot(at.x - v.position.x, at.z - v.position.z) + 1.5);
    if (!h) return;
    const l = Math.hypot(h.normal.x, h.normal.z) || 1, nx = h.normal.x / l, nz = h.normal.z / l, tag = h.tag!;
    let x = h.point.x, z = h.point.z;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), square = Math.abs(fx * nx + fz * nz);
    if (square > 0.8) {
      const shift = ((v.position.x - x) * nz - (v.position.z - z) * nx) * 0.7;
      x += nz * shift; z -= nx * shift;
    }
    const { bare, hard } = this.matter(tag, m);
    if (hard < 0) return;
    const slide = vx * nz - vz * nx, smear = Math.min(0.8, Math.abs(slide) * 0.05);
    let hl = (square > 0.6 ? v.size.x * 0.5 : 0.75) * (0.7 + 0.4 * sev) + smear;
    x += nz * Math.sign(slide) * smear * 0.5; z -= nx * Math.sign(slide) * smear * 0.5;
    const by = [0, 0.4, -0.4, 0.7, -0.7].find((o) => this.sound(x, y, z, nx, nz, o));
    if (by === undefined) return;
    x += nz * by; z -= nx * by;
    while (hl > 0.35 && !(this.sound(x, y, z, nx, nz, hl * 0.7) && this.sound(x, y, z, nx, nz, -hl * 0.7))) hl *= 0.7;
    let hh = Math.min(0.7, (0.4 + 0.3 * sev) * (heavy ? 1.3 : 1));
    if (this.gaps.at(tag, x, y + hh * 0.7, z, nx, nz)) hh *= 0.6;
    r.x = at.x; r.z = at.z; r.t = now;
    this.marks.add({
      x, y, z, nx, nz, hl, hh, kind: 1 + (this.turn++ & 1), paint: paint ?? this.paint(v), bare,
      alpha: 0.7 + 0.3 * ramp(SCUFFS, 0.6, sev), from: 0, a0: 1, a1: 1, harm: hard * ramp(CHIPS - 0.1, 0.6, sev),
    }, now);
  }
}

const all = new WeakMap<Fx, WallMarks>();
export function keepWallMarks(s: Fx) { const w = new WallMarks(s); all.set(s, w); return w.marks; }
export const scrapeWall = (s: Fx, v: Vehicle, t: Touch, m: Matter, x: number, y: number, z: number, k: number) => all.get(s)?.scrape(v, t, m, x, y, z, k);
export const crashWall = (s: Fx, c: Crash, m: Matter) => all.get(s)?.crash(c, m);
