import type { Road, XZ } from '../../../core/data.ts';
import { inPolygon, isDrivable, yawForward } from '../../../core/geo.ts';
import { at, edgeAB, pt2, type MeshBuf, type P3 } from '../mesh.ts';
import type { City, Door, Model } from '../model.ts';
import { distToRing, segDist, type Edge } from '../poly.ts';

const cities = new WeakMap<Model, City>();
export const around = (city: City, m: Model) => { cities.set(m, city); };

export const drawn = { ramps: true };

const HIGH = 0.9;
const HALF = 0.35;

interface Ramp { o: Door; e: Edge; s0: number; s1: number; top: number; g: number; w: number }
interface Flight { o: Door; e: Edge; a: number; b: number; g: number; rise: number; land: number }

const local = (e: Edge, x: number, z: number): XZ => { const dx = x - e.a[0], dz = z - e.a[1]; return [dx * e.tx + dz * e.tz, dx * e.nx + dz * e.nz]; };
const faceOf = (o: Door): Edge => (o.seat ? edgeAB(pt2(o.wall.e, 0, o.seat), pt2(o.wall.e, o.wall.e.len, o.seat)) : o.wall.e);
const atGrade = (r: Road) => !r.bridge && !r.tunnel && r.kind !== 'rail' && r.tags?.indoor !== 'yes' && !(Number(r.layer ?? 0) > 0) && r.points?.length > 1;

class Solids {
  private t: number[] = [];
  constructor(b: MeshBuf, cx: number, cz: number, R: number) {
    const f = b.f, I = b.idx;
    for (let i = 0; i < b.ni; i += 3) {
      const p = I[i] * 10, q = I[i + 1] * 10, r = I[i + 2] * 10;
      if (Math.max(f[p], f[q], f[r]) < cx - R || Math.min(f[p], f[q], f[r]) > cx + R || Math.max(f[p + 2], f[q + 2], f[r + 2]) < cz - R || Math.min(f[p + 2], f[q + 2], f[r + 2]) > cz + R) continue;
      const ux = f[q] - f[p], uy = f[q + 1] - f[p + 1], uz = f[q + 2] - f[p + 2], vx = f[r] - f[p], vy = f[r + 1] - f[p + 1], vz = f[r + 2] - f[p + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (Math.abs(ny) > 0.6 * Math.hypot(nx, ny, nz)) continue;
      this.t.push(f[p], f[p + 1], f[p + 2], ux, uy, uz, vx, vy, vz);
    }
  }
  hits(a: P3, b: P3) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], T = this.t;
    for (let i = 0; i < T.length; i += 9) {
      const ux = T[i + 3], uy = T[i + 4], uz = T[i + 5], vx = T[i + 6], vy = T[i + 7], vz = T[i + 8];
      const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
      if (Math.abs(det) < 1e-9) continue;
      const k = 1 / det, sx = a[0] - T[i], sy = a[1] - T[i + 1], sz = a[2] - T[i + 2];
      const u = (sx * px + sy * py + sz * pz) * k; if (u < 0 || u > 1) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
      const v = (dx * qx + dy * qy + dz * qz) * k; if (v < 0 || u + v > 1) continue;
      const t = (vx * qx + vy * qy + vz * qz) * k;
      if (t >= 0 && t <= 1) return true;
    }
    return false;
  }
  open(a: P3, b: P3, half = HALF) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = (-(b[2] - a[2]) / l) * half, sz = ((b[0] - a[0]) / l) * half;
    for (const k of [-1, 0, 1]) for (const h of [0.6, 1.4]) if (this.hits([a[0] + sx * k, a[1] + h, a[2] + sz * k], [b[0] + sx * k, b[1] + h, b[2] + sz * k])) return false;
    return true;
  }
}

const pending = new WeakMap<MeshBuf, Handrails>();
export const railsOf = (col: MeshBuf | null) => (col ? pending.get(col) : undefined);

export class Handrails {
  static begin(col: MeshBuf, m: Model) { pending.set(col, new Handrails(m)); }
  static end(col: MeshBuf) { pending.get(col)?.lay(col); pending.delete(col); }
  private ramps: Ramp[] = []; private flights: Flight[] = [];
  private m: Model; private city?: City;
  private door?: Door;
  constructor(m: Model) { this.m = m; this.city = cities.get(m); }

  at(o: Door) { this.door = o; }
  ramp(o: Door, e: Edge, s0: number, s1: number, top: number, g: number, w: number) { this.ramps.push({ o, e, s0, s1, top, g, w }); }
  flight(e: Edge, a: number, b: number, g: number, rise: number, land: number) { if (this.door) this.flights.push({ o: this.door, e, a, b, g, rise, land }); }

  lay(col: MeshBuf) {
    for (const r of this.ramps) if (drawn.ramps) this.layRamp(col, r);
    for (const f of this.flights) this.layFlight(col, f);
  }

  private layRamp(col: MeshBuf, { o, e, s0, s1, top, g, w }: Ramp) {
    const dir = Math.sign(s1 - s0), mid = w / 2 + 0.03, len = Math.abs(s1 - s0);
    const p = pt2(e, s0, w), q = pt2(e, s1, w);
    if (!this.free(o, p, q)) return;
    const S = this.solids(col, e, (s0 + s1) / 2, len / 2 + 4);
    const head = at(e, s0 + dir * 0.2, top, mid), foot = at(e, s1, g, mid), past = at(e, s1 + dir * 1.2, g, mid);
    if (!S.open(head, foot, 0.25) || !S.open(foot, past, 0.25) || !this.roomy(o, [past[0], past[2]], g)) return;
    if (!S.open(at(e, o.s, top, mid), at(e, s0 + dir * 0.3, top, mid), 0.25)) return;
    col.faceTo([at(e, s0, top - 0.1, w), at(e, s1, g - 0.1, w), at(e, s1, g + HIGH, w), at(e, s0, top + HIGH, w)], e.nx, 0, e.nz);
  }

