import type { SignSpot } from '../../../build.ts';
import { panesOn } from '../../../fixes/clearance.ts';
import { isBrick, isStone, pt2, shade, SURF as S, type MeshBuf, type Surf } from '../../../mesh.ts';
import { inMass, type Door, type Model, type Wall } from '../../../model.ts';
import { takenOn } from '../../../named.ts';
import type { Edge } from '../../../poly.ts';
import { MODE, TRIM, type Style, type Win } from '../../../style.ts';
import { factsOf, historic } from '../../brickwork.ts';

export interface Rect { s0: number; s1: number; y0: number; y1: number }
export const meets = (a: Rect, b: Rect) => a.s0 < b.s1 && a.s1 > b.s0 && a.y0 < b.y1 && a.y1 > b.y0;
const grow = (r: Rect, x: number, y = x): Rect => ({ s0: r.s0 - x, s1: r.s1 + x, y0: r.y0 - y, y1: r.y1 + y });
export const lumOf = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

const COVERED = new Set(['osm:way/1548937038', 'osm:way/207763145', 'osm:way/245375045', 'osm:way/265508785', 'osm:way/292816891', 'osm:way/304023318', 'osm:way/545927602', 'osm:way/556585160', 'osm:way/556871041', 'osm:way/562938719', 'osm:way/742693634', 'osm:way/761913581',
  'osm:way/402050778', 'osm:way/402050781', 'osm:way/613802809', 'osm:way/615234452', 'osm:way/615234453']);
const HUNG: readonly (readonly [number, number, number])[] = [
  [-1463.8, 682.9, 5.2], [-1324.4, -1019.3, 3.6], [-681.6, -110.7, 4.3], [-392.5, -234.5, 8.0], [185.7, 428.1, 3.5], [-302.3, -294.2, 5.0],
  [-522.4, -290.1, 9.8], [-369.3, -154.3, 1.6], [-75.4, -453.0, 2.3], [-194.4, -787.8, 9.2], [-16.8, 741, 3.2], [-262.5, -283, 3.0],
  [-676.9, -194.4, 5.8], [-282.9, -226.2, 2.4], [-470.4, -318.3, 3.6], [-430, -516.5, 2.3], [-991.5, -448.2, 2.2], [-405, -343.9, 2.2],
  [-679.4, 32.6, 2.9], [-264.2, -393.8, 7.6], [-290.2, -433.8, 3.3], [-403.7, -324.1, 2.9], [-498.0, -318.2, 5.3], [-968.3, -324.2, 1.9],
  [-958.8, -313, 1.9], [746.7, -191.8, 5.8], [761.4, -191.8, 5.8], [1566.8, -562.3, 2.5], [1572.0, -606.4, 10.2], [-334, -319.7, 1.9],
  [-952.9, -313.2, 3.7], [-952.9, -313.2, 2.9], [-708.6, -272, 3.5], [-1310.2, -968.1, 2.5], [-1406.1, -1291.0, 2.0], [1610.1, -562.9, 7.3],
  [-1288.3, -1008.2, 10.3], [-262.8, -294, 5.0], [-1233.5, -1009.2, 2.1], [-403.1, -285.5, 3.0], [-433.5, -922.9, 3.8], [-433.5, -905.6, 3.8],
  [-556.6, -595.1, 4.9], [1613, -654.7, 3.1],
];
const NEVER = new Set(['shed', 'canopy', 'greenhouse', 'parking', 'arena', 'utility', 'strip']);

interface Tier { near?: boolean; whole?: boolean; signs?: readonly SignSpot[] }

const shells = new WeakMap<MeshBuf, () => readonly SignSpot[]>();
export function shellDresses(m: MeshBuf, signs?: () => readonly SignSpot[]) { if (signs) shells.set(m, signs); else shells.delete(m); }

export function dresses(m: MeshBuf, model: Model, e: Edge) {
  const F = m.facade as Tier | null;
  return (!!F?.whole || shells.has(m)) && !(model as Model & { site?: unknown }).site && !NEVER.has(model.arch) && !COVERED.has(model.id) && !model.named?.wall
    && !factsOf(model.id).f.includes('f') && m.cuts?.e !== e && e.nx * e.tz - e.nz * e.tx < 0;
}
export const isNear = (m: MeshBuf) => !!(m.facade as Tier | null)?.near;
export const signsOf = (m: MeshBuf) => shells.get(m)?.() ?? (m.facade as Tier | null)?.signs ?? [];

