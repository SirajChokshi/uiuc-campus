import type { V3 } from '../../../core/physics.ts';
import { Detour } from '../nhome/detour.ts';
import type { MeleeBody } from './api.ts';

const WALLS = 2 | 8 | 32, FLOORS = 1 | 2;

export interface Ground {
  clearLine(a: V3, b: V3, mask?: number): boolean;
  floorAt?(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null;
}

const UP = 0.5, DOWN = 0.75;

export const floorUnder = (G: Ground, x: number, y: number, z: number) => G.floorAt?.(x, y + UP, z, UP + 3)?.y;

export function room(G: Ground, p: V3, dx: number, dz: number, len: number, low = 0.75, who?: MeleeBody) {
  const n = Math.max(1, Math.ceil(len / 0.4)), a = { x: p.x, y: p.y + low, z: p.z };
  let y = p.y, gone = 0;
  for (let i = 1; i <= n; i++) {
    const s = (len * i) / n, x = p.x + dx * s, z = p.z + dz * s;
    const f = G.floorAt ? floorUnder(G, x, y, z) : y;
    if (f === undefined || f < y - DOWN) break;
    const b = { x, y: f + low, z };
    if (!G.clearLine(a, b, WALLS) || who?.shuns?.(x, z)) break;
    a.x = x; a.y = b.y; a.z = z; y = f; gone = s;
  }
  return gone;
}

export class Footing {
  private G: Ground;
  private b: MeleeBody;
  private inside: boolean;
  private sure: boolean;
  private y: number;
  private floor: number;
  private fx: number; private fz: number;
  private route: number[] = [];
  private replan = 0;
  private wait = 0;
  private direct = true;
  stopped = false;

  constructor(G: Ground, b: MeleeBody, inside: boolean) {
    this.G = G; this.b = b; this.inside = inside;
    const p = b.position;
    this.y = this.floor = p.y; this.fx = p.x; this.fz = p.z;
    const f = floorUnder(G, p.x, p.y, p.z);
    this.sure = f !== undefined && Math.abs(f - p.y) < 0.45;
    if (this.sure) this.floor = f!;
  }

  private a = { x: 0, y: 0, z: 0 }; private c = { x: 0, y: 0, z: 0 };
  private way = { x: 0, z: 0, dx: 0, dz: 0, left: 0 };
  private open(dx: number, dz: number, len: number) {
    const p = this.b.position, w = this.way;
    if (w.left > 0 && dx * w.dx + dz * w.dz > 0.97 && Math.hypot(p.x - w.x, p.z - w.z) + len < w.left) return true;
    const ahead = len + 0.25, a = this.a, c = this.c;
    a.x = p.x; a.z = p.z; c.x = p.x + dx * ahead; c.z = p.z + dz * ahead; a.y = c.y = this.floor + 0.95;
    w.left = 0;
    if (!this.G.clearLine(a, c, WALLS) || this.b.shuns?.(c.x, c.z)) return false;
    const f = floorUnder(this.G, c.x, this.floor, c.z);
    if (f === undefined || f <= this.floor - DOWN) return false;
    w.x = p.x; w.z = p.z; w.dx = dx; w.dz = dz; w.left = 0.12;
    return true;
  }

  move(vx: number, vz: number, dt: number) {
    const b = this.b, p = b.position;
    this.stopped = false;
    if (!this.sure) { b.move(vx, vz, dt); return; }
    const sp = Math.hypot(vx, vz);
    if (sp > 1e-3) {
      const dx = vx / sp, dz = vz / sp, len = sp * dt;
      if (!this.open(dx, dz, len)) {
        this.stopped = true;
        const all = sp;
        vx = vz = 0;
        for (const t of [0.7, -0.7, 1.25, -1.25]) {
          const c = Math.cos(t), s = Math.sin(t), ox = dx * c - dz * s, oz = dx * s + dz * c;
          if (this.open(ox, oz, len * c)) { vx = ox * all * c; vz = oz * all * c; break; }
        }
      }
    }
    const ox = p.x, oz = p.z;
    b.move(vx, vz, dt);
    if (Math.hypot(p.x - this.fx, p.z - this.fz) > 0.02) {
      const f = floorUnder(this.G, p.x, this.floor, p.z);
      if (f !== undefined && f > this.floor - DOWN) { this.floor = f; this.fx = p.x; this.fz = p.z; }
      else { p.x = ox; p.z = oz; this.stopped = true; }
    }
    this.y += (this.floor - this.y) * Math.min(1, dt * 16);
    p.y = this.y;
  }

  get keeps() { return this.sure; }
  settle(dt: number) {
    const p = this.b.position;
    if (!this.sure) return;
    const f = floorUnder(this.G, p.x, p.y, p.z);
    if (f === undefined || Math.abs(f - p.y) > 0.6) { this.y = this.floor = p.y; this.fx = p.x; this.fz = p.z; return; }
    this.floor = f; this.fx = p.x; this.fz = p.z;
    this.y += (f - this.y) * Math.min(1, dt * 16); p.y = this.y;
  }

