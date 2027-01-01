import { SURF as S, type Surf } from '../mesh.ts';
import type { Detail, Wall } from '../model.ts';
import { segDist, type Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import type { Style } from '../style.ts';

const upper = (st: Style) => st.top?.wall ?? st.wall;
const known = new WeakMap<Detail, Map<Edge, Surf>>();
const NONE = new Map<Edge, Surf>();

function sidesOf(d: Detail) {
  let out = known.get(d);
  if (out) return out;
  out = new Map();
  const st = d.style, R = d.roof;
  if (!R.walls.length || R.skirt || st.arch === 'greenhouse' || st.feat.has('timber') || !d.walls.some((w) => w.style !== st)) { known.set(d, NONE); return NONE; }
  const spans = new Map<Edge, [number, number]>();
  for (const { e, pts } of R.walls) {
    const k = spans.get(e) ?? spans.set(e, [Infinity, -Infinity]).get(e)!;
    for (const p of pts) { const s = (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz; k[0] = Math.min(k[0], s); k[1] = Math.max(k[1], s); }
  }
  const base = upper(st);
  for (const [e, [s0, s1]] of spans) {
    const mid = (s0 + s1) / 2, x = e.a[0] + e.tx * mid, z = e.a[1] + e.tz * mid;
    let host: Wall | undefined, near = 1.2;
    for (const w of d.walls) {
      if (w.e.nx * e.nx + w.e.nz * e.nz < 0.95) continue;
      const { d: off } = segDist(x, z, w.e.a, w.e.b);
      if (off < near) { near = off; host = w; }
    }
    if (!host || host.style === st) continue;
    const h = host.style, own = upper(h);
    if ((h.top ?? h).glass !== undefined || own.s === S.glass || own.s === S.glass_grid || h.arch === 'greenhouse') continue;
    if (own.s !== base.s || own.c !== base.c) out.set(e, own);
  }
  if (!out.size) out = NONE;
  known.set(d, out);
  return out;
}

export function cladGables(d: Detail, R: RoofPlan): RoofPlan {
  const k = sidesOf(d);
  return k.size ? { ...R, walls: R.walls.map((w) => (!w.surf && k.has(w.e) ? { ...w, surf: k.get(w.e) } : w)) } : R;
}

export const gableClad = (d: Detail, e: Edge, or: Surf) => sidesOf(d).get(e) ?? or;
