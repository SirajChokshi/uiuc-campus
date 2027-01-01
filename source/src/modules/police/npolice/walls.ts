
import type { XZ } from '../../../core/data.ts';
import { inPolygon, wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { clamp, edgePoint, type Obstacles, type Path, type RoadGraph } from '../nav.ts';
import { quickenFootRoutes } from '../people-pcops/footroute.ts';

interface Wall { ax: number; az: number; bx: number; bz: number; owner: number }
interface Solid { id: number; poly: XZ[][]; b: { minX: number; minZ: number; maxX: number; maxZ: number }; water: boolean }
interface Car { x: number; z: number; yaw: number; speed: number; steer: number; hw: number; hl: number; path: Path | null; s: number; offroad: boolean }
interface Hit { t: number; nx: number; nz: number }

const passages = new WeakMap<Obstacles, { roads: RoadGraph; trail: () => XZ[] }>();

export function openPassages(obs: Obstacles, roads: RoadGraph, trail: () => XZ[]) { passages.set(obs, { roads, trail }); quickenFootRoutes(obs); }

function cross(ax: number, az: number, bx: number, bz: number, w: Wall) {
  const rx = bx - ax, rz = bz - az, sx = w.bx - w.ax, sz = w.bz - w.az, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((w.ax - ax) * sz - (w.az - az) * sx) / den, u = ((w.ax - ax) * rz - (w.az - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}

const holds = (s: Solid, x: number, z: number) => x >= s.b.minX && x <= s.b.maxX && z >= s.b.minZ && z <= s.b.maxZ && inPolygon(s.poly, x, z);

export class Hull {
  private obs: Obstacles;
  private near: readonly Wall[] = [];
  private open: number[] = [];
  private solids: Solid[] = [];
  private through = new Map<number, boolean>();
  private seen: Path | null = null;
  private seenAt = 0;
  private hit: Hit = { t: 0, nx: 0, nz: 0 };
  private side = 0;
  private hold = 0;

  constructor(obs: Obstacles) { this.obs = obs; }

  private gather(c: Car, r: number) {
    const { walls, solids } = this.obs.layout;
    this.near = walls.query(c.x, c.z, r);
    if (!this.near.length) return false;
    this.open.length = 0;
    this.solids = solids.query(c.x, c.z, r);
    for (const s of this.solids) if (holds(s, c.x, c.z)) this.open.push(s.id);
    return true;
  }

  private passes(c: Car, id: number, x: number, z: number) {
    const path = c.path;
    if (!path) return false;
    if (path !== this.seen || Math.abs(c.s - this.seenAt) > 8) { this.through.clear(); this.seen = path; this.seenAt = c.s; }
    let ok = this.through.get(id);
    if (ok === undefined) {
      ok = false;
      const s = this.solids.find((o) => o.id === id);
      if (s) {
        const P = passages.get(this.obs);
        for (let k = -6; k <= 40 && !ok; k += 3) {
          const q = path.at(c.s + k);
          if (!holds(s, q.x, q.z)) continue;
          if (!c.offroad) { ok = true; break; }
          if (!P) break;
          const r = P.roads.snap(q.x, q.z, 5);
          if (r) for (let j = -6; j <= 6 && !ok; j += 3) { const m = edgePoint(r.edge, r.s + j); ok = holds(s, m.x, m.z); }
          ok ||= P.trail().some((p) => Math.abs(p[0] - q.x) < 8 && Math.abs(p[1] - q.z) < 8 && holds(s, p[0], p[1]));
        }
      }
      this.through.set(id, ok);
    }
    if (!ok) return false;
    const q = path.at(path.project(x, z, c.s - 5, 50).s);
    return Math.hypot(q.x - x, q.z - z) < 9;
  }

  private ray(c: Car, ax: number, az: number, bx: number, bz: number): Hit | null {
    let best = 2, wall: Wall | null = null;
    for (const w of this.near) {
      if (w.owner < 0) continue;
      const t = cross(ax, az, bx, bz, w);
      if (t < 0 || t >= best || (this.open.length && this.open.includes(w.owner))) continue;
      if (this.passes(c, w.owner, ax + (bx - ax) * t, az + (bz - az) * t)) continue;
      best = t; wall = w;
    }
    if (!wall) return null;
    const l = Math.hypot(wall.bx - wall.ax, wall.bz - wall.az) || 1;
    let nx = -(wall.bz - wall.az) / l, nz = (wall.bx - wall.ax) / l;
    if ((bx - ax) * nx + (bz - az) * nz > 0) { nx = -nx; nz = -nz; }
    this.hit.t = best; this.hit.nx = nx; this.hit.nz = nz;
    return this.hit;
  }

  private touches(c: Car, x: number, z: number, yaw: number, dir: number, reach = 0): Hit | null {
    const [fx, fz] = yawForward(yaw), L = (c.hl + reach) * dir, W = c.hw * 0.8;
    const ex = x + fx * L, ez = z + fz * L;
    return this.ray(c, x, z, ex, ez) ?? this.ray(c, x, z, ex - fz * W, ez + fx * W) ?? this.ray(c, x, z, ex + fz * W, ez - fx * W);
  }

  settle(c: Car, px: number, pz: number, pyaw: number, dt: number) {
    if (!this.gather(c, c.hl + 2 + Math.abs(c.speed) * dt)) return;
    const dir = c.speed < 0 ? -1 : 1;
    const h = this.touches(c, c.x, c.z, c.yaw, dir);
    if (!h) return;
    const nx = h.nx, nz = h.nz;
    if (this.touches(c, px, pz, pyaw, dir)) {
      if (this.ray(c, px, pz, c.x, c.z)) { c.x = px; c.z = pz; c.speed = 0; }
      return;
    }
    const [fx, fz] = yawForward(c.yaw), mx = fx * dir, mz = fz * dir;
    let tx = -nz, tz = nx;
    if (tx * mx + tz * mz < 0) { tx = -tx; tz = -tz; }
    const along = tx * mx + tz * mz, step = Math.abs(c.speed) * dt;
    c.x = px; c.z = pz; c.yaw = pyaw;
    if (along > 0.45) {
      const turn = clamp(wrapAngle(yawFromDir(tx * dir, tz * dir) - pyaw), -2.5 * dt, 2.5 * dt);
      const sx = px + tx * step * along + nx * 0.02, sz = pz + tz * step * along + nz * 0.02;
      for (const yaw of [wrapAngle(pyaw + turn), pyaw]) {
        if (this.touches(c, sx, sz, yaw, dir)) continue;
        c.x = sx; c.z = sz; c.yaw = yaw;
        c.speed *= Math.exp(-dt * (1 + 4 * (1 - along)));
        return;
      }
    }
    c.speed = 0;
  }

  avoid(c: Car, err: number, dt: number, off: boolean): { err: number; cap: number } | null {
    this.hold -= dt;
    const v = Math.max(0, c.speed);
    if (!off && Math.abs(err) < 0.35 && this.hold <= 0) return null;
    const reach = 2.5 + (v * v) / 22 + v * 0.3;
    if (!this.gather(c, c.hl + reach + 1)) return null;
    const probe = (a: number, len: number) => {
      const yaw = c.yaw + a, [fx, fz] = yawForward(yaw), L = c.hl + len, W = c.hw * 0.8;
      let best = Infinity;
      for (const o of [0, W, -W]) {
        const h = this.ray(c, c.x - fz * o * 0.5, c.z + fx * o * 0.5, c.x + fx * L - fz * o, c.z + fz * L + fx * o);
        if (h) best = Math.min(best, h.t * L - c.hl);
      }
      return best;
    };
    const bend = clamp(c.steer * 0.2 * Math.min(reach, 8) * 0.5, -0.5, 0.5);
    const gap = probe(bend, reach);
    if (gap === Infinity) return null;
    if (!off && c.path && Math.abs(err) < 0.6) {
      const q = c.path.at(c.s + Math.max(4, gap));
      if (Math.hypot(q.x - c.x, q.z - c.z) > 3 && !this.ray(c, c.x, c.z, q.x, q.z) && gap > 4) return null;
    }
    const cap = gap < 0.8 ? 0 : Math.sqrt(2 * 9 * (gap - 0.8));
    const len = Math.min(reach, 9), pref = Math.abs(err) > 0.5 || this.hold <= 0 ? (err >= 0 ? 1 : -1) : this.side;
    const sides = Math.abs(err) > 0.5 ? [pref] : [pref, -pref];
    let pick = 0, most = probe(0, len);
    for (const a of [0.4, 0.8, 1.2]) {
      for (const k of sides) {
        const g = probe(a * k, len);
        if (g === Infinity) { this.side = k; this.hold = 0.8; return { err: a * k * 1.3, cap: Math.max(cap, 4) }; }
        if (g > most + 1) { most = g; pick = a * k; }
      }
    }
    return { err: pick ? pick * 1.3 : err, cap: sides.length === 1 && gap < 4 ? 0 : cap };
  }

  blocks(c: Car, x: number, z: number) {
    const l = Math.hypot(x - c.x, z - c.z);
    return this.gather(c, l + 1) && !!this.ray(c, c.x, c.z, x, z);
  }
}
