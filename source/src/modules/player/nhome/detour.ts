import type { V3 } from '../../../core/physics.ts';
import type { MeleeBody } from '../melee/api.ts';
import type { Ground } from '../melee/footing.ts';

const WALLS = 2 | 8 | 32;
const UP = 0.45, DOWN = 0.7, CELL = 0.5, NEAR = 1.25;
const LIMIT = 900, SLICE = 40;
const RANGE = 16;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

interface Blocks { free(x: number, z: number, r?: number): boolean; crossesWall(ax: number, az: number, bx: number, bz: number): boolean; busy?(x: number, z: number): boolean }
interface Car { x: number; y: number; z: number; fx: number; fz: number; hl: number; hw: number }
interface Crowd { obs?: Blocks; parkedNear?(x: number, z: number): Iterable<Car> }
type Lent = MeleeBody & { sim?: Crowd; way?: unknown };

export class Walks {
  private G: Ground;
  private crowd: Crowd | null;
  private a = { x: 0, y: 0, z: 0 }; private b = { x: 0, y: 0, z: 0 };
  constructor(G: Ground, body?: MeleeBody) { this.G = G; this.crowd = (body as Lent | undefined)?.sim ?? null; }

  floor(x: number, y: number, z: number) {
    const f = this.G.floorAt?.(x, y + UP, z, UP + DOWN + 0.05);
    return f && f.y > y - DOWN ? f.y : undefined;
  }
  ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const a = this.a, b = this.b;
    a.x = ax; a.y = ay; a.z = az; b.x = bx; b.y = by; b.z = bz;
    return this.G.clearLine(a, b, WALLS);
  }
  open(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    return this.ray(ax, ay + 0.6, az, bx, by + 0.6, bz) && this.ray(ax, ay + 1.1, az, bx, by + 1.1, bz);
  }
  allowed(x: number, y: number, z: number, r = 0.26) {
    const C = this.crowd;
    if (!C?.obs) return true;
    if ((!C.obs.busy || C.obs.busy(x, z)) && !C.obs.free(x, z, r)) return false;
    if (C.parkedNear) for (const c of C.parkedNear(x, z)) {
      const ox = x - c.x, oz = z - c.z;
      if (Math.abs(y - c.y) < 2.5 && Math.abs(ox * c.fx + oz * c.fz) < c.hl + r && Math.abs(oz * c.fx - ox * c.fz) < c.hw + r) return false;
    }
    return true;
  }
  stride(ax: number, ay: number, az: number, bx: number, bz: number, strict = true) {
    const y = this.floor(bx, ay, bz);
    if (y === undefined || !this.open(ax, ay, az, bx, y, bz)) return undefined;
    if (strict && this.crowd?.obs && (!this.allowed(bx, y, bz) || this.crowd.obs.crossesWall(ax, az, bx, bz))) return undefined;
    return y;
  }
  path(ax: number, ay: number, az: number, bx: number, bz: number, strict = true, slack = 0, pace = 0.45) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / pace));
    let x = ax, y = ay, z = az;
    for (let i = 1; i <= n; i++) {
      const nx = ax + ((bx - ax) * i) / n, nz = az + ((bz - az) * i) / n;
      const ny = this.stride(x, y, z, nx, nz, strict && d * (1 - i / n) >= slack);
      if (ny === undefined) return false;
      x = nx; y = ny; z = nz;
    }
    return true;
  }
}

interface Node { i: number; j: number; y: number; g: number; f: number; from: Node | null }

export class Search {
  private W: Walks;
  private ox: number; private oz: number;
  readonly tx: number; readonly ty: number; readonly tz: number;
  private heap: Node[] = [];
  private seen = new Set<number>([0]);
  private shut = new Set<number>();
  private n = 0;
  private free: boolean;
  done = false;
  route: number[] = [];

