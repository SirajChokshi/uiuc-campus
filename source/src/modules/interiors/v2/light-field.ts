
import type { XZ } from '../../../core/data.ts';
import { cellsOf, type Cells } from '../ewperf/inbuild-cells.ts';
import { cast, corner, foot, glowAround, poolUnder, soften, spanOf, throughDoor, windowLight } from '../ewperf/inbuild-field.ts';
import { area, clamp, type Grid } from '../geom.ts';
import type { Fixture, Glazing, LitRoom, Occluder } from '../lightmap.ts';
import { SunDrift, type Sky } from './light-drift.ts';
import { sunlight, type Sun } from './light-sun.ts';

export interface Shape {
    pool: number;
    ease: number;
    floor: number;
    adapt?: number;
    sun?: number;
    exposure?: number; ground?: number; lid?: number;
    daylight?: number; direction?: number; shade?: number;
}
export interface Opening { at: XZ; n: XZ; w: number; gap: number; open: boolean }
export interface Glow { x: number; z: number; room: number; r?: number; k?: number }
export interface Layout { doors: Opening[]; glows: Glow[]; fine: boolean;   sills?: number[];   sun?: () => Sun | null;   sky?: Sky }

export const GAIN_RANGE = 2.5, HEIGHT_RANGE = 16;
const DAY = [1.0, 1.0, 1.02];
const GLOW_R = 1.8;
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Field {
  private G: Grid; private room: Int32Array; private rooms: LitRoom[];
  private lamp: Float32Array; private sky: Float32Array; private glow: Float32Array;
  private ease!: Float64Array;
  readonly gain: Uint8Array;
  private dir: Float32Array; private skyDir: Float32Array; private tall: Float32Array; private beams: Float32Array;
  private panes: { g: Glazing; sill: number; k: number }[] = [];
  private sunAt?: () => Sun | null;
  drift?: SunDrift;
  private sunlit!: Float64Array; private level!: Float64Array;
  readonly gate: Uint8Array;
  private hung: Fixture[][]; private fine: boolean;
  private cells: Cells;
  readonly shaped: Uint8Array;

   
  later: Generator<void, void> | null;
  constructor(G: Grid, room: Int32Array, rooms: LitRoom[], fixtures: Fixture[], windows: Glazing[], wall: Float32Array, lamp: Float32Array, was: Float32Array, L: Layout, later = false) {
    this.gate = new Uint8Array(G.n); this.gain = new Uint8Array(G.n * 8); this.sunAt = L.sun;
    this.dir = new Float32Array(G.n * 2); this.skyDir = new Float32Array(G.n * 2); this.tall = new Float32Array(G.n); this.beams = new Float32Array(G.n);
    this.G = G; this.room = room; this.rooms = rooms; this.fine = L.fine;
    this.cells = cellsOf(G, room, rooms.length);
    this.shaped = Uint8Array.from(rooms, (r) => (r.shape ? 1 : 0));
    this.lamp = lamp.slice(); this.sky = new Float32Array(G.n); this.glow = new Float32Array(G.n);
    this.hung = rooms.map(() => []);
    this.later = this.shape(G, room, rooms, fixtures, windows, wall, lamp, was, L);
    if (!later) { while (!this.later.next().done); this.later = null; }
  }
  private *shape(G: Grid, room: Int32Array, rooms: LitRoom[], fixtures: Fixture[], windows: Glazing[], wall: Float32Array, lamp: Float32Array, was: Float32Array, L: Layout): Generator<void, void> {
    const n = G.n, N = rooms.length, per = () => new Float64Array(N), C = this.cells;
    const shaped = this.shaped;
    const out = this.lamp;
    const pool = new Float32Array(n), sky = this.sky, glow = this.glow;
    const cnt = per(), sum = per(), cov = per(), top = per(), mean = per(), old = per();
    yield;
    (() => { for (let k = 0; k < n; k++) { const i = room[k]; if (i >= 0) { cnt[i]++; mean[i] += lamp[k]; old[i] += was[k]; } } })();
    for (let i = 0; i < N; i++) if (cnt[i]) { mean[i] /= cnt[i]; old[i] /= cnt[i]; }

    let due = 0;
    for (const f of fixtures) {
      if (!(++due & 15)) yield;
      const r = rooms[f.room];
      if (!r?.shape) continue;
      this.hung[f.room].push(f);
      const hang = Math.max(clamp(r.h - 0.6, 2, 8) * 0.5, Math.min(f.step, 8) * 0.42) ** 2, R = clamp(Math.max(f.step * 1.1, Math.sqrt(hang) * 2.6), 3.5, 12);
      poolUnder(C, f, hang, R, pool, this.dir);
    }
    yield;
    (() => { for (let k = 0; k < n; k++) { const i = room[k]; if (i >= 0 && pool[k] > 0.004) { sum[i] += pool[k]; cov[i]++; if (pool[k] > top[i]) top[i] = pool[k]; } } })();
    const depth = rooms.map((r, i) => (r.shape?.pool ?? 0) * smooth(0.6, 0.98, cnt[i] ? cov[i] / cnt[i] : 0));
    const rim = rooms.map((r) => clamp(Math.sqrt(r.area) * 0.3, 0.8, 2.2));
    const mid = rooms.map((_, i) => (cov[i] ? sum[i] / cov[i] : 0)), wide = mid.map((m, i) => Math.max(top[i] - m, 0.35 * m));
    yield;
    (() => {
    for (let k = 0; k < n; k++) {
      const i = room[k];
      if (i < 0 || !shaped[i]) continue;
      const m = mid[i], rel = m > 0 ? clamp((pool[k] - m) / wide[i], -1, 1) : 0;
      const dm = Math.max(0.25, pool[k]); this.dir[k * 2] /= dm; this.dir[k * 2 + 1] /= dm;
      const near = 1 - Math.min(1, wall[k] / rim[i]);
      out[k] = (1 + depth[i] * 0.65 * rel) * (1 - 0.08 * near * near);
    }
    })();

    for (const g of L.glows) if (rooms[g.room]?.shape) glowAround(C, g, g.r ?? GLOW_R, glow);

    const glass = per();
    yield;
    for (let wi = 0; wi < windows.length; wi++) {
      if (!(wi & 3)) yield;
      const wn = windows[wi], r = rooms[wn.a];
      if (!r?.shape || !(wn.w > 0 && wn.h > 0)) continue;
      if (L.fine && (r.shape.sun ?? 1) > 0) this.panes.push({ g: wn, sill: L.sills?.[wi] ?? 0.8, k: r.shape.sun ?? 1 });
      glass[wn.a] += wn.w * wn.h;
      const span = clamp(Math.min((wn.h + 0.8) * 1.15, Math.max(2.4, Math.sqrt(r.area) * 0.45)), 2.2, 5.5), far = Math.min(18, span * 3.5);
      const s = clamp(Math.sqrt((wn.w * wn.h) / 3), 0.6, 1.4), boxy = r.poly.length === 1 && r.poly[0].length === 4;
      windowLight(C, wn, span, far, s, L.fine && !boxy, sky, this.skyDir);
    }
    const peak = per(), avg = per();
    yield;
    (() => { for (let k = 0; k < n; k++) { const i = room[k]; if (i >= 0 && sky[k] > 0) { avg[i] += sky[k] / cnt[i]; if (sky[k] > peak[i]) peak[i] = sky[k]; } } })();
    const fill = rooms.map((r, i) => 1 - Math.exp((-14 * glass[i]) / Math.max(r.area, 6)));
    const gain = rooms.map((_, i) => 1.2 / clamp(avg[i] + (peak[i] - avg[i]) * 0.5, 0.7, 5));
    yield;
    (() => {
    for (let k = 0; k < n; k++) {
      const i = room[k];
      if (i < 0 || !rooms[i].shape) continue;
      if (sky[k] > 1e-4) { this.skyDir[k * 2] /= sky[k]; this.skyDir[k * 2 + 1] /= sky[k]; }
      let v = sky[k] * gain[i];
      if (v > 1) v = 1 + 0.4 * (1 - Math.exp((1 - v) / 0.4));
      sky[k] = 0.1 * fill[i] + 0.6 * (rooms[i].shape!.daylight ?? 1) * v + (rooms[i].skylit ? 0.35 : 0);
    }
    })();

    yield;
    if (L.fine) rooms.forEach((r, i) => {
      if (!r.shape) return;
      const R = clamp(Math.sqrt(r.area) * 0.25, 1, 2);
      r.poly.forEach((ring, ri) => {
        const sg = (area(ring) > 0 ? 1 : -1) * (ri ? -1 : 1);
        ring.forEach((b, v) => {
          const a = ring[(v + ring.length - 1) % ring.length], c = ring[(v + 1) % ring.length];
          const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
          if (l1 < 0.6 || l2 < 0.6) return;
          const turn = (((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (l1 * l2)) * sg;
          if (turn < 0.4) return;
          corner(C, i, b[0], b[1], R, turn, out, sky);
        });
      });
    });
    if (L.fine) { const all = spanOf(C, (i) => !!shaped[i]); yield; soften(C, sky, all, 1, shaped); yield; soften(C, out, all, 1, shaped); }

    const tot = per(), sun = per();
    yield;
    (() => { for (let k = 0; k < n; k++) { const i = room[k]; if (i >= 0 && shaped[i]) tot[i] += out[k] / cnt[i]; } })();
    this.ease = per();
    this.sunlit = sun;
    this.level = mean;
    yield;
    (() => {
    for (let k = 0; k < n; k++) {
      const i = room[k], s = i >= 0 ? rooms[i].shape : undefined;
      if (s) out[k] = mean[i] * Math.max(s.floor, out[k] / tot[i]);
    }
    })();

    const off = Math.max(0.8, G.cell * 2.5);
    const inside = (d: Opening, sg: number) => {
      let best = -1;
      for (let t = off + d.gap; t < 5 + d.gap; t += 1) {
        const k = G.idx(d.at[0] + d.n[0] * t * sg, d.at[1] + d.n[1] * t * sg);
        if (k < 0 || (best >= 0 && room[k] !== room[best])) break;
        if (best < 0 || sky[k] > sky[best]) best = k;
      }
      return best;
    };
    for (const d of L.doors) {
      if (!(++due & 15)) yield;
      const o2 = off + d.gap, ka = G.idx(d.at[0] + d.n[0] * o2, d.at[1] + d.n[1] * o2), kb = G.idx(d.at[0] - d.n[0] * o2, d.at[1] - d.n[1] * o2);
      if (ka < 0 || kb < 0) continue;
      const ra = room[ka], rb = room[kb];
      if (ra < 0 || rb < 0 || ra === rb || !rooms[ra].shape || !rooms[rb].shape) continue;
      const reach = clamp(d.w * (d.open ? 1.2 : 1.8) + 1.2, 2.5, d.open ? 6 : 4) + d.gap;
      const la = out[ka], lb = out[kb], sa = sky[inside(d, 1)], sb = sky[inside(d, -1)];
      const lo = sa > sb ? rb : ra, from = sa > sb ? kb : ka, base = sky[from], amt = Math.min(0.3, Math.abs(sa - sb) * 0.6);
      throughDoor(C, d, reach, ra, rb, la, lb, lo, base, amt, this.gate, out, sky);
    }
    mean.fill(0); sun.fill(0);
    yield;
    (() => { for (let k = 0; k < n; k++) { const i = room[k]; if (i >= 0 && rooms[i].shape) { mean[i] += out[k] / cnt[i]; sun[i] += sky[k] / cnt[i]; } } })();
    rooms.forEach((r, i) => { if (r.shape && mean[i] > 0) this.ease[i] = clamp((sun[i] - old[i] - 0.03 * mean[i]) / mean[i], 0, r.shape.ease); });
    if (L.sky && this.panes.length) {
      this.drift = new SunDrift(L.sky, this.gain, this.beams, (s, o) => sunlight(G, room, this.tall, this.panes, s, o));
      yield;
      this.drift.settle();
    }
  }

  ground(items: Iterable<Occluder>, s: Float32Array) { const g = this.grounding(items, s); while (!g.next().done); }
  *grounding(items: Iterable<Occluder>, s: Float32Array): Generator<void, void> {
    let due = 0;
    const { G, room } = this;
    this.tall.fill(0);
    const crowd = new Float32Array(G.n), C = this.cells, seen = [G.w, G.h, -1, -1];
    for (const o of items) {
      if (!(++due & 15)) yield;
      const at = G.idx(o.x, o.z), ri = at < 0 ? -1 : room[at];
      if (ri < 0 || !this.rooms[ri].shape) continue;
      const hx = o.w / 2, hz = o.d / 2, c = Math.cos(o.yaw), sn = Math.sin(o.yaw), ex = Math.abs(c) * hx + Math.abs(sn) * hz, ez = Math.abs(sn) * hx + Math.abs(c) * hz;
      if (foot(C, o, ri, c, sn, ex, ez, s, this.tall, crowd)) { seen[0] = Math.min(seen[0], C.i0); seen[1] = Math.min(seen[1], C.j0); seen[2] = Math.max(seen[2], C.i1); seen[3] = Math.max(seen[3], C.j1); }
      if (!this.fine || o.h < 0.4 || o.w * o.d > 40) continue;
      let best: Fixture | null = null, bd = 49;
      for (const f of this.hung[ri]) { const d = (f.x - o.x) ** 2 + (f.z - o.z) ** 2; if (d < bd) { bd = d; best = f; } }
      if (!best || bd < 0.09) continue;
      const top = Math.max(2.4, this.rooms[ri].h), oh = Math.min(o.h, top * 0.7, 2.2), grow = (top / (top - oh) - 1) * 0.8;
      let tx = (o.x - best.x) * grow, tz = (o.z - best.z) * grow;
      const len = Math.hypot(tx, tz);
      if (len > 1.5) { tx *= 1.5 / len; tz *= 1.5 / len; }
      cast(C, o, ri, c, sn, ex, ez, tx, tz, len, s);
    }
    const passes = clamp(Math.round(1.2 / G.cell), 2, 5);
    yield;
    soften(C, crowd, seen, passes);
    yield;
    (() => {
    for (let k = 0; k < G.n; k++) {
      if (crowd[k] <= 0.01) continue;
      const d = this.rooms[room[k]]?.shape?.shade ?? 0;
      if (d > 0) s[k] = Math.max(0.35, Math.min(s[k], 1 - d * Math.min(1, crowd[k] * 1.6)));
    }
    })();
    yield;
    this.drift?.settle();
  }

  paint(data: Uint8Array, edge: Int32Array, day: number, range: number) {
    const { room, rooms, lamp, sky, glow } = this, f = 255 / range, night = 1 - day, knee = range * 0.8, head = range - knee;
    const gain = rooms.map((r, i) => (1 - this.ease[i] * day) * (1 + ((r.dusk ?? 1) - 1) * night));
    const inv = rooms.map((_, i) => 1 / Math.max(0.1, this.level[i] * gain[i] + this.sunlit[i] * day)), G = this.gain, gf = 255 / GAIN_RANGE;
    const sunNow = this.drift ? null : this.sunAt?.() ?? null;
    if (this.panes.length && !this.drift) sunlight(this.G, room, this.tall, this.panes, day > 0.05 ? sunNow : null, this.beams);
    const { dir, skyDir, beams } = this;
    for (let k = 0, o = 0, p = edge.length * 4; k < edge.length; k++, o += 4, p += 4) {
      const q = edge[k];
      if (q < 0) continue;
      const i = room[q], r = rooms[i];
      if (!r.shape) continue;
      const t = r.tone, a = lamp[q] * gain[i], sun = sky[q] * day, g = glow[q] * (0.6 + 0.4 * night);
      const S = r.shape, ex = S.exposure ?? 1.02, rel = clamp((a + sun + g) * inv[i], 0.6, 1.7) - 1, below = ex * (1 + rel * (rel < 0 ? 0.85 : 1));
      G[o] = Math.min(255, (below * gf + 0.5) | 0); G[o + 1] = Math.min(255, (ex * (S.lid ?? 1) * (1 + rel * 0.7) * gf + 0.5) | 0); G[o + 2] = 128 + ((S.adapt ?? 0) * 127 + 0.5 | 0); G[o + 3] = (Math.min(1, r.h / HEIGHT_RANGE) * 255 + 0.5) | 0;
      const wgt = Math.max(0.4, a * 0.6 + sun) / Math.max(0.05, S.direction ?? 0.8), sd = sun * 1.8, ld = a * 0.8;
      G[p] = (128 + 127 * clamp((dir[q * 2] * ld + skyDir[q * 2] * sd) / wgt, -1, 1)) | 0;
      G[p + 1] = (128 + 127 * clamp((dir[q * 2 + 1] * ld + skyDir[q * 2 + 1] * sd) / wgt, -1, 1)) | 0;
      if (!this.drift) G[p + 2] = (beams[k] * 255 + 0.5) | 0;
      G[p + 3] = ((S.ground ?? 1) * gf + 0.5) | 0;
      let R = t[0] * a + sun * DAY[0] + g * 1.1, Gc = t[1] * a + sun * DAY[1] + g * 0.82, B = t[2] * a + sun * DAY[2] + g * 0.55;
      const m = Math.max(R, Gc, B);
      if (m > knee) { const s = (knee + head * (1 - Math.exp((knee - m) / head))) / m; R *= s; Gc *= s; B *= s; }
      data[o] = (R * f + 0.5) | 0; data[o + 1] = (Gc * f + 0.5) | 0; data[o + 2] = (B * f + 0.5) | 0;
    }
  }
}
