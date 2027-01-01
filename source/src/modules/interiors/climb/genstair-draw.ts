import type { XZ } from '../../../core/data.ts';
import { RAIL_TOP } from '../../../core/rail-guard.ts';
import { around, type Solids } from '../fix/cores-climb.ts';
import { inPoly, inRect, type Rect } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import { isSideEntry, legY, type Leg, type Shape } from './genstair-shape.ts';

const STEP = 0x9c9a94, NOSE = 0x4a4a4a, RAIL = 0xb0b0b0, POST = 0x8a8a8a, THICK = 0.22;
type V = [number, number, number];

interface Edge { a: XZ; b: XZ; out: XZ; ya: number; yb: number; end: 'foot' | 'head' | null }
const edgesOf = (l: Leg): Edge[] => {
  const { x0, z0, x1, z1 } = l.r, c: XZ[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], o: XZ[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  return c.map((a, i) => {
    const b = c[(i + 1) % 4];
    return { a, b, out: o[i], ya: legY(l, a[0], a[1]), yb: legY(l, b[0], b[1]), end: null };
  });
};

export function openEdges(s: Shape): (Edge & { leg: number })[] {
  const out: (Edge & { leg: number })[] = [];
  s.legs.forEach((l, k) => {
    for (const e of edgesOf(l)) {
      const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), n = Math.max(1, Math.ceil(len / 0.1));
      const along = (t: number): XZ => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
      const free = (t: number) => {
        const q = along(t), x = q[0] + e.out[0] * 0.05, z = q[1] + e.out[1] * 0.05, y = e.ya + (e.yb - e.ya) * t;
        if (k === 0 && isSideEntry(s, true, q[0], q[1], e.out)) return false;
        if (k === s.legs.length - 1 && isSideEntry(s, false, q[0], q[1], e.out)) return false;
        return !s.legs.some((m, j) => j !== k && inRect(m.r, x, z) && Math.abs(legY(m, x, z) - y) < 0.4);
      };
      const flat = l.y0 !== l.y1 && Math.abs(e.ya - e.yb) < 1e-6;
      const end = flat && k === 0 && e.ya < 0.01 ? 'foot' : flat && k === s.legs.length - 1 && e.ya > s.rise - 0.01 ? 'head' : null;
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const f = i < n && free((i + 0.5) / n);
        if (f && from < 0) from = i;
        if (f || from < 0) continue;
        const t0 = from / n, t1 = i / n;
        out.push({ a: along(t0), b: along(t1), out: e.out, ya: e.ya + (e.yb - e.ya) * t0, yb: e.ya + (e.yb - e.ya) * t1, end, leg: k });
        from = -1;
      }
    }
  });
  return out;
}

const slab = (M: Mesher, m: Mat, col: number, r: Rect, y0: number, y1: number, skip = '') => M.box(m, col, (r.x0 + r.x1) / 2, y0, (r.z0 + r.z1) / 2, r.x1 - r.x0, y1 - y0, r.z1 - r.z0, skip);

function rail(M: Mesher, a: XZ, ya: number, b: XZ, yb: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.1));
  if (len < 0.15) return;
  for (const h of [0.95, 0.5]) M.rod('metal', RAIL, [a[0], ya + h, a[1]], [b[0], yb + h, b[1]], h > 0.9 ? 0.04 : 0.03);
  for (let i = 0; i <= n; i++) { const t = i / n; M.box('metal', POST, a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t, a[1] + (b[1] - a[1]) * t, 0.035, 0.95, 0.035); }
}

export function drawStair(M: Mesher, s: Shape, y: number, solid: boolean) {
  const side = shade(STEP, 0.85);
  for (const l of s.legs) {
    if (l.y0 === l.y1) { slab(M, 'paint', STEP, l.r, y + (solid ? 0 : l.y0 - THICK), y + l.y0, solid ? 'b' : ''); continue; }
    const n = Math.max(3, Math.round((l.y1 - l.y0) / 0.17)), dy = (l.y1 - l.y0) / n, along = l.d[0] ? l.r.x1 - l.r.x0 : l.r.z1 - l.r.z0, run = along / n;
    const part = (k0: number, k1: number): Rect => {
      const a = k0 * along, b = k1 * along;
      if (l.d[0] > 0) return { ...l.r, x0: l.r.x0 + a, x1: l.r.x0 + b };
      if (l.d[0] < 0) return { ...l.r, x0: l.r.x1 - b, x1: l.r.x1 - a };
      if (l.d[1] > 0) return { ...l.r, z0: l.r.z0 + a, z1: l.r.z0 + b };
      return { ...l.r, z0: l.r.z1 - b, z1: l.r.z1 - a };
    };
    for (let i = 0; i < n; i++) {
      const lo = y + l.y0 + i * dy, hi = lo + dy, r = part(i / n, (i + 1) / n);
      slab(M, 'paint', STEP, r, solid ? y : lo - THICK, hi, 'b');
      slab(M, 'paint', NOSE, part(i / n, (i + 0.25) / n), hi, hi + 0.005, 'b');
    }
    if (!solid) {
      const { x0, z0, x1, z1 } = l.r, c = (x: number, z: number): V => [x, y + legY(l, x, z) - THICK, z];
      const p = c(x0, z0), u = c(x1, z0), v = c(x0, z1);
      M.quad('paint', side, p, [u[0] - p[0], u[1] - p[1], 0], [0, v[1] - p[1], v[2] - p[2]]);
    }
  }
  for (const e of openEdges(s)) {
    if (e.end || (e.ya < 0.2 && e.yb < 0.2)) continue;
    rail(M, [e.a[0] - e.out[0] * 0.05, e.a[1] - e.out[1] * 0.05], y + e.ya, [e.b[0] - e.out[0] * 0.05, e.b[1] - e.out[1] * 0.05], y + e.yb);
  }
}

