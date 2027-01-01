import type { Road, XZ } from '../../../core/data.ts';

export interface Edge { to: number; len: number; cost: number }
export interface GNode { at: XZ; width: number; edges: Edge[]; comp: number }

class Scratch {
  C = new Float64Array(0); L = new Float64Array(0); order = new Int32Array(0);
  hc = new Float64Array(1024); hn = new Int32Array(1024); size = 0;
  fit(n: number) {
    if (this.C.length >= n) return;
    this.C = new Float64Array(n).fill(Infinity); this.L = new Float64Array(n); this.order = new Int32Array(n);
  }
  push(c: number, n: number) {
    if (this.size === this.hc.length) {
      const hc = new Float64Array(this.size * 2), hn = new Int32Array(this.size * 2);
      hc.set(this.hc); hn.set(this.hn); this.hc = hc; this.hn = hn;
    }
    const hc = this.hc, hn = this.hn;
    let i = this.size++;
    while (i > 0) { const p = (i - 1) >> 1; if (hc[p] <= c) break; hc[i] = hc[p]; hn[i] = hn[p]; i = p; }
    hc[i] = c; hn[i] = n;
  }
  top = 0;
  pop() {
    const hc = this.hc, hn = this.hn, top = hn[0];
    this.top = hc[0];
    const n = --this.size;
    if (n) {
      const c = hc[n], v = hn[n];
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= n) break;
        if (k + 1 < n && hc[k + 1] < hc[k]) k++;
        if (hc[k] >= c) break;
        hc[i] = hc[k]; hn[i] = hn[k]; i = k;
      }
      hc[i] = c; hn[i] = v;
    }
    return top;
  }
}

class Pairs {
  private a: Int32Array; private b: Int32Array; private v: Int32Array; private mask: number; private n = 0;
  constructor(cap = 1024) { let s = 16; while (s < cap * 2) s *= 2; this.a = new Int32Array(s); this.b = new Int32Array(s); this.v = new Int32Array(s).fill(-1); this.mask = s - 1; }
  private slot(a: number, b: number) {
    let h = Math.imul(a ^ Math.imul(b, 0x85ebca6b), 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = (h ^ (h >>> 15)) & this.mask;
    while (this.v[h] >= 0 && (this.a[h] !== a || this.b[h] !== b)) h = (h + 1) & this.mask;
    return h;
  }
  get(a: number, b: number) { return this.v[this.slot(a, b)]; }
  set(a: number, b: number, v: number) {
    if ((this.n + 1) * 2 > this.v.length) {
      const A = this.a, B = this.b, V = this.v, s = V.length * 2;
      this.a = new Int32Array(s); this.b = new Int32Array(s); this.v = new Int32Array(s).fill(-1); this.mask = s - 1;
      for (let i = 0; i < V.length; i++) if (V[i] >= 0) { const h = this.slot(A[i], B[i]); this.a[h] = A[i]; this.b[h] = B[i]; this.v[h] = V[i]; }
    }
    const h = this.slot(a, b);
    if (this.v[h] < 0) this.n++;
    this.a[h] = a; this.b[h] = b; this.v[h] = v;
  }
}

export class Topology {
    xz = new Float64Array(0);
    lens = new Float64Array(0);
  readonly scratch = new Scratch();
  private graphs: Flat[] = [];
  private points = 0; private links = 0;