export type Manner = 'classic' | 'gothic' | 'home' | 'cast' | 'modern';

export function mannerOf(m: Model, st: Style): Manner {
  const style = (m.b.style ?? '').toLowerCase(), year = m.b.yearBuilt ?? 0;
  if (st.arch === 'gothic' || /gothic|tudor|romanesque|jacob/.test(style)) return 'gothic';
  if (st.arch === 'house') return 'home';
  if (st.arch === 'midcentury' || /mid.?century/.test(style)) return 'cast';
  if (/modern|contemp|international|brutal/.test(style) || st.arch === 'modern' || st.arch === 'brutalist') return 'modern';
  if (historic(m) || /colonial|victorian|deco/.test(style)) return 'classic';
  if (st.arch === 'tower' || year >= 1995) return 'modern';
  return 'cast';
}

const LIME = 0xcfc6b0;
export function trimFor(st: Style, wall: Surf, how: Manner): Surf {
  const t = st.trim, given = st.trimGiven && !isBrick(t.s);
  if (how === 'classic' || how === 'gothic') {
    if (given && t.s !== S.metal) return { c: t.c, s: S.dressed };
    return { c: isStone(wall.s) ? shade(wall.c, 1.08) : LIME, s: S.dressed };
  }
  if (how === 'home') return { c: t.s === S.metal && !given ? 0xe4e0d6 : t.c, s: S.plain };
  if (given && st.exact) return t;
  if (how === 'modern') return { c: lumOf(wall.c) < 0.3 ? 0xa8a49b : 0x34373a, s: lumOf(wall.c) < 0.3 ? S.concrete : S.metal };
  return { c: given && lumOf(t.c) > 0.45 ? t.c : 0xc2bcb0, s: S.concrete };
}

const panes = new WeakMap<Wall, Rect[]>();
function panesOf(m: Model, o: Door) {
  let l = panes.get(o.wall);
  if (!l) panes.set(o.wall, (l = panesOn(m, o.mass, o.wall)));
  return l;
}

function courseOf(st: Style, y0: number): Rect | undefined {
  const u0 = y0 + (st.ground?.h ?? 0);
  let line: number, lo: Win, h: number;
  const hi = st.win;
  if (st.ground && st.floors > 0 && !st.ground.frontOnly && !st.ground.street) { line = u0; lo = st.ground.win; h = 0.4; }
  else if (st.bands && st.floors > 1) { line = u0 + st.floorH; lo = st.win; h = 0.3; }
  else return;
  if (lo.mode === MODE.none || hi.mode === MODE.none) return st.bands ? { s0: -1e4, s1: 1e4, y0: line - h / 2, y1: line + h / 2 } : undefined;
  const a = line - lo.floorH + lo.sill + lo.h + (lo.trimBits & (TRIM.lintel | TRIM.keystone) ? 0.26 : 0.05), b = line + hi.sill - 0.15;
  if (b - a <= 0.12) return;
  const c = (a + b) / 2, t = Math.min(h, b - a) / 2;
  return { s0: -1e4, s1: 1e4, y0: c - t, y1: c + t + 0.03 };
}

export interface Room {
  wall: Surf;
  side: number;
  up(hw: number): number;
  swallow: number;
  clear: number;
  free(r: Rect): boolean;
  board?: Rect;
}

