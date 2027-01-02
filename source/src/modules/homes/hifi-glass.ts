import { inPolygon, yawForward } from '../../core/geo.ts';
import type { EstateSpec } from './estate.ts';
import { findPanes, type Pane, type Vec } from './hifi-panes.ts';
import type { HifiWindow } from './hifi-spec.ts';
import { obj } from './meta.ts';

type Plan = Pick<EstateSpec, 'floors' | 'rooms' | 'stairs' | 'doors'>;
export interface Mount { name: string; extras?: unknown; indoor: boolean; shell: boolean; door?: string; painted?: boolean }
export type Facing = boolean | Uint8Array;

const FITTING = /shower|bathtub|cabinet|cupboard|table|shelf|picture|fixture|interior|indoor|partition/i;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function askedFacing(name: string, extras: unknown): boolean | undefined {
  const v = obj(extras).exterior;
  return typeof v === 'boolean' ? v : /^glass_exterior/i.test(name) ? true : undefined;
}

export class OuterGlass {
  private es: Plan; private windows: HifiWindow[];
  private marked: Set<string> | null;

  constructor(es: Plan, windows: HifiWindow[], extra: unknown) {
    this.es = es; this.windows = windows;
    const d = obj(extra).doors, list = (Array.isArray(d) ? d : []).map(obj);
    this.marked = list.some((q) => typeof q.exterior === 'boolean') ? new Set(list.filter((q) => q.exterior === true).map((q) => String(q.node))) : null;
  }

  private floor(y: number) { let i = 0; this.es.floors.forEach((f, k) => { if (y > f.y - 0.15) i = k; }); return this.es.floors[i]; }
  private inside(level: number, x: number, z: number) {
    return this.es.rooms.some((r) => r.level === level && inPolygon(r.poly, x, z)) ||
      this.es.stairs.some(({ from, to, rect: [a, b, c, d] }) => (from === level || to === level) && x > a && z > b && x < c && z < d);
  }

  inWall(q: Pane) {
    if (q.n[1]) return false;
    const f = this.floor(q.c[1]), [x, y, z] = q.c;
    if (y > f.y + f.h + 0.3) return false;
    for (const w of this.windows) {
      if (w.level !== f.level) continue;
      const [nx, nz] = yawForward(w.yaw), dx = x - w.p[0], dz = z - w.p[2];
      if (Math.abs(nx * q.n[0] + nz * q.n[2]) > 0.9 && Math.abs(dx * nx + dz * nz) < 0.6 && Math.abs(dz * nx - dx * nz) < w.w / 2 + 0.2 && Math.abs(y - w.p[1]) < w.h / 2 + 0.2) return true;
    }
    let votes = 0;
    for (const s of q.w > 3 ? [-0.35, 0, 0.35] : [0]) {
      const cx = x + q.u[0] * q.w * s, cz = z + q.u[2] * q.w * s;
      const side = (k: number) => [0.4, 0.8, 1.3].some((t) => this.inside(f.level, cx + q.n[0] * t * k, cz + q.n[2] * t * k));
      if (side(1) !== side(-1)) votes++;
    }
    return votes > (q.w > 3 ? 1 : 0);
  }

  private outerDoor(node: string) {
    if (this.marked) return this.marked.has(node);
    const d = this.es.doors.find((q) => q.node === node);
    if (!d) return false;
    const ux = Math.cos(d.closed), uz = -Math.sin(d.closed), f = this.floor(d.at[1]);
    const side = (k: number) => [0.5, 1].some((t) => this.inside(f.level, d.at[0] + ux * 0.45 - uz * t * k, d.at[2] + uz * 0.45 + ux * t * k));
    return side(1) !== side(-1);
  }

  facing(m: Mount, shape: () => { pos: ArrayLike<number>; idx: ArrayLike<number> | null } | null): Facing {
    const asked = askedFacing(m.name, m.extras);
    if (asked !== undefined) return asked;
    if (m.painted) return false;
    if (m.door !== undefined) return this.outerDoor(m.door);
    if (!m.indoor) return true;
    if (!m.shell || FITTING.test(m.name)) return false;
    const s = shape();
    if (!s) return false;
    const panes = findPanes(s.pos, s.idx, { min: 0.05, gap: 0.1, both: true }), outer = panes.filter((q) => this.inWall(q));
    if (!outer.length) return false;
    if (outer.length === panes.length) return true;
    const n = (s.idx ? s.idx.length : s.pos.length / 3) / 3, flags = new Uint8Array(n);
    for (let t = 0; t < n; t++) {
      const c: Vec = [0, 0, 0];
      for (let k = 0; k < 3; k++) { const i = (s.idx ? s.idx[t * 3 + k] : t * 3 + k) * 3; for (let j = 0; j < 3; j++) c[j] += s.pos[i + j] / 3; }
      flags[t] = +outer.some((q) => { const r: Vec = [c[0] - q.c[0], c[1] - q.c[1], c[2] - q.c[2]]; return Math.abs(dot(r, q.n)) < 0.1 && Math.abs(dot(r, q.u)) < q.w / 2 + 0.05 && Math.abs(dot(r, q.v)) < q.h / 2 + 0.05; });
    }
    return flags.includes(0) ? (flags.includes(1) ? flags : false) : true;
  }
}

export function fixedGlazing(name: string, extras: unknown): boolean {
  const v = obj(extras).glazing;
  return v === undefined ? /^window_reflect/i.test(name) : v === 'reflect';
}

export const matteGlazing = (extras: unknown) => obj(extras).glazing === 'none';

export function covers(panes: Pane[], behind: Vec[]) {
  let all = 0, over = 0;
  for (const q of panes) {
    all += q.area;
    if (behind.some((p) => { const r: Vec = [p[0] - q.c[0], p[1] - q.c[1], p[2] - q.c[2]]; return Math.abs(dot(r, q.n)) < 0.4 && Math.abs(dot(r, q.u)) < q.w / 2 && Math.abs(dot(r, q.v)) < q.h / 2; })) over += q.area;
  }
  return all > 0 && over > all / 2;
}
