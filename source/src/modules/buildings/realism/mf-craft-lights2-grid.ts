import type { Model } from '../model.ts';
import { MODE, type Win } from '../style.ts';
import { changes, placed, type Shape, type Wash } from './mf-craft-lights2.ts';

export const CELLS = 24, CELL = 6;
export const MOST_SHOWN = 128, MOST_IN_CELL = 12;
export const WASH_AT = CELLS * CELLS, LIST_AT = WASH_AT + MOST_SHOWN * 3, LIST_MAX = 1024;
export const MOST_STRIPS = 32, STRIP_AT = LIST_AT + LIST_MAX / 4, STRIP = 8, TEXELS = STRIP_AT + MOST_STRIPS * 4;
const PER_ENTRY = 8, PER_ROW = 128;
export const REACH = (CELLS / 2) * CELL - CELL;

const SHAPES: Record<Shape, number> = { round: 0, down: -1, up: 1, both: 2 };
const BLANK: Win = { mode: MODE.punched, floorH: 3, w: 1, h: 1, sill: 1, recess: 0.1, cols: 1, rows: 1, trim: 0, trimBits: 0, frame: 0, frameW: 0.05, seed: 0, lit: 0, room: 0, band: 0, glass: 0, group: 1, shutter: 0, accent: 0 };

export interface Styles { data: Float32Array; add(w: Win): number; rewrote(i: number): void }

export function extent(w: Wash): [side: number, below: number, above: number] {
  const R = w.range;
  return [R, w.shape === 'up' ? 0 : R, w.shape === 'down' ? 0 : R];
}

function away(w: Wash, x: number, z: number) {
  const dx = w.run?.d[0] ?? 0, dz = w.run?.d[2] ?? 0, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-6 ? Math.min(1, Math.max(0, ((x - w.x) * dx + (z - w.z) * dz) / l2)) : 0;
  return Math.hypot(w.x + dx * t - x, w.z + dz * t - z);
}

export class WashGrid {
  private table: Styles;
  private first = -1;
  private data = new Float32Array(TEXELS * 4);
  private seen = -1;
  private shown: Model[] = [];
  private now: Model[] = [];
  cx = 0; cz = 0;
  count = 0;

  constructor(table: Styles) { this.table = table; }

  get origin() { return this.first * PER_ENTRY; }
  get texels(): Float32Array { return this.data; }

  private reserve() {
    if (this.first >= 0) return true;
    if (this.first === -2) return false;
    const n = TEXELS / PER_ENTRY, a = this.table.add(BLANK);
    let ok = a > 0;
    for (let i = 1; ok && i < n; i++) ok = this.table.add(BLANK) === a + i;
    this.first = ok ? a : -2;
    return ok;
  }

  update(x: number, z: number, off: (id: string) => boolean) {
    const cx = Math.floor(x / CELL) - CELLS / 2, cz = Math.floor(z / CELL) - CELLS / 2;
    const x0 = cx * CELL, z0 = cz * CELL, x1 = x0 + CELLS * CELL, z1 = z0 + CELLS * CELL;
    let same = cx === this.cx && cz === this.cz && this.seen === changes.n;
    const now = this.now;
    now.length = 0;
    for (const m of placed.keys()) {
      const b = m.box;
      if (b.maxX < x0 - 40 || b.minX > x1 + 40 || b.maxZ < z0 - 40 || b.minZ > z1 + 40 || m.site?.failed || off(m.id)) continue;
      if (this.shown[now.length] !== m) same = false;
      now.push(m);
    }
    if (same && now.length === this.shown.length) return;
    this.cx = cx; this.cz = cz; this.seen = changes.n; this.now = this.shown; this.shown = now; this.count = 0;
    if (!now.length || !this.reserve()) return;

    const near: { w: Wash; d: number }[] = [], mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    for (const m of now) for (const w of placed.get(m)!) {
      const d = away(w, mx, mz);
      if (d < REACH + w.range) near.push({ w, d });
    }
    if (near.length > MOST_SHOWN) { near.sort((p, q) => p.d - q.d); near.length = MOST_SHOWN; }

    const D = this.data;
    D.fill(0);
    const cells = new Map<number, number[]>();
    const cell = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(v / CELL)));
    let strips = 0;
    near.forEach(({ w }, i) => {
      const [side, below, above] = extent(w), o = (WASH_AT + i * 3) * 4, run = w.run;
      const rgb = (c: number) => [16, 8, 0].map((s) => (((c >> s) & 255) / 255) ** 2.2 * w.intensity);
      let code = SHAPES[w.shape];
      if (run) {
        if (strips >= MOST_STRIPS) return;
        code = STRIP + strips * 4 + code + 1;
        D.set([...run.d, run.ends, ...rgb(run.mid), 0, ...rgb(run.end), 0, ...run.lift, 0], (STRIP_AT + strips++ * 4) * 4);
      }
      D.set([w.x, w.y, w.z, run ? -w.range : w.range, ...rgb(w.color), code, w.nx, w.nz, w.back, Math.cos((Math.min(w.spread, 180) * Math.PI) / 360)], o);
      const [dx, dy, dz] = run?.d ?? [0, 0, 0], lo = w.y + Math.min(0, dy) - below, hi = w.y + Math.max(0, dy) + above;
      for (let j = cell(w.z + Math.min(0, dz) - side - z0); j <= cell(w.z + Math.max(0, dz) + side - z0); j++) for (let c = cell(w.x + Math.min(0, dx) - side - x0); c <= cell(w.x + Math.max(0, dx) + side - x0); c++) {
        if (run && away(w, x0 + (c + 0.5) * CELL, z0 + (j + 0.5) * CELL) > side + CELL * 0.71) continue;
        const k = j * CELLS + c, L = cells.get(k) ?? [], t = k * 4;
        if (L.length >= MOST_IN_CELL) continue;
        D[t + 2] = L.length ? Math.min(D[t + 2], lo) : lo;
        D[t + 3] = L.length ? Math.max(D[t + 3], hi) : hi;
        L.push(i); cells.set(k, L);
      }
    });
    let at = 0;
    for (const [k, L] of cells) {
      if (at + L.length > LIST_MAX) break;
      D[k * 4] = at; D[k * 4 + 1] = L.length;
      D.set(L, LIST_AT * 4 + at);
      at += L.length;
    }
    this.count = near.length;
    if (!this.count) return;
    this.table.data.set(D, this.first * PER_ENTRY * 4);
    for (let r = Math.floor(this.first / PER_ROW); r <= Math.floor((this.first + TEXELS / PER_ENTRY - 1) / PER_ROW); r++) this.table.rewrote(Math.max(this.first, r * PER_ROW));
  }
}
