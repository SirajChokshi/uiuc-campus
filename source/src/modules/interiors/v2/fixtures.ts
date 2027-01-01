import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { Wayfinding } from '../gen/wayfinding.ts';
import { clamp, rd, rw } from '../geom.ts';
import type { Finish } from '../looks/stage.ts';
import type { Mesher } from '../mesher.ts';
import { gridOf } from '../ornament.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { drawLight } from './fixtures-draw.ts';
import { litAt, schemeFor, spotsFor, tallOf, type Scheme } from './fixtures-lights.ts';
import { doorSign, plaque, restrain, type Plaque } from './fixtures-signs.ts';
import type { Floor, Pass } from './pass.ts';
import { isUnsigned } from './tpl-home-signs.ts';
import { styledBy } from './claimed.ts';
import { nearDivision } from './diningscale-divide.ts';
import { divisionsOf } from './diningscale-look.ts';
import { withoutHouseSigns } from './diningscale-signs.ts';
import { hangLights as templateLights } from './tpl-fixtures.ts';
import { homeSigns, inHome } from './rule-openings.ts';

interface State { f: Floor; schemes: Map<number, Scheme>; items?: Item[][]; signed: Set<number>; hung: Map<number, boolean> }
const floors = new WeakMap<Plan, State>();

export function freshFixtures(f: Floor) { floors.set(f.plan, { f, schemes: new Map(), signed: new Set(), hung: new Map() }); }

export const pass: Pass = {
  finish(f, r, fin) {
    let st = floors.get(f.plan);
    if (!st || r === f.plan.rooms[0]) floors.set(f.plan, (st = { f, schemes: new Map(), signed: new Set(), hung: new Map() }));
    const q = schemeFor(f, r, fin);
    if (q) st.schemes.set(r.i, q); else st.schemes.delete(r.i);
  },
};

const guard = <T>(what: string, or: T, fn: () => T): T => { try { return fn(); } catch (err) { console.warn(`[interiors] v2 fixtures.${what}`, err); return or; } };

export interface Overhead { lid: number; cells?: { sx: number; sz: number } | null; beamed: boolean; roofed: boolean;   off?: (at: XZ[]) => XZ[] }

export function hangLights(plan: Plan, r: PRoom, fin: Finish, M: Mesher, o: Overhead, glow: number, low: boolean): { at: XZ[]; step: number; y: number } | null {
  if (styledBy(plan, r.i)) return guard('lights', null, () => templateLights(plan, r, M, o.lid, glow, low));
  const st = floors.get(plan);
  if (!st || o.roofed) return null;
  const q0: Scheme | undefined = st.schemes.get(r.i) ?? (fin.ceil === 'open' && !fin.lamp && r.h < 3.1 ? { shape: 'strip', r: Math.min(0.6, Math.max(0.3, Math.max(rw(r.inner), rd(r.inner)) / 2 - 0.3)), y: r.h - 0.07, step: 3.4, body: 0xe6e4de, most: 80 } : undefined);
  if (!q0) return null;
  return guard('lights', null, () => {
    if (!st.items) { st.items = plan.rooms.map(() => []); for (const it of plan.items) st.items[it.room]?.push(it); }
    const items = st.items[r.i];
    const own = items.filter((it) => it.kind === 'chandelier');
    if (own.length) { st.hung.set(r.i, true); return { at: own.map((it): XZ => [it.x, it.z]), step: Math.max(q0.step, Math.sqrt(r.area / own.length)), y: own[0].y }; }
    const H = r.h, framed = fin.deep || fin.ceil === 'beam' || o.beamed, g = gridOf(H);
    const trussed = !low && fin.ceil === 'open' && H > 4.2 && (H > 5 || !!r.look) && r.area < 6000 && Math.min(rw(r.inner), rd(r.inner)) >= 5;
    let q = q0;
    const under = trussed ? H - clamp(H * 0.1, 0.35, 1.4) - 0.15 : fin.ceil === 'open' && H > 5 ? H - 0.7 : H;
    if (under < H) q = { ...q, y: Math.max(2.2, Math.min(q.y, under - tallOf(q))) };
    if (o.cells) q = { ...q, r: Math.min(q.r, Math.max(0.08, Math.min(o.cells.sx, o.cells.sz) / 2 - 0.2)) };
    const grid = o.cells ? { x: o.cells.sx, z: o.cells.sz } : framed ? { x: g, z: g } : trussed ? (rw(r.box) >= rd(r.box) ? { x: 6, z: q.step } : { x: q.step, z: 6 }) : undefined;
    const got = spotsFor(r, q, items, grid), { step } = got, at = o.off ? o.off(got.at) : got.at, lit = litAt(q, o.lid, glow), yaw = rw(r.inner) >= rd(r.inner) ? 0 : Math.PI / 2;
    const cut = divisionsOf(plan, r.i);
    for (const [x, z] of at) { if (nearDivision(cut, [x, z], q.r + 0.3)) continue; M.place(x, 0, z, yaw); drawLight(M, lit, !low && at.length < 30 && plan.rooms.length < 80); }
    M.place();
    st.hung.set(r.i, lit.y < H - 0.3);
    return { at, step, y: lit.y };
  });
}

export function fittedSign(plan: Plan, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, depth: number): Plaque | null {
  const st = floors.get(plan), same = { x, y, z, w, h };
  return st ? guard('sign', same, () => (w === 0.5 && h === 0.21 && inHome(plan, x + nx * 0.3, z + nz * 0.3) ? null : plaque(st.f, x, y, z, nx, nz, w, h, depth))) : same;
}
export const hangsLow = (plan: Plan, room: number) => floors.get(plan)?.hung.get(room);
export function namesDoor(plan: Plan, d: Door): boolean {
  if (isUnsigned(d)) return false;
  const st = floors.get(plan);
  return !st || guard('door', true, () => doorSign(st.f, st.signed, d));
}
export function fittedWayfinding(wf: Wayfinding | null): Wayfinding | null {
  const st = wf && floors.get(wf.plan);
  return withoutHouseSigns(wf && st ? guard('wayfinding', wf, () => homeSigns(restrain(st.f, wf))) : wf);
}
