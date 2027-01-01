import type { Bounds, Building, XZ } from '../../core/data.ts';
import { Grid, bbox } from './util.ts';

type Span = [number, number];

const GAP = 0.6;
const ALONG = 0.9;
const STUB = 0.8, TOUCH = 0.3;

const open = (b: Building) => /canopy|^roof$|carport|shelter|gazebo|stadium/i.test(b.kind ?? '');

interface Walls { rings: XZ[][]; b: Bounds }
const index = new WeakMap<Building[], Grid<Walls>>();

function wallsOf(buildings: Building[]) {
  let g = index.get(buildings);
  if (g) return g;
  g = new Grid<Walls>(32);
  for (const q of buildings) {
    if (!(q?.polygon?.[0]?.length >= 3) || open(q)) continue;
    const b = bbox(q.polygon[0]);
    g.addB({ rings: q.polygon, b }, b);
  }
  index.set(buildings, g);
  return g;
}

function against(g: Grid<Walls>, a: XZ, b: XZ, len: number): Span[] {
  const x0 = Math.min(a[0], b[0]) - GAP, x1 = Math.max(a[0], b[0]) + GAP, z0 = Math.min(a[1], b[1]) - GAP, z1 = Math.max(a[1], b[1]) + GAP;
  const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, out: Span[] = [];
  for (const { rings, b: q } of g.box(x0, z0, x1, z1)) {
    if (q.maxX < x0 || q.minX > x1 || q.maxZ < z0 || q.minZ > z1) continue;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const px = r[j][0] - a[0], pz = r[j][1] - a[1], wx = r[i][0] - r[j][0], wz = r[i][1] - r[j][1], wl = Math.hypot(wx, wz);
      if (wl < 1e-6 || Math.abs(wx * ux + wz * uz) < ALONG * wl) continue;
      const s0 = px * ux + pz * uz, ds = wx * ux + wz * uz, o0 = pz * ux - px * uz, dOff = wz * ux - wx * uz;
      let t0 = 0, t1 = 1;
      if (Math.abs(dOff) < 1e-9) { if (Math.abs(o0) > GAP) continue; }
      else {
        const e0 = (-GAP - o0) / dOff, e1 = (GAP - o0) / dOff;
        t0 = Math.max(0, Math.min(e0, e1)); t1 = Math.min(1, Math.max(e0, e1));
        if (t1 <= t0) continue;
      }
      const u = s0 + ds * t0, v = s0 + ds * t1, lo = Math.max(0, Math.min(u, v)), hi = Math.min(len, Math.max(u, v));
      if (hi > lo) out.push([lo, hi]);
    }
  }
  out.sort((m, n) => m[0] - n[0]);
  const joined: Span[] = [];
  for (const s of out) {
    const last = joined[joined.length - 1];
    if (last && s[0] - last[1] < STUB) last[1] = Math.max(last[1], s[1]); else joined.push(s);
  }
  return joined.filter(([lo, hi]) => hi - lo >= Math.min(TOUCH, len * 0.5));
}

export function offWalls(buildings: Building[], a: XZ, b: XZ, spans: Span[]): Span[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!spans.length || len < 1e-6) return spans;
  const walls = against(wallsOf(buildings), a, b, len);
  if (!walls.length) return spans;
  const out: Span[] = [];
  for (const [k0, k1] of spans) {
    const end = k1 * len;
    let from = k0 * len;
    const keep = (to: number) => { if (to - from >= STUB) out.push([from <= 0 ? 0 : from / len, to >= len ? 1 : to / len]); };
    for (const [lo, hi] of walls) {
      if (hi <= from || lo >= end) continue;
      keep(lo);
      from = hi;
    }
    keep(end);
  }
  return out;
}
