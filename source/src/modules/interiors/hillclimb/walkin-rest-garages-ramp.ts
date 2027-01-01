import type { XZ } from '../../../core/data.ts';
import type { Dressing } from '../climb/sidegrade-draw.ts';
import { siteOf, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { guarded, type Well } from '../climb/sidegrade-well.ts';
import { deckOf } from '../fix/garages-deck.ts';
import type { Stair } from '../furnish.ts';
import { rCenter, rectOf, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Exit, Plan } from '../plan.ts';
import { CONCRETE, SIDE, STEEL, YELLOW, face, lid, upright, type Owned } from './walkin-rest-garages-draw.ts';

export const GRADE = 1 / 12;
const SLICE = 0.015;
const KERB = 0.12, RAIL = 0.9;

interface Leg { r: Rect; d: XZ; y0: number; y1: number }
export interface Ramp { well: Owned; length: number; grade: number; width: number }

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const along = (r: Rect, d: XZ) => (d[0] ? r.x1 - r.x0 : r.z1 - r.z0);
const across = (r: Rect, d: XZ) => (d[0] ? r.z1 - r.z0 : r.x1 - r.x0);
function edge(r: Rect, d: XZ, t: number): [XZ, XZ] {
  if (d[0]) { const x = d[0] > 0 ? r.x0 + t * (r.x1 - r.x0) : r.x1 - t * (r.x1 - r.x0); return [[x, r.z0], [x, r.z1]]; }
  const z = d[1] > 0 ? r.z0 + t * (r.z1 - r.z0) : r.z1 - t * (r.z1 - r.z0);
  return [[r.x0, z], [r.x1, z]];
}
const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const beyond = (r: Rect, d: number, len: number): Rect => d === 0 ? { ...r, x0: r.x1, x1: r.x1 + len } : d === 2 ? { ...r, x0: r.x0 - len, x1: r.x0 } : d === 1 ? { ...r, z0: r.z1, z1: r.z1 + len } : { ...r, z0: r.z0 - len, z1: r.z0 };

export function fitRamp(plan: Plan, exit: Exit, drop: number, width: number, stairs: Stair[], others: readonly Well[], behind = 0): Ramp | string {
  const door = exit.door, h = Math.abs(drop), ceil = plan.rooms[door.a].h;
  if (drop < 0 && ceil - 0.06 - h < 1.95) return 'no headroom';
  const items = plan.items;
  let S: ReturnType<typeof siteOf>;
  try {
    plan.items = items.filter((it) => !isVehicle(it) && it.kind !== 'bay' && (it.solid || it.h > 0.3));
    S = siteOf(plan, exit, drop, stairs, [], others, width);
  } finally { plan.items = items; }
  if (!S) return 'slanted wall';
  const site = S, d = S.d, ax = d & 1, at = door.at[ax], mid = door.at[1 - ax];
  const P = (a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
  const reach = (s: number) => { let o = 0; while (o < 3 && site.inside(...P(at + (d < 2 ? 0.3 : -0.3), mid + s * (o + 0.05)))) o += 0.05; return o; };
  const half = Math.max(door.w / 2 + 0.1, 0.8), c0 = mid - Math.min(half, reach(-1)), c1 = mid + Math.min(half, reach(1)), wide = c1 - c0;
  if (wide < Math.min(width, door.w) - 0.08) return 'no room as wide as the doorway';
  const len = h / GRADE, least = Math.max(0, behind) + 0.55;
  const padOf = (deep: number) => rectOf([P(at, c0), P(at + (d < 2 ? deep : -deep), c1)]);
  const free = (r: Rect) => site.holds(r);
  const runs = (r: Rect, e: number, l: number) => {
    const q = beyond(r, e, l + 0.8);
    return free(q) && others.every((w) => !w.legs.some((o) => o.x0 < q.x1 && o.x1 > q.x0 && o.z0 < q.z1 && o.z1 > q.z0));
  };
  let legs: { r: Rect; d: number; l: number }[] | null = null;
  for (const deep of [...new Set([Math.max(1.2, least), least])]) {
    const pad = padOf(deep);
    if (free(pad) && runs(pad, d, len)) { legs = [{ r: pad, d, l: 0 }, { r: beyond(pad, d, len), d, l: len }]; break; }
  }
  for (const deep of [...new Set([Math.max(wide, least), Math.max(1.6, least)])]) {
    if (legs) break;
    const pad = padOf(deep);
    if (!free(pad)) continue;
    for (const e of [(d + 1) & 3, (d + 3) & 3]) if (runs(pad, e, len)) { legs = [{ r: pad, d, l: 0 }, { r: beyond(pad, e, len), d: e, l: len }]; break; }
  }
  if (!legs) return 'no room for a ramp';
  const n = Math.max(3, Math.ceil(h / SLICE)), last = legs[1], e = last.d, v: XZ = [DX[e], DZ[e]];
  const c = rCenter(last.r), top: XZ = [c[0] + v[0] * (len / 2 + 0.6), c[1] + v[1] * (len / 2 + 0.6)];
  const wl: WellLeg[] = [{ r: legs[0].r, d, n: 0 }, { r: last.r, d: e, n }];
  const w = wellFrom(plan, exit, drop, wl, top, len / (n - 1));
  if (!w) return 'not on an outer wall';
  const drawn: Leg[] = [{ r: legs[0].r, d: [DX[d], DZ[d]], y0: -drop, y1: -drop }, { r: last.r, d: v, y0: -drop, y1: 0 }];
  const well: Owned = { ...w, own: { draw: (D) => drawRamp(plan, w, drawn, D) } };
  return { well, length: len, grade: h / len, width: Math.min(wide, across(last.r, v)) };
}

function drawRamp(plan: Plan, w: Well, legs: Leg[], D: Dressing) {
  const { M } = D, f = D.fin[w.room], R = plan.rooms[w.room], deck = !!deckOf(plan, w.room);
  const mat = deck ? f.floor : 'concrete', col = deck ? f.fc : CONCRETE, up = w.drop < 0, guard = guarded(w);
  M.place();
  legs.forEach((l, i) => {
    const [a0, b0] = edge(l.r, l.d, 0), [a1, b1] = edge(l.r, l.d, 1);
    if (l.y0 === l.y1) lid(M, mat, col, l.r, l.y0);
    else face(M, mat, col, [[a0[0], l.y0, a0[1]], [b0[0], l.y0, b0[1]], [b1[0], l.y1, b1[1]], [a1[0], l.y1, a1[1]]], [0, 1, 0]);
    const wide = across(l.r, l.d);
    const sides: [XZ, XZ, number, number, XZ][] = [[a0, a1, l.y0, l.y1, [-l.d[1], -l.d[0]]], [b0, b1, l.y0, l.y1, [l.d[1], l.d[0]]]];
    if (i === 0 && legs[1].d[0] * l.d[0] + legs[1].d[1] * l.d[1] < 0.5) sides.push([a1, b1, l.y1, l.y1, l.d]);
    for (const [a, b, y0, y1, o] of sides) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(len / 0.25));
      const open = (t: number) => {
        const p = mix(a, b, t), q: XZ = [p[0] + o[0] * 0.08, p[1] + o[1] * 0.08];
        return !legs.some((g) => q[0] > g.r.x0 && q[0] < g.r.x1 && q[1] > g.r.z0 && q[1] < g.r.z1) && plan.roomAt(q[0], q[1]) === R.i;
      };
      for (let j = 0; j < k;) {
        if (!open((j + 0.5) / k)) { j++; continue; }
        const s = j;
        while (j < k && open((j + 0.5) / k)) j++;
        const p = mix(a, b, s / k), q = mix(a, b, j / k), u = y0 + ((y1 - y0) * s) / k, v = y0 + ((y1 - y0) * j) / k;
        const inw: XZ = [-o[0], -o[1]];
        if (up) upright(M, 'concrete', SIDE, p, q, o, 0, 0, u, v); else upright(M, 'concrete', SIDE, p, q, inw, u, v, 0, 0);
        const pi: XZ = [p[0] + inw[0] * KERB, p[1] + inw[1] * KERB], qi: XZ = [q[0] + inw[0] * KERB, q[1] + inw[1] * KERB], e = 0.004;
        if (wide > 1) face(M, 'paint', YELLOW, [[p[0], u + e, p[1]], [q[0], v + e, q[1]], [qi[0], v + e, qi[1]], [pi[0], u + e, pi[1]]], [0, 1, 0]);
        if (!guard) continue;
        const run = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.ceil(run / 1.4));
        const pa: XZ = [p[0] + inw[0] * 0.05, p[1] + inw[1] * 0.05], qa: XZ = [q[0] + inw[0] * 0.05, q[1] + inw[1] * 0.05];
        const tu = up ? u + RAIL : RAIL, tv = up ? v + RAIL : RAIL;
        M.rod('metal', STEEL, [pa[0], tu, pa[1]], [qa[0], tv, qa[1]], 0.05);
        M.rod('metal', STEEL, [pa[0], tu - 0.4, pa[1]], [qa[0], tv - 0.4, qa[1]], 0.03);
        for (let t = 0; t <= m; t++) { const c = mix(pa, qa, t / m), g = up ? u + ((v - u) * t) / m : 0, top = tu + ((tv - tu) * t) / m; M.box('metal', STEEL, c[0], g, c[1], 0.05, top - g, 0.05, 'b'); }
      }
    }
    if (i === 1) {
      const t = 0.1 / along(l.r, l.d), [a, b] = edge(l.r, l.d, 1 - t);
      face(M, 'paint', YELLOW, [[a[0], l.y1 + 0.004, a[1]], [b[0], l.y1 + 0.004, b[1]], [b1[0], 0.004, b1[1]], [a1[0], 0.004, a1[1]]], [0, 1, 0]);
    }
  });
}

