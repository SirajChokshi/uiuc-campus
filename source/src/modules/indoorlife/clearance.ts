import type { XZ } from '../../core/data.ts';
import type { FloorSurvey, SurveyItem } from '../interiors/api.ts';
import { beside, dist, type Walks } from './grid.ts';

const BODY = 0.2, WALL = 0.25;
const KNEES = 0.55;
const CELL = 3, REACH = 0.6;

const OPEN = new Set(['cage_tunnel', 'range_bay', 'deck_parasol', 'deck_pergola', 'bay', 'projector', 'chandelier']);
const TUCK = /table|desk|counter|reception|instructor|workbench|bench|booth|seat|pew|workstation|chair|sofa|piano|tablet|cubicle|bleachers|stage/;

interface Box { it: SurveyItem; x: number; z: number; c: number; s: number; hw: number; hd: number }
interface Edge { x: number; z: number; dx: number; dz: number; len: number }
interface Bucket { boxes: Box[]; edges: Edge[] }

function gap(b: Box, x: number, z: number) {
  const dx = x - b.x, dz = z - b.z, u = Math.abs(dx * b.c - dz * b.s) - b.hw, v = Math.abs(dx * b.s + dz * b.c) - b.hd;
  return u > 0 || v > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : Math.max(u, v);
}

function crowds(b: Box, x: number, z: number, room: number) {
  const dx = x - b.x, dz = z - b.z, u = Math.abs(dx * b.c - dz * b.s) - b.hw, v = Math.abs(dx * b.s + dz * b.c) - b.hd;
  if (u > 0 || v > 0) return !(u > room + 1e-9 || v > room + 1e-9) && Math.hypot(Math.max(u, 0), Math.max(v, 0)) < room;
  return Math.max(u, v) < room;
}

export class Clearance {
  private cells = new Map<number, Bucket>();
  private W: Walks;
  private walled: boolean;

  constructor(W: Walks, survey: FloorSurvey) {
    this.W = W;
    const walls = survey.walls?.();
    this.walled = !!walls;
    for (const [a, b] of walls ?? []) {
      const len = dist(a, b);
      if (len < 1e-3) continue;
      const e = { x: a[0], z: a[1], dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len };
      for (let t = 0; t < len; t += CELL) {
        const u = Math.min(len, t + CELL), x0 = e.x + e.dx * t, z0 = e.z + e.dz * t, x1 = e.x + e.dx * u, z1 = e.z + e.dz * u;
        this.cover(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), 'edges', e);
      }
    }
  }

  private cover(x0: number, z0: number, x1: number, z1: number, what: keyof Bucket, o: Box | Edge) {
    for (let i = Math.floor((x0 - REACH) / CELL); i <= Math.floor((x1 + REACH) / CELL); i++) for (let j = Math.floor((z0 - REACH) / CELL); j <= Math.floor((z1 + REACH) / CELL); j++) {
      const key = (i + 5000) * 10000 + j + 5000;
      let k = this.cells.get(key);
      if (!k) this.cells.set(key, (k = { boxes: [], edges: [] }));
      const l = k[what] as (Box | Edge)[];
      if (l[l.length - 1] !== o) l.push(o);
    }
  }
  private cell(p: XZ) { return this.cells.get((Math.floor(p[0] / CELL) + 5000) * 10000 + Math.floor(p[1] / CELL) + 5000); }

  private box(it: SurveyItem, at: XZ, w: number, d: number) {
    const c = Math.cos(it.yaw), s = Math.sin(it.yaw), b = { it, x: at[0], z: at[1], c, s, hw: w / 2, hd: d / 2 };
    const ex = (Math.abs(c) * w + Math.abs(s) * d) / 2, ez = (Math.abs(s) * w + Math.abs(c) * d) / 2;
    this.cover(at[0] - ex, at[1] - ez, at[0] + ex, at[1] + ez, 'boxes', b);
  }

  add(it: SurveyItem) {
    const [w, h, d] = it.size;
    if (it.y > 1.4 || OPEN.has(it.kind)) return;
    if (it.parts) { for (const [x, z, pw, ph, pd] of it.parts) if (ph > 0.3) this.box(it, beside(it.at, it.yaw, -z, x), pw, pd); return; }
    if (it.kind === 'hoop') { this.box(it, beside(it.at, it.yaw, 0.5 - d / 2), 1, 1); return; }
    if (h > 0.3) this.box(it, it.at, w, d);
  }

  private toWall(k: Bucket, p: XZ) {
    let best = Infinity;
    for (let i = 0; i < k.edges.length; i++) {
      const e = k.edges[i], px = p[0] - e.x, pz = p[1] - e.z, t = Math.max(0, Math.min(e.len, px * e.dx + pz * e.dz));
      best = Math.min(best, (px - e.dx * t) ** 2 + (pz - e.dz * t) ** 2);
    }
    return Math.sqrt(best);
  }

  stand(p: XZ, room = BODY) {
    const c = this.W.idx(p[0], p[1]);
    if (c < 0 || this.W.g.room[c] < 0) return false;
    if (!this.walled && this.W.g.block[c] === 1) return false;
    const k = this.cell(p);
    if (!k) return true;
    for (let i = 0; i < k.boxes.length; i++) if (crowds(k.boxes[i], p[0], p[1], room)) return false;
    return this.toWall(k, p) >= WALL;
  }

  near(p: XZ, r: number, max = 1.2, ok: (q: XZ) => boolean = () => true): XZ | null {
    if (this.stand(p) && ok(p)) return p;
    for (let d = 0.2; d <= max + 1e-6; d += 0.2) {
      const n = Math.ceil(d * 16);
      for (let i = 0; i < n; i++) {
        const q = beside(p, (i / n) * Math.PI * 2, d);
        if (this.W.roomAt(q) === r && this.stand(q) && ok(q) && this.W.sight(p, q)) return q;
      }
    }
    return null;
  }

  sit(it: SurveyItem, at: XZ, yaw: number) {
    if (it.kind === 'crates' || it.kind === 'hay_stack' || it.src === 'child_chair') return false;
    const k = this.cell(at);
    if (k) for (const b of k.boxes) if (b.it !== it && b.it.solid && !b.it.seat && !b.it.parts && !b.it.seats?.length && gap(b, at[0], at[1]) <= 0.02 && !TUCK.test(`${b.it.kind} ${b.it.src ?? ''}`)) return false;
    const knee = beside(at, yaw, KNEES);
    if (!this.walled) return this.W.sight(at, knee);
    if (!k) return true;
    const [fx, fz] = beside([0, 0], yaw, 1);
    for (const e of k.edges) {
      const den = fx * e.dz - fz * e.dx;
      if (Math.abs(den) < 1e-6) continue;
      const qx = e.x - at[0], qz = e.z - at[1], t = (qx * e.dz - qz * e.dx) / den, u = (qx * fz - qz * fx) / den;
      if (t > -0.02 && t < KNEES && u >= 0 && u <= e.len) return false;
    }
    return true;
  }
}