  adopt(f: Flat) {
    const N = f.n, E = f.to.length;
    const bits = new Int32Array(2), num = new Float64Array(bits.buffer);
    const cap = this.points + N, xz = new Float64Array(cap * 2), same = new Int32Array(cap).fill(-1), byPlace = new Pairs(cap);
    xz.set(this.xz.subarray(0, this.points * 2));
    const keyA = (x: number) => { num[0] = x + 0; return bits[0] ^ Math.imul(bits[1], 31); };
    const keyB = (z: number) => { num[0] = z + 0; return bits[0] ^ Math.imul(bits[1], 17); };
    for (let k = 0; k < this.points; k++) { const a = keyA(xz[k * 2]), b = keyB(xz[k * 2 + 1]); same[k] = byPlace.get(a, b); byPlace.set(a, b, k); }
    const pt = f.pt;
    for (let i = 0; i < N; i++) {
      const x = f.xz[i * 2], z = f.xz[i * 2 + 1], a = keyA(x), b = keyB(z), head = byPlace.get(a, b);
      let k = head;
      while (k >= 0 && !(xz[k * 2] === x && xz[k * 2 + 1] === z)) k = same[k];
      if (k < 0) { k = this.points++; xz[k * 2] = x; xz[k * 2 + 1] = z; same[k] = head; byPlace.set(a, b, k); }
      pt[i] = k;
    }
    const byPair = new Pairs(this.links + E), lens = new Float64Array(this.links + E);
    lens.set(this.lens.subarray(0, this.links));
    for (const g of this.graphs) for (let i = 0; i < g.n; i++) {
      const p = g.pt[i];
      for (let e = g.first[i]; e < g.first[i + 1]; e++) { const q = g.pt[g.to[e]]; if (p < q) byPair.set(p, q, g.link[e]); else byPair.set(q, p, g.link[e]); }
    }
    for (let i = 0; i < N; i++) {
      const p = pt[i];
      for (let e = f.first[i]; e < f.first[i + 1]; e++) {
        const q = pt[f.to[e]], a = p < q ? p : q, b = p < q ? q : p;
        let l = byPair.get(a, b);
        if (l < 0) { l = this.links++; byPair.set(a, b, l); lens[l] = f.lens[e]; }
        f.link[e] = l;
      }
    }
    this.xz = xz.slice(0, this.points * 2); this.lens = lens.slice(0, this.links);
    f.scratch = this.scratch;
    this.graphs.push(f);
    for (const g of this.graphs) { g.xz = this.xz; g.lens = this.lens; }
  }
}

export class Flat {
  n = 0;
  at: XZ[] = [];
    pt: Int32Array = new Int32Array(0);
  xz: Float64Array = new Float64Array(0);
  width: Float64Array = new Float64Array(0);
  comp: Int32Array = new Int32Array(0);
  first: Int32Array = new Int32Array(1);
  to: Int32Array = new Int32Array(0);
    link: Int32Array = new Int32Array(0);
  lens: Float64Array = new Float64Array(0);
    w: Uint16Array | Uint32Array = new Uint16Array(0);
  weights: Float64Array = new Float64Array(0);
    costs: Float64Array | null = null;
  scratch = new Scratch();

  len(e: number) { return this.lens[this.link[e]]; }
  cost(e: number) { return this.costs ? this.costs[e] : this.lens[this.link[e]] * this.weights[this.w[e]]; }
  x(i: number) { return this.xz[this.pt[i] * 2]; }
  z(i: number) { return this.xz[this.pt[i] * 2 + 1]; }
}

const identity = (n: number) => { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = i; return a; };

export function build(roads: Road[], weigh: (r: Road) => number, oneway: boolean): { f: Flat; best: number | undefined } {
  const usable: Road[] = [], wts: number[] = [];
  let guess = 16;
  for (const r of roads) if (r.points.length > 1) { const w = weigh(r); if (w > 0) { usable.push(r); wts.push(w); guess += r.points.length; } }
  const at: XZ[] = [];
  const X = new Float64Array(guess), Z = new Float64Array(guess), W = new Float64Array(guess); let N = 0;
  const cell = new Pairs(guess), snap = new Pairs(guess), older = new Int32Array(guess);
  const node = (p: XZ, width: number) => {
    const x = p[0], z = p[1], ka = Math.round(x * 2), kb = Math.round(z * 2);
    let i = cell.get(ka, kb);
    if (i < 0) {
      const i0 = Math.floor((x - 0.81) / 2), i1 = Math.floor((x + 0.81) / 2), j0 = Math.floor((z - 0.81) / 2), j1 = Math.floor((z + 0.81) / 2);
      let ra = 0, rb = 0;
      for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
        for (let j = snap.get(a, b); j >= 0; j = older[j]) {
          const dx = X[j] - x, dz = Z[j] - z;
          if (dx < 0.81 && dx > -0.81 && dz < 0.81 && dz > -0.81 && Math.hypot(dx, dz) < 0.8) {
            const ca = Math.floor(X[j] / 8), cb = Math.floor(Z[j] / 8);
            if (i < 0 || ca < ra || (ca === ra && (cb < rb || (cb === rb && j < i)))) { i = j; ra = ca; rb = cb; }
          }
        }
      }
      if (i < 0) {
        i = N++; at.push(p); X[i] = x; Z[i] = z; W[i] = width;
        const a = Math.floor(x / 2), b = Math.floor(z / 2);
        older[i] = snap.get(a, b); snap.set(a, b, i);
      }
      cell.set(ka, kb, i);
    }
    W[i] = Math.max(W[i], width);
    return i;
  };

