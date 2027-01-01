import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Npc } from '../furnish.ts';
import type { Mesher, UV } from '../mesher.ts';
import type { Cut, Door, PLink, Plan, Wall } from '../plan.ts';

const HALF = 0.08, STEEL = 0xc4c8cc, FRAME = 0x80858b, LIP = 0xd6d9dc, DARK = 0x1e2024, HEAD = 0.3;
interface Front { door: Door; n: XZ; w: number; h: number }
const fronts = new WeakMap<PLink, Front>(), shut = new WeakSet<Door>(), filled = new WeakMap<Cut, Cut>(), openings = new WeakSet<Cut>();
const cell = (p: Plan, q: XZ) => p.cellRoom[p.grid.idx(q[0], q[1])] ?? -1;

export const isLiftFront = (d: Door) => shut.has(d);
export const drawnCuts = (w: Wall) => w.cuts.map((c) => filled.get(c) ?? c);
export const isFilled = (c: Cut) => filled.has(c) || openings.has(c);
export const shaftOf = (l: PLink) => (fronts.has(l) ? l.room : -1);

export function closeLifts(p: Plan, keep: XZ[] = [], npcs: Npc[] = []) {
  for (const l of p.links) {
    const r = p.rooms[l.room];
    if (l.kind !== 'elevator' || r?.kind !== 'elevator' || r.doors.length !== 1 || p.links.some((o) => o !== l && o.room === r.i)) continue;
    const d = r.doors[0], o = d.a === r.i ? d.b : d.a, out = p.rooms[o], w = d.wall;
    if (!out || !out.reached || d.gap || w.gap || w.left < 0 || w.right < 0 || d.w < 0.9 || d.w > 3.2 || out.h < 2.3) continue;
    if (out.kind === 'stairs' || out.kind === 'elevator' || out.kind === 'reserved') continue;
    const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, c = w.cuts.find((q) => Math.abs((q.t0 + q.t1) / 2 - t) < 0.05);
    if (!c || r.walls.some((q) => q.cuts.some((e) => e !== c && e.y0 < 0.1))) continue;
    if (keep.some((q) => cell(p, q) === r.i)) continue;
    const n: XZ = d.a === o ? d.n : [-d.n[0], -d.n[1]], ok = (k: number) => p.free(k) && !!p.reach[k] && p.cellRoom[k] === o;
    let k = -1;
    for (const s of [0.9, 0.6, 1.3]) if ((k = p.nearest(d.at[0] + n[0] * s, d.at[1] + n[1] * s, 0.6, ok)) >= 0) break;
    if (k < 0) continue;
    const wide = Math.min(1.5, c.t1 - c.t0), h = Math.min(2.15, out.h - HEAD - 0.1), edge = wide / 2;
    fronts.set(l, { door: d, n, w: wide, h });
    const hole: Cut = { t0: t - edge, t1: t + edge, y0: 0, y1: h + HEAD, kind: 'open' };
    shut.add(d); filled.set(c, hole); openings.add(hole);
    l.spot = r.spot = p.pt(k); l.n = n;
    for (let i = npcs.length - 1; i >= 0; i--) if (npcs[i].room === r.i) npcs.splice(i, 1);
  }
}

export function outOfShaft<S extends { at: XZ; yaw: number }>(p: Plan, s: S, arrival: (p: Plan, l: PLink) => { at: XZ; yaw: number }): S {
  if (!p.links.some((l) => fronts.has(l))) return s;
  const i = cell(p, p.frame.toLocal(s.at[0], s.at[1])), l = i >= 0 ? p.links.find((q) => shaftOf(q) === i) : undefined;
  if (!l) return s;
  const { at, yaw } = arrival(p, l);
  return { ...s, at: p.frame.toWorld(at[0], at[1]), yaw: yaw + p.frame.angle };
}

export function drawLiftFront(M: Mesher, l: PLink, sign: (aspect: number) => UV, solid: (x: number, z: number, w: number, h: number, d: number, yaw: number) => void) {
  const f = fronts.get(l);
  if (!f) return false;
  const { door: d, n, w: all, h } = f, yaw = yawFromDir(n[0], n[1]);
  solid(d.at[0], d.at[1], d.w, Math.max(d.h, h + HEAD), HALF * 2, yaw);
  M.place(d.at[0] + n[0] * HALF, 0, d.at[1] + n[1] * HALF, yaw);
  const slab = (m: 'metal' | 'paint' | 'gloss', c: number, x0: number, x1: number, y0: number, y1: number, back: number, front: number) => M.box(m, c, (x0 + x1) / 2, y0, -(back + front) / 2, x1 - x0, y1 - y0, front - back, y0 ? '' : 'b');
  const face = (m: 'sign' | 'glow', c: number, x: number, y: number, off: number, w: number, fh: number, uv?: UV) => M.quad(m, c, [x + w / 2, y, -off], [-w, 0, 0], [0, fh, 0], uv);
  const jamb = Math.min(0.17, all * 0.13), w = all - 2 * jamb, x0 = -w / 2, x1 = w / 2, deep = 0.05, lip = 0.03, top = h + HEAD + lip;
  slab('paint', DARK, -all / 2, all / 2, 0, h + HEAD, -0.14, -0.06);
  slab('metal', FRAME, -all / 2 - lip, x0, 0, top, -0.06, deep);
  slab('metal', FRAME, x1, all / 2 + lip, 0, top, -0.06, deep);
  slab('metal', FRAME, x0, x1, h, top, -0.06, deep);
  for (const [a, b] of [[x0 + 0.008, -0.008], [0.008, x1 - 0.008]]) {
    slab('metal', STEEL, a, b, 0.015, h - 0.008, -0.06, -0.03);
    M.quad('metal', STEEL, [b, 0.015, 0.024], [a - b, 0, 0], [0, h - 0.023, 0], undefined, 0.8, 1.1);
  }
  slab('metal', LIP, x0 - 0.03, x0, 0, h + 0.03, deep, deep + 0.015);
  slab('metal', LIP, x1, x1 + 0.03, 0, h + 0.03, deep, deep + 0.015);
  slab('metal', LIP, x0, x1, h, h + 0.03, deep, deep + 0.015);
  slab('metal', LIP, x0, x1, 0, 0.015, -0.06, deep + 0.04);
  const iw = Math.min(0.7, w - 0.08), ih = iw / 4.2, iy = h + 0.03 + (top - h - 0.03 - ih) / 2;
  slab('paint', 0x111111, -iw / 2 - 0.02, iw / 2 + 0.02, iy - 0.02, iy + ih + 0.02, deep, deep + 0.01);
  face('sign', 0xffffff, 0, iy, deep + 0.016, iw, ih, sign(4.2));
  const bx = -all / 2 + (jamb - 0.03 - lip) / 2, z = deep + 0.012, pw = Math.min(0.06, jamb / 2 - 0.01);
  slab('gloss', 0x2a2d32, bx - pw, bx + pw, 0.95, 1.27, deep, z);
  const keys = [...(l.up ? [l.down ? 1.14 : 1.085] : []), ...(l.down ? [l.up ? 1.03 : 1.085] : [])];
  for (const y of keys) { slab('metal', LIP, bx - 0.035, bx + 0.035, y - 0.01, y + 0.06, z, z + 0.008); face('glow', 0xffc070, bx, y, z + 0.013, 0.05, 0.05); }
  M.place();
  return true;
}
