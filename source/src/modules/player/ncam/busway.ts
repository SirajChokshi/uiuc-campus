import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import { clamp } from '../camrig/math.ts';
import { lowWallAtDoor } from '../entry-awkward/lowwall.ts';

export interface P2 { x: number; z: number }
export type Ground = Pick<Body, 'floorAt' | 'free' | 'clearLine'>;

const SOLID = GROUP.static | GROUP.vehicle | GROUP.prop, STILL = GROUP.ground | GROUP.static;
const CELL = 0.4, MARGIN = 3, BUDGET = 900;
export const LONGEST = 36;
const KNEE = 0.55, CHEST = 1.2;

export const gap = (a: P2, b: P2) => Math.hypot(b.x - a.x, b.z - a.z);
export const lengthOf = (r: readonly P2[]) => r.reduce((s, q, i) => (i ? s + gap(r[i - 1], q) : 0), 0);

export class BusSide {
  readonly x: number; readonly y: number; readonly z: number; readonly yaw: number;
  readonly hw: number; readonly hl: number;
  readonly door: number; readonly floor: number;
  private c: number; private s: number;
  private g: Ground;

  constructor(g: Ground, v: Vehicle) {
    this.g = g;
    this.x = v.position.x; this.y = v.position.y; this.z = v.position.z; this.yaw = v.yaw;
    this.c = Math.cos(v.yaw); this.s = Math.sin(v.yaw);
    this.hw = v.size.x / 2; this.hl = v.size.z / 2;
    const d = v.doorFor?.('driver');
    this.door = (d?.id === 'bus' ? d.center.z : -this.hl + 1) + 0.05;
    const cushion = v.cabin?.seats[1]?.at.y;
    this.floor = cushion ? clamp(cushion - 0.45, 0.3, 0.8) : 0.4;
  }

  world(p: P2, y: number, out: V3 = { x: 0, y: 0, z: 0 }): V3 {
    const { x, z } = p;
    out.x = this.x + x * this.c + z * this.s; out.y = y; out.z = this.z - x * this.s + z * this.c;
    return out;
  }
  local(p: P2): P2 {
    const dx = p.x - this.x, dz = p.z - this.z;
    return { x: dx * this.c - dz * this.s, z: dx * this.s + dz * this.c };
  }
  off(p: P2) { return Math.hypot(Math.max(0, Math.abs(p.x) - this.hw), Math.max(0, Math.abs(p.z) - this.hl)); }

  ground(p: P2, y: number) {
    const w = this.world(p, y), f = this.g.floorAt(w.x, y + 0.6, w.z, 1.3, STILL);
    return f ? f.y : null;
  }

  room(p: P2, y: number) {
    const o = this.off(p);
    if (o < 0.3) return false;
    const f = this.ground(p, y);
    if (f === null || Math.abs(f - y) > 0.6) return false;
    const w = this.world(p, f);
    return this.g.free(w.x, f, w.z, o < 0.5 ? SOLID & ~GROUP.vehicle : SOLID);
  }

  clear(a: P2, b: P2, ya: number, yb = ya) {
    const n = Math.ceil(gap(a, b) / 0.25), least = Math.min(0.2, this.off(a), this.off(b)) - 0.01;
    for (let i = 1; i < n; i++) if (this.off({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }) < least) return false;
    return this.g.clearLine(this.world(a, ya + KNEE), this.world(b, yb + KNEE), SOLID) && this.g.clearLine(this.world(a, ya + CHEST), this.world(b, yb + CHEST), SOLID);
  }

  private fits(a: P2, b: P2, ya: number, yb: number) {
    if (!this.clear(a, b, ya, yb)) return false;
    const l = gap(a, b), n = Math.ceil(l / 0.4);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (l * t < 0.35 || l * (1 - t) < 0.35) continue;
      if (!this.room({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, ya + (yb - ya) * t)) return false;
    }
    return true;
  }

  step(): { at: P2; y: number } | null {
    for (const r of [0.75, 0.55, 1.05]) {
      const at = { x: this.hw + r, z: this.door }, y = this.ground(at, this.y);
      if (y === null || Math.abs(y - this.y) > 0.8 || !this.room(at, y)) continue;
      if (this.g.clearLine(this.world({ x: this.hw + 0.15, z: this.door }, y + CHEST), this.world(at, y + CHEST), GROUP.static | GROUP.prop) && !lowWallAtDoor(this.g, this.world({ x: this.hw - 0.2, z: this.door }, this.ground({ x: this.hw - 0.2, z: this.door }, y) ?? y), this.world(at, y))) return { at, y };
    }
    return null;
  }

  aisle(deep: number): P2[] {
    return [{ x: 0.5, z: this.door }, { x: 0.12, z: this.door + 0.4 }, { x: 0.08, z: this.door + deep }];
  }

