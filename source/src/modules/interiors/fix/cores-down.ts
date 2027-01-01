import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorLayout } from '../api.ts';
import type { Stair } from '../furnish.ts';
import { isGrand } from '../gen/stairs.ts';
import { edgeDist, inPoly, inRect, rPoly, type Rect } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { PRoom, Plan } from '../plan.ts';

const HOMES = new Set(['osm:way/245487839', 'osm:relation/1860883', 'osm:relation/12324536']);
const STEP = 0x9c9a94, RAIL = 0xb0b0b0, POST = 0x8a8a8a;

interface Down { s: Stair; hole: Rect; drop: number; x0: number; x1: number; len: number }
const cache = new WeakMap<Stair[], Map<number, Down>>();

const place = (s: Stair, x: number, f: number): XZ => { const [fx, fz] = yawForward(s.yaw); return [s.o[0] - fz * x + fx * f, s.o[1] + fx * x + fz * f]; };

function downs(p: Plan, L: InteriorLayout, stairs: Stair[]) {
  let m = cache.get(stairs);
  if (m) return m;
  cache.set(stairs, (m = new Map()));
  if (HOMES.has(L.buildingId) || p.floor.basement || p.floor.y < 3) return m;
  for (const s of stairs) {
    const r = p.rooms[s.link.room], [fx, fz] = yawForward(s.yaw);
    if (!r || r.kind !== 'stairs' || isGrand(r) || r.src.space || r.poly.length > 1 || Math.min(Math.abs(fx), Math.abs(fz)) > 0.01) continue;
    if (!s.link.down || p.links.some((l) => l.room === r.i && l.up)) continue;
    const far = s.run + s.half, gap = (x: number, f: number) => { const q = place(s, x, f); return edgeDist(r.poly, q[0], q[1]); };
    const out = (g: number) => (g < 0.6 ? Math.max(0, g - 0.03) : 0);
    const x0 = -s.w / 2 - out(Math.min(gap(-s.w / 2, 0.1), gap(-s.w / 2, far - 0.1))), e = s.w / 2 + s.back, x1 = e + out(Math.min(gap(e, 0.1), gap(e, far - 0.1)));
    const len = far + out(Math.min(gap(x0 + 0.1, far), gap(x1 - 0.1, far)));
    const a = place(s, x0, 0), b = place(s, x1, len);
    const hole = { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) };
    if (!rPoly(hole)[0].every(([x, z]) => inPoly(r.poly, x, z) && edgeDist(r.poly, x, z) > 0.02) || r.poly[0].some(([x, z]) => inRect(hole, x, z))) continue;
    m.set(r.i, { s, hole, x0, x1, len, drop: Math.min(s.run * 0.65, s.back ? 1.4 : 2.6) });
  }
  return m;
}

export function floorOf(p: Plan, L: InteriorLayout, stairs: Stair[], r: PRoom): Polygon {
  const d = r.kind === 'stairs' ? downs(p, L, stairs).get(r.i) : undefined;
  return d ? [r.poly[0], rPoly(d.hole)[0].reverse()] : r.poly;
}

export function overPit(p: Plan, L: InteriorLayout, stairs: Stair[], r: PRoom, a: XZ, b: XZ) {
  const d = r.kind === 'stairs' ? downs(p, L, stairs).get(r.i) : undefined;
  if (!d) return false;
  for (let t = 0; t <= 1; t += 0.125) if (inRect(d.hole, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.3)) return true;
  return false;
}

export function drawDown(M: Mesher, p: Plan, L: InteriorLayout, stairs: Stair[], s: Stair, wall: Mat, wc: number) {
  const d = downs(p, L, stairs).get(s.link.room);
  if (d?.s !== s) return false;
  const r = p.rooms[s.link.room], { len, x0, x1 } = d, W = x1 - x0, mid = (x0 + x1) / 2;
  const n = Math.max(4, Math.round(d.drop / 0.17)), run = s.run / n, rise = d.drop / n, low = -(d.drop + (s.back ? d.drop : 0)), deep = low - 0.3;
  const side = shade(wc, 0.85);
  M.quad(wall, side, [x0, deep, 0], [0, 0, -len], [0, -deep, 0]);
  M.quad(wall, side, [x1, deep, -len], [0, 0, len], [0, -deep, 0]);
  M.quad(wall, side, [x0, deep, -len], [W, 0, 0], [0, -deep, 0]);
  M.quad(wall, side, [x1, deep, 0], [-W, 0, 0], [0, -deep, 0]);
  for (let i = 0; i < n; i++) {
    const y = -(i + 1) * rise, c = shade(STEP, 1 - (0.35 * i) / n);
    const e = s.back ? s.w / 2 : x1;
    M.box('paint', c, (x0 + e) / 2, deep, -(i + 0.5) * run, e - x0, y - deep, run, 'b');
    M.box('paint', 0x4a4a4a, 0, y, -(i + 1) * run + 0.04, s.w, 0.005, 0.08, 'b');
  }
  if (len > s.run + 0.01) M.box('paint', shade(STEP, 0.65), mid, deep, -(s.run + len) / 2, W, -d.drop - deep, len - s.run, 'b');
  if (s.back) {
    for (let i = 0; i < n; i++) M.box('paint', shade(STEP, 0.62 - (0.25 * i) / n), (s.back - s.w / 2 + x1) / 2, deep, -s.run + (i + 0.5) * run, x1 - s.back + s.w / 2, -d.drop - (i + 1) * rise - deep, run, 'b');
    M.box('paint', shade(STEP, 0.8), s.back / 2, deep, -s.run / 2, s.back - s.w, -deep, s.run, 'b');
  }
  const open = (x: number, f: number) => { const q = place(s, x, f); return edgeDist(r.poly, q[0], q[1]) > 0.6; };
  const guard = (ax: number, af: number, bx: number, bf: number) => {
    const k = Math.max(1, Math.round(Math.hypot(bx - ax, bf - af) / 1));
    for (const y of [1, 0.5]) M.rod('metal', RAIL, [ax, y, -af], [bx, y, -bf], y === 1 ? 0.05 : 0.03);
    for (let i = 0; i <= k; i++) M.box('metal', POST, ax + ((bx - ax) * i) / k, 0, -(af + ((bf - af) * i) / k), 0.04, 1, 0.04);
  };
  for (const [x, k] of [[x0, 1], [x1, -1]]) {
    if (open(x, len / 2)) guard(x + k * 0.03, 0.03, x + k * 0.03, len - 0.03);
    else if (k > 0) M.rod('metal', RAIL, [x + 0.06, 0.9, 0], [x + 0.06, 0.9 - d.drop, -s.run], 0.05);
    else if (!s.back) M.rod('metal', RAIL, [x - 0.06, 0.9, 0], [x - 0.06, 0.9 - d.drop, -s.run], 0.05);
  }
  if (open(mid, len)) guard(x0 + 0.03, len - 0.03, x1 - 0.03, len - 0.03);
  if (s.back) guard(s.w / 2 + 0.03, 0.03, x1 - 0.03, 0.03);
  return true;
}
