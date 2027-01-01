import type { Geo } from '../../../../core/geo.ts';
import { CELL, WIDE, type Grid } from './grid.ts';
import { massesOf, type Mass } from './masses.ts';
import { Spans } from './spans.ts';

export const NONE = -1e4;
const N = WIDE * WIDE;
const REACH = 3;

const exact = (v: number) => Number.isInteger(v * 4) && Math.abs(v) < 1e6;

const outlines = new WeakMap<Mass, Spans>();
const outline = (m: Mass) => {
  let s = outlines.get(m);
  if (!s) outlines.set(m, (s = new Spans(m.poly)));
  return s;
};

export class City {
  readonly g: Grid = { x0: 0, z0: 0, n: WIDE };
  readonly ground = new Float32Array(N);
  readonly floor = new Float32Array(N);
  readonly top = new Float32Array(N);
  readonly far = new Float32Array(N);
  readonly cover = new Float32Array(N);
  readonly solid = new Uint8Array(N);
  readonly owner = new Uint16Array(N);
  readonly masses: Mass[] = [];
  private geo: Geo;
  private tmp = new Float32Array(N);
  private was = new Float32Array(N);
  private whole = false;
  private sampled: Geo['height'] | null = null;
  private covered = true;

  constructor(geo: Geo) { this.geo = geo; }

  *build(x0: number, z0: number) {
    const { ground, floor, top, cover, solid, owner, g, geo } = this, list = this.masses;
    const source = geo.height;
    let di = (x0 - g.x0) / CELL, dj = (z0 - g.z0) / CELL;
    const keep = this.sampled === source && exact(x0) && exact(z0) && exact(g.x0) && exact(g.z0) && Number.isInteger(di) && Number.isInteger(dj) && Math.abs(di) < WIDE && Math.abs(dj) < WIDE;
    if (!keep) { di = WIDE; dj = 0; }
    const whole = keep && this.whole;
    this.sampled = null; this.whole = false;
    g.x0 = x0; g.z0 = z0;
    const a = Math.max(0, -di), b = Math.max(a, Math.min(WIDE, WIDE - di));
    for (let r = 0; r < WIDE; r += 112) { this.sample(r, r + 112, di, dj, a, b); if (!keep) yield; }
    this.sampled = source;
    yield;
    floor.set(ground); top.set(ground); solid.fill(0); owner.fill(0);
    if (this.covered) { cover.fill(NONE); this.covered = false; }
    const half = (WIDE * CELL) / 2;
    list.length = 0;
    let n = 0;
    for (const b of geo.buildingsNear(x0 + half, z0 + half, half + 20)) {
      const p = b.polygon?.[0]?.[0];
      if (p) for (const m of massesOf(b, geo.height(p[0], p[1]))) list.push(m);
      if ((++n & 7) === 7) yield;
    }
    yield;
    list.sort((a, b) => a.lo - b.lo);
    for (let m = 0; m < list.length; m++) {
      this.raise(list[m], m + 1);
      if ((++n & 31) === 31) yield;
    }
    yield* this.widen(whole ? di : WIDE, dj);
    this.whole = true;
  }

  private sample(r0: number, r1: number, di: number, dj: number, a: number, b: number) {
    const { ground, geo, g: { x0, z0 } } = this;
    for (let r = r0; r < r1; r++) {
      const j = dj > 0 ? r : WIDE - 1 - r, q = j + dj, row = j * WIDE, z = z0 + (j + 0.5) * CELL;
      let from = 0, to = 0;
      if (q >= 0 && q < WIDE && b > a) { ground.copyWithin(row + a, q * WIDE + a + di, q * WIDE + b + di); from = a; to = b; }
      for (let i = 0; i < from; i++) ground[row + i] = geo.height(x0 + (i + 0.5) * CELL, z);
      for (let i = to; i < WIDE; i++) ground[row + i] = geo.height(x0 + (i + 0.5) * CELL, z);
    }
  }