  way(a: P2, ya: number, b: P2, yb: number): P2[] | null {
    if (gap(a, b) > LONGEST) return null;
    if (this.fits(a, b, ya, yb)) return [a, b];
    const lane = this.hw + 0.8, tries: P2[][] = [
      [a, { x: lane, z: a.z }, b],
      [a, { x: lane, z: -this.hl - 0.8 }, b],
      [a, { x: a.x, z: b.z }, b],
      [a, { x: Math.max(a.x, b.x) + 1, z: (a.z + b.z) / 2 }, b],
    ];
    for (const r of tries) {
      const m = r[1], ym = this.ground(m, (ya + yb) / 2);
      if (ym !== null && this.room(m, ym) && this.fits(a, m, ya, ym) && this.fits(m, b, ym, yb)) return r;
    }
    return this.search(a, ya, b, yb);
  }

  private search(a: P2, ya: number, b: P2, yb: number): P2[] | null {
    const x0 = Math.min(a.x, b.x) - MARGIN, z0 = Math.min(a.z, b.z) - MARGIN;
    const nx = Math.ceil((Math.abs(a.x - b.x) + 2 * MARGIN) / CELL) + 1, nz = Math.ceil((Math.abs(a.z - b.z) + 2 * MARGIN) / CELL) + 1, N = nx * nz;
    const at = (i: number): P2 => ({ x: x0 + (i % nx) * CELL, z: z0 + Math.floor(i / nx) * CELL });
    const cell = (p: P2) => Math.round((p.z - z0) / CELL) * nx + Math.round((p.x - x0) / CELL);
    const known = new Int8Array(N), cost = new Float32Array(N).fill(Infinity), high = new Float32Array(N), prev = new Int32Array(N).fill(-1), shut = new Uint8Array(N);
    const start = cell(a), goal = cell(b);
    if (start === goal) return null;
    known[start] = known[goal] = 1; cost[start] = 0; high[start] = ya; high[goal] = yb;
    const heap: [number, number][] = [[gap(a, b), start]];
    for (let seen = 0; heap.length; seen++) {
      if (seen > BUDGET) return null;
      let k = 0;
      for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[k][0]) k = i;
      const i = heap[k][1]; heap[k] = heap[heap.length - 1]; heap.pop();
      if (shut[i]) continue;
      shut[i] = 1;
      if (i === goal) break;
      if (cost[i] > LONGEST) return null;
      const cx = i % nx, cz = (i - cx) / nx, here = at(i);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, z = cz + dz, j = z * nx + x;
        if ((!dx && !dz) || x < 0 || z < 0 || x >= nx || z >= nz || shut[j]) continue;
        const c = cost[i] + CELL * (dx && dz ? Math.SQRT2 : 1);
        if (c >= cost[j]) continue;
        const q = at(j);
        if (!known[j]) {
          const y = this.off(q) < 0.3 ? null : this.ground(q, high[i]);
          known[j] = y !== null && this.room(q, y) ? 1 : -1; high[j] = y ?? 0;
        }
        if (known[j] < 0 || Math.abs(high[j] - high[i]) > 0.45) continue;
        if (!this.g.clearLine(this.world(here, high[i] + KNEE), this.world(q, high[j] + KNEE), SOLID)) continue;
        cost[j] = c; prev[j] = i; heap.push([c + gap(q, b), j]);
      }
    }
    if (prev[goal] < 0) return null;
    const raw: { p: P2; y: number }[] = [{ p: b, y: yb }];
    for (let i = prev[goal]; i !== start && i >= 0; i = prev[i]) raw.push({ p: at(i), y: high[i] });
    raw.push({ p: a, y: ya }); raw.reverse();
    const out = [a];
    for (let i = 0; i < raw.length - 1;) {
      let j = i + 1;
      while (j + 1 < raw.length && this.fits(raw[i].p, raw[j + 1].p, raw[i].y, raw[j + 1].y)) j++;
      out.push(raw[j].p); i = j;
    }
    return lengthOf(out) <= LONGEST ? out : null;
  }

  rounded(r: P2[], y: number): P2[] {
    if (r.length < 3) return r;
    const out = [r[0]];
    for (let i = 1; i < r.length - 1; i++) {
      const a = r[i - 1], m = r[i], b = r[i + 1], la = gap(a, m), lb = gap(m, b), k = Math.min(0.6, la / 2, lb / 2);
      if (k < 0.05) { out.push(m); continue; }
      const p = { x: m.x + ((a.x - m.x) / la) * k, z: m.z + ((a.z - m.z) / la) * k }, q = { x: m.x + ((b.x - m.x) / lb) * k, z: m.z + ((b.z - m.z) / lb) * k };
      if (this.clear(p, q, this.ground(m, y) ?? y)) out.push(p, q); else out.push(m);
    }
    out.push(r[r.length - 1]);
    return out;
  }
}
