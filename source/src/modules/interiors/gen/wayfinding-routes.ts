import type { XZ } from '../../../core/data.ts';
import { Grid, clamp } from '../geom.ts';
import type { Plan } from '../plan.ts';

export interface Field { cost: Int32Array;   next: Int32Array;   goal: Int16Array }
const FAR = 0x3fffffff;
const DIAG = Int16Array.from({ length: 64 }, (_, i) => Math.round(i * 1.4));

export class Network {
  g: Grid;
  plan: Plan;
  room: Int32Array;
  hall: Uint8Array;
  clear: Float32Array;
  private step: Uint8Array;
  private joined = new Set<number>();
  private nb: number[];
  private open: Uint8Array;
  private openHall: Uint8Array;
  later: Generator<void, void> | null;

  constructor(plan: Plan, isHall: (room: number) => boolean, weight: (room: number) => number, later = false) {
    this.plan = plan;
    const f = plan.grid, k = Math.max(1, Math.min(Math.round(0.45 / f.cell), 2), Math.ceil(Math.sqrt(f.n / 90000)));
    const g = (this.g = new Grid({ x0: f.x0, z0: f.z0, x1: f.x0 + f.w * f.cell, z1: f.z0 + f.h * f.cell }, f.cell * k, 2));
    const N = plan.rooms.length, hallRoom = plan.rooms.map((r) => isHall(r.i)), w = plan.rooms.map((r) => weight(r.i));
    this.room = new Int32Array(g.n).fill(-1); this.hall = new Uint8Array(g.n); this.clear = new Float32Array(g.n); this.step = new Uint8Array(g.n);
    this.nb = [1, -1, g.w, -g.w, g.w + 1, g.w - 1, -g.w + 1, -g.w - 1];
    this.open = new Uint8Array(g.n); this.openHall = new Uint8Array(g.n);
    const self = this, parts = [
    () => {
    for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
      const q = j * f.w + i;
      if (!plan.reach[q]) continue;
      const c = (2 + ((j / k) | 0)) * g.w + 2 + ((i / k) | 0), r = plan.cellRoom[q];
      if (this.room[c] < 0 || (hallRoom[r] && !hallRoom[this.room[c]])) this.room[c] = r;
    }
    },
    () => {
    for (const d of plan.doors) if (d.b >= 0) { this.joined.add(d.a * N + d.b); this.joined.add(d.b * N + d.a); }
    for (let c = 0; c < g.n; c++) if (this.room[c] >= 0 && hallRoom[this.room[c]]) { this.hall[c] = 1; this.clear[c] = 1e6; }
    for (const q of plan.lanes) {
      const a = plan.cellRoom[q], b = plan.cellRoom[q + 1], d = plan.cellRoom[q + f.w];
      for (const o of [b, d]) if (o >= 0 && o !== a && a >= 0) { this.joined.add(a * N + o); this.joined.add(o * N + a); }
    }
    },
    () => {
    const W = g.w, C = self.clear;
    for (let c = W; c < g.n - W; c++) if (C[c]) C[c] = Math.min(C[c], C[c - 1] + 1, C[c - W] + 1, C[c - W - 1] + 1.414, C[c - W + 1] + 1.414);
    for (let c = g.n - W - 1; c >= W; c--) if (C[c]) C[c] = Math.min(C[c], C[c + 1] + 1, C[c + W] + 1, C[c + W + 1] + 1.414, C[c + W - 1] + 1.414);
    for (let c = 0; c < g.n; c++) {
      const r = this.room[c];
      if (r < 0) continue;
      C[c] *= g.cell;
      this.step[c] = this.hall[c] ? 4 + Math.round(clamp(2.2 - C[c], 0, 2.2) * 3) : clamp(w[r], 4, 60);
    }
    },
    () => {
    const W = g.w;
    const nb = this.nb, rm = this.room, hl = this.hall;
    for (let c = W + 1; c < g.n - W - 1; c++) {
      const r = rm[c];
      if (r < 0) continue;
      let bits = 0, halls = 0;
      for (let s = 0; s < 8; s++) {
        const m = c + nb[s];
        if (rm[m] !== r && !this.pass(c, m)) continue;
        if (s >= 4 && !((bits & (1 << (s & 1))) && (bits & (s < 6 ? 4 : 8)))) continue;
        bits |= 1 << s;
        if (hl[m]) halls |= 1 << s;
      }
      this.open[c] = bits; this.openHall[c] = halls;
    }
    },
    ];
    this.later = (function* () { for (const p of parts) { p(); yield; } })();
    if (!later) { while (!this.later.next().done); this.later = null; }
  }

  pt(c: number): XZ { return [this.g.cx(c), this.g.cz(c)]; }
  cell(p: XZ) { return this.g.idx(p[0], p[1]); }
  isHall(x: number, z: number) { const c = this.g.idx(x, z); return c >= 0 && this.hall[c] === 1; }
  private pass(a: number, b: number) {
    const ra = this.room[a], rb = this.room[b];
    return rb >= 0 && (ra === rb || this.joined.has(ra * this.plan.rooms.length + rb));
  }

  locate(p: XZ, room = -1, max = 5, hallOnly = false) {
    const g = this.g, ci = g.ci(p[0]), cj = g.cj(p[1]), R = Math.ceil(max / g.cell);
    let best = -1, bd = Infinity;
    for (let j = Math.max(1, cj - R); j <= Math.min(g.h - 2, cj + R); j++) for (let i = Math.max(1, ci - R); i <= Math.min(g.w - 2, ci + R); i++) {
      const c = j * g.w + i;
      if (this.room[c] < 0 || (hallOnly && !this.hall[c])) continue;
      const d = Math.hypot(i - ci, j - cj) * g.cell + (room >= 0 && this.room[c] !== room ? 6 : 0);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  private kept: Map<string, Field> | null = null;
  get keptBytes() { return (this.kept?.size ?? 0) * this.g.n * 10; }
  remember(on: boolean) { this.kept = on ? (this.kept ?? new Map()) : null; }
  shared(goals: number[]): Field {
    if (!this.kept) return this.field(goals);
    const k = goals.join();
    let f = this.kept.get(k);
    if (!f) this.kept.set(k, (f = this.field(goals)));
    return f;
  }

  field(goals: number[], hallsOnly = false, limit = FAR): Field {
    const n = this.g.n, cost = new Int32Array(n).fill(FAR), next = new Int32Array(n).fill(-1), goal = new Int16Array(n).fill(-1);
    const B = 128, buckets: number[][] = Array.from({ length: B }, () => []);
    let left = 0;
    goals.forEach((c, i) => { if (c >= 0 && cost[c]) { cost[c] = 0; next[c] = c; goal[c] = i; buckets[0].push(c); left++; } });
    const nb = this.nb, open = hallsOnly ? this.openHall : this.open, step = this.step, slant = DIAG;
    for (let d = 0; left > 0 && d <= limit; d++) {
      const list = buckets[d % B];
      for (let h = 0; h < list.length; h++) {
        const c = list[h]; left--;
        if (cost[c] !== d) continue;
        let bits = open[c];
        const v = d + step[c], vd = d + slant[step[c]], gc = goal[c];
        for (let s = 0; bits; s++, bits >>= 1) {
          if (!(bits & 1)) continue;
          const m = c + nb[s], w = s >= 4 ? vd : v;
          if (w < cost[m]) { cost[m] = w; next[m] = c; goal[m] = gc; buckets[w % B].push(m); left++; }
        }
      }
      list.length = 0;
    }
    return { cost, next, goal };
  }

  private hallsField: Field | undefined;
  access(c: number) {
    if (c < 0) return -1;
    if (this.hall[c]) return c;
    if (!this.hallsField) {
      const edge: number[] = [];
      for (let k = 0; k < this.g.n; k++) if (this.hall[k] && this.nb.slice(0, 4).some((o) => !this.hall[k + o] && this.room[k + o] >= 0)) edge.push(k);
      this.hallsField = this.field(edge.slice(0, 32000));
    }
    if (this.hallsField.goal[c] < 0) return -1;
    while (this.hallsField.next[c] !== c) c = this.hallsField.next[c];
    return c;
  }
  wayOut(c: number) {
    return this.access(c) < 0 || this.hall[c] ? [] : this.walk(this.hallsField!, c).cells;
  }
  metres(f: Field, c: number) { return c < 0 || f.goal[c] < 0 ? Infinity : (f.cost[c] / 5) * this.g.cell; }

  walk(f: Field, c: number, max = Infinity) {
    const out: number[] = [];
    if (c < 0 || f.cost[c] >= FAR) return { cells: out, len: 0, end: false };
    let len = 0;
    for (;;) {
      out.push(c);
      const m = f.next[c];
      if (m === c || m < 0) return { cells: out, len, end: true };
      if (len >= max) return { cells: out, len, end: false };
      len += Math.abs(m - c) === 1 || Math.abs(m - c) === this.g.w ? this.g.cell : this.g.cell * 1.414;
      c = m;
    }
  }

  sees(a: XZ, b: XZ, need = 0) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (this.g.cell * 0.5));
    for (let i = 1; i < n; i++) {
      const c = this.g.idx(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
      if (c < 0 || !this.hall[c] || this.clear[c] < need) return false;
    }
    return true;
  }

  view(a: XZ, d: XZ, max = 20) {
    const p = this.plan;
    for (let t = 0.2; t <= max; t += 0.2) { const k = p.grid.idx(a[0] + d[0] * t, a[1] + d[1] * t); if (k < 0 || p.cellRoom[k] < 0 || p.block[k] === 1) return t - 0.2; }
    return max;
  }

  ray(a: XZ, d: XZ, max = 30) {
    const s = this.g.cell * 0.5;
    for (let t = s; t <= max; t += s) if (!this.isHall(a[0] + d[0] * t, a[1] + d[1] * t)) return t - s;
    return max;
  }

  centre(p: XZ, r: number) {
    let best = this.locate(p, -1, r, true), bs = -Infinity;
    if (best < 0) return -1;
    this.g.forRect({ x0: p[0] - r, z0: p[1] - r, x1: p[0] + r, z1: p[1] + r }, (c) => {
      if (!this.hall[c]) return;
      const q = this.pt(c), d = Math.hypot(q[0] - p[0], q[1] - p[1]), s = Math.min(this.clear[c], 3) - d * 0.35;
      if (d <= r && s > bs && this.sees(this.pt(best), q)) { bs = s; best = c; }
    });
    return best;
  }
}