  constructor(W: Walks, x: number, y: number, z: number, to: V3) {
    this.W = W; this.ox = x; this.oz = z; this.tx = to.x; this.ty = to.y; this.tz = to.z;
    this.free = W.allowed(x, y, z);
    this.push({ i: 0, j: 0, y, g: 0, f: 0, from: null });
  }
  private push(n: Node) {
    const h = this.heap; let i = h.length; h.push(n);
    while (i > 0) { const p = (i - 1) >> 1; if (h[p].f <= n.f) break; h[i] = h[p]; i = p; }
    h[i] = n;
  }
  private pop() {
    const h = this.heap, top = h[0], last = h.pop()!;
    if (h.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1; if (c >= h.length) break;
        if (c + 1 < h.length && h[c + 1].f < h[c].f) c++;
        if (h[c].f >= last.f) break;
        h[i] = h[c]; i = c;
      }
      h[i] = last;
    }
    return top;
  }

  step(budget = SLICE) {
    const W = this.W;
    while (!this.done && budget-- > 0) {
      if (!this.heap.length || this.n++ > LIMIT) { this.done = true; break; }
      const n = this.pop(), x = this.ox + n.i * CELL, z = this.oz + n.j * CELL;
      if (Math.hypot(this.tx - x, this.tz - z) < NEAR && Math.abs(n.y - this.ty) < 1 && W.open(x, n.y, z, this.tx, this.ty, this.tz)) { this.finish(n); break; }
      for (const [di, dj] of DIRS) {
        const i = n.i + di, j = n.j + dj, key = i * 4096 + j;
        if (this.seen.has(key) || this.shut.has(key)) continue;
        const nx = this.ox + i * CELL, nz = this.oz + j * CELL;
        const strict = n.g > 0.6 || this.free;
        const y = W.stride(x, n.y, z, nx, nz, strict);
        if (y === undefined) continue;
        if (W.floor(nx + 0.3, y, nz) === undefined || W.floor(nx - 0.3, y, nz) === undefined || W.floor(nx, y, nz + 0.3) === undefined || W.floor(nx, y, nz - 0.3) === undefined) { this.shut.add(key); continue; }
        this.seen.add(key);
        const g = n.g + CELL * Math.hypot(di, dj);
        this.push({ i, j, y, g, f: g + 1.6 * Math.hypot(this.tx - nx, this.tz - nz), from: n });
      }
    }
    return this.done;
  }

  private finish(end: Node) {
    this.done = true;
    const pts: [number, number, number][] = [];
    for (let n: Node | null = end; n; n = n.from) pts.unshift([this.ox + n.i * CELL, n.y, this.oz + n.j * CELL]);
    pts.push([this.tx, this.ty, this.tz]);
    const W = this.W;
    const wide = (p: number[], q: number[], last: boolean) => {
      const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, ox = (-(q[2] - p[2]) / l) * 0.28, oz = ((q[0] - p[0]) / l) * 0.28;
      return W.path(p[0], p[1], p[2], q[0], q[2], true, last ? 1 : 0) && W.path(p[0] + ox, p[1], p[2] + oz, q[0] + ox, q[2] + oz, false, 0, 0.8) && W.path(p[0] - ox, p[1], p[2] - oz, q[0] - ox, q[2] - oz, false, 0, 0.8);
    };
    for (let i = 0; i < pts.length - 1;) {
      let j = i + 1;
      for (let s = 2; j < pts.length - 1; s = Math.min(s * 2, 8)) {
        const k = Math.min(pts.length - 1, j + s);
        if (!wide(pts[i], pts[k], k === pts.length - 1)) { if (s > 1 && k - j > 1 && wide(pts[i], pts[j + 1], j + 1 === pts.length - 1)) j++; break; }
        j = k;
      }
      this.route.push(pts[j][0], pts[j][2]);
      i = j;
    }
  }
}

export class Detour {
  private W: Walks;
  private b: MeleeBody;
  private move: (vx: number, vz: number, dt: number) => void;
  private route: number[] = [];
  private search: Search | null = null;
  private look = 0; private again = 0; private peek = 0; private rest = 0;
  private blocked = false;
  private gx = 0; private gz = 0;
  private lx = 0; private lz = 0; private stall = 0; private stalls = 0;
  private v = 0;
  private watch = 0; private made = 0; private push = 0; private sx = 0; private sz = 0;

  constructor(G: Ground, b: MeleeBody, move: (vx: number, vz: number, dt: number) => void) {
    this.W = new Walks(G, b); this.b = b; this.move = move;
  }
  private get off() { return !!(this.b as Lent).way; }

