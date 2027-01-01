import type { AssetEntry } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import { RAPIER } from '../../core/physics.ts';
import type { AuthoredSurvey, AuthoredWay, FloorSurvey, InteriorFloor } from './api.ts';
import { exitSpread, exitWidth } from './gameplay/exit-groups.ts';
import { fittingOf } from './hero-site.ts';
import { gap, levelOf, roomIn, type HeroSpec } from './hero-spec.ts';
import { stepsOf } from './hero-stacked.ts';
import { normKind } from './kinds.ts';
import { leaveWay, spareWay } from './leave-way.ts';
import { onwardRooms } from './nwater/onward.ts';
import { floorLabel } from './plan.ts';

interface Hosted { readonly spec: HeroSpec; readonly known: () => Promise<void>; readonly here: unknown; readonly colliders: readonly RAPIER.Collider[]; readonly loaded?: { parts?: { owns(q: { level: number; at: XZ; part?: string; room?: string }): boolean } } | null }
type Back = ReturnType<AuthoredSurvey['back']>[number];
type Items = ReturnType<AuthoredSurvey['items']>;

const backs = new WeakMap<FloorSurvey, { h: Hosted; list: Back[] }>();
export const forgetBacks = (f: FloorSurvey | undefined) => { const b = f && backs.get(f); if (b) b.list.length = 0; };
const made = new WeakMap<Hosted, { view: AuthoredSurvey; use(f: FloorSurvey | undefined): void }>();

export function noteBack(f: FloorSurvey | undefined, h: Hosted, way: Back) {
  if (!f) return;
  const b = backs.get(f);
  if (b) b.list.push(way); else backs.set(f, { h, list: [way] });
}

export function authoredSurvey(here: Hosted | null | undefined, shown: FloorSurvey | undefined, assets?: { get(id: string): AssetEntry | null | undefined }, tenant?: (id: string) => string | undefined): AuthoredSurvey | null {
  const h = here ?? (shown && backs.get(shown)?.h);
  if (!h) return null;
  let m = made.get(h);
  if (!m) {
    let cur: FloorSurvey | undefined;
    m = { view: build(h, () => cur, assets, tenant), use: (f) => { cur = f; } };
    made.set(h, m);
  }
  m.use(here ? undefined : shown);
  return m.view;
}

