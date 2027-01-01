import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { hexOf, plainDoor, streetDoor, type Drawn } from '../../../core/portal-doors.ts';
import { portalsFor, type Crossing, type PortalDoor } from '../../../core/portals.ts';
import type { Ctx } from '../../../core/types.ts';
import { gradeDoor } from '../climb/gradedoor.ts';
import { wellOf } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Half } from '../ewperf/inwalk-way.ts';
import { KINDS } from '../kinds.ts';
import type { Exit, Plan } from '../plan.ts';
import { markOf } from '../portal-marks.ts';
import { ShopFronts } from '../portal-shops.ts';
import { doorway as describe } from '../portals.ts';
import { frontOf } from '../v2/doors-front.ts';

export type Seated = PortalDoor & { seated?: 'framed' | 'plain' | 'measured' };
export interface Floor { plan: Plan; y: number; R: { b: Building } }
export interface Keeper { shopRooms?: { info?: { id: string; k: number }[] }; tenants?: Map<string, Business[]>; shown?: Map<{ b: Building; e: Entrance; at: V3 }, unknown> }

const ASIDE = 0.9, DEEP = 1.6;
const shops = new ShopFronts();

function asked(ctx: Ctx, o: Keeper, at: V3, t: { b: Building; e: Entrance; at: V3 } | null, f: Floor | null, x?: Exit): Crossing | null {
  const hub = portalsFor(ctx), I = ctx.interactions as { using?: unknown } | undefined;
  if (!hub.crossing || !I || !o.tenants) return null;
  const run = hub.crossing, using = I.using;
  let got: Crossing | null = null;
  const owner = {
    inside: f ? { building: f.R.b, level: 0 } : null, hero: null, heroes: new Map(), tenants: o.tenants, came: null,
    live: f ? { plan: { ...f.plan, exits: [x!] }, y: f.y, R: f.R, ways: [] } : null,
    shown: new Map(t ? [[t, null]] : []),
  };
  try {
    hub.crossing = (c) => { got = c; return Promise.resolve(); };
    I.using = { action: 'interact', item: { at }, label: '' };
    describe(ctx, owner as unknown as Parameters<typeof describe>[1])?.(() => Promise.resolve());
  } catch { got = null; } finally { hub.crossing = run; I.using = using; }
  const c = got as Crossing | null;
  return c && !c.glide && c.way === (f ? 'leave' : 'enter') ? c : null;
}

export function crossingOf(ctx: Ctx, o: Keeper, d: Doorway, f: Floor, inside: boolean): Crossing {
  const base = { space: 'generated' as const, buildingId: d.b.id, street: { at: d.e.at, yaw: d.e.yaw } };
  if (inside) {
    const c = asked(ctx, o, { x: d.in.x, y: d.in.y, z: d.in.z }, null, f, d.exit);
    const door = c?.door ?? gradeDoor(f.plan, d.exit, innerDoor(d, f));
    return { ...base, ...c, way: 'leave', door: fronted(door, d.exit, f.plan) };
  }
  let t: { b: Building; e: Entrance; at: V3 } | undefined;
  for (const q of o.shown?.keys() ?? []) if (q.e === d.e) { t = q; break; }
  t ??= { b: d.b, e: d.e, at: { x: d.out.x + d.out.nx * 0.5, y: d.out.y, z: d.out.z + d.out.nz * 0.5 } };
  const c = asked(ctx, o, t.at, t, null);
  let drawn: Drawn | null = null;
  try { drawn = ctx.services.buildings?.drawnDoor?.(d.b.id, d.e.at, [d.out.x, d.out.z]) ?? null; } catch {   }
  if (!drawn && c && c.door.kind === 'sliding') try { drawn = shops.find(ctx.services.signage, d.b.id, d.e, [d.out.x, d.out.z])?.door ?? null; } catch {   }
  const door = { ...(c?.door ?? streetDoor(d.b, d.e, d.out.y, undefined, drawn)) };
  if (drawn && !c?.spec && !door.exact && door.kind !== 'open' && drawn.width <= 3.4 && drawn.width >= (door.kind === 'sliding' ? 1.4 : 0.8)) {
    door.at = [drawn.at[0], drawn.at[1]]; door.width = drawn.width; door.leaves = door.kind === 'sliding' ? 2 : drawn.leaves === 1 ? 1 : drawn.leaves ? 2 : door.leaves; door.exact = true;
    if (door.kind === 'swing' || door.kind === 'double') door.kind = door.leaves === 2 ? 'double' : 'swing';
  }
  return { ...base, ...c, way: 'enter', door };
}

