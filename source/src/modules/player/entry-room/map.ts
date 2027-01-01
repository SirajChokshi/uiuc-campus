import type { V3 } from '../../../core/physics.ts';
import type { Probe } from './probe.ts';

const CELL = 0.35;
const N = 80, SIZE = N * N, HALF = N / 2;
const ROOMY = 2.4;
const DI = [1, 0, -1, 0], DJ = [0, 1, 0, -1], STEP = [1, N, -1, -N], BACK = [4, 8, 1, 2];
const SLANTS = [[1, 0], [0.92, 0.39], [0.92, -0.39]];
const DIAG = [[0, 1], [0, 3], [2, 1], [2, 3]];

export class FloorMap {
  private P: Probe;
  private ox = 0; private oz = 0;
  private known = new Uint8Array(SIZE);
  private link = new Uint8Array(SIZE); private tried = new Uint8Array(SIZE);
  private y = new Float32Array(SIZE);
  private clear = new Float32Array(SIZE);
  private cost = new Float32Array(SIZE);
  private next = new Int32Array(SIZE);
  private barred = new Uint8Array(SIZE);
  private queue: number[] = []; private head = 0;
  private parked: number[] = [];
  private heapK = new Int32Array(SIZE * 4); private heapC = new Float32Array(SIZE * 4); private heapN = 0;
  private stale = false; private grown = false; private since = 0;
  private lost = 0; private reach = 0; private cx = 0; private cz = 0;
  root = -1;
  live = false;

  constructor(P: Probe) { this.P = P; }

  reset() { this.live = false; this.root = -1; }

  private start(at: V3) {
    const y = this.P.floor(at.x, at.y, at.z, 0.5, 0.6);
    if (y === undefined) return false;
    this.ox = Math.round(at.x / CELL) * CELL - HALF * CELL; this.oz = Math.round(at.z / CELL) * CELL - HALF * CELL;
    this.known.fill(0); this.link.fill(0); this.tried.fill(0); this.barred.fill(0); this.barFor = 0; this.clear.fill(0); this.cost.fill(Infinity); this.next.fill(-1);
    this.queue = []; this.head = 0; this.parked = []; this.reach = 0; this.root = -1;
    this.live = true;
    return this.seed(at, y);
  }
  private seed(at: V3, y: number) {
    const k = this.index(at.x, at.z);
    if (k < 0) return false;
    if (!this.P.open(at.x, y, at.z, this.x(k), y, this.z(k))) {
      this.ox = at.x - HALF * CELL; this.oz = at.z - HALF * CELL;
    }
    this.add(k, y);
    return true;
  }
  private add(k: number, y: number) { this.known[k] = 1; this.y[k] = y; this.queue.push(k); }

  index(x: number, z: number) {
    const i = Math.round((x - this.ox) / CELL), j = Math.round((z - this.oz) / CELL);
    return i < 1 || j < 1 || i >= N - 1 || j >= N - 1 ? -1 : j * N + i;
  }
  x(k: number) { return this.ox + (k % N) * CELL; }
  z(k: number) { return this.oz + Math.floor(k / N) * CELL; }
  height(k: number) { return this.y[k]; }
  get growing() { return this.head < this.queue.length; }

