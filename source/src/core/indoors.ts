import type { Bounds, XZ, Polygon } from './data.ts';
import { boundsOf, inPolygon } from './geo.ts';

interface Gap { at: XZ; yaw: number; width: number; kind: string; to: string | null }
interface RoomView { room: { id: string; polygon: Polygon }; kind: string; doors: Gap[]; windows: Gap[];}
export interface FloorView { floorY: number; sunk?: number; height: number; rooms: RoomView[] }

const BINS = 128, TAU = Math.PI * 2, BIN = TAU / BINS;
const REACH = 90;
type Arc = [number, number];

export class IndoorView {
  private floor: FloorView | null = null;
  private rooms = new Map<string, RoomView>();
  private boxes = new Map<RoomView, Bounds>();
  private sum = new Int32Array(BINS * 2 + 1);
  private cover = new Uint8Array(BINS);
  private view0 = -1; private viewN = -1;
  revision = 0;
  box: Bounds = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
  x = NaN; z = NaN;
  active = false;
  sealed = false;
  open = false;
  range = 0;

  update(floor: FloorView | null | undefined, x: number, y: number, z: number, lift: number, here?: string) {
    if (!floor?.rooms?.length || y < floor.floorY - (floor.sunk ?? 0) - 0.5 || y > floor.floorY + floor.height + 0.5) {
      if (this.floor) { this.rooms.clear(); this.boxes.clear(); }
      this.active = false; this.floor = null; return;
    }
    this.range = 500 + Math.max(0, lift) * 30;
    if (floor === this.floor && Math.abs(x - this.x) < 0.15 && Math.abs(z - this.z) < 0.15) return;
    if (floor !== this.floor) {
      this.floor = floor; this.rooms.clear(); this.boxes.clear();
      this.box = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
      for (const r of floor.rooms) {
        if (!r.room?.polygon?.[0]) continue;
        const b = boundsOf(r.room.polygon[0]);
        this.rooms.set(r.room.id, r); this.boxes.set(r, b);
        this.box = { minX: Math.min(this.box.minX, b.minX), minZ: Math.min(this.box.minZ, b.minZ), maxX: Math.max(this.box.maxX, b.maxX), maxZ: Math.max(this.box.maxZ, b.maxZ) };
      }
    }
    this.x = x; this.z = z;
    this.view0 = this.viewN = -1;
    this.cover.fill(0);
    this.open = false;
    const start: RoomView[] = [];
    for (const [r, b] of this.boxes) {
      if (x < b.minX - 0.6 || x > b.maxX + 0.6 || z < b.minZ - 0.6 || z > b.maxZ + 0.6) continue;
      const p = r.room.polygon;
      if (inPolygon(p, x, z) || inPolygon(p, x + 0.6, z) || inPolygon(p, x - 0.6, z) || inPolygon(p, x, z + 0.6) || inPolygon(p, x, z - 0.6)) start.push(r);
    }
    const own = here !== undefined ? this.rooms.get(here) : undefined, ob = own && this.boxes.get(own);
    if (!start.length && own && ob && x > ob.minX - 4 && x < ob.maxX + 4 && z > ob.minZ - 4 && z < ob.maxZ + 4) start.push(own);
    this.active = start.length > 0;
    let budget = 600;
    const walk = (r: RoomView, clip: Arc | null, depth: number) => {
      if (this.open) return;
      if (r.kind === 'reserved' || --budget < 0) { if (clip) this.mark(clip); else this.open = true; return; }
      for (const g of r.windows ?? []) this.look(g, clip);
      for (const g of r.doors ?? []) {
        if (g.kind === 'exit' || g.to == null) { this.look(g, clip); continue; }
        const n = this.rooms.get(g.to);
        if (!n || (!clip && start.includes(n)) || Math.hypot(g.at[0] - x, g.at[1] - z) > REACH) continue;
        const a = this.arc(g, clip);
        if (!a) continue;
        if (depth > 10) this.mark(a); else walk(n, a, depth + 1);
      }
    };
    for (const r of start) walk(r, null, 0);
    if (this.open) this.cover.fill(1);
    this.seal(0, BINS);
  }

