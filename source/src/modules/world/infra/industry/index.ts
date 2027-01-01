import type { Area, XZ } from '../../../../core/data.ts';
import { area, bbox, dist, edgeDist, hashStr, inPoly, obb, obbPt, rng, segDist } from '../../util.ts';
import type { InfraPlan } from '../plan.ts';
import type { Part, SiteBuilding } from '../types.ts';
import { CATALOGUE, Layout, layouts, rectOf, toWorld, along, toward, type Kind, type Opts } from './layout.ts';
import { cowls, roundOf } from './geo.ts';
import { KNOWN, known } from './sites.ts';
import { dock } from './yard.ts';

export type Role = 'power' | 'chiller' | 'tank' | 'utility' | 'works' | 'warehouse';

const POWER = /\b(power|steam|heating|boiler|cogeneration|thermal energy|central energy) (plant|house|station)|boiler ?house|powerhouse/i;
const CHILLER = /chiller|chilled water|cooling (plant|tower)|refrigeration plant|a\/c center/i;
const EXCLUDE = /substation|switch ?yard|switching station|electrical distribution|transmission/i;
const FARM = /barn|farm|dairy|agricult|agronom|animal|horticult|orchard|swine|poultry|horse|feed|commodit|greenhouse|arboretum|golf|fruit research|garden|round barn|FSI|firemanship|historic/i;
const WORKS = /physical plant|plant service|public works|facilities|maintenance|grounds (garage|storage|barn)|car pool|motor pool|fleet|waste|transfer station|foundry|salvage|O&M|shop and equipment|hazmat/i;
const STORE = /warehouse|receiving|distribution|storage (building|facility)|stores\b|manufactur|industr/i;

export function roleOf(b: SiteBuilding): Role | null {
  const n = b.name ?? '';
  if (!n || b.landmark || EXCLUDE.test(n)) return null;
  if (/\btanks?\b|\bsilos?\b/i.test(n)) return 'tank';
  if (b.kind !== 'utility' && b.kind !== 'industrial' && b.kind !== 'other' && b.kind !== 'warehouse') return null;
  if (CHILLER.test(n)) return 'chiller';
  if (POWER.test(n)) return 'power';
  if (FARM.test(n)) return null;
  if (/generator|pump(ing| station|\b)|water (treatment|works)|treatment plant|utility|clarifier|osmosis|blower/i.test(n)) return 'utility';
  if (WORKS.test(n)) return 'works';
  if (STORE.test(n)) return b.kind === 'other' && !/warehouse/i.test(n) ? null : 'warehouse';
  return null;
}

interface Edge { a: XZ; b: XZ; len: number; dx: number; dz: number; nx: number; nz: number }
function edgesOf(r: XZ[], min: number): Edge[] {
  const s = area(r) > 0 ? 1 : -1, out: Edge[] = [];
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], len = dist(a, b);
    if (len < min) return;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    out.push({ a, b, len, dx, dz, nx: dz * s, nz: -dx * s });
  });
  return out;
}
const onEdge = (e: Edge, t: number, off: number): XZ => [e.a[0] + e.dx * t + e.nx * off, e.a[1] + e.dz * t + e.nz * off];
const streetFront = (L: Layout, e: Edge) => { const [x, z] = onEdge(e, e.len / 2, 10); return L.p.M.g.near(x, z, 28, (q) => q.cls === 'drive' && q.rank >= 3).length > 0; };
type Menu = [Kind, number?][];
const MENU: Record<Role, Menu> = {
  power: [['battery', 2], ['pumps', 3], ['switchgear', 6], ['generator', 7], ['cage', 3]],
  chiller: [['cooling', 3], ['pumps', 3], ['switchgear', 5], ['cage', 3]],
  tank: [['pumps', 2]],
  utility: [['generator', 6], ['switchgear', 4], ['cage', 2]],
  works: [['container', 6.1], ['lumber', 6], ['pipestack', 6], ['spools', 3], ['pallets', 4], ['cage', 3], ['rolloff']],
  warehouse: [['rolloff'], ['pallets', 5], ['empties', 4], ['container', 6.1], ['cage', 3], ['pallets', 3]],
};