export function roomOf(m: MeshBuf, M: Model, o: Door, e: Edge, most: number): Room | null {
  const w = o.wall, st = w.style, q = M.masses[o.mass], d = M.detail![o.mass];
  const [px, pz] = pt2(e, o.s, 0);
  if (HUNG.some(([x, z, k]) => Math.hypot(x - px, z - pz) < k + o.w / 2)) return null;
  if (o.seat || w.arc || o.shade || o.leaf === 'open' || o.leaf === 'overhead' || NEVER.has(st.arch)) return null;
  if (/revolv|sliding/.test(o.src.treatment ?? '') || /service|emergency|exit|loading/.test(o.src.kind ?? '')) return null;
  if (['fins', 'arcade', 'pilotis', 'timber', 'buttresses'].some((k) => st.feat.has(k) || d.style.feat.has(k))) return null;
  const r = w.runs.find((r) => o.s >= r.s0 && o.s <= r.s1);
  if (!r || r.hide > o.ground + 0.2 || r.clear < 2) return null;
  const y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, top = y + o.h;
  const zone = st.ground && y + 1 < q.y0 + st.ground.h && (!st.ground.frontOnly || r.street) ? st.ground : undefined;
  let wall = zone?.wall ?? st.wall;
  const win = zone?.win ?? st.win;
  if ((zone?.glass ?? st.glass) !== undefined || win.mode === MODE.curtain || win.mode === MODE.store || win.mode === MODE.parking) return null;

  const door: Rect = { s0: a, s1: b, y0: y, y1: top }, reach: Rect = { s0: a - 3, s1: b + 3, y0: y - 0.5, y1: top + 3 };
  const busy: Rect[] = [], add = (k: Rect) => { if (meets(k, reach)) busy.push(k); };
  const pad = win.trimBits & TRIM.shutters ? Math.min(0.5, win.w / 2) + 0.1 : win.trimBits & TRIM.surround ? 0.3 : 0.1;
  for (const p of panesOf(M, o)) if (!meets(p, door)) add({ s0: p.s0 - pad, s1: p.s1 + pad, y0: p.y0 - 0.2, y1: p.y1 + 0.28 });
  for (const k of M.doors ?? []) if (k !== o && k.wall === w) {
    const between = Math.abs(k.s - o.s) - (k.w + o.w) / 2, gap = o.main && !k.main ? Math.max(0.4, between - 0.9) : Math.max(0.3, between / 2);
    add({ s0: k.s - k.w / 2 - gap, s1: k.s + k.w / 2 + gap, y0: -1e4, y1: k.ground + k.rise + k.h + 1.5 });
  }
  for (const [s0, s1] of w.taken) add({ s0: s0 - 0.8, s1: s1 + 0.8, y0: -1e4, y1: 1e4 });
  for (const t of takenOn(M.cover, e)) add({ s0: t.a - 0.6, s1: t.b + 0.6, y0: t.lo - 0.6, y1: t.hi + 0.6 });
  if (busy.some((k) => meets(k, grow(door, -0.05, -0.3)))) return null;

  const edge = st.feat.has('quoins') || st.arch === 'georgian' ? 0.8 : 0.1;
  let ceiling = q.y1 - Math.max(0.3, st.cornice * 1.5 + 0.15), lo = Math.max(r.s0 + 0.1, edge), hi = Math.min(r.s1 - 0.1, e.len - edge);
  const fit = w.fit;
  if (fit) {
    for (const p of fit.panels) {
      if (!meets(p, reach)) continue;
      const holds = p.s0 <= a && p.s1 >= b && p.y0 <= y + 0.5 && p.y1 >= top;
      if (p.win || p.glass !== undefined) { if (meets(p, grow(door, 0.05, -0.3))) return null; add(grow(p, 0.08)); }
      else if (!holds && !p.depth && p.s1 - p.s0 < 5 && p.y0 > top - 0.2 && p.s0 < b && p.s1 > a) add(grow(p, 0.08));
      else if (holds && !p.depth) { wall = p.wall; lo = Math.max(lo, p.s0 + 0.05); hi = Math.min(hi, p.s1 - 0.05); ceiling = Math.min(ceiling, p.y1 - 0.05); }
      else if (p.depth) { if (meets(p, door)) return null; add(grow(p, 0.08)); }
    }
    for (const k of fit.bands) {
      if (k.s1 - k.s0 < o.w + 5 && k.s0 < o.s && k.s1 > o.s && k.y0 < top + 1.2 && k.y1 > y) return null;
      if (k.depth > 0.1 && k.y0 >= top - 0.1) add(grow(k, 0.04));
    }
    for (const k of fit.balconies) add({ s0: k.s0 - 0.15, s1: k.s1 + 0.15, y0: k.y - Math.max(0.3, k.thick || 0) - 0.1, y1: k.y + k.h });
    for (const k of fit.shades) add({ s0: k.s0 - 0.15, s1: k.s1 + 0.15, y0: k.y - 0.2, y1: k.y + k.fascia + 0.6 });
    for (const k of fit.portals) add({ s0: k.s0 - 0.5, s1: k.s1 + 0.5, y0: -1e4, y1: k.top + 0.6 });
    for (const k of fit.bows) add(grow(k, 0.15));
    for (const k of fit.cuts) if (!k.coat) { if (meets(k, door)) return null; add(grow(k, 0.1)); }
  }
  for (const k of M.columns ?? []) {
    if (k.wall !== w || k.path) continue;
    if (k.out < 1.2) for (const s of k.at) add({ s0: s - k.r - 0.15, s1: s + k.r + 0.15, y0: -1e4, y1: 1e4 });
    else if (k.at.length && o.s > k.at[0] - 1.5 && o.s < k.at[k.at.length - 1] + 1.5) return null;
  }
  for (const [i, Q] of M.masses.entries()) {
    if (i === o.mass || Q.y1 < y + 1) continue;
    const [x, z] = pt2(e, o.s, 0.8);
    if (inMass(Q, x, z)) { if (Q.y0 < top + 0.3) return null; ceiling = Math.min(ceiling, Q.y0 - 0.1); continue; }
    for (let t = 0.3; t < most + 0.3; t += 0.3) {
      if (Q.y0 > top + 1) break;
      const [lx, lz] = pt2(e, a - t, 0.5), [rx, rz] = pt2(e, b + t, 0.5);
      if (inMass(Q, lx, lz)) lo = Math.max(lo, a - t + 0.3);
      if (inMass(Q, rx, rz)) hi = Math.min(hi, b + t - 0.3);
    }
  }
  for (const H of d.hollows ?? []) for (const k of H.sides) {
    const [x, z] = pt2(k.e, (k.s0 + k.s1) / 2), dx = x - e.a[0], dz = z - e.a[1], c = dx * e.tx + dz * e.tz, hw = (k.s1 - k.s0) / 2;
    if (Math.abs(dx * e.nx + dz * e.nz) < 1 && k.e.nx * e.nx + k.e.nz * e.nz > 0.9) {
      const hole = { s0: c - hw - 0.2, s1: c + hw + 0.2, y0: -1e4, y1: H.top + 0.2 };
      if (meets(hole, grow(door, -0.1))) return null;
      add(hole);
    }
  }
  let board: Room['board'];
  for (const g of signsOf(m)) {
    const dx = g.p[0] - e.a[0], dz = g.p[2] - e.a[1], out = dx * e.nx + dz * e.nz, s = dx * e.tx + dz * e.tz;
    if (out < -0.3 || out > 1.5) continue;
    const hw = Math.abs(g.nx * e.nx + g.nz * e.nz) > 0.8 ? g.w / 2 : 0.2, k = { s0: s - hw, s1: s + hw, y0: g.p[1] - g.h / 2, y1: g.p[1] + g.h / 2 };
    if (!board && o.main && out < 0.2 && Math.abs(s - o.s) < 0.05 && k.y0 > top && k.y0 < top + 1.6) board = k;
    else add(grow(k, 0.15));
  }
  let side = Math.min(most, a - lo, hi - b);
  if (['piers', 'pilasters', 'bay_window'].some((k) => st.feat.has(k) || d.style.feat.has(k))) side = Math.min(side, 0.55);
  for (const k of busy) if (k.y1 > y + 0.3 && k.y0 < top - 0.2) side = Math.min(side, k.s0 >= o.s ? k.s0 - b : a - k.s1);
  const course = courseOf(d.style, q.y0);
  const up = (hw: number) => {
    let u = ceiling - top;
    for (const k of busy) if (k.s0 < o.s + hw && k.s1 > o.s - hw && k.y1 > top) u = Math.min(u, k.y0 - top);
    if (course && course.y0 - top > 0.5) u = Math.min(u, course.y0 - top - 0.04);
    return Math.max(0, u);
  };
  const swallow = course && course.y1 > top && course.y0 - top <= 0.5 ? course.y1 - top + 0.02 : 0;
  return { wall, swallow, side: Math.max(0, side), up, clear: r.clear, board, free: (k) => k.s0 > lo && k.s1 < hi && k.y1 < ceiling && !busy.some((z) => meets(z, k)) };
}
