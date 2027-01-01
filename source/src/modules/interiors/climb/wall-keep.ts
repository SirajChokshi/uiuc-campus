import type { XZ } from '../../../core/data.ts';
import { inPoly, inRect, inRing } from '../geom.ts';
import type { Mesher } from '../mesher.ts';
import { HALF, type Plan } from '../plan.ts';
import { endOf, runsOn } from './genstair-plan.ts';
import { crosses } from './tall-draw.ts';
import { onDrumStrip } from './tall-drum.ts';
import { hasDrum } from './tall-plan.ts';
import { laidOn } from './walkstair-plan.ts';

const STEP = 0.1, CELL = 2, DRAWN = [0.6, 1.2], SOLID = [0.6, 1.1], DEEP = 0.12;
interface Box { x: number; z: number; w: number; d: number; c: number; s: number; y0: number; y1: number }
const boxes = new WeakMap<Plan, Box[]>();

export const resetSolids = (p: Plan) => { boxes.set(p, []); };

export function noteSolid(p: Plan, x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number) {
  const list = boxes.get(p);
  if (!list || y0 > SOLID[1] || y0 + h < SOLID[0]) return () => {};
  const b = { x, z, w: w / 2, d: d / 2, c: Math.cos(yaw), s: Math.sin(yaw), y0, y1: y0 + h };
  list.push(b);
  return () => { const k = list.indexOf(b); if (k >= 0) list.splice(k, 1); };
}

const key = (i: number, j: number) => (i + 20000) * 40000 + (j + 20000);
function grid<T>() {
  const m = new Map<number, T[]>();
  return {
    add(x0: number, z0: number, x1: number, z1: number, v: T) {
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = key(i, j), l = m.get(k);
        if (l) l.push(v); else m.set(k, [v]);
      }
    },
    at: (x: number, z: number): T[] => m.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [],
  };
}

function meets(q: Box, a: XZ, b: XZ) {
  const loc = ([x, z]: XZ): XZ => [(x - q.x) * q.c - (z - q.z) * q.s, (x - q.x) * q.s + (z - q.z) * q.c];
  const u = loc(a), v = loc(b), h = [q.w, q.d];
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 2; k++) {
    const d = v[k] - u[k];
    if (Math.abs(d) < 1e-9) { if (Math.abs(u[k]) > h[k]) return false; continue; }
    const e = (-h[k] - u[k]) / d, f = (h[k] - u[k]) / d;
    t0 = Math.max(t0, Math.min(e, f)); t1 = Math.min(t1, Math.max(e, f));
    if (t0 > t1) return false;
  }
  return true;
}

function slices(M: Mesher, y: number) {
  const g = grid<number[]>();
  for (const [mat, b] of M.bufs) {
    if (mat === 'glow' || mat === 'sign') continue;
    const P = b.pos;
    for (let i = 0; i < b.idx.length; i += 3) {
      const q = [b.idx[i] * 3, b.idx[i + 1] * 3, b.idx[i + 2] * 3], cut: number[] = [];
      if (Math.abs(b.nor[q[0] + 1]) > 0.5) continue;
      for (let k = 0; k < 3; k++) {
        const u = q[k], v = q[(k + 1) % 3], e = P[u + 1] - y, f = P[v + 1] - y;
        if ((e > 0) === (f > 0)) continue;
        const t = e / (e - f);
        cut.push(P[u] + (P[v] - P[u]) * t, P[u + 2] + (P[v + 2] - P[u + 2]) * t);
      }
      if (cut.length === 4) g.add(Math.min(cut[0], cut[2]), Math.min(cut[1], cut[3]), Math.max(cut[0], cut[2]), Math.max(cut[1], cut[3]), cut);
    }
  }
  return (a: XZ, b: XZ, ux: number, uz: number) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    for (const [x, z] of [a, b]) for (const s of g.at(x, z)) {
      const ex = s[2] - s[0], ez = s[3] - s[1], l = Math.hypot(ex, ez), den = dx * ez - dz * ex;
      if (l < 0.01 || Math.abs(ex * ux + ez * uz) / l < 0.8 || Math.abs(den) < 1e-9) continue;
      const t = ((s[0] - a[0]) * ez - (s[1] - a[1]) * ex) / den, r = ((s[0] - a[0]) * dz - (s[1] - a[1]) * dx) / den;
      if (t >= 0 && t <= 1 && r >= -0.01 && r <= 1.01) return true;
    }
    return false;
  };
}

export function wallWay(p: Plan, x: number, z: number, ux: number, uz: number) {
  if (crosses(p, x, z, ux, uz) || (hasDrum(p.floor) && onDrumStrip(p, x, z, 0.1))) return true;
  return laidOn(p).some((l) => !l.w.level && inRing(l.well, x, z)) || runsOn(p).some((r) => {
    const e = endOf(r);
    return Math.hypot(x - e[0], z - e[1]) < 0.6 || r.holes.some((q) => inRect(q, x, z, -0.05));
  });
}

export function keepWalls(p: Plan, M: Mesher, add: (a: XZ, b: XZ, out: XZ, h: number) => void) {
  const list = boxes.get(p);
  if (!list) return;
  const solid = grid<Box>(), put = (q: Box) => {
    const r = Math.hypot(q.w, q.d);
    solid.add(q.x - r, q.z - r, q.x + r, q.z + r, q);
  };
  list.forEach(put);
  const shut = (a: XZ, b: XZ) => [a, b].some((c) => solid.at(c[0], c[1]).some((q) => SOLID.some((y) => y >= q.y0 && y <= q.y1) && meets(q, a, b)));
  let drawn: ReturnType<typeof slices>[] | null = null;
  for (const w of p.walls) for (const sg of [1, -1]) {
    const room = sg > 0 ? w.left : w.right;
    if (room < 0 || p.rooms[room].kind === 'reserved') continue;
    const R = p.rooms[room], ext = w.left < 0 || w.right < 0, face = ext ? 0 : HALF, out: XZ = [w.dz * sg, -w.dx * sg];
    const at = (t: number, off: number): XZ => [w.a[0] + w.dx * t - w.dz * sg * off, w.a[1] + w.dz * t + w.dx * sg * off];
    for (const [a, b] of p.solids(w)) {
      const n = Math.ceil((b - a) / STEP), d = (b - a) / n;
      let from = -1;
      for (let k = 0; k <= n; k++) {
        let need = false;
        if (k < n) {
          const t = a + (k + 0.5) * d, e = at(t, face + 0.2), f = at(t, -0.4);
          if (!shut(e, f) && inPoly(R.poly, ...e) && !wallWay(p, ...at(t, 0), w.dx, w.dz)) {
            drawn ??= DRAWN.map((y) => slices(M, y));
            need = drawn.every((s) => s(e, f, w.dx, w.dz));
          }
        }
        if (need && from < 0) from = k;
        if (need || from < 0) continue;
        const t0 = a + from * d, t1 = a + k * d, off = ext ? DEEP / 2 : 0;
        if (t1 - t0 > 0.05) {
          const u = at(t0, off), v = at(t1, off), was = list.length;
          add(u, v, out, R.h);
          list.slice(was).forEach(put);
        }
        from = -1;
      }
    }
  }
}