  update(me: V3, reach: number, budget: number, dt: number, seek?: V3) {
    const mx = this.ox + HALF * CELL, mz = this.oz + HALF * CELL;
    if (this.live && (Math.abs(me.x - mx) > 6 || Math.abs(me.z - mz) > 6)) this.live = false;
    if (this.live) {
      this.lost = this.near(me) < 0 && !this.growing ? this.lost + dt : 0;
      if (this.lost > 0.6) { this.live = false; this.lost = 0; }
    }
    if (!this.live && !this.start(me)) { this.live = false; return; }
    const moved = Math.hypot(me.x - this.cx, me.z - this.cz) > 2;
    if (reach > this.reach + 0.5 || moved || !this.reach) {
      this.reach = moved ? reach : Math.max(reach, this.reach);
      this.cx = me.x; this.cz = me.z;
      if (this.parked.length) { this.queue = this.queue.slice(this.head).concat(this.parked); this.head = 0; this.parked = []; }
    }
    const was = this.growing;
    if (seek && this.growing) {
      const todo = this.queue.slice(this.head), key = (k: number) => Math.hypot(this.x(k) - seek.x, this.z(k) - seek.z);
      this.heapN = 0;
      for (const k of todo) this.push(k, key(k));
      this.queue = []; this.head = 0;
      for (let n = 0; n < budget && this.heapN;) {
        const k = this.pop();
        if (Math.hypot(this.x(k) - this.cx, this.z(k) - this.cz) > this.reach) { this.parked.push(k); continue; }
        n += this.grow(k); this.grown = true;
        for (const m of this.queue) this.push(m, key(m));
        this.queue.length = 0;
      }
      for (let i = 0; i < this.heapN; i++) this.queue.push(this.heapK[i]);
      this.heapN = 0; budget = 0;
      if (this.near(seek) >= 0) this.since = 1;
    }
    for (let n = 0; n < budget && this.head < this.queue.length;) {
      const k = this.queue[this.head++];
      if (Math.hypot(this.x(k) - this.cx, this.z(k) - this.cz) > this.reach) { this.parked.push(k); continue; }
      n += this.grow(k);
      this.grown = true;
    }
    if (!this.growing && this.head) { this.queue = []; this.head = 0; }
    this.since += dt;
    if (this.barFor > 0 && (this.barFor -= dt) <= 0) { this.barred.fill(0); this.stale = true; }
    const k = this.near(me);
    if (k !== this.root && k >= 0) this.stale = true;
    if ((this.stale || this.grown) && (this.since > 0.2 || this.root < 0 || (was && !this.growing))) {
      if (this.grown) this.measure();
      this.flow(k >= 0 ? k : this.root);
      this.stale = this.grown = false; this.since = 0;
    }
  }