  parted(to: V3, y: number, dt: number) {
    this.rest -= dt;
    if (this.off || this.rest > 0 || (this.peek -= dt) > 0) return false;
    this.peek = 0.4; this.watch = this.made = 0;
    const p = this.b.position, d = Math.hypot(to.x - p.x, to.z - p.z);
    if (d < 1.1 || this.W.open(p.x, y, p.z, to.x, to.y, to.z)) return false;
    this.drop(); this.look = this.again = 0; this.stalls = 0;
    return true;
  }

  seek() { if (this.off) return false; this.drop(); this.look = this.again = this.rest = this.stalls = 0; return true; }
  get leading() { return !!this.search || this.route.length > 0; }

  guide(to: V3, y: number, speed: number, dt: number, face: (dx: number, dz: number) => void) {
    const p = this.b.position, d = Math.hypot(to.x - p.x, to.z - p.z);
    this.rest -= dt;
    if (this.off || d > RANGE || d < 0.3) { this.drop(); return false; }
    this.again -= dt;
    if ((this.look -= dt) <= 0) {
      this.look = 0.3;
      const p0 = this.blocked;
      this.blocked = !this.W.path(p.x, y, p.z, to.x, to.z, false);
      if (!this.blocked) { if (p0) { this.drop(); this.push = 1.5; this.stalls = 0; } }
      else if (!this.search && this.again <= 0 && (!this.route.length || Math.hypot(to.x - this.gx, to.z - this.gz) > 1.5)) {
        this.search = new Search(this.W, p.x, y, p.z, to);
        this.gx = to.x; this.gz = to.z;
      }
    }
    if (!this.blocked) return this.straight(to, d, speed, dt, face);
    if (this.search?.step()) {
      const r = this.search.route; this.search = null;
      if (r.length) { this.route = r; this.again = 0.8; this.stall = 0; this.lx = p.x; this.lz = p.z; }
      else { this.route = []; this.again = this.rest = 3; }
    }
    const R = this.route;
    if (!R.length) {
      if (this.search && d < 6) { this.move(0, 0, dt); face((to.x - p.x) / d, (to.z - p.z) / d); return true; }
      return false;
    }
    let l = Math.hypot(R[0] - p.x, R[1] - p.z);
    while (l < 0.3 && R.length > 2) { R.splice(0, 2); l = Math.hypot(R[0] - p.x, R[1] - p.z); }
    if (l < 0.2) { this.drop(); this.look = 0; return false; }
    if (Math.hypot(p.x - this.lx, p.z - this.lz) > 0.25) { this.lx = p.x; this.lz = p.z; this.stall = 0; }
    else if ((this.stall += dt) > 0.5) {
      this.route = []; this.stall = 0; this.look = 0; this.v = 0;
      this.again = ++this.stalls > 2 ? (this.rest = 4) : 0;
      if (this.stalls > 2) this.stalls = 0;
      return false;
    }
    this.go((R[0] - p.x) / l, (R[1] - p.z) / l, l, speed, dt, face);
    return true;
  }

  private straight(to: V3, d: number, speed: number, dt: number, face: (dx: number, dz: number) => void) {
    if (!this.b.approach) return false;
    const p = this.b.position, ux = (to.x - p.x) / d, uz = (to.z - p.z) / d;
    if (this.watch > 0) this.made += (p.x - this.sx) * ux + (p.z - this.sz) * uz;
    this.sx = p.x; this.sz = p.z;
    if ((this.watch += dt) > 0.8) {
      if (this.made < speed * 0.4 && d > 2.6) this.push = 1.5;
      this.watch = this.made = 0;
    }
    if ((this.push -= dt) <= 0) return false;
    this.go(ux, uz, d, speed, dt, face);
    return true;
  }
  private go(ux: number, uz: number, l: number, speed: number, dt: number, face: (dx: number, dz: number) => void) {
    this.v = Math.min(speed, Math.max(this.v, 1.2) + 14 * dt);
    const v = Math.min(this.v, l / dt);
    face(ux, uz);
    this.move(ux * v, uz * v, dt);
  }
  private drop() { this.route = []; this.search = null; this.blocked = false; this.watch = this.made = 0; }
}