  guide(to: V3, speed: number, dt: number, face: (dx: number, dz: number) => void) {
    const p = this.b.position, d = Math.hypot(to.x - p.x, to.z - p.z);
    if (this.sure && !this.inside) return this.round.guide(to, this.floor, speed, dt, face);
    if (!this.sure || !this.inside || d < 0.3) return false;
    this.replan -= dt;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.25;
      this.direct = this.line(p.x, p.z, to.x, to.z) && room(this.G, p, (to.x - p.x) / d, (to.z - p.z) / d, d) >= d - 0.01;
      if (this.direct) this.route = [];
      else if (this.replan <= 0 || !this.route.length && this.replan < 0.6) { this.replan = 1.2; this.route = seek(p.x, p.z, to.x, to.z, (ax, az, bx, bz) => this.line(ax, az, bx, bz)); }
    }
    if (this.direct || this.route.length < 2) return false;
    let tx = this.route[0], tz = this.route[1];
    while (Math.hypot(tx - p.x, tz - p.z) < 0.35 && this.route.length > 2) { this.route.splice(0, 2); tx = this.route[0]; tz = this.route[1]; }
    const l = Math.hypot(tx - p.x, tz - p.z);
    if (l < 0.2) { this.route = []; return false; }
    face((tx - p.x) / l, (tz - p.z) / l);
    this.move(((tx - p.x) / l) * speed, ((tz - p.z) / l) * speed, dt);
    return true;
  }
  private detour: Detour | null = null;
  private get round() { return (this.detour ??= new Detour(this.G, this.b, (vx, vz, dt) => this.move(vx, vz, dt))); }
  parted(to: V3, dt: number) {
    if (this.sure && this.inside) {
      if ((this.peek -= dt) > 0) return false;
      this.peek = 0.5;
      const p = this.b.position;
      if (Math.hypot(to.x - p.x, to.z - p.z) < 1.1 || this.G.clearLine({ x: p.x, y: this.floor + 1.25, z: p.z }, { x: to.x, y: to.y + 1.25, z: to.z }, 2)) return false;
      this.wait = this.replan = 0; this.peek = 4;
      return true;
    }
    return this.sure && !this.inside && this.round.parted(to, this.floor, dt);
  }
  seeks() { return this.sure && !this.inside && this.round.seek(); }
  get leading() { return !!this.detour?.leading; }
  private peek = 0;
  private line(ax: number, az: number, bx: number, bz: number) {
    return this.G.clearLine({ x: ax, y: this.floor + 0.6, z: az }, { x: bx, y: this.floor + 0.6, z: bz }, WALLS) && this.G.clearLine({ x: ax, y: this.floor + 1.25, z: az }, { x: bx, y: this.floor + 1.25, z: bz }, WALLS);
  }
}

export function seek(ax: number, az: number, bx: number, bz: number, clear: (ax: number, az: number, bx: number, bz: number) => boolean, limit = 500): number[] {
  const cell = 0.6, D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  type N = { i: number; j: number; g: number; f: number; from: N | null };
  const X = (n: N) => ax + n.i * cell, Z = (n: N) => az + n.j * cell, far = (x: number, z: number) => Math.hypot(bx - x, bz - z);
  const open: N[] = [{ i: 0, j: 0, g: 0, f: far(ax, az), from: null }], seen = new Set([0]);
  let end: N | null = null;
  for (let k = 0; k < limit && open.length; k++) {
    let m = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[m].f) m = i;
    const n = open[m]; open[m] = open[open.length - 1]; open.pop();
    if (far(X(n), Z(n)) < 1.3 && clear(X(n), Z(n), bx, bz)) { end = n; break; }
    for (const [di, dj] of D) {
      const i = n.i + di, j = n.j + dj, key = i * 4096 + j;
      if (seen.has(key)) continue;
      const x = ax + i * cell, z = az + j * cell;
      if (!clear(X(n), Z(n), x, z)) continue;
      seen.add(key);
      const g = n.g + cell * Math.hypot(di, dj);
      open.push({ i, j, g, f: g + 1.5 * far(x, z), from: n });
    }
  }
  if (!end) return [];
  const pts: [number, number][] = [[bx, bz]];
  for (let n = end; n.from; n = n.from) pts.unshift([X(n), Z(n)]);
  const out: number[] = [];
  let x = ax, z = az;
  const wide = (px: number, pz: number, qx: number, qz: number) => {
    const l = Math.hypot(qx - px, qz - pz) || 1, ox = (-(qz - pz) / l) * 0.25, oz = ((qx - px) / l) * 0.25;
    return clear(px, pz, qx, qz) && clear(px + ox, pz + oz, qx + ox, qz + oz) && clear(px - ox, pz - oz, qx - ox, qz - oz);
  };
  for (let i = 0; i < pts.length;) {
    let j = i;
    while (j + 1 < pts.length && wide(x, z, pts[j + 1][0], pts[j + 1][1])) j++;
    [x, z] = pts[j]; out.push(x, z); i = j + 1;
  }
  return out;
}
