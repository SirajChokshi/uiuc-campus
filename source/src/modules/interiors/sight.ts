import type { XZ } from '../../core/data.ts';
import { segDist } from './geom.ts';
import type { Plan } from './plan.ts';

interface Portal { to: number; a: XZ; b: XZ }
interface View { room: number; from: number; lo: number; hi: number; depth: number }
const TAU = Math.PI * 2;
const wrap = (a: number) => ((((a % TAU) + TAU * 1.5) % TAU) - Math.PI);

export class Sight {
  private links: Portal[][];
  private plan: Plan;
  private wedges: number[][] = [];
  private loose = false; private here = -1; private ex = 0; private ez = 0;
  constructor(plan: Plan) {
    this.plan = plan;
    this.links = plan.rooms.map(() => []);
    for (const w of plan.walls) {
      if (w.left < 0 || w.right < 0) continue;
      for (const c of w.cuts) {
        const at = (t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t], a = at(c.t0 - 0.3), b = at(c.t1 + 0.3);
        this.links[w.left].push({ to: w.right, a, b }); this.links[w.right].push({ to: w.left, a, b });
      }
    }
  }

  get floor() { return this.plan; }

  from(x: number, z: number, far: number): Uint8Array | null {
    const start = this.plan.roomAt(x, z);
    if (start < 0) return null;
    const seen = new Uint8Array(this.links.length), best = new Float32Array(this.links.length), visits = new Uint8Array(this.links.length);
    const q: View[] = [{ room: start, from: -1, lo: -Infinity, hi: Infinity, depth: 0 }];
    seen[start] = 1; best[start] = TAU;
    this.here = start; this.ex = x; this.ez = z; this.wedges = []; this.loose = false;
    for (let n = 0; n < q.length && n < 2000; n++) {
      const v = q[n];
      for (const p of this.links[v.room]) {
        if (p.to === v.from) continue;
        let lo = v.lo, hi = v.hi;
        const d = segDist(x, z, p.a, p.b).d;
        if (d > far) continue;
        if (d > 0.8) {
          const A = Math.atan2(p.a[1] - z, p.a[0] - x), turn = wrap(Math.atan2(p.b[1] - z, p.b[0] - x) - A), half = Math.abs(turn) / 2;
          let c = A + turn / 2;
          if (Number.isFinite(lo)) { const o = (lo + hi) / 2; c = o + wrap(c - o); }
          lo = Math.max(lo, c - half); hi = Math.min(hi, c + half);
          if (hi <= lo) continue;
        }
        const width = Math.min(TAU, hi - lo) * 0.5 ** v.depth;
        seen[p.to] = 1;
        if (v.depth > 8 || best[p.to] >= width * 1.5 || visits[p.to] > 3 || p.to === start) {
          if (p.to !== start && v.depth <= 8 && this.links[p.to].length > 1 && !this.covered(p.to, lo, hi)) this.loose = true;
          continue;
        }
        best[p.to] = Math.max(best[p.to], width); visits[p.to]++;
        this.note(p.to, lo, hi);
        q.push({ room: p.to, from: v.room, lo, hi, depth: v.depth + 1 });
      }
    }
    if (q.length > 2000) this.here = -1;
    return seen;
  }

  private note(room: number, lo: number, hi: number) {
    const w = (this.wedges[room] ??= []);
    if (w.length < 24) w.push(lo, hi); else w[0] = w[1] = NaN;
  }
  private covered(room: number, lo: number, hi: number) {
    const w = this.wedges[room];
    if (!w) return false;
    for (let i = 0; i < w.length; i += 2) {
      if (!Number.isFinite(w[i])) return true;
      if (!Number.isFinite(lo)) continue;
      const c = (w[i] + w[i + 1]) / 2, half = (w[i + 1] - w[i]) / 2 + 0.02;
      if (Math.abs(wrap((lo + hi) / 2 - c)) + (hi - lo) / 2 <= half) return true;
    }
    return false;
  }

  shows(room: number, x: number, z: number, r: number) {
    if (this.loose || this.here < 0 || room === this.here) return true;
    const w = this.wedges[room];
    if (!w || Number.isNaN(w[0])) return true;
    const dx = x - this.ex, dz = z - this.ez, d = Math.hypot(dx, dz);
    if (d <= r + 0.5) return true;
    const a = Math.atan2(dz, dx), s = Math.asin(Math.min(1, r / d));
    for (let i = 0; i < w.length; i += 2) {
      const lo = w[i], hi = w[i + 1];
      if (!Number.isFinite(lo)) return true;
      const c = (lo + hi) / 2;
      if (Math.abs(wrap(a - c)) <= (hi - lo) / 2 + s) return true;
    }
    return false;
  }
}