  private layFlight(col: MeshBuf, { o, e, a, b, g, rise, land }: Flight) {
    const n = Math.ceil(rise / 0.17), r = rise / n, t = 0.32, top = g + rise, out = land + (n - 1.5) * t, end = land + n * t;
    const l = a + 0.1, h = b - 0.1, c = (a + b) / 2;
    if (h - l < 1.3) return;
    const ramp = this.ramps.find((k) => k.o === o);
    const S = this.solids(col, e, c, end + 4);
    const from = at(e, c, top, 0.5), turn = at(e, c, top, land), foot = at(e, c, g, end), past = at(e, c, g, end + 1.2);
    if (!S.open(from, turn) || !S.open(turn, foot) || !S.open(foot, past) || !this.roomy(o, [past[0], past[2]], g)) return;
    for (const s of [l, h]) {
      const joins = ramp && Math.sign(ramp.s0 - o.s) === Math.sign(s - c);
      const d0 = joins ? Math.max(land, 1.6) : 0.1;
      if (out - d0 < 0.6 || !this.free(o, pt2(e, s, d0), pt2(e, s, out))) continue;
      const Y = (d: number) => (d <= land ? top : top - ((rise - r) * (d - land)) / (out - land));
      const k = s < c ? -1 : 1;
      const span = (u: number, v: number) => col.faceTo([at(e, s, Y(u) - 0.2, u), at(e, s, Y(v) - 0.2, v), at(e, s, Y(v) + HIGH, v), at(e, s, Y(u) + HIGH, u)], e.tx * k, 0, e.tz * k);
      if (d0 < land) { span(d0, land); span(land, out); } else span(d0, out);
    }
  }

  private solids(col: MeshBuf, e: Edge, s: number, R: number) { const [x, z] = pt2(e, s, 2); return new Solids(col, x, z, R); }

  private roomy(o: Door, [x, z]: XZ, y: number) {
    const near = this.city ? this.city.near(x, z, 1) : [this.m];
    if (!near.includes(this.m)) near.push(this.m);
    return !near.some((m) => m.arch !== 'canopy' && m.masses.some((q, i) => {
      if (q.kind === 'porch' || q.y0 > y + 1.8 || q.y1 < y + 0.5) return false;
      if (m === this.m && i === o.mass && o.seat) return false;
      const B = q.box;
      return x > B.minX - 0.4 && x < B.maxX + 0.4 && z > B.minZ - 0.4 && z < B.maxZ + 0.4 && (inPolygon(q.poly, x, z) || q.poly.some((r) => distToRing(r, x, z) < 0.4));
    }));
  }

  private free(o: Door, p: XZ, q: XZ) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(len / 0.4));
    const pts: XZ[] = Array.from({ length: n + 1 }, (_, i) => [p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]);
    for (const d of this.m.doors ?? []) {
      if (d === o) continue;
      const f = faceOf(d), reach = 3.5 + (d.kind === 'porch' || d.kind === 'portico' ? d.depth : 0) + d.rise * 2, half = Math.max(0.6, Math.min(d.w, 3) / 2 + 0.4);
      if (pts.some(([x, z]) => { const [s, k] = local(f, x, z); return k > -0.5 && k < reach && Math.abs(s - d.s) < half; })) return false;
    }
    for (const r of this.ramps) if (r.o !== o && pts.some(([x, z]) => { const [s, k] = local(r.e, x, z); return k > -0.2 && k < r.w + 0.4 && s > Math.min(r.s0, r.s1) - 1 && s < Math.max(r.s0, r.s1) + 1; })) return false;
    const city = this.city;
    if (!city) return true;
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    for (const d of city.entrances(this.m.b)) {
      if (Math.hypot(d.at[0] - mx, d.at[1] - mz) > len / 2 + 5) continue;
      const [fx, fz] = yawForward(d.yaw), to: XZ = [d.at[0] + fx * 2.5, d.at[1] + fz * 2.5];
      if (pts.some(([x, z]) => segDist(x, z, d.at, to).d < 0.55)) return false;
    }
    for (const m of city.near(mx, mz, len / 2 + 5)) if (m !== this.m) for (const d of city.entrances(m.b)) {
      const [fx, fz] = yawForward(d.yaw), to: XZ = [d.at[0] + fx * 3, d.at[1] + fz * 3];
      if (pts.some(([x, z]) => segDist(x, z, d.at, to).d < 1)) return false;
    }
    for (const { road } of city.geo.roadsNear(mx, mz, len / 2 + 12, atGrade)) {
      const P = road.points, drive = isDrivable(road), half = (road.width > 0 ? road.width : drive ? 4 : 1.5) / 2;
      const keep = drive ? half + 0.1 : Math.min(0.3, half);
      for (let i = 0; i + 1 < P.length; i++) {
        const A = P[i], B = P[i + 1];
        if (segDist(mx, mz, A, B).d > len / 2 + keep) continue;
        if (pts.some(([x, z]) => segDist(x, z, A, B).d < keep)) return false;
      }
    }
    return true;
  }
}
