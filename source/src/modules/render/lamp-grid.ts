import type { Lamp } from './lamps.ts';
import { smooth } from './weather.ts';

export const GRID = 160, CELL = 4;
export const PER_CELL = 4;
export const MOST = 2048;
const STRIDE = 16;
export const COVER = (GRID / 2 - STRIDE / 2 - 2) * CELL;
const ARRIVE = 1;
const HALF = (GRID * CELL) / 2, CELLS = GRID * GRID;

export interface LampSource {
  revision(): number;
  level(): number;
  around(x: number, z: number, r: number, each: (l: Lamp) => void): void;
  shareOf(l: Lamp): number;
  kneeOf(l: Lamp): number;
  live(each: (l: Lamp, k: number) => void): void;
}

export interface LampBeams { add(l: Lamp, i: number, knee: number): void; drop(i: number): void; update(all: boolean): boolean }

interface Entry {
  l: Lamp; i: number; share: number; power: number; I: number;
  rank: number;
  arrived: number; live: number; held: number;
  a0: number; a1: number; b0: number; b1: number;
  seen: number;
}

const inside = (l: Lamp, x: number, z: number) => Math.abs(l.x - x) < HALF + l.range && Math.abs(l.z - z) < HALF + l.range;
const spot = (l: Lamp) => `${Math.round(l.x)},${Math.round(l.y)},${Math.round(l.z)}`;

export class LampGrid {
  readonly cells = new Float32Array(CELLS * PER_CELL).fill(-1);
  readonly lamps: Float32Array;
  readonly open = new Uint8Array(CELLS);
  x0 = 0; z0 = 0;
  count = 0;
  near = 0;
  private list: Entry[] = [];
  private slots: (Entry | undefined)[] = [];
  private spare: number[] = [];
  private by = new Map<Lamp, Entry>();
  private lit: Entry[] = [];
  private arriving: Entry[] = [];
  private wt = new Float32Array(CELLS * PER_CELL);
  private dirty = new Uint8Array(CELLS);
  private gi = 0; private gj = 0;
  private rev = -1; private wait = 0; private placed = false; private pass = 0;
  private fromX = 0; private fromZ = 0;
  private src: LampSource;
  private beams: LampBeams | null = null;

  constructor(src: LampSource, beams?: (table: Float32Array) => LampBeams) {
    this.src = src;
    this.lamps = new Float32Array(MOST * (beams ? 16 : 8));
    if (beams) this.beams = beams(this.lamps);
  }

  update(x: number, z: number, dt: number, snap: boolean) {
    const i = Math.round(x / (CELL * STRIDE)) * STRIDE - GRID / 2, j = Math.round(z / (CELL * STRIDE)) * STRIDE - GRID / 2;
    this.wait -= dt;
    const rev = this.src.revision();
    let changed = 0, built = false;
    if (!this.placed || i !== this.gi || j !== this.gj || (rev !== this.rev && (this.wait <= 0 || snap))) {
      built = this.build(i, j, snap || !this.placed); this.rev = rev; this.wait = 2;
    }
    const was = this.lit;
    for (const e of was) e.live = 0;
    this.lit = [];
    this.src.live((l, k) => {
      const e = this.by.get(l);
      if (!e) return;
      e.live = k; this.lit.push(e);
      if (k > 0) e.arrived = 1;
      if (l.share !== e.share) { e.share = l.share; e.I = e.power * e.share; if (e.held > 0) { this.fill(e); changed = 1; } }
    });
    const touch = (e: Entry) => { if (this.write(e)) changed = 1; };
    for (const e of this.arriving) { e.arrived = snap ? 1 : Math.min(1, e.arrived + (built ? 0 : dt / ARRIVE)); touch(e); }
    was.forEach(touch); this.lit.forEach(touch);
    for (const e of this.list) {
      if (e.l.power === e.power) continue;
      e.power = e.l.power; e.I = e.power * e.share;
      if (e.held > 0) { this.fill(e); changed = 1; }
    }
    if (this.arriving.length) this.arriving = this.arriving.filter((e) => e.arrived < 1);
    if (this.beams?.update(snap)) changed = 1;
    if (built || changed || Math.abs(x - this.fromX) + Math.abs(z - this.fromZ) > 4) {
      let near = COVER;
      for (const e of this.list) {
        if (e.held <= 0) continue;
        const dx = e.l.x - x, dz = e.l.z - z, reach = near + e.l.range;
        if (dx * dx + dz * dz < reach * reach) near = Math.sqrt(dx * dx + dz * dz) - e.l.range;
      }
      this.near = Math.max(0, near - 4); this.fromX = x; this.fromZ = z;
    }
    return built ? 2 : changed;
  }

