import { yawForward } from '../../../core/geo.ts';
import type { Columns } from '../fields.ts';
import { SURF, at, pt2, shade, type MeshBuf, type Surf } from '../mesh.ts';
import type { City, Colonnade, Mass, Model } from '../model.ts';
import type { Band, Panel } from '../place.ts';
import type { Edge } from '../poly.ts';
import { material, num } from '../style.ts';
import { paveRecess } from '../terrainfix/basefit/floors.ts';

interface Loggia { s0: number; s1: number; y0: number; y1: number; depth: number; tiers: Panel[]; ceiling: Surf;   bands?: Band[]; piers?: Colonnade[] }

const bays = new WeakMap<Panel, Loggia>();
const same = (a: number, b: number) => Math.abs(a - b) < 0.05;
const FLOOR: Surf = { s: SURF.concrete, c: 0xa9a59c };

function stack(all: Panel[], p: Panel): Panel[] {
  const peers = all.filter((o) => o !== p && same(o.depth, p.depth) && same(o.s0, p.s0) && same(o.s1, p.s1));
  const out = [p];
  for (const dir of [1, -1]) for (;;) {
    const end = dir > 0 ? out[out.length - 1] : out[0];
    const next = peers.find((o) => !out.includes(o) && (dir > 0 ? same(o.y0, end.y1) : same(o.y1, end.y0)));
    if (!next) break;
    if (dir > 0) out.push(next); else out.unshift(next);
  }
  return out;
}

export function inLoggia(city: City, m: Model, src: Columns): Colonnade | undefined {
  const spot = src.at;
  if (!Array.isArray(m.b.panels) || !Array.isArray(spot) || !Number.isFinite(spot[0]) || !Number.isFinite(spot[1])) return undefined;
  const dir = Number.isFinite(src.yaw) ? yawForward(src.yaw!) : undefined, kind = src.kind.toLowerCase();
  for (let mi = 0; mi < m.masses.length; mi++) {
    const q = m.masses[mi];
    if (Number.isFinite(src.part) && q.part !== src.part) continue;
    for (const w of m.detail![mi].walls) {
      const e = w.e, all = w.fit?.panels;
      if (!all?.length || (dir && e.nx * dir[0] + e.nz * dir[1] < 0.6)) continue;
      const dx = spot[0] - e.a[0], dz = spot[1] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
      const host = all.filter((p) => p.depth <= -0.6 && o < 0 && o > p.depth && s > p.s0 && s < p.s1).sort((a, b) => a.y0 - b.y0)[0];
      if (!host) continue;
      const tiers = stack(all, host), reach = -host.depth, bottom = tiers[0].y0, top = tiers[tiers.length - 1].y1;
      const ground = q.grounded && bottom <= q.y0 + 0.01 ? Math.max(bottom, city.groundY(...pt2(e, s, -reach / 2))) : bottom, h = top - ground;
      const r = Math.min(reach / 3, (num(src.diameter, 0.1, 3) ?? Math.min(1, Math.max(0.3, h / 14))) / 2);
      const dressed = src.dressed === true && kind === 'piers';
      const pad = dressed ? r : r * 1.25, L = host.s1 - host.s0, span = L - 2 * pad;
      if (h < 1.8 || span <= 0) continue;
      const count = Math.round(num(src.count, 1, 80) ?? 0), asked = num(src.spacing, r * 2 + 0.3, 30);
      let gap = asked ?? Math.max(2.4, h * 0.4);
      const n = count || Math.max(2, Math.floor(span / gap) + 1);
      if (n > 1) gap = count && !asked ? span / (n - 1) : Math.min(gap, span / (n - 1));
      const len = n > 1 ? gap * (n - 1) : 0, c = Math.min(host.s1 - pad - len / 2, Math.max(host.s0 + pad + len / 2, s));
      const st = w.style, trad = st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic' || st.arch === 'house';
      const order = typeof src.order === 'string' ? src.order : trad && (kind === 'portico' || kind === 'colonnade') ? 'doric' : 'square';
      const surf = material(src.material, src.color, st.trim);
      const painted = /doric|ionic|corinth|tuscan|composite/.test(order);
      const bay: Loggia = { s0: host.s0, s1: host.s1, y0: bottom, y1: top, depth: host.depth, tiers, ceiling: painted ? { s: SURF.plain, c: shade(surf.c, 0.92) } : { ...tiers[0].wall, c: shade(tiers[0].wall.c, 0.85) } };
      if (tiers.some((t) => t.entered)) for (const t of tiers) t.entered = true;
      const row: Colonnade = { src, kind, mass: mi, wall: w, at: Array.from({ length: n }, (_, i) => c - len / 2 + i * gap), y0: ground, h, r, out: Math.min(-pad, Math.max(host.depth + pad, o)), order, surf, pediment: false, under: true };
      if (dressed) {
        const over = w.fit!.bands.filter((B) => B.s0 < host.s1 - 0.05 && B.s1 > host.s0 + 0.05), lintel = over.find((B) => Math.abs(B.y0 - top) < 0.1);
        if (lintel) bay.ceiling = { s: SURF.plain, c: lintel.surf.c };
        bay.bands = over.filter((B) => B.y0 >= bottom && B.y1 <= top);
        bay.piers = [...(bays.get(host)?.piers ?? []), row];
      }
      for (const t of tiers) bays.set(t, bay);
      return row;
    }
  }
  return undefined;
}

