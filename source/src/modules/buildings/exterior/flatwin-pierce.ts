
import type { MeshBuf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import { less, meet, side, type Rect } from './flatwin-clip.ts';

interface Hole extends Rect { e: Edge; depth: number; mass: number }

export class Pierced {
  private holes: Hole[] = [];
  private starts: number[] = [];
  private buf: MeshBuf | null = null;

  begin(m: MeshBuf, i: number) { this.buf = m; this.starts[i] = m.ni; }
  holds(m: MeshBuf) { return this.buf === m; }
  add(e: Edge, r: Rect, depth: number) { this.holes.push({ e, s0: r.s0, s1: r.s1, y0: r.y0, y1: r.y1, depth, mass: this.starts.length - 1 }); }

  cut() {
    const m = this.buf;
    this.buf = null;
    if (!m || !this.holes.length) return;
    const end = m.ni, { col, surf, bay, style } = m;
    const groups = new Map<Edge, Hole[]>();
    for (const h of this.holes) { const l = groups.get(h.e); if (l) l.push(h); else groups.set(h.e, [h]); }
    for (const [e, list] of groups) {
      const S = (k: number) => (m.f[k] - e.a[0]) * e.tx + (m.f[k + 2] - e.a[1]) * e.tz, D = (k: number) => -((m.f[k] - e.a[0]) * e.nx + (m.f[k + 2] - e.a[1]) * e.nz);
      const deep = Math.max(...list.map((h) => h.depth)) + 0.01;
      const all: Rect = { s0: Math.min(...list.map((h) => h.s0)), s1: Math.max(...list.map((h) => h.s1)), y0: Math.min(...list.map((h) => h.y0)), y1: Math.max(...list.map((h) => h.y1)) };
      for (let i = 0; i < this.starts.length; i++) {
        if (i === list[0].mass) continue;
        const stop = this.starts[i + 1] ?? end;
        for (let t = this.starts[i]; t < stop; t += 3) {
          const I = m.idx, f = m.f, A = I[t] * 10, B = I[t + 1] * 10;
          if (A === B) continue;
          const da = D(A);
          if (da < 0.005 || da > deep) continue;
          const quad = t + 5 < stop && I[t] === I[t + 3] && I[t + 2] === I[t + 4];
          const vs = quad ? [I[t], I[t + 1], I[t + 2], I[t + 5]] : [I[t], I[t + 1], I[t + 2]];
          if (vs.some((v) => Math.abs(D(v * 10) - da) > 0.04)) continue;
          const ss = vs.map((v) => S(v * 10)), ys = vs.map((v) => f[v * 10 + 1]);
          const r: Rect = { s0: Math.min(...ss), s1: Math.max(...ss), y0: Math.min(...ys), y1: Math.max(...ys) };
          if (!meet(r, all)) continue;
          const hit = list.filter((h) => h.depth + 0.01 > da && meet(h, r));
          if (!hit.length) continue;
          const p = vs.map((v, k) => [ss[k], ys[k], ...f.subarray(v * 10, v * 10 + 10)]);
          const c = vs[0] * 4;
          m.col = (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2]; m.surf = m.c[c + 3]; m.bay = f[A + 8]; m.style = f[A + 9];
          I.fill(vs[0], t, t + (quad ? 6 : 3));
          if (quad) t += 3;
          for (const q of less(r, hit)) {
            let o = p;
            if (q.s0 > r.s0) o = side(o, 0, q.s0, 1);
            if (q.s1 < r.s1) o = side(o, 0, q.s1, -1);
            if (q.y0 > r.y0) o = side(o, 1, q.y0, 1);
            if (q.y1 < r.y1) o = side(o, 1, q.y1, -1);
            if (o.length < 3) continue;
            const n = m.nv;
            for (const v of o) m.v(v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9]);
            for (let k = 1; k < o.length - 1; k++) m.tri(n, n + k, n + k + 1);
          }
        }
      }
    }
    m.col = col; m.surf = surf; m.bay = bay; m.style = style;
    this.holes = [];
  }
}