  private write(e: Entry) {
    const k = smooth(0, 1, e.arrived) * (1 - e.live);
    if (k === e.held) return false;
    const flip = (k > 0) !== (e.held > 0);
    e.held = k;
    if (flip) this.over(e, false);
    this.fill(e);
    return true;
  }

  private fill(e: Entry) {
    const o = (MOST + e.i) * 4, I = e.I * e.held, c = e.l.color, D = this.lamps;
    D[o] = c.r * I; D[o + 1] = c.g * I; D[o + 2] = c.b * I;
  }

  private mark(c: number) {
    let m = 0;
    for (let s = 0; s < PER_CELL; s++) {
      const i = this.cells[c * PER_CELL + s];
      if (i < 0) break;
      if (this.slots[i]!.held > 0) m |= 1 << s;
    }
    this.open[c] = m;
  }

  private over(e: Entry, clear: boolean) {
    const a0 = Math.max(0, e.a0 - this.gi), a1 = Math.min(GRID - 1, e.a1 - this.gi), b1 = Math.min(GRID - 1, e.b1 - this.gj);
    for (let b = Math.max(0, e.b0 - this.gj); b <= b1; b++) for (let a = a0; a <= a1; a++) {
      if (clear) this.clear(b * GRID + a); else if (this.cells[(b * GRID + a) * PER_CELL] >= 0) this.mark(b * GRID + a);
    }
  }

