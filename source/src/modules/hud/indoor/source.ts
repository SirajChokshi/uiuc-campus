import type { XZ } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FloorInfo, InteriorFloor, InteriorLayout } from '../../interiors/api.ts';
import { withBeyond } from '../nwater/beyond.ts';
import { dist, edgeDist, isXZ, labelPoint } from '../util.ts';
import { generatedPlan, namingIn, numberedNames, sketchPlan, type Named } from './generated.ts';
import { heroSource, type Built } from './hero.ts';
import { estateSource, unitPlan, usableEstate } from './home.ts';
import { floorTitle } from './names.ts';
import { around, isPoly, neighbours, union, type FloorPlan, type Indoor, type IndoorKind, type Storey } from './plan.ts';
import { promptsNear } from './prompts.ts';
import { collision, fin, num, obj, str } from './solid.ts';
import { mapTitle, tenantsIn } from './title.ts';
import type { Geometry } from './trace.ts';
import { nameWays } from './ways.ts';

let kept: { key: unknown; made: Map<string, FloorPlan> } | null = null;
let numbered: string[] | undefined;
export function forget() { kept = null; numbered = undefined; }
function cacheFor(key: unknown) {
  if (!kept || kept.key !== key) kept = { key, made: new Map() };
  return kept.made;
}

const once = <T>(f: () => T) => { let v: T | undefined, got = false; return () => (got ? v! : ((got = true), (v = f()))); };

function describe(ctx: Ctx, kind: IndoorKind, o: Partial<Indoor> & Pick<Indoor, 'buildingId' | 'title' | 'level' | 'storeys'>, t0: number, make: (level: number) => FloorPlan | null): Indoor | null {
  const P = ctx.services.player.position, me: XZ = [P.x, P.z];
  const first = make(o.level);
  if (!first) return null;
  const b = first.bounds;
  if (!fin(b.minX + b.maxX + b.minZ + b.maxZ)) return null;
  if (me[0] < b.minX || me[0] > b.maxX || me[1] < b.minZ || me[1] > b.maxZ) first.bounds = union([b, around(me, 1)]);
  let sited = o.sited ?? true;
  const fp = o.footprint;
  if (sited && fp) {
    const f = boundsOf(fp[0]);
    sited = b.minX < f.maxX + 15 && b.maxX > f.minX - 15 && b.minZ < f.maxZ + 15 && b.maxZ > f.minZ - 15;
  }
  const tried = new Map<number, FloorPlan | null>([[o.level, first]]);
  return {
    kind, me, underground: false, joined: [], ...o, sited,
    plan(l) { if (!tried.has(l)) { let p: FloorPlan | null = null; try { p = make(l); } catch (e) { console.warn('[hud] floor plan', e); } tried.set(l, p); } return tried.get(l)!; },
    ms: performance.now() - t0,
  };
}

function genericSource(L: InteriorLayout, y: (f: InteriorFloor) => number, exits: (f: InteriorFloor) => boolean, name: (f: InteriorFloor) => string): Storey[] {
  return L.floors.filter((f) => f && fin(f.level)).slice().sort((a, b) => a.level - b.level).map((f) => ({ level: f.level, y: y(f), name: name(f), exit: exits(f), rooms: (f.rooms ?? []).filter((r) => isPoly(r?.polygon) && r.kind !== 'void').map((r) => r.polygon) }));
}

export function indoorNow(ctx: Ctx): Indoor | null {
  try { return find(ctx); } catch (e) { console.warn('[hud] floor plan', e); return null; }
}

