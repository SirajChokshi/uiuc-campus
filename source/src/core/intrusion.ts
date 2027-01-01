
import type { Polygon } from './data.ts';
import { inPolygon } from './geo.ts';
import { Free, vacancyOf, type Cutter, type Vacancy } from './vacancy.ts';

export const VEHICLES = 1, PEOPLE = 2, PROPS = 4, EVERYTHING = 7;

export const EVERY = 0.25;
const CELL = 8;
const BITE = 0.3;
const EDGE = 0.2;

export interface Cell {
  polygon: Polygon; bottom: number; top: number;
  keeps?: number;
}
type Region = Free['volumes'][number];
interface Room extends Region { shape: Polygon; keeps: number }

const NONE: Room[] = [];
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

function edge(p: Polygon, x: number, z: number) {
  let best = Infinity;
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = r[j][0], az = r[j][1], ex = r[i][0] - ax, ez = r[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const dx = x - ax - ex * t, dz = z - az - ez * t;
    best = Math.min(best, dx * dx + dz * dz);
  }
  return Math.sqrt(best);
}

export class Rooms extends Free {
  readonly held: Free | null;
  private grid = new Map<number, Room[]>();

  constructor(cells: readonly Cell[], held: Free | null = null) {
    const cut: Cutter = held ? held.cut : () => null;
    super(cells.map((c) => ({ polygon: c.polygon[0], bottom: c.bottom, top: c.top })), cut);
    this.held = this.core = held;
    this.volumes.forEach((q, n) => {
      const r = Object.assign(q, { shape: cells[n].polygon, keeps: cells[n].keeps ?? 0 }), b = r.box;
      for (let i = Math.floor(b[0] / CELL); i <= Math.floor(b[3] / CELL); i++) for (let j = Math.floor(b[2] / CELL); j <= Math.floor(b[5] / CELL); j++) {
        const k = key(i, j), l = this.grid.get(k);
        if (l) l.push(r); else this.grid.set(k, [r]);
      }
    });
    if (held) {
      this.volumes.unshift(...held.volumes);
      held.box.forEach((n, i) => { this.box[i] = i < 3 ? Math.min(n, this.box[i]) : Math.max(n, this.box[i]); });
      Object.assign(this.bounds, { minX: this.box[0], minZ: this.box[2], maxX: this.box[3], maxZ: this.box[5] });
    }
  }

  near(x: number, y: number, z: number, h: number, r = 0) {
    const b = this.box;
    return x + r >= b[0] && x - r <= b[3] && z + r >= b[2] && z - r <= b[5] && y <= b[4] && y + h >= b[1];
  }

  room(x: number, y: number, z: number, h: number, kind: number): Room | undefined {
    const r = this.find(x, y, z, h);
    return r && (r.keeps & kind) !== kind ? r : undefined;
  }

  private find(x: number, y: number, z: number, h: number): Room | undefined {
    const b = this.box;
    if (x < b[0] || x > b[3] || z < b[2] || z > b[5]) return undefined;
    const l = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE, lo = y + Math.min(BITE, h / 2), hi = y + h - Math.min(BITE, h / 2);
    for (let i = 0; i < l.length; i++) {
      const r = l[i], q = r.box;
      if (x < q[0] || x > q[3] || z < q[2] || z > q[5] || lo > q[4] || hi < q[1] || !inPolygon(r.shape, x, z)) continue;
      return r;
    }
    return undefined;
  }

  deep(x: number, y: number, z: number, h: number, deep: number, kind = PROPS) {
    const r = this.room(x, y, z, h, kind);
    return !!r && edge(r.shape, x, z) >= deep;
  }

  override at(x: number, y: number, z: number, h = 0, pad = 0): Region | undefined {
    return (this.held ? this.held.at(x, y, z, h, pad) : undefined) ?? this.room(x, y, z, h, PROPS);
  }

