import { yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';

interface P2 { x: number; z: number }
const SOLID = GROUP.static | GROUP.vehicle | GROUP.prop, STILL = GROUP.ground | GROUP.static;
const CELL = 0.35, MARGIN = 2, LONGEST = 12, BUDGET = 500;
const KNEE = 0.6, CHEST = 1.1;
const len = (a: P2, b: P2) => Math.hypot(b.x - a.x, b.z - a.z);
const length = (p: readonly P2[]) => p.reduce((s, q, i) => (i ? s + len(p[i - 1], q) : 0), 0);

class Around {
  private body: Body; private v: Vehicle; private y: number; private fx: number; private fz: number;
  readonly hw: number; readonly hl: number;
  constructor(body: Body, v: Vehicle, y: number) {
    this.body = body; this.v = v; this.y = y; [this.fx, this.fz] = yawForward(v.yaw);
    this.hw = v.size.x / 2; this.hl = v.size.z / 2;
  }
  world(p: P2, h: number): V3 { const o = this.v.position; return { x: o.x - this.fz * p.x - this.fx * p.z, y: this.y + h, z: o.z + this.fx * p.x - this.fz * p.z }; }
  off(p: P2) { return Math.hypot(Math.max(0, Math.abs(p.x) - this.hw), Math.max(0, Math.abs(p.z) - this.hl)); }
  line(a: P2, b: P2) {
    const n = Math.ceil(len(a, b) / 0.2), least = Math.min(0.1, this.off(a), this.off(b));
    for (let i = 1; i < n; i++) if (this.off({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }) < least) return false;
    return this.body.clearLine(this.world(a, KNEE), this.world(b, KNEE), SOLID) && this.body.clearLine(this.world(a, CHEST), this.world(b, CHEST), SOLID);
  }
  room(p: P2) {
    const gap = this.off(p);
    if (gap < 0.2) return false;
    const w = this.world(p, 0), f = this.body.floorAt(w.x, this.y + 0.7, w.z, 1.4, STILL);
    if (!f || Math.abs(f.y - this.y) > 0.6) return false;
    return this.body.free(w.x, f.y, w.z, gap < 0.45 ? SOLID & ~GROUP.vehicle : SOLID);
  }
  fits(r: readonly P2[]) {
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i], l = len(a, b), n = Math.ceil(l / 0.4);
      if (!this.line(a, b)) return false;
      for (let k = 1; k <= n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
        if (len(p, r[0]) > 0.3 && len(p, r[r.length - 1]) > 0.3 && !this.room(p)) return false;
      }
    }
    return true;
  }

  search(from: P2, to: P2): P2[] | null {
    const ex = Math.max(this.hw + MARGIN, Math.abs(from.x) + 0.6), ez = Math.max(this.hl + MARGIN, Math.abs(from.z) + 0.6);
    const nx = Math.ceil((2 * ex) / CELL) + 1, nz = Math.ceil((2 * ez) / CELL) + 1, N = nx * nz;
    const at = (i: number): P2 => ({ x: (i % nx) * CELL - ex, z: Math.floor(i / nx) * CELL - ez });
    const cell = (p: P2) => Math.round((p.z + ez) / CELL) * nx + Math.round((p.x + ex) / CELL);
    const known = new Int8Array(N), cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), shut = new Uint8Array(N);
    const open = (i: number) => (known[i] ||= this.room(at(i)) ? 1 : -1) > 0;
    const start = cell(from), goal = cell(to);
    known[start] = known[goal] = 1; cost[start] = 0;
    const heap: [number, number][] = [[len(from, to), start]];
    for (let seen = 0; heap.length; seen++) {
      if (seen > BUDGET) return null;
      let b = 0;
      for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[b][0]) b = i;
      const i = heap[b][1]; heap[b] = heap[heap.length - 1]; heap.pop();
      if (shut[i]) continue;
      shut[i] = 1;
      if (i === goal) break;
      if (cost[i] > LONGEST) return null;
      const cx = i % nx, cz = (i - cx) / nx, here = at(i);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, z = cz + dz, j = z * nx + x;
        if ((!dx && !dz) || x < 0 || z < 0 || x >= nx || z >= nz || shut[j]) continue;
        const c = cost[i] + CELL * (dx && dz ? Math.SQRT2 : 1);
        if (c >= cost[j] || !open(j)) continue;
        const q = at(j);
        if (!this.body.clearLine(this.world(here, KNEE), this.world(q, KNEE), SOLID)) continue;
        cost[j] = c; prev[j] = i; heap.push([c + len(q, to), j]);
      }
    }
    if (prev[goal] < 0) return null;
    const raw: P2[] = [to];
    for (let i = prev[goal]; i !== start && i >= 0; i = prev[i]) raw.push(at(i));
    raw.push(from); raw.reverse();
    const out = [from];
    for (let i = 0; i < raw.length - 1;) {
      let j = i + 1;
      while (j + 1 < raw.length && this.fits([raw[i], raw[j + 1]])) j++;
      out.push(raw[j]); i = j;
    }
    return length(out) <= LONGEST ? out : null;
  }
}

export function wayToDoor(body: Body, v: Vehicle, y: number, usual: P2[][], plain: (r: P2[]) => boolean): P2[] | undefined {
  const A = new Around(body, v, y), first = usual.find(plain);
  if (first && A.fits(first)) return first;
  const r = usual[0];
  return usual.find((q) => q !== first && A.fits(q)) ?? A.search(r[0], r[r.length - 1]) ?? first;
}