function build(h: Hosted, shown: () => FloorSurvey | undefined, assets?: { get(id: string): AssetEntry | null | undefined }, tenant?: (id: string) => string | undefined): AuthoredSurvey {
  const s = h.spec, F = fittingOf(s);
  const raw = assets?.get(s.id)?.extra?.interior;
  const ways: AuthoredWay[] = s.exits.map((x) => {
    const w = leaveWay(s, x, [0, 0], exitSpread(raw, x), exitWidth(raw, x));
    return { kind: 'exit', label: '', radius: w.radius, at: w.at, y: x.at.y, yaw: x.at.yaw, level: x.at.level, covers: (u, v, pad) => w.covers(u, v, undefined, pad) };
  });
  const x0 = s.exits[0];
  if (x0 && x0.inside.level === s.spawn.level && gap(x0.inside.at, s.spawn.at) < 8 && gap(x0.inside.at, s.spawn.at) > 0.3) ways.push({ ...s.spawn, kind: 'exit', label: '', radius: 1.8, faint: true });
  for (const k of [...s.stairs, ...stepsOf(s)]) ways.push({ ...k.at, kind: 'stairs', label: '', radius: 0, walk: true, to: k.to }, { ...k.to, kind: 'stairs', label: '', radius: 0, walk: true, to: k.at });
  for (const k of s.hops) ways.push({ ...k.at, kind: k.kind, label: k.label, radius: 2, to: k.to, ...(k.leave && { beyond: true }), ...(k.id === 'onward' && { faint: true }) });
  for (const k of F?.links ?? []) ways.push({ ...k.at, kind: 'door', label: k.label, radius: 2.2 });
  const far = ways.find((w) => w.kind === 'exit' && w.faint);
  if (far) { const spare = spareWay(s, far.radius); far.covers = (u, v, pad) => spare(u, v, undefined, pad); }
  let items: Items | null = null;
  const winged = !!s.parts?.some((p) => p.wing), own = (q: { part?: string; room?: string }) => (winged ? { ...(q.part && { part: q.part }), ...(q.room && { room: q.room }) } : {});
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((q): q is string => typeof q === 'string') : typeof v === 'string' ? [v] : []);
  return {
    id: s.id, partial: s.partial, tenant: !!F?.only, layout: s.layout, entry: s.spawn,
    get name() { return F?.name || s.layout.name || s.b.name || ''; },
    get inside() { return !!h.here; },
    get source() { return s.source ?? null; },
    ready: () => h.known().catch(() => {}),
    get levels() { return s.levels.map((l) => ({ level: l.level, y: l.y, height: l.h, name: floorLabel(l.floor), low: l.low })); },
    get rooms() { return s.levels.flatMap((l) => l.rooms.map((r) => ({ room: r.room, kind: normKind(r.room.kind, s.layout.kind), level: r.level, y: r.y, height: r.h, area: r.area, spot: r.spot, source: r.source }))); },
    roomAt: (level, at, y) => { const l = levelOf(s, level); return (l && roomIn(l, at[0], at[1], y)?.room.id) ?? null; },
    marks: s.marks ?? [],
    ways,
    seats: s.seats.map((q) => ({ at: q.at, y: q.floor, yaw: q.yaw, level: q.level, ...own(q) })),
    people: s.people,
    items: () => (items ??= s.furniture.map((f) => {
      const a = assets?.get(f.asset), x = a?.extra ?? {}, size = a?.scale?.size_m ?? [1, 1, 1];
      const anchors = (x.anchors && typeof x.anchors === 'object' ? x.anchors : {}) as Record<string, { position?: number[] }>;
      const u = Object.entries(anchors).find(([k, v]) => /anchor_use/.test(k) && v?.position?.length === 3)?.[1].position;
      const c = Math.cos(f.yaw), n = Math.sin(f.yaw), kinds = [a?.subcategory ?? '', ...strs(x.engine_kinds), ...strs(x.interior_kinds), ...strs(x.local_kinds)].join(' ');
      const use: XZ | undefined = u && [f.at[0] + (u[0] * c + u[2] * n) * f.scale, f.at[1] + (u[2] * c - u[0] * n) * f.scale];
      return { at: f.at, y: f.y, yaw: f.yaw, level: f.level, ...own(f), asset: f.asset, kinds, size: [size[0] * f.scale, size[1] * f.scale, size[2] * f.scale], ...(use && { use }), ...(strs(x.businesses).length && { businesses: strs(x.businesses) }) };
    })),
    ...(winged && { loaded: (p: { level: number; at: XZ; part?: string; room?: string }) => !!h.loaded && (!h.loaded.parts || h.loaded.parts.owns(p)) }),
    back: () => { const f = shown(); return (f && backs.get(f)?.list) ?? []; },
    solid: () => {
      if (!h.colliders.length) return null;
      const out: NonNullable<ReturnType<AuthoredSurvey['solid']>> = { meshes: [], boxes: [] };
      for (const c of h.colliders) {
        if (!c.isValid()) continue;
        if (c.shapeType() === RAPIER.ShapeType.TriMesh) { const i = c.indices(); if (i) out.meshes.push({ v: c.vertices(), i }); } else if (c.shapeType() === RAPIER.ShapeType.Cuboid) {
          const t = c.translation(), e = c.halfExtents()!, q = c.rotation();
          out.boxes.push({ c: [t.x, t.y, t.z], s: [e.x * 2, e.y * 2, e.z * 2], yaw: 2 * Math.atan2(q.y, q.w) });
        }
      }
      return out;
    },
    onward: (L) => onwardRooms(s, L, tenant),
    kindOf: (r) => normKind(r.kind, s.layout.kind),
    floorName: (level) => {
      const l = s.levels.find((q) => q.level === level)?.floor ?? s.source?.floors?.find((q) => q?.level === level);
      return floorLabel((l ?? { level }) as InteriorFloor);
    },
  };
}
