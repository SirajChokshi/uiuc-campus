
const DI = Int32Array.of(1, -1, 0, 0, 1, 1, -1, -1), DJ = Int32Array.of(0, 0, 1, -1, 1, -1, 1, -1);
const STEP = 15, START = 9, SHUT = 16, SOFT = 32;
const SLICE = 500;

interface Store { cost: Float32Array; mark: Uint8Array; hf: Float64Array; hk: Int32Array; used: number }

export class Stores {
  private spare: Store[] = [];
  take(n: number): Store {
    const at = this.spare.findIndex((q) => q.cost.length >= n);
    let s = at >= 0 ? this.spare.splice(at, 1)[0] : this.spare.pop();
    if (s && s.cost.length >= n) s.mark.fill(0, 0, Math.min(s.used, n));
    else {
      const m = Math.max(n, 8192);
      s = { cost: new Float32Array(m), mark: new Uint8Array(m), hf: s?.hf ?? new Float64Array(1024), hk: s?.hk ?? new Int32Array(1024), used: 0 };
    }
    s.used = Math.max(s.used, n);
    return s;
  }
  give(s: Store) {
    if (this.spare.length < 2) { this.spare.push(s); return; }
    const i = this.spare[0].cost.length <= this.spare[1].cost.length ? 0 : 1;
    if (this.spare[i].cost.length < s.cost.length) this.spare[i] = s;
  }
}

export interface Search {
  S: Store; gap: Uint8Array; room: ArrayLike<number>; keep: Uint8Array | null; rooms: ((r: number) => boolean) | null;
  w: number; W: number; H: number; base: number; E: number; ei: number; ej: number; rs: number; re: number;
  lean: number; limit: number; size: number; count: number; toll: Float64Array; dk: Int32Array; dm: Int32Array;
}

export function begin(stores: Stores, gap: Uint8Array, room: ArrayLike<number>, keep: Uint8Array | null, rooms: ((r: number) => boolean) | undefined,
  w: number, i0: number, j0: number, i1: number, j1: number, si: number, sj: number, ei: number, ej: number, wide: number, lean: number, limit: number): Search {
  const W = i1 - i0 + 1, H = j1 - j0 + 1, S = stores.take(W * H);
  const s = (sj - j0) * W + si - i0, E = (ej - j0) * W + ei - i0;
  const toll = new Float64Array(256);
  for (let g = 0; g < wide && g < 256; g++) toll[g] = (wide - g) * 0.6;
  const dk = new Int32Array(8), dm = new Int32Array(8);
  for (let d = 0; d < 8; d++) { dk[d] = DI[d] + DJ[d] * w; dm[d] = DI[d] + DJ[d] * W; }
  S.mark[s] = START; S.cost[s] = 0; S.hf[0] = 0; S.hk[0] = s;
  return { S, gap, room, keep, rooms: rooms || null, w, W, H, base: j0 * w + i0, E, ei: ei - i0, ej: ej - j0, rs: room[sj * w + si], re: room[ej * w + ei], lean, limit, size: 1, count: 0, toll, dk, dm };
}

export function soften(Q: Search, x: number, y: number) { Q.S.mark[y * Q.W + x] |= SOFT; }

export function expand(Q: Search, pause: boolean): number {
  const S = Q.S, gap = Q.gap, room = Q.room, keep = Q.keep, rooms = Q.rooms, w = Q.w, W = Q.W, W1 = W - 1, H1 = Q.H - 1, base = Q.base;
  const E = Q.E, ei = Q.ei, ej = Q.ej, rs = Q.rs, re = Q.re, lean = Q.lean, limit = Q.limit, toll = Q.toll, dk = Q.dk, dm = Q.dm;
  const cost = S.cost, mark = S.mark;
  let hf = S.hf, hk = S.hk, size = Q.size, count = Q.count, out = 0;
  const stop = pause ? count + SLICE : Infinity;
  while (count < stop) {
    if (!size || count > limit) { out = -1; break; }
    const q = hk[0], f = hf[--size], last = hk[size];
    if (size) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= size) break;
        let fc = hf[c];
        if (c + 1 < size && hf[c + 1] < fc) fc = hf[++c];
        if (fc >= f) break;
        hf[i] = fc; hk[i] = hk[c]; i = c;
      }
      hf[i] = f; hk[i] = last;
    }
    if (q === E) { out = 1; break; }
    const mq = mark[q];
    if (mq & SHUT) continue;
    mark[q] = mq | SHUT;
    count++;
    if (size + 8 > hf.length) {
      const nf = new Float64Array(hf.length * 2), nk = new Int32Array(hf.length * 2);
      nf.set(hf); nk.set(hk); hf = S.hf = nf; hk = S.hk = nk;
    }
    const c0 = cost[q], c1 = c0 + 1, c2 = c0 + 1.414, qj = (q / W) | 0, qi = q - qj * W, k = base + qj * w + qi;
    const rim = qi === 0 || qi === W1 || qj === 0 || qj === H1;
    for (let d = 0; d < 8; d++) {
      const di = DI[d], dj = DJ[d], x = qi + di, y = qj + dj;
      if (rim && (x < 0 || x > W1 || y < 0 || y > H1)) continue;
      const m = q + dm[d], mm = mark[m];
      if (mm & SHUT) continue;
      const t = k + dk[d], g = gap[t];
      if (!g) continue;
      let c = c1;
      if (d > 3) { if (!gap[k + di] || !gap[k + dj * w]) continue; c = c2; }
      if (rooms !== null) { const rt = room[t]; if (rt !== room[k] && rt !== rs && rt !== re && !rooms(rt)) continue; }
      c += toll[g];
      if (mm & SOFT) c += 6;
      if (keep !== null && keep[t]) c += 2;
      if ((mm & STEP) !== 0 && c >= cost[m]) continue;
      mark[m] = (mm & SOFT) | (d + 1); cost[m] = c;
      const ax = x > ei ? x - ei : ei - x, ay = y > ej ? y - ej : ej - y;
      const e = c + lean * ((ax > ay ? ax : ay) + 0.414 * (ax > ay ? ay : ax));
      let i = size++;
      while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= e) break; hf[i] = hf[p]; hk[i] = hk[p]; i = p; }
      hf[i] = e; hk[i] = m;
    }
  }
  Q.size = size; Q.count = count;
  return out;
}

export function trail(Q: Search): Int32Array {
  const mark = Q.S.mark, W = Q.W, w = Q.w, base = Q.base, dm = Q.dm;
  let n = 1;
  for (let q = Q.E, d = mark[q] & STEP; d !== START; d = mark[q] & STEP) { q -= dm[d - 1]; n++; }
  const out = new Int32Array(n);
  for (let q = Q.E, i = n - 1; i >= 0; i--) {
    const qj = (q / W) | 0;
    out[i] = base + qj * w + (q - qj * W);
    const d = mark[q] & STEP;
    if (d !== START) q -= dm[d - 1];
  }
  return out;
}