  let cap = guess * 3, E = 0;
  let from = new Int32Array(cap), into = new Int32Array(cap), len = new Float64Array(cap), wt = new Int32Array(cap);
  const palette: number[] = [], pal = new Map<number, number>();
  let lastW = NaN, lastQ = 0;
  const grow = () => {
    cap *= 2;
    const g = (a: Int32Array) => { const b = new Int32Array(cap); b.set(a); return b; };
    from = g(from); into = g(into); wt = g(wt);
    const l = new Float64Array(cap); l.set(len); len = l;
  };
  const link = (a: number, b: number, w: number, one: boolean) => {
    if (a === b) return;
    const l = Math.hypot(X[a] - X[b], Z[a] - Z[b]);
    if (w !== lastW) { let q = pal.get(w); if (q === undefined) pal.set(w, (q = palette.push(w) - 1)); lastQ = q; lastW = w; }
    if (E + 2 > cap) grow();
    from[E] = a; into[E] = b; len[E] = l; wt[E++] = lastQ;
    if (!one) { from[E] = b; into[E] = a; len[E] = l; wt[E++] = lastQ; }
  };

  const ends = new Int32Array(usable.length * 2), ids = new Map<string, number>();
  let ne = 0;
  const join = (id: string | undefined, n: number) => {
    ends[ne++] = n;
    if (!id) return;
    const o = ids.get(id);
    if (o === undefined) ids.set(id, n);
    else if (Math.hypot(X[o] - X[n], Z[o] - Z[n]) < 30) link(o, n, 1, false);
  };
  for (const r of usable) {
    join(r.from, node(r.points[0], r.width));
    join(r.to, node(r.points[r.points.length - 1], r.width));
  }
  const stamp = new Int32Array(N).fill(-1);
  let gi0 = Infinity, gj0 = Infinity, gi1 = -Infinity, gj1 = -Infinity;
  for (let n = 0; n < N; n++) {
    const a = Math.floor((X[n] - 2) / 40), b = Math.floor((Z[n] - 2) / 40), c = Math.floor((X[n] + 2) / 40), d = Math.floor((Z[n] + 2) / 40);
    if (a < gi0) gi0 = a; if (b < gj0) gj0 = b; if (c > gi1) gi1 = c; if (d > gj1) gj1 = d;
  }
  const gw = N ? gi1 - gi0 + 1 : 0, gh = N ? gj1 - gj0 + 1 : 0, gStart = new Int32Array(gw * gh + 1);
  const uniq: number[] = [];
  for (let k = 0; k < ne; k++) { const n = ends[k]; if (stamp[n] !== 0) { stamp[n] = 0; uniq.push(n); } }
  const spread = (fn: (c: number, n: number) => void) => {
    for (const n of uniq) {
      const x = X[n], z = Z[n];
      for (let a = Math.floor((x - 2) / 40); a <= Math.floor((x + 2) / 40); a++) for (let b = Math.floor((z - 2) / 40); b <= Math.floor((z + 2) / 40); b++) fn((a - gi0) * gh + b - gj0, n);
    }
  };
  spread((c) => { gStart[c + 1]++; });
  for (let c = 0; c < gw * gh; c++) gStart[c + 1] += gStart[c];
  const gFill = gStart.slice(0, gw * gh), gItem = new Int32Array(gStart[gw * gh]);
  spread((c, n) => { gItem[gFill[c]++] = n; });
  let round = 0;
  const mt: number[] = [], mn: number[] = [];
  for (let u = 0; u < usable.length; u++) {
    const r = usable[u], w = wts[u], one = oneway && r.oneway, tol = Math.min(3, Math.max(1.2, r.width / 3)), pts = r.points, last = pts.length - 1;
    let prev = ends[u * 2];
    for (let i = 1; i <= last; i++) {
      const ax = pts[i - 1][0], az = pts[i - 1][1], bx = pts[i][0], bz = pts[i][1], l = Math.hypot(ax - bx, az - bz);
      const next = i === last ? ends[u * 2 + 1] : node(pts[i], r.width);
      if (l > 4) {
        const minX = ax < bx ? ax : bx, maxX = ax > bx ? ax : bx, minZ = az < bz ? az : bz, maxZ = az > bz ? az : bz;
        const cx = (ax + bx) / 2, cz = (az + bz) / 2, rad = Math.max(maxX - minX, maxZ - minZ) / 2;
        const i0 = Math.floor((cx - rad) / 40), i1 = Math.floor((cx + rad) / 40), j0 = Math.floor((cz - rad) / 40), j1 = Math.floor((cz + rad) / 40);
        const lo0 = Math.max(i0, gi0, Math.floor((minX - tol - 2) / 40)), hi0 = Math.min(i1, gi1, Math.floor((maxX + tol + 2) / 40));
        const lo1 = Math.max(j0, gj0, Math.floor((minZ - tol - 2) / 40)), hi1 = Math.min(j1, gj1, Math.floor((maxZ + tol + 2) / 40));
        let m = 0; round++;
        const bx0 = minX - tol - 0.01, bx1 = maxX + tol + 0.01, bz0 = minZ - tol - 0.01, bz1 = maxZ + tol + 0.01;
        if (lo1 <= hi1) for (let ci = lo0; ci <= hi0; ci++) {
          const col = (ci - gi0) * gh - gj0;
          for (let k = gStart[col + lo1], stop = gStart[col + hi1 + 1]; k < stop; k++) {
            const n = gItem[k], nx = X[n], nz = Z[n];
            if (nx < bx0 || nx > bx1 || nz < bz0 || nz > bz1) continue;
            if (n === prev || n === next || stamp[n] === round) continue;
            stamp[n] = round;
            const px = nx - ax, pz = nz - az, t = (px * (bx - ax) + pz * (bz - az)) / l;
            if (t < 1 || t > l - 1) continue;
            if (Math.abs(px * (bz - az) - pz * (bx - ax)) / l <= tol) {
              let q = m++;
              while (q > 0 && mt[q - 1] > t) { mt[q] = mt[q - 1]; mn[q] = mn[q - 1]; q--; }
              mt[q] = t; mn[q] = n;
            }
          }
        }
        if (m) {
          for (let k = 1; k < m; k++) if (mt[k] === mt[k - 1]) {
            const rank = new Map<number, number>();
            for (let ci = Math.max(i0, gi0); ci <= Math.min(i1, gi1); ci++) for (let cj = Math.max(j0, gj0); cj <= Math.min(j1, gj1); cj++) { const c0 = (ci - gi0) * gh + cj - gj0; for (let c = gStart[c0]; c < gStart[c0 + 1]; c++) if (!rank.has(gItem[c])) rank.set(gItem[c], rank.size); }
            const all = mt.slice(0, m).map((t, q) => [t, mn[q]]).sort((u, v) => u[0] - v[0] || rank.get(u[1])! - rank.get(v[1])!);
            all.forEach(([t, n], q) => { mt[q] = t; mn[q] = n; });
            break;
          }
          for (let k = 0; k < m; k++) { link(prev, mn[k], w, one); prev = mn[k]; }
        }
      }
      link(prev, next, w, one);
      prev = next;
    }
  }