function innerDoor(d: Doorway, f: Floor): PortalDoor {
  const e = d.exit, m = markOf(e) ?? { at: e.door.at, n: e.door.n, w: e.door.w - 0.12, h: e.door.h - 0.06, leaves: (e.door.w > 1.7 ? 2 : 1) as 1 | 2, wood: false };
  const fr = f.plan.frame, wide = m.w > 2.8;
  return plainDoor(fr.toWorld(...m.at), f.y, yawFromDir(-m.n[0], -m.n[1]) + fr.angle, {
    width: wide ? 2.4 : m.w, height: m.h, leaves: m.leaves, kind: 'glass', finish: m.wood ? 'glazed_wood' : 'glass', color: m.wood ? 0x5a3a24 : 0x6a6c70, hinge: -1, exact: !!markOf(e) && !wide,
  });
}

export function fronted(door: PortalDoor, e: Exit, plan: Plan): PortalDoor {
  const F = frontOf(plan, e.door), m = markOf(e);
  if (!F || !m || F.kind === 'glass' || F.kind === 'overhead') return door;
  const W = m.w, H = m.h, height = H > 2.25 ? 2.1 : H;
  const r: PortalDoor = { ...door, height, finish: F.kind, color: F.col, exact: true, at: plan.frame.toWorld(...m.at) };
  if (F.kind === 'metal') { r.leaves = W > 1.55 ? 2 : 1; r.width = W; r.kind = r.leaves === 2 ? 'double' : 'swing'; return r; }
  const n = W > 1.4 && (F.pair || W > 2.0) ? (W > 2.7 ? 3 : 2) : 1, want = n * (n > 1 ? 0.92 : 0.98), span = W - want > 0.3 ? want : W;
  r.width = n > 2 ? (span / n) * 2 : span; r.leaves = n > 1 ? 2 : 1; r.kind = n > 1 ? 'double' : 'swing';
  if (n > 2) r.exact = false;
  return r;
}

export function landingOf(f: Pick<Floor, 'plan' | 'y'>, x: Exit) { const w = wellOf(f.plan, x); return w ? f.y - w.drop : undefined; }

export function settle(door: Seated, d: Pick<Doorway, 'out' | 'in' | 'width'>, inside: boolean, sill?: number): Seated {
  const h: Half = inside ? (sill === undefined ? d.in : { ...d.in, y: sill }) : d.out, dir = inside ? -1 : 1;
  const nx = h.nx * dir, nz = h.nz * dir, [fx, fz] = yawForward(door.yaw);
  const dx = door.at[0] - h.x, dz = door.at[1] - h.z, t = dx * nx + dz * nz, s = -dx * nz + dz * nx;
  const r: Seated = { ...door, at: [door.at[0], door.at[1]] };
  const square = -(fx * nx + fz * nz) > 0.9;
  if (!square || Math.abs(s) > Math.max(ASIDE, door.width / 2) || Math.abs(t) > DEEP) {
    r.at = [h.x, h.z]; r.yaw = yawFromDir(-nx, -nz); r.y = h.y; r.exact = false; r.seated = undefined; r.clear = undefined;
    r.width = Math.min(2.4, Math.max(0.9, d.width)); r.leaves = r.width > 1.5 ? 2 : 1;
    if (r.kind === 'swing' || r.kind === 'double') r.kind = r.leaves === 2 ? 'double' : 'swing';
  } else if (!inside && !door.exact && !door.seated) {
    const at: XZ = [h.x - nz * s, h.z + nx * s];
    r.at = at; r.y = h.y;
  }
  if (!Number.isFinite(r.y) || Math.abs(r.y - h.y) > 1.2) r.y = h.y;
  r.height = Math.min(3.2, Math.max(1.95, r.height || 2.2));
  r.width = Math.min(3.4, Math.max(0.8, r.width || 1.2));
  if (r.kind === 'sliding') r.leaves = 2;
  return r;
}