export function rimEdges(s: Shape, holes: readonly Rect[], room: PRoom, keep: readonly Rect[] = [], feet: readonly XZ[] = []) {
  const out: { a: XZ; b: XZ }[] = [];
  for (const h of holes) for (const e of edgesOf({ r: h, d: [1, 0], y0: 0, y1: 0 })) {
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), n = Math.max(1, Math.ceil(len / 0.1));
    const along = (t: number): XZ => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    const free = (t: number) => {
      const q = along(t), x = q[0] + e.out[0] * 0.08, z = q[1] + e.out[1] * 0.08;
      if (feet.some((f) => Math.hypot(f[0] - q[0], f[1] - q[1]) < 0.7) || holes.some((o) => inRect(o, x, z)) || keep.some((o) => inRect(o, x, z, 0.02)) || !inPoly(room.poly, x, z) || !inPoly(room.poly, q[0] + e.out[0] * 0.3, q[1] + e.out[1] * 0.3)) return false;
      if (inRect(s.legs[s.legs.length - 1].r, q[0], q[1], 0.01) && isSideEntry(s, false, q[0], q[1], e.out)) return false;
      return legY(s.legs[s.legs.length - 1], q[0], q[1]) < s.rise - 0.05 || !inRect(s.legs[s.legs.length - 1].r, q[0], q[1], 0.01) || (s.legs[s.legs.length - 1].d[0] * e.out[0] + s.legs[s.legs.length - 1].d[1] * e.out[1]) < 0.5;
    };
    let from = -1;
    for (let i = 0; i <= n; i++) {
      const f = i < n && free((i + 0.5) / n);
      if (f && from < 0) from = i;
      if (f || from < 0) continue;
      out.push({ a: along(from / n), b: along(i / n) });
      from = -1;
    }
  }
  return out;
}

export function drawRim(M: Mesher, rim: readonly { a: XZ; b: XZ }[]) { for (const e of rim) rail(M, e.a, 0, e.b, 0); }

export function drawLining(M: Mesher, holes: readonly Rect[], y0: number, y1: number, wall: Mat, wc: number) {
  if (y1 - y0 < 0.01) return;
  const up: V = [0, y1 - y0, 0];
  for (const h of holes) for (const e of edgesOf({ r: h, d: [1, 0], y0: 0, y1: 0 })) {
    const k = e.a[0] === e.b[0] ? 1 : 0, len = e.b[k] - e.a[k];
    const cuts = [0, 1, ...holes.flatMap((o) => (k ? [o.z0, o.z1] : [o.x0, o.x1])).map((v) => (v - e.a[k]) / len).filter((t) => t > 0 && t < 1)].sort((u, v) => u - v);
    const along = (t: number): XZ => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const m = along((cuts[i] + cuts[i + 1]) / 2);
      if (cuts[i + 1] - cuts[i] < 1e-3 || holes.some((o) => inRect(o, m[0] + e.out[0] * 0.01, m[1] + e.out[1] * 0.01))) continue;
      const a = along(cuts[i]), b = along(cuts[i + 1]);
      M.quad(wall, wc, [a[0], y0, a[1]], [b[0] - a[0], 0, b[1] - a[1]], up);
      M.quad(wall, wc, [b[0], y0, b[1]], [a[0] - b[0], 0, a[1] - b[1]], up);
    }
  }
}

