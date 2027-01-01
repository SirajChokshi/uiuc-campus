
import type { Building, Polygon } from '../core/data.ts';
import type { Cell } from '../core/intrusion.ts';
import type { Ctx } from '../core/types.ts';
import { clearingOf } from '../modules/interiors/clearing.ts';
import { beyondSide, bothSides, bothTurn } from '../modules/interiors/climb/walkstair-both.ts';
import { fittingOf } from '../modules/interiors/hero-site.ts';
import type { HeroSpec } from '../modules/interiors/hero-spec.ts';
import { floorCells, heroCells } from '../modules/interiors/intrusion.ts';
import { hostOf, keeps } from '../modules/interiors/intrusion-rules.ts';
import { normKind } from '../modules/interiors/kinds.ts';
import { declared, outsideOf } from '../modules/interiors/patio.ts';
import type { Any } from './api.ts';
import { bridge, type Pit, type Space } from './doorpatio-space.ts';

const known = new WeakMap<HeroSpec, Space>();
let joined: { turn: number; space: Space } | null = null;

function authored(ctx: Ctx, I: Any, h: Any): Space {
  const spec: HeroSpec = h.spec, had = known.get(spec);
  if (had) return had;
  const raw = h.e?.extra?.interior, geo = ctx.geo, F = fittingOf(spec);
  const cells = heroCells(spec, raw, hostOf(spec.b, spec.layout.kind, I.tenants?.get(spec.b.id) ?? []));
  const out = outsideOf(spec, declared(raw), (x, z) => geo.height(x, z), (x, z, r) => geo.buildingsNear(x, z, r)), held = out.map((o) => o.volume);
  const ground: Pit[] = (F && clearingOf(spec, F)?.prisms) || [];
  const s: Space = { id: spec.id, authored: true, cells, held, ground, patios: out.map((o) => ({ room: o.r.room.name || o.r.room.id, area: Math.round(o.area), open: !!o.volume.open })) };
  known.set(spec, s);
  return s;
}

function pick(I: Any, id: string, rooms: Any[]): Any {
  const all: readonly Any[] = I.heroes?.of?.(id) ?? [];
  if (all.length < 2) return all[0] ?? I.heroes?.get?.(id);
  const p = rooms[0]?.room?.polygon?.[0]?.[0];
  const has = (h: Any) => p && h.spec.levels.some((l: Any) => l.rooms.some((r: Any) => r.room.polygon[0].some((q: number[]) => Math.abs(q[0] - p[0]) < 0.01 && Math.abs(q[1] - p[1]) < 0.01)));
  return all.find(has) ?? I.heroes.get(id);
}

const ok = (p: Polygon | undefined): p is Polygon => !!p?.[0] && p[0].length > 2;

bridge.all = (ctx) => {
  const I: Any = ctx.services.interiors;
  return [...new Set<Any>(I.heroes.values())].map((h) => ({ building: h.spec.b.id, name: h.spec.b.name ?? '', space: authored(ctx, I, h) }));
};

bridge.space = (ctx, S) => {
  const I: Any = ctx.services.interiors, Q = S.interiors, st = Q?.inside, b: Building | undefined = st?.building;
  if (!I?.heroes || !b || I.walkIns?.has?.(b.id)) return null;
  const real = Q === I;
  if (real) {
    const both = bothSides(), far = I.live ? beyondSide() : null;
    const over: Cell[] = far ? [...(far.also ? [far.live, far.also] : [far.live]).flatMap((n) => floorCells(n.plan, n.y, hostOf(b, n.R.L.kind, I.tenants?.get(b.id) ?? []))), ...far.wells.map((w) => ({ polygon: w.poly, bottom: w.lo, top: w.hi }))] : [];
    const past = far ? `+${far.live.info.level}${far.also ? `+${far.also.info.level}` : ''}` : '';
    if (both && (I.hero || I.live)) {
      if (joined?.turn !== bothTurn()) {
        const a = authored(ctx, I, both.hero), g = both.live;
        const cells = [...a.cells, ...floorCells(g.plan, g.y, hostOf(b, g.R.L.kind, I.tenants?.get(b.id) ?? [])), ...(both.also ? floorCells(both.also.plan, both.also.y, hostOf(b, g.R.L.kind, I.tenants?.get(b.id) ?? [])) : []), ...over].sort((m, n) => +!!n.keeps - +!!m.keeps);
        joined = { turn: bothTurn(), space: { ...a, id: `${a.id}+${g.info.level}${past}`, authored: false, cells } };
      }
      return joined.space;
    }
    if (I.hero) return authored(ctx, I, I.hero);
    const l = I.live;
    if (!l) return null;
    const cells = floorCells(l.plan, l.y, hostOf(l.R.b, l.R.L.kind, I.tenants?.get(b.id) ?? []));
    return { id: `${b.id}/${l.info.level}${past}`, authored: false, cells: far ? [...cells, ...over].sort((m, n) => +!!n.keeps - +!!m.keeps) : cells, held: [], ground: [] };
  }
  const A = Q.authoredSurvey;
  if (A?.inside) { const h = pick(I, b.id, A.rooms ?? []); return h ? authored(ctx, I, h) : null; }
  const f = st.interior?.floors?.find((q: Any) => q.level === Q.floor?.level);
  if (!f) return null;
  const y = Q.floor.floorY ?? 0, top = y + Math.max(2, Q.floor.height || 3.2), host = hostOf(b, st.interior.kind, I.tenants?.get(b.id) ?? []);
  const cells: Cell[] = (f.rooms ?? []).filter((r: Any) => ok(r?.polygon)).map((r: Any) => ({ polygon: r.polygon, bottom: y, top, keeps: keeps(r, normKind(r.kind, st.interior.kind), host) }));
  cells.sort((m, n) => +!!n.keeps - +!!m.keeps);
  return { id: `${b.id}/${f.level}`, authored: false, cells, held: [], ground: [] };
};
