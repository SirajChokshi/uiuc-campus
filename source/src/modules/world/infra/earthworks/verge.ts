import { sideW, type Street } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { Grid, clamp, hashStr, lerp, noise, rng, smooth } from '../../util.ts';
import type { V } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import type { Sink } from '../types.ts';
import { clearAt, levelAt } from './bank.ts';
import { guardRail } from './hard.ts';
import { MIX_RIPRAP, MIX_SOIL, Plant, SCRUB, plant } from './shared.ts';
import { Sheet } from './sheet.ts';
import { bush } from './slope.ts';

export interface Verge { st: Street; d: number; s0: number; s1: number; o0: number; w: number; dh: number; stone: boolean }
export interface Guard { pts: V[] }

const STEP = 6;

function steepCells(M: Model) {
  const t = M.t, seen = new Set<number>(), key = (x: number, z: number) => Math.floor(x / 32) * 4096 + Math.floor(z / 32), C = t.cell;
  for (let r = 0; r < t.rows - 1; r++) for (let c = 0; c < t.cols - 1; c++) {
    const a = t.v(c, r), dx = t.v(c + 1, r) - a, dz = t.v(c, r + 1) - a;
    if (dx * dx + dz * dz < (0.13 * C) ** 2) continue;
    const x0 = Math.floor((t.x0 + c * C - 20) / 32), x1 = Math.floor((t.x0 + (c + 1) * C + 20) / 32), z0 = Math.floor((t.z0 + r * C - 20) / 32), z1 = Math.floor((t.z0 + (r + 1) * C + 20) / 32);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) seen.add(i * 4096 + j);
  }
  return (x: number, z: number) => seen.has(key(x, z));
}

export function verges(p: InfraPlan): { verges: Verge[]; guards: Guard[] } {
  const M = p.M, L = M.L, t = M.t, vs: Verge[] = [], gs: Guard[] = [];
  if (t.flat) return { verges: vs, guards: gs };
  const cells = steepCells(M), taken = new Grid<[number, number]>(16);
  const W = clamp(t.cell * 0.75, 8, 12);
  for (const st of L.streets) {
    const e = st.e, rail = e.cls === 'rail';
    if (e.hidden || e.bridge || e.layer < 0 || (!rail && (e.cls !== 'drive' || e.rank < 3 || st.prof))) continue;
    const len = e.line.len;
    if (len < 24) continue;
    let any = false;
    const P = e.line.p;
    for (let i = 0; i < P.length - 1 && !any; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 20) || 1;
      for (let k = 0; k <= n && !any; k++) any = cells(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
    }
    if (!any) continue;
    const spans = rail ? st.vis ?? [] : [[st.end[0].trim + 6, len - st.end[1].trim - 6]];
    for (const [a, b] of spans) for (const d of [-1, 1]) {
      if (b - a < 18) continue;
      const o0 = rail ? 2.8 : e.hw + sideW(st.side[d > 0 ? 1 : 0]) + 0.8;
      let run: { s: number; dh: number }[] = [];
      const flush = () => {
        if (run.length >= 4) {
          const dh = run.reduce((m, r) => m + r.dh, 0) / run.length, s0 = run[0].s, s1 = run[run.length - 1].s, stone = !rail && dh > 0 && dh / W > 0.4;
          const v: Verge = { st, d, s0, s1, o0, w: W, dh, stone };
          vs.push(v);
          for (const r of run) { const q = e.line.pt(r.s, d * (o0 + W / 2)); taken.add(q, q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6); }
          const [mx, mz] = e.line.at((s0 + s1) / 2);
          p.add(mx, mz, (o) => drawVerge(o, M, v, p.scale));
          if (!rail && e.rank >= 4 && dh < -2.2 && dh / W < -0.22) {
            const pts: V[] = [];
            let ok = true;
            for (let s = s0 + 3; s <= s1 - 3; s += 3) {
              const [x, z] = e.line.pt(s, d * (o0 + 0.3));
              if (!p.free(x, z, 0.4) || L.cutAt(st, s, d > 0 ? 1 : 0) > 0) { ok = false; break; }
              pts.push([x, levelAt(M, x, z), z]);
            }
            if (ok && pts.length > 4 && !st.side[d > 0 ? 1 : 0].walk) { gs.push({ pts }); guard(p, pts, -d); }
          }
        }
        run = [];
      };
      for (let s = a + 6; s <= b - 6; s += STEP) {
        const [x, z, dx, dz] = e.line.at(s), nx = -dz * d, nz = dx * d;
        if (!cells(x, z) || (st.prof && L.deck(st, s) - t.at(x, z) > 0.15) || taken.at(x + nx * (o0 + W / 2), z + nz * (o0 + W / 2)).length) { flush(); continue; }
        const y0 = t.at(x + nx * o0, z + nz * o0), dh = t.at(x + nx * (o0 + W), z + nz * (o0 + W)) - y0;
        const steep = Math.abs(dh) / W > (rail ? 0.17 : 0.24);
        const clear = steep && [0.1, 0.5, 1].every((f) => clearAt(p, x + nx * (o0 + W * f), z + nz * (o0 + W * f), e))
          && ![1.2, 1.5].some((f) => M.zones.at(x + nx * (o0 + W * f), z + nz * (o0 + W * f))?.water)
          && (rail || !M.g.near(x, z, 30, (q) => q.cls === 'rail' || q.bridge).length);
        if (!clear || (run.length && Math.sign(run[0].dh) !== Math.sign(dh)) || run.length > 8) flush();
        if (clear) run.push({ s, dh });
      }
      flush();
    }
  }
  return { verges: vs, guards: gs };
}