  face(bearing: number, half: number) {
    if (!this.active) return;
    if (half >= Math.PI - BIN) { this.seal(0, BINS); return; }
    const i0 = Math.floor((bearing - half) / BIN) - 1, n = Math.min(BINS, Math.floor((bearing + half) / BIN) - i0 + 2);
    this.seal(((i0 % BINS) + BINS) % BINS, n);
  }

  private seal(i0: number, n: number) {
    if (i0 === this.view0 && n === this.viewN) return;
    this.view0 = i0; this.viewN = n; this.revision++;
    const on = (i: number) => (this.cover[i] && (i - i0 + BINS) % BINS < n ? 1 : 0);
    for (let i = 0; i < BINS * 2; i++) this.sum[i + 1] = this.sum[i] + on(i % BINS);
    this.sealed = this.sum[BINS] === 0;
    this.open = !this.cover.includes(0);
  }


  private look(g: Gap, clip: Arc | null) {
    if (Math.hypot(g.at[0] - this.x, g.at[1] - this.z) > REACH) return;
    const a = this.arc(g, clip);
    if (a) this.mark(a);
  }

  private arc(g: Gap, clip: Arc | null): Arc | null {
    const ix = -Math.sin(g.yaw), iz = -Math.cos(g.yaw), dx = this.x - g.at[0], dz = this.z - g.at[1];
    const back = dx * ix + dz * iz, half = g.width / 2 + 0.35, side = Math.abs(dx * iz - dz * ix);
    if (back < 0.4 && side < half + 0.4 && (back > -0.8 || (!clip && back > -4))) return clip ?? [-Math.PI, Math.PI];
    if (back < 0) return !clip && back > -1.5 && side < half + 1.5 ? [-Math.PI, Math.PI] : null;
    const c = Math.atan2(-dz, -dx);
    const rel = (s: number) => { let a = Math.atan2(-dz + s * ix, -dx - s * iz) - c; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; };
    const p = rel(half), q = rel(-half);
    let lo = c + Math.min(p, q) - 0.01, hi = c + Math.max(p, q) + 0.01;
    if (clip) {
      const shift = Math.round(((clip[0] + clip[1]) / 2 - c) / TAU) * TAU;
      lo = Math.max(lo + shift, clip[0]); hi = Math.min(hi + shift, clip[1]);
      if (lo > hi) return null;
    }
    return [lo, hi];
  }

  private mark([lo, hi]: Arc) {
    const i0 = Math.floor(lo / BIN), n = Math.min(BINS, Math.floor(hi / BIN) - i0 + 1);
    for (let i = 0; i < n; i++) this.cover[(((i0 + i) % BINS) + BINS) % BINS] = 1;
  }

  seesRect(x0: number, z0: number, x1: number, z1: number) {
    if (this.sealed) return false;
    if (this.sum[BINS] === BINS) return true;
    const x = this.x, z = this.z;
    if (x > x0 - 1 && x < x1 + 1 && z > z0 - 1 && z < z1 + 1) return true;
    const c = Math.atan2((z0 + z1) / 2 - z, (x0 + x1) / 2 - x);
    let lo = 0, hi = 0;
    for (let i = 0; i < 4; i++) {
      let a = Math.atan2((i & 2 ? z1 : z0) - z, (i & 1 ? x1 : x0) - x) - c;
      if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU;
      if (a < lo) lo = a; if (a > hi) hi = a;
    }
    return this.covered(c + lo, c + hi);
  }

  private covered(lo: number, hi: number) {
    const i0 = Math.floor(lo / BIN), n = Math.min(BINS, Math.floor(hi / BIN) - i0 + 1), s = ((i0 % BINS) + BINS) % BINS;
    return this.sum[s + n] > this.sum[s];
  }

  outside(x: number, z: number) {
    const b = this.box;
    return Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
  }

  sees(x: number, z: number, r: number) {
    if (this.sealed) return false;
    if (this.sum[BINS] === BINS) return true;
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d <= r + 1) return true;
    const c = Math.atan2(dz, dx), h = Math.asin(r / d);
    return this.covered(c - h, c + h);
  }
}