  private build(gi: number, gj: number, snap: boolean) {
    const ox = this.x0 + HALF, oz = this.z0 + HALF, cx = gi * CELL + HALF, cz = gj * CELL + HALF;
    const di = gi - this.gi, dj = gj - this.gj, moved = !this.placed || di !== 0 || dj !== 0;
    let found: Lamp[] = [];
    this.src.around(cx, cz, HALF + 120, (l) => { if (inside(l, cx, cz)) found.push(l); });
    if (found.length > MOST) found = found.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz)).slice(0, MOST);
    const pass = ++this.pass, fresh: Lamp[] = [];
    for (const l of found) { const e = this.by.get(l); if (e) e.seen = pass; else fresh.push(l); }
    if (!moved && !fresh.length && found.length === this.list.length) return false;

    const A = this.cells, W = this.wt, O = this.open, D = this.dirty;
    const whole = !this.placed || Math.abs(di) >= GRID / 2 || Math.abs(dj) >= GRID / 2;
    if (whole) { A.fill(-1); W.fill(0); O.fill(0); D.fill(1); }
    else if (moved) this.shift(di, dj);
    this.gi = gi; this.gj = gj; this.x0 = gi * CELL; this.z0 = gj * CELL; this.placed = true;

    const gone = new Map<string, number>();
    let refill = moved;
    if (fresh.length !== found.length - this.list.length) {
      this.list = this.list.filter((e) => {
        if (e.seen === pass) return true;
        this.by.delete(e.l); this.slots[e.i] = undefined; this.spare.push(e.i); this.beams?.drop(e.i);
        if (!snap) gone.set(spot(e.l), e.arrived);
        if (!whole) { this.over(e, true); refill = true; }
        return false;
      });
      this.arriving = this.arriving.filter((e) => e.seen === pass);
      this.lit = this.lit.filter((e) => e.seen === pass);
    }
    const added = fresh.map((l) => {
      const i = this.spare.pop() ?? this.slots.length, share = this.src.shareOf(l), I = l.power * share, R = l.range;
      const arrived = snap ? 1 : (gone.size ? gone.get(spot(l)) : undefined) ?? (inside(l, ox, oz) ? 0 : 1);
      const e: Entry = { l, i, share, power: l.power, I, rank: I, arrived, live: 0, held: smooth(0, 1, arrived), seen: pass,
        a0: Math.floor((l.x - R) / CELL), a1: Math.floor((l.x + R) / CELL), b0: Math.floor((l.z - R) / CELL), b1: Math.floor((l.z + R) / CELL) };
      const T = this.lamps, knee = this.src.kneeOf(l);
      T[i * 4] = l.x; T[i * 4 + 1] = l.y; T[i * 4 + 2] = l.z; T[i * 4 + 3] = R; T[(MOST + i) * 4 + 3] = knee;
      this.beams?.add(l, i, knee);
      this.fill(e);
      this.slots[i] = e; this.list.push(e); this.by.set(l, e);
      if (arrived < 1) this.arriving.push(e);
      return e;
    });
    if (refill) for (const e of this.list) this.place(e, true);
    if (!whole) for (const e of added) this.place(e, false);
    if (refill) for (let c = 0; c < CELLS; c++) if (D[c]) { D[c] = 0; if (A[c * PER_CELL] >= 0) this.mark(c); }
    this.count = this.list.length;
    return true;
  }

  private clear(c: number) {
    this.dirty[c] = 1; this.open[c] = 0;
    for (let o = c * PER_CELL, end = o + PER_CELL; o < end; o++) { this.cells[o] = -1; this.wt[o] = 0; }
  }

  private shift(di: number, dj: number) {
    const a0 = Math.max(0, -di), a1 = Math.min(GRID, GRID - di), b0 = Math.max(0, -dj), b1 = Math.min(GRID, GRID - dj);
    const move = (T: Float32Array | Uint8Array, n: number) => {
      for (let r = 0; r < b1 - b0; r++) {
        const b = dj > 0 ? b0 + r : b1 - 1 - r, from = ((b + dj) * GRID + a0 + di) * n;
        T.copyWithin((b * GRID + a0) * n, from, from + (a1 - a0) * n);
      }
    };
    move(this.cells, PER_CELL); move(this.wt, PER_CELL); move(this.open, 1);
    for (let b = 0; b < GRID; b++) {
      if (b < b0 || b >= b1) { for (let a = 0; a < GRID; a++) this.clear(b * GRID + a); continue; }
      for (let a = 0; a < a0; a++) this.clear(b * GRID + a);
      for (let a = a1; a < GRID; a++) this.clear(b * GRID + a);
    }
  }

  private place(e: Entry, cleared: boolean) {
    const { x, z, range: R } = e.l, R2 = R * R, inv = 1 / R2, A = this.cells, W = this.wt, D = this.dirty, want = cleared ? 1 : 0;
    const a0 = Math.max(0, e.a0 - this.gi), a1 = Math.min(GRID - 1, e.a1 - this.gi), b1 = Math.min(GRID - 1, e.b1 - this.gj);
    for (let b = Math.max(0, e.b0 - this.gj); b <= b1; b++) {
      const dz = Math.abs(this.z0 + (b + 0.5) * CELL - z), nz = Math.max(0, dz - CELL / 2), qz = Math.max(0, dz - CELL / 4);
      for (let a = a0; a <= a1; a++) {
        const c = b * GRID + a;
        if (D[c] !== want) continue;
        const dx = Math.abs(this.x0 + (a + 0.5) * CELL - x), nx = Math.max(0, dx - CELL / 2);
        if (nx * nx + nz * nz >= R2) continue;
        const qx = Math.max(0, dx - CELL / 4), d2 = qx * qx + qz * qz, q = Math.min(0.98, (d2 + 4) * inv), f = 1 - q * q;
        const w = Math.fround((e.rank * f * f) / (d2 + 6) + 1e-9), o = c * PER_CELL;
        let s = PER_CELL - 1;
        if (W[o + s] >= w) continue;
        while (s > 0 && W[o + s - 1] < w) { W[o + s] = W[o + s - 1]; A[o + s] = A[o + s - 1]; s--; }
        W[o + s] = w; A[o + s] = e.i;
        if (!cleared) this.mark(c);
      }
    }
  }
}