function guard(p: InfraPlan, pts: V[], side: number) {
  const m = pts[pts.length >> 1];
  p.add(m[0], m[2], (o) => guardRail(o, pts, side));
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    p.box((a[0] + b[0]) / 2, Math.min(a[1], b[1]), (a[2] + b[2]) / 2, 0.2, 0.8 + Math.abs(a[1] - b[1]), l, Math.atan2(b[0] - a[0], b[2] - a[2]), 'railing');
  }
}

function drawVerge(o: Sink, M: Model, v: Verge, scale: number) {
  if (o.lod > 0 || o.quality === 'low') return;
  const e = v.st.e, len = v.s1 - v.s0, key = hashStr(`${e.road.id}${v.s0}${v.d}`) & 0xffff, n = Math.ceil(len / 1.5), K = 8, sh = new Sheet(n + 1, K + 1), up = [0, 1, 0];
  const line = e.line;
  const field = (f: number, u: number, s: number) => Math.min(smooth(0, 9, Math.min(f, 1 - f) * len), smooth(0, 0.3, u), 1 - smooth(0.7, 1, u)) * (0.6 + 0.6 * noise(s / 8, u * 3, key));
  const off = (u: number) => v.d * (v.o0 + v.w * (v.dh > 0 ? 1 - u : u));
  for (let i = 0; i <= n; i++) {
    const f = i / n, s = lerp(v.s0, v.s1, f);
    for (let j = 0; j <= K; j++) {
      const u = j / K, [x, z] = line.pt(s, off(u)), c = field(f, u, s);
      const rill = smooth(0.62, 0.85, noise(s / 3.2, u * 0.8, key + 1)) * smooth(0.15, 0.5, u), worn = smooth(0.55, 0.75, noise(s / 10, u * 2, key + 2));
      const stone = v.stone ? c * 1.2 : 0, worn0 = v.stone ? 0 : 0.8 * Math.max(rill * 0.8, worn * 0.7) * c, edge = j === 0 || j === K || i === 0 || i === n;
      const cover = c * 1.3 * (1.3 * noise(s / 13, u * 1.5, key + 3) - 0.1);
      sh.set(i, j, x, levelAt(M, x, z) + 0.02, z, s, 10 + u * v.w, edge ? 0 : worn0, edge ? 0 : stone, edge ? 0 : cover, lerp(1, 0.92, c) - rill * 0.1);
    }
  }
  sh.emit(o, M, v.stone ? MIX_RIPRAP : MIX_SOIL, 0, n, () => up);
  const R = rng(key), out = o.own(SCRUB);
  for (let i = 0; i < len * v.w * 0.18 * scale * scale; i++) {
    const f = R(), u = R(), s = lerp(v.s0, v.s1, f), r = R(), [x, z] = line.pt(s, off(u));
    if (field(f, u, s) < 0.6 || noise(s / 7, u * 2, key + 5) < 0.45) continue;
    const y = M.t.at(x, z);
    if (v.stone) { o.put('earthworks.rock', x, y - 0.08, z, r * 9, 0.25 + r * 0.3); continue; }
    if (r > 0.97) { bush(o, x, y, z, 0.9 + (r - 0.97) * 25, R); continue; }
    plant(out, x, y - 0.08, z, r < 0.15 ? Plant.Goldenrod : r < 0.3 ? Plant.Forb : r < 0.55 ? Plant.Dry : Plant.Seeded, r * 50, 0.6 + R() * 0.6, 1.3, 0.85 + R() * 0.3);
  }
}