function find(ctx: Ctx): Indoor | null {
  const S = ctx.services, I = S.interiors, H = S.homes, P = S.player?.position;
  if (!P) return null;
  const st = I?.inside ?? null, f = I?.floor ?? null, home = H?.current ?? null;
  if (!st && !home) return null;
  const t0 = performance.now(), me: XZ = [P.x, P.z];
  const L = st?.interior as InteriorLayout | undefined, floors = (L?.floors ?? []).filter(Boolean);
  const nameOf = (l: number) => floorTitle(f?.survey ? f.survey.floorName(l) : floors.find((q) => q.level === l)?.name, l);
  const shops = st ? (ctx.data.businesses ?? []).filter((b) => b.buildingId === st.building.id) : [];
  const brands = st ? (numbered ??= numberedNames(ctx.data.businesses ?? [])) : [];
  const hero = st && !f?.rooms?.length ? I.heroInteriors?.find((q) => q.active) : undefined;
  const meta = hero ? ctx.assets?.get?.(hero.id)?.extra : undefined, about = obj(obj(meta).interior);
  const title = L && st ? mapTitle({ building: st.building, layout: L, tenants: shops, unit: about.doors === 'own', around: ctx.data.buildings }) : L?.name || st?.building?.name || home?.name || 'Indoors';
  const footprint = isPoly(st?.building?.polygon) ? st!.building.polygon : undefined;
  const seed = { at: me, y: P.y };
  const homes = H?.homes ?? [];

  const estates = ctx.assets?.find?.('homes') ?? [];
  const estate = estates.find((e) => {
    if (!usableEstate(e.extra)) return false;
    const x = obj(e.extra), id = str(x.buildingId);
    if (st) return id ? id === st.building.id : str(x.interiorId) === L?.id;
    return !!home && str(x.homeId) === home.id && ctx.scene?.getObjectByName?.(`home:${e.id}`) !== undefined;
  });
  const built = (kind: IndoorKind, B: Built, key: unknown, extra: Partial<Indoor> = {}) => {
    const made = cacheFor(key), here = st!.level;
    return describe(ctx, kind, { buildingId: st!.building.id, title, level: here, here: st!.room?.id, storeys: B.storeys, footprint, underground: B.underground(here), joined: B.joined, ...extra }, t0, (l) => {
      const k = String(l);
      let p = made.get(k);
      if (!p) {
        const y = B.storeys.find((s) => s.level === l)?.y ?? P.y;
        p = B.plan(l, l === here ? seed : undefined, promptsNear(ctx, y, kind === 'hero' ? 3 : 1.5)) ?? undefined;
        if (p) { if (made.size > 4) made.clear(); made.set(k, p); }
      }
      if (p && kind === 'home') B.refresh?.(p);
      return p ?? null;
    });
  };

  if (estate && st && L && !f?.survey) {
    const id = st.building.id;
    const B = estateSource({ meta: estate.extra, layout: L, spots: () => H?.spots?.() ?? [], atHome: !!home, name: nameOf, geometry: () => collision(ctx.physics, (t) => t.kind === 'home' && t.id === id) });
    const r = built('home', B, L, { title });
    if (r) {
      const p = r.plan(st.level)!, own = p.rooms.filter((q) => q.use === 'home');
      p.focus = undefined;
      if (home && own.length) {
        const b = union(own.map((q) => q.box)), all = p.bounds, span = (q: typeof b) => Math.max(q.maxX - q.minX, q.maxZ - q.minZ);
        if (span(all) > 2.2 * Math.max(span(b), 14)) {
          const c: XZ = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2], stair = p.ways.filter((w) => w.kind !== 'home').sort((m, n) => dist(m.at, c) - dist(n.at, c))[0];
          p.focus = stair && dist(stair.at, c) < 30 ? union([b, around(c, 6), around(stair.at, 4)]) : union([b, around(c, 11)]);
        }
      }
      return r;
    }
  }

  if (home && !estate) {
    const G = collision(ctx.physics, (t) => t.kind === 'home' && t.id === home.id);
    if (G.boxes.length) {
      const level = st?.level ?? home.level ?? 0, spots = H?.spots?.() ?? [];
      const p = unitPlan(G, level, floorTitle(floors.find((q) => q.level === level)?.name, level), P.y, me, spots);
      const b = ctx.geo.buildings.get(home.buildingId);
      if (p) return describe(ctx, 'home', { buildingId: st?.building.id ?? home.buildingId, title: home.name, level, storeys: [{ level, name: p.name, y: p.y, exit: true, rooms: [p.rooms[0].poly] }], footprint: footprint ?? (isPoly(b?.polygon) ? b!.polygon : undefined) }, t0, () => p);
    }
  }
  if (!st || !L) return null;

  if (hero && floors.length) {
    const now = floors.find((q) => q.level === st.level);
    const base = now && f ? f.floorY - now.y : num(st.building.baseY, 0);
    const B = heroSource({ info: hero, meta: obj(meta).interior, layout: L, base, name: nameOf, title, keep: [...shops.map((b) => b.name), ...brands],
      geometry: once((): Geometry => collision(ctx.physics, (t) => t.kind === 'interior' && t.id === hero.buildingId)),
      size: (a) => ctx.assets?.get?.(a)?.scale?.size_m, building: (id) => ctx.geo.buildings.get(id)?.name }, (x, z) => ctx.geo.height(x, z));
    return built('hero', withBeyond(B, ctx, title, brands), hero.object ?? L);
  }
  if (!f) return null;

  const groundFloor = floors.find((q) => q.level === 0 && !q.basement) ?? floors.slice().sort((a, b) => a.level - b.level).find((q) => !q.basement) ?? floors[0];
  const anyExit = floors.some((q) => q.openings?.some((o) => o.kind === 'exit'));
  const n = namingIn(title, [L.name, st.building.name], shops, (id) => homes.find((q) => q.id === id)?.name, brands);
  n.recorded = (l) => floors.find((q) => q.level === l);
  n.entrances = S.buildings?.entrances?.(st.building) ?? st.building.entrances ?? [];
  let cur: FloorPlan | null = null;
  const now = floors.find((q) => q.level === st.level), drop = now ? f.floorY - now.y : 0;
  const storeys = genericSource(L, (q) => q.y + drop, (q) => q.openings?.some((o) => o.kind === 'exit') || (!anyExit && q === groundFloor), (q) => nameOf(q.level)).filter((s) => s.level === st.level || s.rooms.length);
  if (!storeys.some((s) => s.level === st.level)) storeys.push({ level: st.level, y: f.floorY, name: nameOf(st.level), exit: true, rooms: [] });
  if (f.rooms?.length) {
    const made = cacheFor(f);
    cur = made.get('') ?? generatedPlan(f as FloorInfo, storeys, f.sunk ? promptsNear(ctx, f.floorY - f.sunk / 2, 1 + f.sunk / 2) : promptsNear(ctx, f.floorY, 1), n);
    if (!cur.rooms.length) return null;
    made.set('', cur);
    const mine = storeys.find((s) => s.level === st.level)!;
    mine.exit = cur.ways.some((w) => w.kind === 'exit');
    mine.rooms = cur.rooms.map((r) => r.poly);
  } else cur = otherWalkIn(ctx, L, f, storeys, n);
  if (!cur) return null;
  const kind: IndoorKind = f.survey || f.rooms?.length ? 'generated' : 'hero';
  return describe(ctx, kind, { buildingId: st.building.id, title, level: st.level, here: st.room?.id ?? undefined, storeys, footprint, underground: !!now?.basement, tenants: tenantsIn({ floors }, shops, title).map((t) => ({ ...t, floors: t.floors.filter((q) => storeys.some((s) => s.level === q.level)) })).filter((t) => t.floors.length) }, t0, (l) => {
    if (l === st.level) return cur;
    const made = cacheFor(f), q = floors.find((o) => o.level === l);
    if (!q) return null;
    const p = made.get(String(l)) ?? sketchPlan(q, storeys, f.survey?.kindOf?.bind(f.survey), n, floors.find((o) => o.level === neighbours(storeys, l).below?.level)?.links);
    if (p) made.set(String(l), p);
    return p;
  });
}