  private grow(k: number) {
    const P = this.P, x = this.x(k), y = this.y[k], z = this.z(k);
    let work = 0;
    for (let d = 0; d < 4; d++) {
      const bit = 1 << d;
      if (this.tried[k] & bit) continue;
      const m = k + STEP[d], nx = x + DI[d] * CELL, nz = z + DJ[d] * CELL;
      this.tried[k] |= bit;
      const i = m % N, j = (m - i) / N;
      if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) continue;
      this.tried[m] |= BACK[d];
      work++;
      const ny = this.known[m] ? this.y[m] : P.floor(nx, y, nz);
      if (ny === undefined || Math.abs(ny - y) > 0.36 || !P.open(x, y, z, nx, ny, nz)) continue;
      this.link[k] |= bit; this.link[m] |= BACK[d];
      if (!this.known[m]) this.add(m, ny);
    }
    return work;
  }

  private measure() {
    const C = this.clear, L = this.link, K = this.known, T = this.tried;
    for (let k = 0; k < SIZE; k++) {
      if (!K[k]) { C[k] = ROOMY; continue; }
      C[k] = (T[k] & ~L[k]) !== 0 && this.inner(k) ? CELL / 2 : ROOMY;
    }
    const D = CELL * Math.SQRT2;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i;
      if (!K[k]) continue;
      let c = C[k];
      if (L[k] & 4) c = Math.min(c, C[k - 1] + CELL);
      if (L[k] & 8) c = Math.min(c, C[k - N] + CELL);
      if ((L[k] & 12) === 12) c = Math.min(c, C[k - N - 1] + D);
      if ((L[k] & 9) === 9) c = Math.min(c, C[k - N + 1] + D);
      C[k] = c;
    }
    for (let j = N - 2; j > 0; j--) for (let i = N - 2; i > 0; i--) {
      const k = j * N + i;
      if (!K[k]) continue;
      let c = C[k];
      if (L[k] & 1) c = Math.min(c, C[k + 1] + CELL);
      if (L[k] & 2) c = Math.min(c, C[k + N] + CELL);
      if ((L[k] & 3) === 3) c = Math.min(c, C[k + N + 1] + D);
      if ((L[k] & 6) === 6) c = Math.min(c, C[k + N - 1] + D);
      C[k] = c;
    }
  }
  private inner(k: number) { const i = k % N, j = (k - i) / N; return i > 1 && j > 1 && i < N - 2 && j < N - 2; }

  private diag(k: number, a: number, b: number) {
    const A = 1 << a, B = 1 << b, L = this.link;
    return (L[k] & A) && (L[k] & B) && (L[k + STEP[a]] & B) && (L[k + STEP[b]] & A) ? k + STEP[a] + STEP[b] : -1;
  }

  private flow(root: number) {
    this.root = root;
    const C = this.cost, X = this.next;
    C.fill(Infinity); X.fill(-1);
    if (root < 0) return;
    this.heapN = 0; C[root] = 0; this.push(root, 0);
    while (this.heapN) {
      const c = this.heapC[0], k = this.pop();
      if (c > C[k]) continue;
      for (let d = 0; d < 4; d++) if (this.link[k] & (1 << d)) this.relax(k, k + STEP[d], c, CELL);
      for (let d = 0; d < 4; d++) { const m = this.diag(k, DIAG[d][0], DIAG[d][1]); if (m >= 0) this.relax(k, m, c, CELL * Math.SQRT2); }
    }
  }
  private relax(k: number, m: number, c: number, len: number) {
    const tight = this.clear[m] < 0.4 ? 1.5 : 1;
    const v = Math.fround(c + len * tight + (this.barred[m] ? 4 : 0));
    if (v < this.cost[m]) { this.cost[m] = v; this.next[m] = k; this.push(m, v); }
  }
  private push(k: number, c: number) {
    const K = this.heapK, C = this.heapC;
    if (this.heapN >= K.length) return;
    let i = this.heapN++;
    while (i > 0) { const p = (i - 1) >> 1; if (C[p] <= c) break; K[i] = K[p]; C[i] = C[p]; i = p; }
    K[i] = k; C[i] = c;
  }
  private pop() {
    const K = this.heapK, C = this.heapC, top = K[0], n = --this.heapN, k = K[n], c = C[n];
    let i = 0;
    for (;;) {
      let m = i * 2 + 1;
      if (m >= n) break;
      if (m + 1 < n && C[m + 1] < C[m]) m++;
      if (C[m] >= c) break;
      K[i] = K[m]; C[i] = C[m]; i = m;
    }
    K[i] = k; C[i] = c;
    return top;
  }

  near(p: V3) {
    if (!this.live) return -1;
    const k = this.index(p.x, p.z);
    if (k < 0) return -1;
    const fits = (m: number) => this.known[m] === 1 && Math.abs(this.y[m] - p.y) < 0.6;
    if (fits(k) && (this.link[k] === 15 || this.P.open(p.x, p.y, p.z, this.x(k), this.y[k], this.z(k)))) return k;
    let best = -1, bd = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const m = k + dj * N + di;
      if (m === k || !fits(m) || !this.inner(m)) continue;
      const d = Math.hypot(this.x(m) - p.x, this.z(m) - p.z);
      if (d < bd && this.P.open(p.x, p.y, p.z, this.x(m), this.y[m], this.z(m))) { bd = d; best = m; }
    }
    return best;
  }

  bar(x: number, z: number, r = 0.5) {
    const k = this.index(x, z), n = Math.ceil(r / CELL);
    if (k < 0) return;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const m = this.index(this.x(k) + i * CELL, this.z(k) + j * CELL);
      if (m >= 0 && this.known[m] && m !== this.root && Math.hypot(this.x(m) - x, this.z(m) - z) <= r) this.barred[m] = 1;
    }
    this.barFor = 8; this.stale = true; this.since = 1;
  }
  private barFor = 0;
  crosses(ax: number, az: number, bx: number, bz: number) {
    if (this.barFor <= 0) return false;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.5));
    for (let s = 1; s < n; s++) { const k = this.index(ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n); if (k >= 0 && this.barred[k]) return true; }
    return false;
  }

  room(k: number) { return k < 0 ? 0 : this.clear[k]; }
  air(k: number, most = 2.4) {
    let s = 0;
    for (let d = 0; d < 8; d++) { const a = (d * Math.PI) / 4; s += this.run(k, Math.cos(a), Math.sin(a), most); }
    return s / 8;
  }
  breadth(k: number) {
    if (k < 0) return 5;
    let least = 5;
    for (let d = 0; d < 4; d++) {
      const a = (d * Math.PI) / 4, dx = Math.cos(a), dz = Math.sin(a);
      least = Math.min(least, this.run(k, dx, dz, 5) + this.run(k, -dx, -dz, 5) + CELL * 0.5);
    }
    return least;
  }
  reaches(k: number) { return k >= 0 && this.cost[k] < Infinity; }
  step(k: number) { return this.next[k]; }

  length(k: number) {
    let s = 0;
    for (let n = 0; n < 400 && this.next[k] >= 0; n++) { const m = this.next[k]; s += Math.abs(m - k) === 1 || Math.abs(m - k) === N ? CELL : CELL * Math.SQRT2; k = m; }
    return s;
  }

  joins(ax: number, az: number, bx: number, bz: number, room = 0) {
    let k = this.index(ax, az);
    const end = this.index(bx, bz);
    if (k < 0 || end < 0 || !this.known[k] || !this.known[end]) return false;
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), n = Math.ceil(l / (CELL * 0.4));
    for (let s = 1; s <= n; s++) {
      const m = this.index(ax + (dx * s) / n, az + (dz * s) / n);
      if (m === k) continue;
      if (!this.linked(k, m)) return false;
      if (room > 0 && m !== end && this.clear[m] < room) return false;
      if (this.barred[m]) return false;
      k = m;
    }
    return true;
  }
  private linked(k: number, m: number) {
    const di = (m % N) - (k % N), dj = Math.floor(m / N) - Math.floor(k / N);
    if (Math.abs(di) > 1 || Math.abs(dj) > 1) return false;
    const a = di > 0 ? 0 : 2, b = dj > 0 ? 1 : 3;
    if (!dj) return !!(this.link[k] & (1 << a));
    if (!di) return !!(this.link[k] & (1 << b));
    return this.diag(k, a, b) >= 0;
  }

  across(k: number, dx: number, dz: number, most = 2) {
    let least = 9;
    for (const [c, s] of SLANTS) {
      const x = -dz * c - dx * s, z = dx * c - dz * s;
      least = Math.min(least, this.run(k, x, z, most) + this.run(k, -x, -z, most) + CELL * 0.25);
    }
    return least;
  }
  run(k: number, dx: number, dz: number, most: number) {
    const x = this.x(k), z = this.z(k);
    let at = k, gone = 0;
    for (let s = CELL * 0.5; s <= most; s += CELL * 0.5) {
      const m = this.index(x + dx * s, z + dz * s);
      if (m < 0) return most;
      if (m !== at) {
        if (!this.known[m]) return this.tried[at] === 15 ? gone : most;
        if (!this.linked(at, m)) return gone;
        at = m;
      }
      gone = s;
    }
    return most;
  }

  around(from: number, most: number, see: (k: number, walked: number) => void) {
    if (from < 0) return;
    const q = this.scan, w = this.walked, mark = this.mark, id = ++this.scanId;
    let n = 0; q[n++] = from; w[from] = 0; mark[from] = id;
    for (let h = 0; h < n; h++) {
      const k = q[h];
      see(k, w[k]);
      if (w[k] + CELL > most) continue;
      for (let d = 0; d < 4; d++) {
        if (!(this.link[k] & (1 << d))) continue;
        const m = k + STEP[d];
        if (mark[m] === id) continue;
        mark[m] = id; w[m] = w[k] + CELL; q[n++] = m;
      }
    }
  }
  private scan = new Int32Array(SIZE); private walked = new Float32Array(SIZE); private mark = new Int32Array(SIZE); private scanId = 0;
}