  const f = new Flat();
  f.n = N; f.at = at; f.pt = identity(N); f.xz = new Float64Array(N * 2); f.width = W.slice(0, N);
  for (let i = 0; i < N; i++) { f.xz[i * 2] = X[i]; f.xz[i * 2 + 1] = Z[i]; }
  const first = (f.first = new Int32Array(N + 1));
  for (let e = 0; e < E; e++) first[from[e] + 1]++;
  for (let i = 0; i < N; i++) first[i + 1] += first[i];
  const fill = first.slice(0, N);
  f.to = new Int32Array(E); f.link = identity(E); f.lens = new Float64Array(E);
  f.w = palette.length < 65536 ? new Uint16Array(E) : new Uint32Array(E); f.weights = Float64Array.from(palette);
  for (let e = 0; e < E; e++) { const k = fill[from[e]]++; f.to[k] = into[e]; f.lens[k] = len[e]; f.w[k] = wt[e]; }

  const parent = identity(N);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < N; i++) for (let e = first[i]; e < first[i + 1]; e++) parent[find(i)] = find(f.to[e]);
  const comp = (f.comp = new Int32Array(N)), size = new Float64Array(N), met: number[] = [], seen = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const c = (comp[i] = find(i));
    let s = 0; for (let e = first[i]; e < first[i + 1]; e++) s += f.lens[e];
    if (!seen[c]) { seen[c] = 1; met.push(c); }
    size[c] += s;
  }
  let best: number | undefined;
  for (const c of met) if (best === undefined || size[c] > size[best]) best = c;
  return { f, best };
}