interface Sized { n: number; size: (n: number) => [number, number]; tall?: boolean; h: number }
const sizeOf = ([k, n]: [Kind, number?]) => { const E: Sized = CATALOGUE[k]; return { k, n: n ?? E.n, s: E.size(n ?? E.n), tall: !!E.tall || E.h > 3.4 }; };

function hardened(L: Layout, x: number, z: number) {
  const zn = L.p.M.zones.at(x, z);
  return !!zn && !zn.patch && !zn.water && (zn.hard || /gravel|dirt/.test(zn.s.key));
}
const mappedLawn = (L: Layout, x: number, z: number) => { const zn = L.p.M.zones.at(x, z); return !!zn && /grass|park|field/.test(zn.a.kind); };
const overlooked = (L: Layout, x: number, z: number) => L.p.M.F.bld.near(x, z, 18).some((b) => !/utility|industrial|warehouse/.test(b.kind ?? '') && x > b.b.minX - 18 && x < b.b.maxX + 18 && z > b.b.minZ - 18 && z < b.b.maxZ + 18 && edgeDist(b.p, x, z) < 18);

function group(L: Layout, x: number, z: number, yaw: number, menu: Menu, width: number, o: Opts, need: number, ground: (x: number, z: number) => boolean, pad = false) {
  const plan: [Kind, number, number, number, number][] = [];
  let u = 0, v = 0, row = 0, W = 0;
  for (const m of menu) {
    const { k, n, s, tall } = sizeOf(m), [w, d] = s;
    if (u > 0 && u + w > width) { u = 0; v += row + 1.6; row = 0; }
    let placed = false;
    for (let slip = 0; slip <= 4 && !placed; slip += 2) {
      const [a, b] = toWorld(x, z, yaw, u + slip + w / 2, v + d / 2);
      if (!rectOf(a, b, w, d, yaw).every(([px, pz]) => ground(px, pz))) continue;
      const y = L.fits(a, b, w, d, yaw, o, tall);
      if (y === null) continue;
      plan.push([k, a, y, b, n]); u += slip + w + 1.6; row = Math.max(row, d); W = Math.max(W, u - 1.6); placed = true;
    }
  }
  if (plan.length < Math.min(need, menu.length)) return false;
  if (pad) { const [a, b] = toWorld(x, z, yaw, W / 2, (v + row) / 2); L.pave(rectOf(a, b, W + 3, v + row + 3, yaw), 'concrete', 0xd8d6d0); }
  for (const [k, a, y, b, n] of plan) L.stand(k, a, y, b, yaw, n);
  return true;
}

function beside(L: Layout, b: SiteBuilding, menu: Menu, role: Role) {
  const plant = role === 'power' || role === 'chiller' || role === 'utility';
  const edges = edgesOf(b.polygon[0], 10).filter((e) => !(b.entrances ?? []).some((d) => d.main && d.at && segDist(d.at[0], d.at[1], e.a, e.b) < 2) && !streetFront(L, e)).sort((p, q) => q.len - p.len).slice(0, 3);
  const o: Opts = { clear: true, parking: true }, width = plant ? 22 : 18, need = Math.min(3, menu.length);
  let tries = 0;
  for (const e of edges) for (const t of [0.15, 0.55]) {
    if (++tries > 4) return false;
    const t0 = 1 + (e.len - 2) * t, [mx, mz] = onEdge(e, Math.min(e.len, t0 + width / 2), 8);
    if (plant ? mappedLawn(L, mx, mz) : !hardened(L, mx, mz)) continue;
    if (overlooked(L, mx, mz)) continue;
    const [x, z] = onEdge(e, e.nz * e.dx - e.nx * e.dz < 0 ? Math.min(e.len - 1, t0 + width) : t0, 2.2);
    if (group(L, x, z, toward(e.nx, e.nz), menu, width, o, need, (px, pz) => (plant ? !mappedLawn(L, px, pz) : hardened(L, px, pz)) && !overlooked(L, px, pz), plant && !hardened(L, mx, mz))) return true;
  }
  return false;
}