function otherWalkIn(ctx: Ctx, L: InteriorLayout, f: FloorInfo, storeys: Storey[], n: Named): FloorPlan | null {
  const q = L.floors?.find((o) => o?.level === f.level), p = q && sketchPlan(q, storeys, undefined, n);
  if (!p) return null;
  p.sketch = false; p.y = f.floorY;
  const b = ctx.geo.buildings.get(L.buildingId);
  if (!p.ways.some((w) => w.kind === 'exit') && storeys.findIndex((s) => s.exit) <= storeys.findIndex((s) => s.level === f.level) && b) {
    const e = (ctx.services.buildings?.entrances?.(b) ?? b.entrances ?? []).find((o) => isXZ(o.at));
    if (e && p.rooms.some((r) => edgeDist(r.poly[0], e.at[0], e.at[1]) < 4 || dist(r.at, e.at) < 4)) p.ways.push({ kind: 'exit', at: e.at, land: e.at, name: 'Exit', yaw: e.yaw });
    else if (e) { const r = p.rooms.reduce((m, o) => (dist(o.at, e.at) < dist(m.at, e.at) ? o : m)); p.ways.push({ kind: 'exit', at: labelPoint(r.poly), land: r.at, name: 'Exit' }); }
    nameWays(p);
  }
  return p;
}