export class Grid {
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private start: Int32Array; private items: Int32Array;
  readonly main: Int32Array;
  private f: Flat;
  constructor(f: Flat, best: number | undefined) {
    this.f = f;
    const main: number[] = [];
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (let i = 0; i < f.n; i++) {
      if (f.comp[i] !== best || f.first[i] === f.first[i + 1]) continue;
      main.push(i);
      const a = Math.floor(f.x(i) / 40), b = Math.floor(f.z(i) / 40);
      if (a < i0) i0 = a; if (a > i1) i1 = a; if (b < j0) j0 = b; if (b > j1) j1 = b;
    }
    this.main = this.items = Int32Array.from(main);
    if (!main.length) { this.start = new Int32Array(1); return; }
    this.i0 = i0; this.j0 = j0; this.w = i1 - i0 + 1; this.h = j1 - j0 + 1;
    const cells = this.w * this.h, start = (this.start = new Int32Array(cells + 1)), of = new Int32Array(main.length);
    for (let k = 0; k < main.length; k++) { const i = main[k]; of[k] = (Math.floor(f.x(i) / 40) - i0) * this.h + (Math.floor(f.z(i) / 40) - j0); start[of[k] + 1]++; }
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    const fill = start.slice(0, cells); this.items = new Int32Array(main.length);
    for (let k = 0; k < main.length; k++) this.items[fill[of[k]]++] = main[k];
  }

  nearest(p: XZ) {
    const { xz, pt } = this.f, x = p[0], z = p[1];
    for (let s = 0; s < 3; s++) {
      const r = s === 0 ? 60 : s === 1 ? 200 : 600;
      let best = -1, d = Infinity;
      if (this.main.length) {
        const a0 = Math.max(0, Math.floor((x - r) / 40) - this.i0), a1 = Math.min(this.w - 1, Math.floor((x + r) / 40) - this.i0);
        const b0 = Math.max(0, Math.floor((z - r) / 40) - this.j0), b1 = Math.min(this.h - 1, Math.floor((z + r) / 40) - this.j0);
        for (let a = a0; a <= a1; a++) {
          const c = a * this.h;
          for (let k = this.start[c + b0], end = b0 <= b1 ? this.start[c + b1 + 1] : k; k < end; k++) {
            const i = this.items[k], q = pt[i] * 2, e = Math.hypot(xz[q] - x, xz[q + 1] - z);
            if (e < d) { d = e; best = i; }
          }
        }
      }
      if (best >= 0 && d <= r) return best;
    }
    let best = -1, d = Infinity;
    for (let k = 0; k < this.main.length; k++) { const i = this.main[k], q = pt[i] * 2, e = Math.hypot(xz[q] - x, xz[q + 1] - z); if (e < d) { d = e; best = i; } }
    return best;
  }
}

