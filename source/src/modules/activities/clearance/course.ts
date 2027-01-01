import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist, type Path } from '../graph.ts';
import type { GateSpot } from './layout.ts';
import { fitFrame, frameClear, lane, leastGate, post, span, type Chassis, type Frame, type Scenery } from './scenery.ts';


const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const GAP = 2;

export interface Placed { g: GateSpot; home: number; full: number; stock: XZ; yaw: number; stage: number; shown: boolean; due: number;   loose?: boolean }

function fit(g: GateSpot, p: Placed, f: Frame, s: number) { g.at = [f.x, f.z]; g.yaw = f.yaw; g.width = f.width; g.s = s; p.shown = true; p.loose = false; }

export class CourseLine {
  readonly path: Path;
  readonly gates: readonly GateSpot[];
  readonly ch: Chassis;
  readonly placed: Placed[];
  private ctx: Ctx;
  private sc: Scenery;
  private n: number;
  private x: Float32Array; private z: Float32Array; private dx: Float32Array; private dz: Float32Array;
  private need: Float32Array; private off: Float32Array; private room: Float32Array;
  private looked: Uint8Array;
  private shut: Uint8Array;
  private ys: Float32Array;
  private cursor = 0;
  private bent = false;
  private from = 0;
  private eager = false;
  private reach: number;

  private want: number;