export function seesThrough(o: Keeper, d: Pick<Doorway, 'b' | 'exit'>, f: Floor, door: Seated, inside: boolean) {
  if (inside) {
    if (!door.exact || !markOf(d.exit)) return false;
    const F = frontOf(f.plan, d.exit.door);
    return !F || F.kind === 'glass' ? door.finish === 'glass' || door.finish === 'glazed_wood' : F.kind === 'glazed_wood' && door.finish === 'glazed_wood';
  }
  if (door.finish !== 'glass') return false;
  try { return !!o.shopRooms?.info?.some((s) => s.id === d.b.id && s.k > 0.2); } catch { return false; }
}

export interface Room { left: number; right: number; deep: number; high: number; wall: number; floor: number; dado: number; onward: boolean }

export function roomBehind(plan: Plan, e: Exit): Room | null {
  const D = e.door, r = plan.rooms?.[D.a];
  if (!r || !plan.grid || !plan.cellRoom) return null;
  const [ax, az] = D.at, [ix, iz] = D.n, rx = -iz, rz = ix;
  const at = (f: number, s: number) => { const k = plan.grid.idx(ax + ix * f + rx * s, az + iz * f + rz * s); return k < 0 ? -1 : plan.cellRoom[k]; };
  const run = (f: number, s: number, df: number, ds: number, same: boolean, most: number) => {
    let t = 0;
    for (; t < most; t += 0.25) { const q = at(f + df * (t + 0.25), s + ds * (t + 0.25)); if (q < 0 || (same && q !== D.a)) break; }
    return t;
  };
  const own = run(0.5, 0, 1, 0, true, 20) + 0.5, all = run(0.5, 0, 1, 0, false, 20) + 0.5;
  const mid = Math.min(own * 0.5, 2.5), K = KINDS[r.kind] ?? KINDS.corridor, L = r.look ?? {};
  const fl = (L.floor || r.src?.floorMaterial || '').toLowerCase(), wl = (L.wall || r.src?.wallMaterial || '').toLowerCase();
  const floor = L.fc ?? (!fl ? K.floorColor : /wood|plank|parquet|laminate|maple/.test(fl) ? 0x9a7050 : /carpet/.test(fl) ? 0x6a6870 : /concrete/.test(fl) ? 0xa09e98 : K.floorColor);
  const wall = L.wc ?? hexOf(r.src?.wallColor) ?? (/brick/.test(wl) ? 0x9a5a48 : /wood|panel/.test(wl) ? 0x8a6444 : K.wallColor);
  const dado = L.wainscot || K.wainscot || wall;
  return { left: Math.max(0.8, run(mid, 0, 0, -1, true, 8)), right: Math.max(0.8, run(mid, 0, 0, 1, true, 8)), deep: Math.min(16, Math.max(2.5, own)), high: Math.min(6, Math.max(2.5, r.h || plan.height || 3)), wall, floor, dado, onward: all > own + 2 };
}

export function transomOf(d: Pick<Doorway, 'exit'>, door: Seated): [number, number] | null {
  const m = markOf(d.exit);
  return m && door.exact && m.h - door.height > 0.18 ? [door.height + 0.09, m.h - 0.06] : null;
}
