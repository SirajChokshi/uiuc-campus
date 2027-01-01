import { isBridge, type WalkNet } from '../network.ts';
import { cellKey, segT } from '../util.ts';

export interface Curb { gap: number; nx: number; nz: number; minor: boolean }
export type CurbSource = (x: number, z: number, max: number) => Curb | null;

const CELL = 0.5, N = 32, TILE = CELL * N, FAR = 12;
const OFF = 1, BY = 2, ON = 3;
export const BESIDE = 0.5;
const EMPTY = new Uint8Array(0);

export class Lanes {
  private tiles = new Map<number, Uint8Array>();
  private net: WalkNet;
  private source: CurbSource | undefined;
  private lastK = -1;
  private lastT: Uint8Array | undefined;

  constructor(net: WalkNet, source?: CurbSource) { this.net = net; this.source = source; }

  get drawn() { return !!this.source; }

  private curb(x: number, z: number, max: number): Curb | null {
    const c = this.source?.(x, z, max);
    if (c && !c.minor) {
      const r = this.net.roadAt(x, z, 1, false);
      return r?.road.kind === 'service' && !this.net.roadAt(x, z, 1) ? null : c;
    }
    if (this.source && !c) return null;
    return this.mapped(x, z, max);
  }

  private mapped(x: number, z: number, max: number): Curb | null {
    const r = this.net.roadAt(x, z, Math.min(max, 1));
    if (!r || isBridge(r.road)) return null;
    const t = segT(x, z, r.ax, r.az, r.bx, r.bz), dx = x - (r.ax + (r.bx - r.ax) * t), dz = z - (r.az + (r.bz - r.az) * t), d = Math.hypot(dx, dz);
    return d > 1e-3 ? { gap: d - r.hw, nx: dx / d, nz: dz / d, minor: false } : { gap: -r.hw, nx: -r.dz, nz: r.dx, minor: false };
  }

  private tile(i: number, j: number) {
    const k = cellKey(i, j);
    let t = this.tiles.get(k);
    if (!t) {
      if (this.tiles.size > 4000) { this.tiles.clear(); this.lastK = -1; }
      const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
      let some: boolean;
      if (this.source) { const c = this.source(cx, cz, FAR); some = !!c && (!c.minor || this.net.streetsNear(cx - TILE / 2 - 2, cz - TILE / 2 - 2, cx + TILE / 2 + 2, cz + TILE / 2 + 2)); }
      else some = this.net.streetsNear(cx - TILE / 2, cz - TILE / 2, cx + TILE / 2, cz + TILE / 2);
      this.tiles.set(k, (t = some ? new Uint8Array(N * N) : EMPTY));
    }
    return t;
  }

  private cell(x: number, z: number) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), ti = i >> 5, tj = j >> 5, k = cellKey(ti, tj);
    if (k !== this.lastK) { this.lastT = this.tile(ti, tj); this.lastK = k; }
    const t = this.lastT!;
    if (t === EMPTY) return OFF;
    const o = (i & 31) | ((j & 31) << 5);
    let v = t[o];
    if (!v) {
      const c = this.curb((i + 0.5) * CELL, (j + 0.5) * CELL, BESIDE + 0.1);
      v = t[o] = !c || c.gap >= BESIDE ? OFF : c.gap < 0 ? ON : BY;
    }
    return v;
  }

  near(x0: number, z0: number, x1: number, z1: number) {
    for (let i = Math.floor(x0 / TILE); i <= Math.floor(x1 / TILE); i++) for (let j = Math.floor(z0 / TILE); j <= Math.floor(z1 / TILE); j++) if (this.tile(i, j) !== EMPTY) return true;
    return false;
  }
  on(x: number, z: number) { return this.cell(x, z) === ON; }
  by(x: number, z: number) { return this.cell(x, z) >= BY; }

  over(ax: number, az: number, bx: number, bz: number) {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) return 0;
    const n = Math.ceil(len / 0.75);
    let hits = 0;
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; if (this.on(ax + (bx - ax) * f, az + (bz - az) * f)) hits++; }
    return (hits * len) / n;
  }

  exit(x: number, z: number): Curb | null { return this.curb(x, z, 1); }
}
