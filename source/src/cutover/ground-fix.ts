

export const TILE = 64, FIX = 2, ACROSS = TILE / FIX;
export const UNIT = 400;
export const FLAT = 0, SLOPE = 1, SPLIT = 2, FORK = 3, BENT = 4;
export const KEEP = 255;
export const ROAD = 64;
export const OPEN = 128;
export const FAR = -1000;

const COS = Float64Array.from({ length: 256 }, (_, i) => Math.cos((i * Math.PI) / 128)), SIN = Float64Array.from({ length: 256 }, (_, i) => Math.sin((i * Math.PI) / 128));
export const SIZE = [2, 4, 6, 1, 10];

const ones = (v: number) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };

function expand(src: Int32Array, count: number) {
  let forks = 0;
  for (let i = 0; i < src.length; i += SIZE[src[i] >> 8]) if (src[i] >> 8 === FORK) forks++;
  const out = new Int16Array(src.length + forks * 3), root = new Int32Array(count);
  let i = 0, o = 0, last = 0;
  const one = () => {
    const at = o, kind = src[i] >> 8;
    if (kind === FORK) {
      out[o] = src[i++]; o += 4;
      one();
      for (let k = 1; k < 4; k++) { out[at + k] = o - at; one(); }
      return;
    }
    for (let k = 0; k < SIZE[kind]; k++) out[o + k] = src[i + k];
    out[o + 1] = last += src[i + 1];
    if (kind === SPLIT || kind === BENT) out[o + 2] = last += src[i + 2];
    i += SIZE[kind]; o += SIZE[kind];
  };
  for (let k = 0; k < count; k++) { root[k] = o; one(); }
  return { out, root };
}

export function compact(nodes: ArrayLike<number>): Int32Array {
  const out = Int32Array.from(nodes);
  let last = 0;
  for (let i = 0; i < out.length;) {
    const kind = out[i] >> 8;
    if (kind !== FORK) {
      const a = out[i + 1]; out[i + 1] = a - last; last = a;
      if (kind === SPLIT || kind === BENT) { const b = out[i + 2]; out[i + 2] = b - last; last = b; }
    }
    i += SIZE[kind];
  }
  return out;
}

export interface FixPart { cells: Int32Array; shape: Int32Array; nodes: Int32Array }

export class FixCells {
  h = 0.5; key = 0;
  readonly x0: number; readonly z0: number; readonly w: number; readonly d: number;
  private tile: Int32Array; private bits: Uint32Array; private before: Uint16Array; private first: Int32Array; private shape: Int32Array; private root: Int32Array; private t: Int16Array; private start: Int32Array;

  constructor(x0: number, z0: number, w: number, d: number, parts: FixPart[]) {
    this.x0 = x0; this.z0 = z0; this.w = w; this.d = d;
    const total = parts.reduce((n, p) => n + p.cells.length, 0), cells = new Int32Array(total), shape = (this.shape = new Int32Array(total));
    this.first = new Int32Array(total + 1);
    const grown: ReturnType<typeof expand>[] = [];
    let at = 0, size = 0;
    for (const p of parts) {
      const from = this.first[at];
      for (let i = 0; i < p.cells.length; i++, at++) { cells[at] = p.cells[i]; shape[at] = p.shape[i]; this.first[at + 1] = this.first[at] + (p.shape[i] & 3); }
      const g = expand(p.nodes, this.first[at] - from);
      grown.push(g); size += g.out.length;
    }
    this.t = new Int16Array(size); this.root = new Int32Array(this.first[total]);
    let o = 0, r = 0;
    for (const g of grown) { this.t.set(g.out, o); for (let i = 0; i < g.root.length; i++) this.root[r++] = g.root[i] + o; o += g.out.length; }
    this.tile = new Int32Array(w * d).fill(-1);
    const per = ACROSS * ACROSS;
    let n = 0;
    for (let i = 0; i < cells.length; i++) { const k = Math.floor(cells[i] / per); if (this.tile[k] < 0) this.tile[k] = n++; }
    this.bits = new Uint32Array(n * ACROSS); this.before = new Uint16Array(n * ACROSS); this.start = new Int32Array(n);
    for (let i = 0; i < cells.length; i++) {
      const k = Math.floor(cells[i] / per), t = this.tile[k], m = cells[i] - k * per;
      if (!i || Math.floor(cells[i - 1] / per) !== k) this.start[t] = i;
      this.bits[t * ACROSS + (m >> 5)] |= 1 << (m & 31);
    }
    for (let t = 0; t < n; t++) for (let r = 1; r < ACROSS; r++) { const i = t * ACROSS + r; this.before[i] = this.before[i - 1] + ones(this.bits[i - 1]); }
  }
  get bytes() { return this.tile.byteLength + this.bits.byteLength + this.before.byteLength + this.start.byteLength + this.first.byteLength + this.shape.byteLength + this.root.byteLength + this.t.byteLength; }

  find(x: number, z: number) {
    const i = Math.floor((x - this.x0) / TILE), j = Math.floor((z - this.z0) / TILE);
    if (!(i >= 0 && j >= 0 && i < this.w && j < this.d)) return -1;
    const s = this.tile[j * this.w + i];
    if (s < 0) return -1;
    const r = s * ACROSS + Math.min(ACROSS - 1, Math.floor((z - this.z0 - j * TILE) / FIX)), b = 1 << Math.min(ACROSS - 1, Math.floor((x - this.x0 - i * TILE) / FIX)), row = this.bits[r];
    return row & b ? this.start[s] + this.before[r] + ones(row & (b - 1)) : -1;
  }
  levels(c: number) { return this.shape[c] & 3; }

  read(c: number, k: number, x: number, z: number) {
    const t = this.t;
    let i = this.root[this.first[c] + k], u = (x - this.x0) / FIX, v = (z - this.z0) / FIX;
    u -= Math.floor(u); v -= Math.floor(v);
    for (;;) {
      const head = t[i], kind = head >> 8;
      if (kind === FORK) {
        u *= 2; v *= 2;
        let q = 0;
        if (u >= 1) { u -= 1; q = 1; }
        if (v >= 1) { v -= 1; q += 2; }
        i += q ? t[i + q] : 4;
        continue;
      }
      this.key = head & 255;
      if (kind === FLAT) this.h = t[i + 1] / UNIT;
      else if (kind === SLOPE) this.h = (t[i + 1] + t[i + 2] * u + t[i + 3] * v) / UNIT;
      else {
        const b = u * COS[t[i + 4]] + v * SIN[t[i + 4]] > t[i + 5] / 1024;
        let h = t[i + (b ? 2 : 1)];
        if (b) this.key = t[i + 3];
        if (kind === BENT) { const e = i + (b ? 8 : 6); h += t[e] * u + t[e + 1] * v; }
        this.h = h / UNIT;
      }
      return this.h;
    }
  }

  pick(c: number, x: number, z: number, g: number, near: number | undefined) {
    const s = this.shape[c], n = s & 3;
    if (n === 1) return this.read(c, 0, x, z);
    const low = this.read(c, 0, x, z), lowKey = this.key;
    let h = low, key = lowKey;
    const fixed = near === undefined ? (s >> 2) & 3 : near < FAR ? (s >> 4) & 3 : -1;
    for (let k = 1; k < n; k++) {
      if (fixed >= 0 && k !== fixed) continue;
      const up = this.read(c, k, x, z);
      if (up > low && (fixed >= 0 || g + up <= near! + 1.5)) { h = up; key = this.key; }
    }
    this.h = h; this.key = key;
    return h;
  }
}
