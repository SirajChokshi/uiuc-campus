
import type { Building, XZ } from '../../../core/data.ts';
import { EVERYTHING, intrusionOf } from '../../../core/intrusion.ts';
import type { Ctx } from '../../../core/types.ts';
import { collide } from '../../../cutover/collide.ts';
import type { PartyCut } from '../../../cutover/collide-party.ts';
import type { InteriorLayout } from '../api.ts';
import { carve, carving, prisms, type Prism } from '../carve.ts';
import { wellsOf } from '../climb/sidegrade-well.ts';
import { rPoly } from '../geom.ts';
import { hostOf, keeps } from '../intrusion-rules.ts';
import { HALF, type Plan } from '../plan.ts';

const BACK = 0.04;
const UP = 3, DOWN = 1.5;
const CELL = 4;

interface Occupied { R: { b: Building; L: InteriorLayout; units?: unknown[] }; plan: Plan; y: number; homes?: unknown[] }

const key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;
const cell = (v: number) => Math.floor(v / CELL);

export function partyCut(b: Building, L: InteriorLayout, plan: Plan, y: number): PartyCut | null {
  const host = hostOf(b, L.kind), shut = plan.rooms.map((r) => !!r.poly?.[0]?.length && r.kind !== 'reserved' && keeps(r.src, r.kind, host) !== EVERYTHING);
  const list: Prism[] = [];
  for (const r of plan.rooms) {
    if (!shut[r.i]) continue;
    const stairs = r.kind === 'stairs' ? plan.links.filter((l) => l.room === r.i) : [];
    const lo = y - (stairs.some((l) => l.down) ? DOWN : BACK), hi = y + r.h + (stairs.some((l) => l.up) ? UP : BACK);
    list.push(...prisms(plan.frame.polyToWorld(r.poly), lo, hi, BACK));
  }
  for (const w of plan.walls) {
    if (w.left < 0 || w.right < 0 || !shut[w.left] || !shut[w.right]) continue;
    const k = Math.max(w.gap ?? 0, HALF) + BACK, h = Math.min(plan.rooms[w.left].h, plan.rooms[w.right].h);
    const at = (p: XZ, s: number): XZ => [p[0] - w.dz * k * s, p[1] + w.dx * k * s];
    list.push(...prisms(plan.frame.polyToWorld([[at(w.a, -1), at(w.b, -1), at(w.b, 1), at(w.a, 1)]]), y - BACK, y + h + BACK));
  }
  for (const w of wellsOf(plan)) if (w.drop > 0) for (const l of w.legs) list.push(...prisms(plan.frame.polyToWorld(rPoly(l)), y - w.drop - BACK, y + 2));
  const C = carving(list);
  if (!C) return null;
  const cells = new Map<number, Prism[]>();
  for (const q of list) for (let i = cell(q.box.x0); i <= cell(q.box.x1); i++) for (let j = cell(q.box.z0); j <= cell(q.box.z1); j++) {
    const k = key(i, j), l = cells.get(k);
    if (l) l.push(q); else cells.set(k, [q]);
  }
  const B = C.all;
  return {
    own: new Set([b.id, ...(plan.floor.under ?? [])]),
    box: [B.x0, C.lo, B.z0, B.x1, C.hi, B.z1],
    cut(P, a, d, e) {
      const i0 = cell(Math.max(B.x0, Math.min(P[a * 3], P[d * 3], P[e * 3]))), i1 = cell(Math.min(B.x1, Math.max(P[a * 3], P[d * 3], P[e * 3])));
      const j0 = cell(Math.max(B.z0, Math.min(P[a * 3 + 2], P[d * 3 + 2], P[e * 3 + 2]))), j1 = cell(Math.min(B.z1, Math.max(P[a * 3 + 2], P[d * 3 + 2], P[e * 3 + 2])));
      if (i0 > i1 || j0 > j1) return null;
      let near = cells.get(key(i0, j0));
      if (i0 !== i1 || j0 !== j1) {
        const set = new Set<Prism>();
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const q of cells.get(key(i, j)) ?? []) set.add(q);
        near = [...set];
      }
      return near?.length ? carve({ ...C, prisms: near }, P, a, d, e) : null;
    },
  };
}

export function clearPartySolids(ctx: Ctx, l: Occupied): () => void {
  try {
    const { b, L, units } = l.R, { plan, y } = l;
    if (!collide.live || units?.length || l.homes?.length || (ctx.data?.homes ?? []).some((h) => h.buildingId === b.id)) return () => {};
    const B = plan.bounds, [cx, cz] = plan.frame.toWorld((B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2), R = Math.hypot(B.x1 - B.x0, B.z1 - B.z0) / 2 + 3;
    if (!ctx.geo.buildingsNear(cx, cz, R).some((o) => o.id !== b.id)) return () => {};
    const C = partyCut(b, L, plan, y);
    return C ? collide.party(C) : () => {};
  } catch (e) {
    console.warn('[interiors] could not cut the colliders next door', e);
    return () => {};
  }
}

interface Service { live?: (Occupied & { off: (() => void)[] }) | null; hero?: unknown }
const following = new WeakMap<object, () => void>();
const left = new WeakSet<object>();

export function followPartySolids(ctx: Ctx) {
  const had = following.get(ctx);
  if (had) { had(); return; }
  const I = (ctx.services as { interiors?: Service } | undefined)?.interiors;
  if (!I || !collide.live) return;
  let of: Service['live'] = null, end = () => {};
  const drop = () => { end(); end = () => {}; of = null; };
  const follow = () => {
    const l = I.hero ? null : I.live ?? null;
    if (l === of) return;
    drop();
    if (!l || left.has(l.off)) return;
    of = l;
    const stop = (end = clearPartySolids(ctx, l)), off = l.off;
    off.push(() => { left.add(off); if (end === stop) drop(); });
  };
  following.set(ctx, follow);
  intrusionOf(ctx).join('party-solids', () => { follow(); return of ? 1 : 0; });
  for (const e of ['interior:enter', 'interior:floor', 'interior:exit']) ctx.events?.on(e as 'interior:exit', follow);
  follow();
}