  override has(x: number, y: number, z: number) { return !!this.held?.has(x, y, z); }

  intrudes(kind: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    const r = (w + d) / 2;
    if (!this.near(x, y, z, h, r)) return false;
    const mid = this.find(x, y, z, h);
    if (mid) return (mid.keeps & kind) !== kind;
    const hw = Math.max(0, w / 2 - EDGE), hd = Math.max(0, d / 2 - EDGE);
    if (!hw && !hd) return false;
    const c = Math.cos(yaw), s = Math.sin(yaw), n = Math.min(4, Math.ceil(hw / 0.6)), m = Math.min(12, Math.ceil(hd / 0.6));
    for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) {
      if (!i && !j) continue;
      const u = n ? (hw * i) / n : 0, t = m ? (hd * j) / m : 0;
      if (this.room(x + u * c + t * s, y, z - u * s + t * c, h, kind)) return true;
    }
    return false;
  }
}

export const roomsIn = (v: Free | null | undefined): Rooms | null => (v instanceof Rooms ? v : null);
export const heldIn = (v: Free | null): Free | null => (v instanceof Rooms ? v.held : v);

export type Sweep = (rooms: Rooms | null) => number;

export class Intrusion {
  now: Rooms | null = null;
  readonly stats = { changes: 0, sweeps: 0,   changeMs: 0, sweepMs: 0, worstMs: 0, hidden: {} as Record<string, number> };
  private cells: readonly Cell[] = [];
  private sweeps = new Map<string, Sweep>();
  private vacancy: Vacancy;
  private wait = 0;

  constructor(vacancy: Vacancy) { this.vacancy = vacancy; }

  join(name: string, s: Sweep) {
    this.sweeps.set(name, s);
    return () => { if (this.sweeps.get(name) === s) this.sweeps.delete(name); };
  }

  set(cells: readonly Cell[] | null) {
    const list = cells ?? [];
    if (!list.length && !this.now) return;
    const t = performance.now(), V = this.vacancy;
    this.cells = list;
    V.join = list.length ? (held) => (this.now = new Rooms(this.cells, held)) : null;
    if (!list.length) this.now = null;
    V.tell();
    this.wait = EVERY;
    this.run();
    this.stats.changes++; this.stats.changeMs = performance.now() - t;
  }

  sweep() { if (this.now) { this.wait = EVERY; this.run(); } }

  tick(dt: number) {
    if (!this.now || (this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const t = performance.now();
    this.run();
    const ms = performance.now() - t, s = this.stats;
    s.sweeps++; s.sweepMs += ms; if (ms > s.worstMs) s.worstMs = ms;
  }

  private run() {
    for (const [name, s] of this.sweeps) {
      try { this.stats.hidden[name] = s(this.now); } catch (e) { console.warn(`[intrusion] ${name}`, e); }
    }
  }
}

const known = new WeakMap<object, Intrusion>();
export function intrusionOf(ctx: object): Intrusion {
  let v = known.get(ctx);
  if (!v) known.set(ctx, (v = new Intrusion(vacancyOf(ctx))));
  return v;
}

export function shelterFigures<T extends { position: { x: number; y: number; z: number } }>(ctx: object, name: string, all: () => readonly T[], drawn: (t: T) => { visible: boolean }) {
  const hidden = new Set<{ visible: boolean }>();
  return intrusionOf(ctx).join(name, (R) => {
    const now = new Set<{ visible: boolean }>();
    if (R) for (const t of all()) {
      const p = t.position;
      if (!R.near(p.x, p.y, p.z, 1.7) || !R.room(p.x, p.y, p.z, 1.7, PEOPLE)) continue;
      const o = drawn(t);
      if (o.visible || hidden.has(o)) { now.add(o); hidden.add(o); o.visible = false; }
    }
    for (const o of hidden) if (!now.has(o)) { o.visible = true; hidden.delete(o); }
    return hidden.size;
  });
}