function rackFrom(L: Layout, b: SiteBuilding) {
  for (const e of edgesOf(b.polygon[0], 10).sort((p, q) => q.len - p.len).slice(0, 4)) {
    if (streetFront(L, e)) continue;
    for (const t of [0.3, 0.7]) {
      const a = onEdge(e, e.len * t, 0.2), end = onEdge(e, e.len * t, 30);
      if (L.nearDoor(a[0], a[1], 2) || mappedLawn(L, end[0], end[1]) || overlooked(L, end[0], end[1])) continue;
      if (L.rack([a, end], { checked: true, h: Math.min(5.4, Math.max(3.5, b.height - 3.5)), tiers: b.height > 10 ? 2 : 1, loop: [0, 14], ends: ['wall', 'drop'] })) return true;
    }
  }
  return false;
}

function genericTank(L: Layout, b: SiteBuilding) {
  const c = roundOf(b.polygon[0]);
  if (!c || c.r < 4 || b.height < 4 || b.parts?.length || (b.entrances ?? []).some((e) => e && !e.inferred)) return;
  const door = b.entrances?.[0]?.at, a0 = door ? Math.atan2(door[1] - c.z, door[0] - c.x) + Math.PI : 0;
  for (let i = 0; i < 8; i++) {
    const a = a0 + (i * Math.PI) / 4, q: XZ = [c.x + Math.cos(a) * (c.r + 2.5), c.z + Math.sin(a) * (c.r + 2.5)];
    if (!L.open(q[0], q[1], 0.8, { gap: 0, tight: true })) continue;
    const t = L.shellTank(b, { outlet: a, gauge: a - 3 / c.r, deluge: c.r > 8 });
    if (t) L.pipeRun([L.nozzle(t, a, 2.2), [c.x + Math.cos(a) * (t.r + 3.6), c.z + Math.sin(a) * (t.r + 3.6)]], 0.25, 0.9, 1, undefined, ['open', 'drop']);
    return;
  }
}

function docks(L: Layout, b: SiteBuilding) {
  const ring = b.polygon[0], edges = edgesOf(ring, 4), doors = (b.entrances ?? []).filter((e) => e?.at && Number.isFinite(e.yaw));
  let n = 0;
  for (const e of doors) {
    const loading = /loading|dock/i.test(e.kind ?? '');
    if (!(loading || ((e.door === 'overhead' || /garage/.test(e.kind ?? '')) && Math.abs(area(ring)) > 1500)) || e.canopy || e.treatment === 'canopy') continue;
    let best: Edge | null = null, bd = 2;
    for (const q of edges) { const d = segDist(e.at[0], e.at[1], q.a, q.b); if (d < bd) { bd = d; best = q; } }
    if (!best) continue;
    const t = (e.at[0] - best.a[0]) * best.dx + (e.at[1] - best.a[1]) * best.dz, w = e.width ?? 3.2, h = e.height ?? 3.6;
    const wallH = Math.min(b.height, ...(b.parts ?? []).filter((q) => q.minHeight < 0.5 && q.polygon?.[0]?.length > 2 && edgeDist(q.polygon, e.at[0], e.at[1]) < 1.5).map((q) => q.height));
    if (h < 2.8 || wallH < h + 1.6 || t < w / 2 + 1 || t > best.len - w / 2 - 1) continue;
    if (doors.some((o) => o !== e && dist(o.at, e.at) < w / 2 + (o.width ?? 3.2) / 2 + 1.8)) continue;
    const [x, z] = onEdge(best, t, 0.05), f = onEdge(best, t, 1), g = L.p.ground(f[0], f[1]);
    if (L.wall(f[0], f[1], 0.3) || Math.abs(g - b.baseY) > 1) continue;
    const top = h + Math.max(0, b.baseY - g);
    L.put('dock', x, g, z, toward(best.nx, best.nz), w + 1.6, 0.8, (R) => dock(R, w, top), { roof: true, ao: 0.5 });
    for (const s of [-1, 1]) { const [u, v] = onEdge(best, t + s * (w / 2 + 0.75), 0.65); L.post(u, v, 0.1, 1.1); }
    if (n++ % 3 === 0) L.p.light({ x: f[0], y: g + top + 1.1, z: f[1], color: 0xffe2b8, power: 2, range: 12 });
  }
}