export function drawBeyond(M: Mesher, s: Shape, holes: readonly Rect[], y: number, lid: number, up: boolean, wall: Mat, wc: number, roof: number, head = 2.6) {
  const b = { x0: s.box.x0 - 0.05, z0: s.box.z0 - 0.05, x1: s.box.x1 + 0.05, z1: s.box.z1 + 0.05 };
  const lo = up ? lid : y - 0.02, hi = up ? y + s.rise + Math.min(2.6, head) : -0.01;
  drawLining(M, [b], lo, hi, wall, wc);
  if (up) {
    M.quad('wall_paint', roof, [b.x0, hi, b.z0], [b.x1 - b.x0, 0, 0], [0, 0, b.z1 - b.z0]);
    M.quad('glow', 0xfff0dc, [(b.x0 + b.x1) / 2 - 0.4, hi - 0.02, (b.z0 + b.z1) / 2 - 0.15], [0.8, 0, 0], [0, 0, 0.3]);
    for (const r of around(b, [...holes])) slab(M, 'paint', STEP, r, y + s.rise - 0.1, y + s.rise);
  } else {
    M.quad('paint', shade(STEP, 0.8), [b.x0, lo, b.z1], [b.x1 - b.x0, 0, 0], [0, 0, b.z0 - b.z1]);
    for (const r of around(b, [...holes])) slab(M, 'paint', STEP, r, -0.1, -0.01);
  }
}

export function solidStair(s: Shape, y: number, solid: boolean, S: Solids) {
  const wedge = (r: Rect, at: (x: number, z: number) => number, deep: number, base: number | null) => {
    const pts: V[] = [];
    for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) { const t = at(x, z); pts.push([x, t, z], [x, base ?? t - deep, z]); }
    S.wedge(pts);
  };
  for (const l of s.legs) {
    if (l.y0 === l.y1) S.box((l.r.x0 + l.r.x1) / 2, y + (solid ? -0.2 : l.y0 - THICK), (l.r.z0 + l.r.z1) / 2, l.r.x1 - l.r.x0, solid ? l.y0 + 0.2 : THICK, l.r.z1 - l.r.z0, 0, true);
    else wedge(l.r, (x, z) => y + legY(l, x, z), THICK + 0.05, solid ? y - 0.2 : null);
  }
  for (const e of openEdges(s)) {
    if (e.end) continue;
    const t = 0.05, r = { x0: Math.min(e.a[0], e.b[0]), z0: Math.min(e.a[1], e.b[1]), x1: Math.max(e.a[0], e.b[0]), z1: Math.max(e.a[1], e.b[1]) };
    if (e.out[0] > 0) r.x1 += t; else if (e.out[0] < 0) r.x0 -= t; else if (e.out[1] > 0) r.z1 += t; else r.z0 -= t;
    const l = s.legs[e.leg], pts: V[] = [];
    for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) { const h = y + legY(l, x, z); pts.push([x, h + 1.05, z], [x, h - 0.1, z]); }
    S.wedge(pts);
    if (!S.guard) continue;
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), n = Math.max(1, Math.ceil(len / 0.4)), d = len / n, alongX = Math.abs(e.b[0] - e.a[0]) > Math.abs(e.b[1] - e.a[1]);
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, x = e.a[0] + (e.b[0] - e.a[0]) * f + e.out[0] * t / 2, z = e.a[1] + (e.b[1] - e.a[1]) * f + e.out[1] * t / 2;
      const h = e.ya + (e.yb - e.ya) * f, slope = (Math.abs(e.yb - e.ya) / n) / 2;
      let top = h + RAIL_TOP;
      for (const o of s.legs) {
        if (o === l || x < o.r.x0 - 0.3 || x > o.r.x1 + 0.3 || z < o.r.z0 - 0.3 || z > o.r.z1 + 0.3) continue;
        const v = legY(o, Math.min(o.r.x1, Math.max(o.r.x0, x)), Math.min(o.r.z1, Math.max(o.r.z0, z)));
        if (v > h + 0.4) top = Math.min(top, v - THICK - 0.1);
      }
      const lo = h + 1.05 - slope;
      if (top > lo + 0.05) S.guard(x, y + lo, z, alongX ? d : t, top - lo, alongX ? t : d, 0);
    }
  }
}

export function solidRim(rim: readonly { a: XZ; b: XZ }[], S: Solids) {
  for (const e of rim) {
    S.box((e.a[0] + e.b[0]) / 2, 0, (e.a[1] + e.b[1]) / 2, Math.abs(e.b[0] - e.a[0]) + 0.05, 1.1, Math.abs(e.b[1] - e.a[1]) + 0.05, 0);
    S.guard?.((e.a[0] + e.b[0]) / 2, 1.1, (e.a[1] + e.b[1]) / 2, Math.abs(e.b[0] - e.a[0]) + 0.05, RAIL_TOP - 1.1, Math.abs(e.b[1] - e.a[1]) + 0.05, 0);
  }
}