  private raise(q: Mass, id: number) {
    const { ground, floor, top, cover, solid, owner } = this, S = outline(q), count = S.cut(this.g);
    if (!count) return;
    const R = S.runs, end = S.count, hi = q.hi, lo = q.lo, roof = q.top, open = q.open, sill = lo - 2.5;
    let rests = 0;
    if (!open) for (let r = 0; r < end; r += 2) for (let k = R[r], e = R[r + 1]; k < e; k++) if (floor[k] > sill) rests++;
    const stands = !open && rests * 2 >= count;
    for (let r = 0; r < end; r += 2) for (let k = R[r], e = R[r + 1]; k < e; k++) {
      if (hi < ground[k] + 0.8) continue;
      if (open && solid[k]) continue;
      if (stands || solid[k]) { solid[k] = 1; cover[k] = NONE; if (roof > floor[k]) floor[k] = roof; }
      else if (cover[k] === NONE || lo < cover[k]) { cover[k] = lo; this.covered = true; }
      if (hi > top[k] && (solid[k] || !open)) { top[k] = hi; owner[k] = id; }
    }
  }

  private *widen(di: number, dj: number) {
    const { top, tmp, far, was } = this;

    let i0 = 0, i1 = 0, j0 = 0, j1 = 0;
    if (Math.abs(di) < WIDE / 2 && Math.abs(dj) < WIDE / 2 && same(top, was, di, dj)) {
      i0 = Math.max(0, -di) + REACH; i1 = Math.min(WIDE, WIDE - di) - REACH;
      j0 = Math.max(0, -dj) + REACH; j1 = Math.min(WIDE, WIDE - dj) - REACH;
    }
    for (let r = 0; r < j1 - j0; r++) {
      const j = dj > 0 ? j0 + r : j1 - 1 - r, q = (j + dj) * WIDE + di;
      far.copyWithin(j * WIDE + i0, q + i0, q + i1);
    }
    was.set(top);
    if (i1 <= i0) {
      for (let j = 0; j < WIDE; j += 84) { across(top, tmp, j, j + 84, 0, WIDE); yield; }
      for (let j = 0; j < WIDE; j += 168) { down(tmp, far, j, j + 168, 0, WIDE); yield; }
    } else {
      const strips = [[0, j0, 0, WIDE], [j1, WIDE, 0, WIDE], [j0, j1, 0, i0], [j0, j1, i1, WIDE]];
      for (const [a, b, l, r] of strips) {
        if (b <= a || r <= l) continue;
        across(top, tmp, Math.max(0, a - REACH), Math.min(WIDE, b + REACH), l, r);
        down(tmp, far, a, b, l, r);
      }
      yield;
    }
  }
}

function same(now: Float32Array, was: Float32Array, di: number, dj: number) {
  const i0 = Math.max(0, -di), i1 = Math.min(WIDE, WIDE - di), off = dj * WIDE + di;
  for (let j = Math.max(0, -dj), e = Math.min(WIDE, WIDE - dj); j < e; j++) {
    for (let k = j * WIDE + i0, end = j * WIDE + i1; k < end; k++) if (now[k] !== was[k + off]) return false;
  }
  return true;
}

function across(src: Float32Array, dst: Float32Array, from: number, to: number, l: number, r: number) {
  for (let j = from; j < to; j++) {
    const a = j * WIDE;
    for (let i = l; i < r; i++) {
      const lo = i < REACH ? a : a + i - REACH, hi = i + REACH < WIDE ? a + i + REACH : a + WIDE - 1;
      let m = src[lo];
      for (let k = lo + 1; k <= hi; k++) { const v = src[k]; if (v > m) m = v; }
      dst[a + i] = m;
    }
  }
}

function down(src: Float32Array, dst: Float32Array, from: number, to: number, l: number, r: number) {
  for (let j = from; j < to; j++) {
    const a = j * WIDE, lo = Math.max(0, j - REACH) * WIDE, hi = Math.min(WIDE - 1, j + REACH) * WIDE;
    for (let i = l; i < r; i++) {
      let m = src[lo + i];
      for (let k = lo + WIDE + i, e = hi + i; k <= e; k += WIDE) { const v = src[k]; if (v > m) m = v; }
      dst[a + i] = m;
    }
  }
}