  constructor(ctx: Ctx, sc: Scenery, path: Path, gates: readonly GateSpot[], ch: Chassis) {
    this.want = span(ch);
    this.ctx = ctx; this.sc = sc; this.path = path; this.gates = gates; this.ch = ch;
    this.reach = ch.bike ? 3 : 6;
    const n = (this.n = Math.ceil(path.length / GAP) + 1), f = () => new Float32Array(n);
    this.x = f(); this.z = f(); this.dx = f(); this.dz = f(); this.need = f(); this.off = f(); this.room = f(); this.ys = f();
    this.looked = new Uint8Array(n); this.shut = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const q = path.sample(i * GAP); this.x[i] = q.at[0]; this.z[i] = q.at[1]; }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), ex = this.x[b] - this.x[a], ez = this.z[b] - this.z[a], l = Math.hypot(ex, ez);
      if (l > 0.01) { this.dx[i] = ex / l; this.dz[i] = ez / l; } else { const q = path.sample(i * GAP); this.dx[i] = q.dx; this.dz[i] = q.dz; }
    }
    this.placed = [];
    for (const g of gates) if (g.s !== undefined && g.width !== undefined && g.yaw !== undefined) this.placed.push({ g, home: g.s, full: g.width, stock: g.at, yaw: g.yaw, stage: 0, shown: true, due: 0 });
  }

  reset() { for (const p of this.placed) { p.g.at = p.stock; p.g.s = p.home; p.g.width = p.full; p.g.yaw = p.yaw; } }

  private node(s: number) { return clamp(Math.round(s / GAP), 0, this.n - 1); }
  private free(i: number, o: number, w: number) {
    const dx = this.dx[i], dz = this.dz[i];
    return !this.sc.blocked(this.x[i] - dz * o, this.z[i] + dx * o, yawFromDir(dx, dz), w, GAP / 2 + 0.3, this.ys[i]);
  }

  walled(s: number) { return !!this.shut[this.node(s)]; }

  at(s: number): XZ {
    const q = this.path.sample(s);
    if (!this.bent) return q.at;
    const u = clamp(s / GAP, 0, this.n - 1), i = Math.min(this.n - 2, Math.floor(u)), t = u - i, o = this.off[i] + (this.off[i + 1] - this.off[i]) * t;
    if (!o) return q.at;
    return [q.at[0] - this.dz[i] * o, q.at[1] + this.dx[i] * o];
  }

  bend(pts: XZ[], from: number): XZ[] {
    if (!this.bent || pts.length < 2 || from < 0 || from > this.path.length || dist(pts[0], this.path.sample(from).at) > 0.05) return pts;
    let s = from;
    const out: XZ[] = [];
    for (let k = 0; k < pts.length; k++) {
      if (k) s += dist(pts[k - 1], pts[k]);
      const c = this.path.sample(s).at;
      if (dist(c, pts[k]) > 0.15) s = this.path.project(pts[k], s - 4, s + 8).s;
      out.push(this.at(s));
    }
    return out;
  }

  tick(along: number) {
    const now = this.ctx.time;
    this.sc.level = this.ctx.services.player?.position?.y ?? NaN;
    this.from = along;
    const t0 = performance.now();
    this.look(along, this.eager ? Infinity : 1.2);
    let budget = !this.eager && performance.now() - t0 > 0.6 ? 0 : 1;
    for (const p of this.placed) {
      const d = p.g.s! - along;
      if (d < -6 || d > 450 || budget <= 0) continue;
      const stage = d < (this.ch.bike ? 30 : 45) ? 3 : d < 100 ? 2 : 1;
      const g = p.g;
      if (p.stage >= stage) {
        if (!p.shown || now < p.due) continue;
        p.due = now + (stage < 2 ? 1.5 : 0.4);
        budget -= 0.25;
        if (p.loose ? frameClear(this.sc, { x: g.at[0], z: g.at[1], yaw: g.yaw!, width: g.width! }, this.ch.halfL * 0.6) : frameClear(this.sc, { x: g.at[0], z: g.at[1], yaw: g.yaw!, width: g.width! }, this.ch.halfL) && this.holds(p)) continue;
      }
      if (stage > 1 && !this.survey(p, this.eager ? Infinity : 1)) break;
      p.stage = stage; p.due = now + 0.4;
      this.place(p);
      budget--;
    }
  }

  settle(along: number) {
    this.sc.level = this.ctx.services.player?.position?.y ?? NaN;
    this.cursor = 0; this.eager = true;
    for (const p of this.placed) p.due = 0;
    for (let k = 0; k < 12; k++) this.tick(along);
    this.eager = false;
  }

  private holds(p: Placed) {
    const g = p.g, line = this.at(g.s!), m = g.s === p.home && dist(line, this.path.sample(g.s).at) < 1e-3 ? p.stock : line, off = (m[0] - g.at[0]) * Math.cos(g.yaw!) - (m[1] - g.at[1]) * Math.sin(g.yaw!);
    return Math.abs(off) <= g.width! / 2 - lane(this.ch) - post(g.width!) / 2 + 0.05;
  }

  private look(along: number, ms: number) {
    const a = this.node(along - 6), b = this.node(along + (this.ch.bike ? 70 : 130)), t0 = performance.now();
    if (this.cursor < a || this.cursor > b) this.cursor = a;
    let changed = false, lo = b, hi = a;
    while (this.cursor <= b) {
      const i = this.cursor, d = i * GAP - along, stage = d < 40 ? 2 : 1;
      if (this.looked[i] >= stage) { this.cursor++; continue; }
      this.looked[i] = stage;
      this.cursor++;
      if (this.probe(i)) { changed = true; lo = Math.min(lo, i); hi = Math.max(hi, i); }
      if (performance.now() - t0 > ms) break;
    }
    if (changed) this.smooth(lo, hi);
  }

  private probe(i: number) {
    const prev = i > 0 && this.looked[i - 1] ? this.ys[i - 1] : this.sc.level;
    this.ys[i] = this.sc.ground(this.x[i], this.z[i], prev);
    const was = this.need[i], old = this.room[i], lead = i > 0 ? this.need[i - 1] : 0;
    let o = was, w = this.want;
    this.shut[i] = 0;
    if (this.free(i, 0, w)) o = 0;
    else if (!(was && Math.abs(old - w) < 0.01 && this.free(i, was, w))) {
      o = 0;
      const first = lead < 0 ? -1 : 1, inc = this.ch.bike ? 0.4 : 0.6;
      search: for (const m of [w, lane(this.ch)]) {
        if (m < w && this.free(i, 0, m)) { w = m; break; }
        for (let k = inc; k <= this.reach + 1e-6; k += inc) for (const side of [first, -first]) {
          if (this.free(i, k * side, m)) { o = k * side; w = m; break search; }
        }
      }
      if (!o && !this.free(i, 0, this.ch.halfW)) { this.shut[i] = 1; wide: for (let k = this.reach; k <= this.reach * 2; k += inc * 2) for (const side of [first, -first]) {
        if (this.free(i, k * side, lane(this.ch))) { o = k * side; w = lane(this.ch); this.shut[i] = 0; break wide; } } }
    }
    this.need[i] = o; this.room[i] = w;
    return this.need[i] !== was;
  }

  private smooth(lo: number, hi: number) {
    const hold = this.ch.bike ? 2 : 3, ease = this.ch.bike ? 5 : 10, pad = hold + ease;
    const a = clamp(lo - 2 * pad, 0, this.n - 1), b = clamp(hi + 2 * pad, 0, this.n - 1);
    const held = new Float32Array(b - a + 1);
    for (let i = a; i <= b; i++) {
      let v = this.need[i];
      for (let k = Math.max(0, i - hold); k <= Math.min(this.n - 1, i + hold); k++) if (Math.abs(this.need[k]) > Math.abs(v) && (!this.need[i] || this.need[k] * this.need[i] > 0)) v = this.need[k];
      if (v && v !== this.need[i] && this.looked[i] && !this.free(i, v, Math.min(this.room[i], lane(this.ch) * 1.3))) v = this.need[i];
      held[i - a] = v;
    }
    for (let i = a; i <= b; i++) {
      let v = held[i - a];
      if (!this.need[i]) for (let k = 1; k < ease; k++) for (const j of [i - k, i + k]) {
        if (j < a || j > b) continue;
        const u = 1 - k / ease, e = held[j - a] * u * u * (3 - 2 * u);
        if (Math.abs(e) > Math.abs(v)) v = e;
      }
      if (v !== held[i - a] && this.looked[i] && !this.free(i, v, lane(this.ch))) v = held[i - a];
      this.off[i] = v;
      if (v) this.bent = true;
    }
  }

  private open(s: number, w: number) {
    const back = this.ch.bike ? 6 : 12, on = this.ch.bike ? 3 : 6;
    for (let i = this.node(s - back); i <= this.node(s + on); i++) {
      if (!this.looked[i]) this.ys[i] = this.sc.ground(this.x[i], this.z[i]);
      if (!this.free(i, this.off[i], w)) return false;
    }
    return true;
  }

  private survey(p: Placed, ms: number) {
    const r = this.ch.bike ? 26 : 44, a = this.node(p.home - r), b = this.node(p.home + r), t0 = performance.now();
    let changed = false, i = a;
    for (; i <= b; i++) {
      if (this.looked[i]) continue;
      this.looked[i] = 1;
      if (this.probe(i)) changed = true;
      if (performance.now() - t0 > ms) break;
    }
    if (changed) this.smooth(a, b);
    return i > b;
  }

  private place(p: Placed) {
    const ch = this.ch, g = p.g, k = this.placed.indexOf(p), L = this.path.length;
    const cur: Frame = { x: g.at[0], z: g.at[1], yaw: g.yaw!, width: g.width! };
    const full = span(ch) - 0.2;
    if (p.shown && this.holds(p) && frameClear(this.sc, cur, ch.halfL) && this.open(g.s!, full)) return;
    const least = Math.min(p.full, leastGate(ch)), floor = Math.min(p.full, p.full > 7.5 ? Math.max(8, least + 0.01) : Math.max(least + 0.01, 4));
    const step = ch.bike ? 4 : 8, last = g.finish || p.home > L - 1;
    const min = Math.max((this.placed[k - 1]?.g.s ?? 0) + (ch.bike ? 20 : 30), this.from + 10), max = (this.placed[k + 1]?.g.s ?? L) - (ch.bike ? 20 : 30);
    const ways = (last ? [0, -0.5, -1] : [0, 1, -1, 2, -2, 3, -3]).map((m) => p.home + m * step).filter((s) => s === p.home || (s > min && (last || s < max) && s <= L));
    for (const [narrow, w] of [[floor, full], [least, full], [least, ch.halfW]]) {
      for (const s of ways) {
        if (s !== p.home && !last && this.turnAt(s) > 0.5) continue;
        const i = this.node(s), m = this.at(s), yaw = s === p.home ? p.yaw : yawFromDir(this.dx[i], this.dz[i]);
        const base = s === p.home && !this.off[i] ? p.stock : m;
        if (!this.open(s, w)) continue;
        const f = fitFrame(this.sc, base[0], base[1], yaw, p.full, Math.min(narrow, p.full), ch);
        if (!f) continue;
        fit(g, p, f, s);
        return;
      }
    }
    const shallow = { ...ch, halfL: ch.halfL * 0.6 };
    for (const m of [0, -1, -2, 1, -3]) {
      const s = p.home + m * step;
      if (m && (s > L || s < 0 || s < this.from + 8 || (last && m > 0) || s <= (this.placed[k - 1]?.g.s ?? 0) || s >= (this.placed[k + 1]?.g.s ?? Infinity))) continue;
      const i = this.node(s), c = this.at(s);
      for (const o of [0, 1, -1, 2, -2]) {
        const k = o * ch.halfW * 3, x = c[0] - this.dz[i] * k, z = c[1] + this.dx[i] * k;
        if (this.sc.blocked(x, z, p.yaw, ch.halfW, ch.halfL)) continue;
        const f = fitFrame(this.sc, x, z, p.yaw, p.full, least, shallow);
        if (f) { fit(g, p, f, s); p.loose = true; return; }
      }
    }
    g.at = p.stock; g.yaw = p.yaw; g.width = p.full; g.s = p.home;
    p.shown = false; p.loose = false;
  }

  private turnAt(s: number) {
    const w = this.ch.bike ? 6 : 12, a = this.node(s - w), b = this.node(s + w);
    return Math.abs(Math.atan2(this.dx[a] * this.dz[b] - this.dz[a] * this.dx[b], this.dx[a] * this.dx[b] + this.dz[a] * this.dz[b]));
  }
}
