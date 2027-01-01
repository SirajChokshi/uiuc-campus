import { carryDecks } from './bugpeds/decks.ts';
import { cellKey } from './util.ts';
import { sills } from './ncrowd/sills.ts';

const CELL = 0.5, RISE = 2.2, HEAD = 1.7, LEDGE = 0.9;

type Ground = (x: number, z: number) => number;

export class Floors {
  private tiles = new Map<number, Float32Array>();
  get any() { return this.tiles.size > 0; }

  at(x: number, z: number) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), t = this.tiles.get(cellKey(i >> 5, j >> 5));
    return t ? t[(i & 31) | ((j & 31) << 5)] : -Infinity;
  }

  near(x: number, z: number) { return this.tiles.has(cellKey(Math.floor(x / CELL) >> 5, Math.floor(z / CELL) >> 5)); }

  set(x: number, z: number, y: number) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = cellKey(i >> 5, j >> 5);
    let t = this.tiles.get(k);
    if (!t) this.tiles.set(k, (t = new Float32Array(1024).fill(-Infinity)));
    t[(i & 31) | ((j & 31) << 5)] = y;
  }

  add(v: ArrayLike<number>, idx: ArrayLike<number>, ground: Ground, skip?: (x: number, z: number) => boolean, least?: number): number[] {
    const job = this.build(v, idx, ground, 0, 0, 0, skip, least);
    for (;;) { const r = job.next(); if (r.done) return r.value; }
  }

  *build(v: ArrayLike<number>, idx: ArrayLike<number>, ground: Ground, ox = 0, oy = 0, oz = 0, skip?: (x: number, z: number) => boolean, least = 0.15): Generator<void, number[]> {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i + 2 < v.length; i += 3) {
      if (v[i] < x0) x0 = v[i]; if (v[i] > x1) x1 = v[i];
      if (v[i + 2] < z0) z0 = v[i + 2]; if (v[i + 2] > z1) z1 = v[i + 2];
    }
    const I = Math.floor((x0 + ox) / CELL) - 2, J = Math.floor((z0 + oz) / CELL) - 2;
    const W = Math.floor((x1 + ox) / CELL) + 3 - I, H = Math.floor((z1 + oz) / CELL) + 3 - J;
    if (!(W > 0 && H > 0) || W * H > 2e6) return [];
    const X = (i: number) => (I + i) * CELL, Z = (j: number) => (J + j) * CELL;
    const G = 6, gw = Math.ceil(W / G) + 1, cache = new Float32Array(gw * (Math.ceil(H / G) + 1)).fill(NaN);
    const base = (i: number, j: number) => {
      const gi = Math.round(i / G), gj = Math.round(j / G), k = gi + gj * gw;
      let g = cache[k];
      if (Number.isNaN(g)) g = cache[k] = ground(X(gi * G), Z(gj * G));
      return g;
    };
    const faces: number[] = [];
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (Math.abs(ny) < 0.02 || ny * ny < 0.5 * (nx * nx + ny * ny + nz * nz)) continue;
      const ci = Math.floor((v[a] + ox + (ux + wx) / 3) / CELL) - I, cj = Math.floor((v[a + 2] + oz + (uz + wz) / 3) / CELL) - J;
      if (Math.min(0, uy, wy) + v[a + 1] + oy <= base(ci, cj) + RISE + HEAD + 1) faces.push(t);
    }
    if (!faces.length) return [];
    const low = new Float32Array(W * H).fill(Infinity), top = new Float32Array(W * H).fill(-Infinity);
    yield;
    let work = 0, found = false;
    for (let pass = 0; pass < 2; pass++) {
      for (const t of faces) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const ax = v[a] + ox, ay = v[a + 1] + oy, az = v[a + 2] + oz;
        const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
        const inv = 1 / (ux * wz - uz * wx);
        const i0 = Math.max(1, Math.ceil((ax + Math.min(0, ux, wx)) / CELL - 0.5) - I), i1 = Math.min(W - 2, Math.floor((ax + Math.max(0, ux, wx)) / CELL - 0.5) - I);
        const j0 = Math.max(1, Math.ceil((az + Math.min(0, uz, wz)) / CELL - 0.5) - J), j1 = Math.min(H - 2, Math.floor((az + Math.max(0, uz, wz)) / CELL - 0.5) - J);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = i + j * W;
          if (pass && low[k] === Infinity) continue;
          const px = X(i + 0.5) - ax, pz = Z(j + 0.5) - az, s = (px * wz - pz * wx) * inv, r = (ux * pz - uz * px) * inv;
          if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
          const y = ay + uy * s + wy * r;
          if (!pass) { const g = base(i, j); if (y >= g + least && y <= g + RISE && y < low[k]) { low[k] = y; found = true; } }
          else if (y > low[k] + 0.05 && y <= low[k] + HEAD && y > top[k]) top[k] = y;
        }
        work += 20 + Math.max(0, i1 - i0) * Math.max(0, j1 - j0);
        if (work > 15000) { work = 0; yield; }
      }
      if (!found) return [];
    }
    const cells: number[] = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = i + j * W;
      if (low[k] === Infinity) continue;
      const y = Math.max(low[k], top[k]);
      if (y > base(i, j) + RISE || skip?.(X(i + 0.5), Z(j + 0.5))) { low[k] = Infinity; continue; }
      if ((work += 20) > 15000) { work = 0; yield; }
      low[k] = y; cells.push(k);
    }
    const rims = sills(cells, low, W, CELL, X(0), Z(0), LEDGE, (k) => { const x = X((k % W) + 0.5), z = Z(Math.floor(k / W) + 0.5); return Math.max(this.at(x, z), ground(x, z)); }, (k) => !!skip?.(X((k % W) + 0.5), Z(Math.floor(k / W) + 0.5)));
    for (const k of cells) {
      const y = low[k], i = k % W, j = (k - i) / W;
      if (y === Infinity) continue;
      const gi = I + i, gj = J + j, tk = cellKey(gi >> 5, gj >> 5);
      let t = this.tiles.get(tk);
      if (!t) this.tiles.set(tk, (t = new Float32Array(1024).fill(-Infinity)));
      t[(gi & 31) | ((gj & 31) << 5)] = y;
    }
    if (!cells.length) return [];
    yield;
    for (const k of yield* carryDecks(v, idx, ox, oy, oz, low, cells, W, CELL, X(0), Z(0), RISE, base, skip)) { this.set(X((k % W) + 0.5), Z(Math.floor(k / W) + 0.5), low[k]); cells.push(k); }
    const h = (k: number) => {
      if (low[k] !== Infinity) return low[k];
      const i = k % W, j = (k - i) / W;
      return Math.max(this.at(X(i + 0.5), Z(j + 0.5)), base(i, j));
    };
    const drop = (k: number, o: number) => low[k] !== Infinity && low[k] - h(k + o) > LEDGE && !skip?.(X(((k + o) % W) + 0.5), Z(Math.floor((k + o) / W) + 0.5));
    const ledges: number[] = rims;
    for (const k of cells) {
      const i = k % W, j = (k - i) / W;
      for (let e = 0; e < 4; e++) {
        const along = e < 2 ? 1 : W, o = (e & 1 ? 1 : -1) * (e < 2 ? W : 1), side = e & 1;
        if (!drop(k, o) || drop(k - along, o)) continue;
        let n = 1;
        while (drop(k + n * along, o)) n++;
        if (e < 2) ledges.push(X(i), Z(j + side), X(i + n), Z(j + side)); else ledges.push(X(i + side), Z(j), X(i + side), Z(j + n));
      }
      if ((work += 10) > 15000) { work = 0; yield; }
    }
    return ledges;
  }
}