export function drawLoggia(m: MeshBuf, col: MeshBuf | null, q: Mass, e: Edge, p: Panel, foot: number, gr: number): boolean {
  const L = bays.get(p);
  if (!L) return false;
  const grounded = q.grounded && L.y0 <= q.y0 + 0.01, y0 = grounded && p === L.tiers[0] ? foot : p.y0, d = L.depth;
  const first = p === L.tiers[0], last = p === L.tiers[L.tiers.length - 1];
  const slab = (b: MeshBuf, y: number, up: number) => b.faceTo([at(e, L.s0, y, d), at(e, L.s1, y, d), at(e, L.s1, y, 0), at(e, L.s0, y, 0)], 0, up, 0);
  const cheek = (b: MeshBuf, s: number, k: number) => b.faceTo([at(e, s, y0, 0), at(e, s, y0, d), at(e, s, p.y1, d), at(e, s, p.y1, 0)], e.tx * k, 0, e.tz * k);
  const b = col ?? m;
  if (col) {
    if (!p.entered) return true;
    b.wall(e, p.s0, p.s1, y0, p.y1, 0, 0, d);
  } else {
    m.cuts = p.holes ? { e, list: p.holes } : null;
    const bare = (a: number, z: number, lo: number, hi: number) => { if (z - a > 0.005 && hi - lo > 0.005) m.paint(p.wall, 0, gr).wall(e, a, z, lo, hi, a, lo - q.y0, d); };
    if (p.win && p.id) {
      const end = p.a + p.n * p.bw, top = Math.min(p.y1, p.base + p.rows * p.win.floorH);
      bare(p.s0, p.s1, y0, p.base); bare(p.s0, p.s1, top, p.y1);
      bare(p.s0, p.a, p.base, top); bare(end, p.s1, p.base, top);
      m.paint(p.wall, p.id, p.bw).wall(e, p.a, end, p.base, top, p.bw * (p.index % 20), 0, d);
    } else bare(p.s0, p.s1, y0, p.y1);
    m.cuts = null;
    b.paint({ s: p.wall.s, c: shade(p.wall.c, 0.85) });
  }
  cheek(b, L.s0, 1); cheek(b, L.s1, -1);
  if (!col && L.bands) for (const B of L.bands) {
    if (B.y0 < p.y0 - 0.01 || B.y0 >= p.y1) continue;
    const k = Math.max(0.02, Math.min(B.depth, 0.04)), s0 = Math.max(B.s0, L.s0), s1 = Math.min(B.s1, L.s1);
    const across = (s: number, dir: number) => m.faceTo([at(e, s, B.y0, 0), at(e, s, B.y0, d), at(e, s, B.y1, d), at(e, s, B.y1, 0)], e.tx * dir, 0, e.tz * dir);
    m.paint(B.surf, 0, gr).wall(e, s0, s1, B.y0, B.y1, s0, B.y0 - q.y0, d + k);
    if (s0 - L.s0 < 0.05) across(L.s0 + k, 1);
    if (L.s1 - s1 < 0.05) across(L.s1 - k, -1);
    for (const K of L.piers!) for (const s of K.at) if (s > s0 && s < s1) m.ebox(e, s - K.r - k, s + K.r + k, B.y0, B.y1, K.out - K.r - k, K.out + K.r + k, 3);
  }
  if (last) { if (!col) b.paint(L.ceiling); slab(b, L.y1, -1); }
  if (first && grounded && !col && paveRecess(b.paint(FLOOR), p, e, L.s0, L.s1, d)) return true;
  if (first && (!grounded || !col)) { if (!col) b.paint(FLOOR); slab(b, grounded ? L.y0 + 0.03 : L.y0, 1); }
  if (first && grounded && !col && L.bands) m.wall(e, L.s0, L.s1, foot, L.y0 + 0.03, L.s0, 0);
  return true;
}