function parcel(L: Layout, a: Area) {
  const ring = a.polygon[0], o = obb(ring), rnd = rng(hashStr(a.id)), yaw = along(o.ux, o.uz);
  L.site = a.id;
  const menu: Menu = rnd() < 0.5 ? [['container', 12.2], ['bays', 2], ['pipestack', 6], ['spools', 3], ['rolloff'], ['pallets', 4], ['bullet', 7]]
    : [['shelter', 10], ['bin', 4], ['heap', 4], ['tank', 3], ['pipestack', 6], ['lumber', 6]];
  const flipAll = rnd() < 0.5 ? 1 : -1;
  outer: for (const sv of [flipAll, -flipAll]) for (const su of [-0.8, -0.2, 0.4]) {
    const [x, z] = obbPt(o, o.hl * su, o.hw * sv * 0.85);
    const y = sv > 0 ? yaw + Math.PI : yaw, [sx, sz] = toWorld(x, z, y, sv > 0 ? -18 : 0, 0);
    if (!inPoly(a.polygon, sx, sz) || overlooked(L, ...toWorld(sx, sz, y, 9, 6))) continue;
    if (group(L, sx, sz, y, menu, 20, { clear: true }, 4, (px, pz) => inPoly(a.polygon, px, pz) && !mappedLawn(L, px, pz), !hardened(L, sx, sz))) break outer;
  }
  const s = area(ring) > 0 ? 1 : -1;
  ring.forEach((p, k) => {
    const q = ring[(k + 1) % ring.length], l = dist(p, q);
    if (l < 10) return;
    const ix = (-(q[1] - p[1]) / l) * s * 1.2, iz = ((q[0] - p[0]) / l) * s * 1.2;
    L.fence([[p[0] + ix, p[1] + iz], [q[0] + ix, q[1] + iz]], 2.2);
  });
}

function plan(p: InfraPlan) {
  const parcels = p.M.input.areas.filter((a) => a.kind === 'other' && !a.landmark && a.polygon?.[0]?.length > 2 && /industrial|depot/.test(a.tags?.landuse ?? '') && Math.abs(area(a.polygon[0])) > 600);
  const sites: [SiteBuilding, Role][] = [];
  for (const b of p.input.buildings) { const r = b.polygon?.[0]?.length > 2 ? roleOf(b) : null; if (r) sites.push([b, r]); }
  if (!parcels.length && !sites.length) return;
  const L = new Layout(p);
  layouts.set(p, L);
  for (const a of p.M.input.areas) if (a.polygon?.[0]?.length > 2 && (EXCLUDE.test(a.name ?? '') || a.tags?.power === 'substation')) L.keep(a.polygon[0]);
  for (const b of p.input.buildings) if (EXCLUDE.test(b.name ?? '') && b.polygon?.[0]?.length > 2) { const bb = bbox(b.polygon[0]); L.rect(bb.minX - 6, bb.minZ - 6, bb.maxX + 6, bb.maxZ + 6); }
  const surveyed = KNOWN.some((id) => p.buildings.has(id));
  known(L);
  for (const [b, role] of sites) {
    L.site = b.id;
    if (role === 'warehouse' || role === 'works') docks(L, b);
    if (surveyed) continue;
    if (role === 'tank') { genericTank(L, b); continue; }
    if (role === 'chiller' && cowls(L, b).length) continue;
    if (role === 'power') rackFrom(L, b);
    if (Math.abs(area(b.polygon[0])) >= (role === 'utility' ? 100 : 600)) beside(L, b, MENU[role], role);
  }
  if (!surveyed) for (const a of parcels) parcel(L, a);
}

export const part: Part = {
  name: 'industry',
  layers: [
    { id: 'industry_tank', key: 'paint', tile: 9.6, recolor: 0xe0e0e0, contrast: 1, rough: 0.68, metal: 0.05, vary: 0.5, age: 'grime' },
    { id: 'industry_clad', scans: ['mat_metal_panel'], key: 'paint', tile: 3.6, recolor: 0xe0e0e0, contrast: 1, rough: 0.58, metal: 0.1, vary: 0.6, age: 'grime' },
  ],
  plan,
};