export function search(f: Flat, start: number, limit: number, P: Int32Array, seen?: Set<number>, turnCost = 0): number {
  const S = f.scratch, { first, to, link, lens, w, weights, xz, pt, costs } = f;
  S.fit(f.n);
  const C = S.C, L = S.L, order = S.order;
  let m = 0;
  S.size = 0;
  C[start] = 0; L[start] = 0; order[m++] = start;
  S.push(0, start);
  while (S.size) {
    const i = S.pop(), c = S.top;
    if (c > C[i]) continue;
    for (let e = first[i], end = first[i + 1]; e < end; e++) {
      const t = to[e], l = lens[link[e]], cost = costs ? costs[e] : l * weights[w[e]];
      let bend = 0;
      const back = turnCost ? P[i] : -1;
      if (back >= 0) {
        const A = pt[back] * 2, B = pt[i] * 2, D = pt[t] * 2;
        const ux = xz[B] - xz[A], uz = xz[B + 1] - xz[A + 1];
        const dot = (ux * (xz[D] - xz[B]) + uz * (xz[D + 1] - xz[B + 1])) / ((Math.hypot(xz[A] - xz[B], xz[A + 1] - xz[B + 1]) * l) || 1);
        if (dot < 0.8) bend = turnCost * (1 - dot);
      }
      const nc = c + bend + cost * (seen?.has(t) ? 8 : 1), nl = L[i] + l;
      if (nl > limit || nc >= C[t]) continue;
      if (C[t] === Infinity) order[m++] = t;
      C[t] = nc; P[t] = i; L[t] = nl; S.push(nc, t);
    }
  }
  return m;
}

export function done(f: Flat, m: number) { const { C, order } = f.scratch; for (let k = 0; k < m; k++) C[order[k]] = Infinity; }


export class View {
  readonly f: Flat;
  private list: GNode[] | null = null;
  private cache: (Edge[] | undefined)[] = new Array(256);
  private cached = new Int32Array(256).fill(-1);
  constructor(f: Flat) { this.f = f; }

  get nodes(): GNode[] {
    if (!this.list) { const l: GNode[] = new Array(this.f.n); for (let i = 0; i < this.f.n; i++) l[i] = new NodeView(this, i); this.list = l; }
    return this.list;
  }

  plain(i: number): Edge[] {
    const f = this.f, a = f.first[i], b = f.first[i + 1], out: Edge[] = new Array(b - a);
    for (let e = a; e < b; e++) out[e - a] = { to: f.to[e], len: f.len(e), cost: f.cost(e) };
    return out;
  }

  edges(i: number): Edge[] {
    const k = i & 255;
    if (this.cached[k] === i) return this.cache[k]!;
    this.cached[k] = i;
    return (this.cache[k] = this.plain(i));
  }
}

const OWNER = Symbol('owner'), INDEX = Symbol('index');
class NodeView implements GNode {
  at: XZ;
  [OWNER]: View;
  [INDEX]: number;
  constructor(v: View, i: number) { this.at = v.f.at[i]; this[OWNER] = v; this[INDEX] = i; }
  get width() { return this[OWNER].f.width[this[INDEX]]; }
  get comp() { return this[OWNER].f.comp[this[INDEX]]; }
  get edges() { return this[OWNER].edges(this[INDEX]); }
}

export function searchOwn(f: Flat, nodes: GNode[], start: number, limit: number, P: Int32Array, seen?: Set<number>, turnCost = 0): number {
  const S = f.scratch;
  S.fit(nodes.length);
  const C = S.C, L = S.L, order = S.order;
  let m = 0;
  S.size = 0;
  C[start] = 0; L[start] = 0; order[m++] = start;
  S.push(0, start);
  while (S.size) {
    const i = S.pop(), c = S.top;
    if (c > C[i]) continue;
    const list = nodes[i].edges;
    for (let k = 0; k < list.length; k++) {
      const e = list[k], t = e.to, l = e.len;
      let bend = 0;
      const back = turnCost ? P[i] : -1;
      if (back >= 0) {
        const A = nodes[back].at, B = nodes[i].at, D = nodes[t].at;
        const dot = ((B[0] - A[0]) * (D[0] - B[0]) + (B[1] - A[1]) * (D[1] - B[1])) / ((Math.hypot(A[0] - B[0], A[1] - B[1]) * l) || 1);
        if (dot < 0.8) bend = turnCost * (1 - dot);
      }
      const nc = c + bend + e.cost * (seen?.has(t) ? 8 : 1), nl = L[i] + l;
      if (nl > limit || nc >= C[t]) continue;
      if (C[t] === Infinity) order[m++] = t;
      C[t] = nc; P[t] = i; L[t] = nl; S.push(nc, t);
    }
  }
  return m;
}
