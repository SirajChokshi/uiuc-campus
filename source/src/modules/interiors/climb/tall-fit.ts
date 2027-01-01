import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { area, edgeDist, inPoly, inRing, overlaps, polyArea, rectOf, segDist, type Rect } from '../geom.ts';
import type { HeroRoom, HeroSpec } from '../hero-spec.ts';
import { floorOf } from '../sc-fill/spec.ts';
import type { Around, Walk } from './beside-floor.ts';
import { fittedOf, markFitted } from './beside-plan.ts';
import { endedOn, endedRooms } from './staircore.ts';
import { dropCutOff } from './tall-parts.ts';
import { coredOf } from './staircore-plan.ts';
import { markTall, stripsOf, tallOf, without, type TallMark } from './tall-plan.ts';
import { landingIn, landingWhy, ownWell, rakesOn, roomOfTall, tallOn, underSlab, type Tall } from './tall-rooms.ts';
import { landOf } from './walkstair-fit.ts';
import type { Well } from './walkstair-plan.ts';
import { aheadOf, beyond, sideOf, type WalkStair } from './walkstair-spec.ts';
import { refuse } from './walkstair-why.ts';

const tall = new WeakMap<Around, Tall[]>(), raked = new WeakSet<Around>();
export const tallFor = (C: Around): Tall[] => tall.get(C) ?? [];
export const hasTallFor = (C: Around) => tallFor(C).length > 0;
const gen = (s: HeroSpec) => (n: number) => floorOf(s, n);

export function clearLandings(specs: readonly HeroSpec[], walks: WalkStair[], owner: (w: WalkStair) => HeroSpec) {
  return walks.filter((w) => {
    if (w.level) return true;
    const list = specs.flatMap((s) => { const ended = endedOn(s, walks.filter((q) => owner(q) === s), w.hop.to.level); return tallOn(s, w.hop.to.level, w.y, w.height, gen(s)).filter((q) => !ended.has(roomOfTall(q))); }), t = landingIn(w, list);
    if (t) refuse(owner(w).id, w.hop.id, `tall: ${landingWhy(t, owner(w).origin[1])}`);
    return !t;
  });
}

export function tallDoor(C: Around, w: WalkStair, oy: number): string | null {
  const t = landingIn(w, tallFor(C));
  return t && `tall: ${landingWhy(t, oy)}`;
}

function behindCrossing(t: Tall, w: Well): Tall {
  const ring = t.r.room.polygon[0], far = Math.max(...ring.map(([x, z]) => aheadOf(w, x, z)));
  if (far <= 0.05) return t;
  const side = Math.max(...ring.map(([x, z]) => Math.abs(sideOf(w, x, z)))) + 1;
  const ahead: Polygon = [[beyond(w, 0, -side), beyond(w, 0, side), beyond(w, far + 1, side), beyond(w, far + 1, -side)]];
  const polygon = without(t.r.room.polygon, [ahead], [[w.well]]).sort((a, b) => polyArea(b) - polyArea(a))[0];
  if (!polygon) return t;
  return { ...t, r: { ...t.r, room: { ...t.r.room, polygon }, box: rectOf(polygon[0]), area: polyArea(polygon) } };
}

export const tallOver = (specs: readonly HeroSpec[], f: InteriorFloor, base: number, wells: readonly Well[] = []) => {
  const ended = endedRooms(f, specs as HeroSpec[]);
  return specs.flatMap((s) => tallOn(s, f.level, base + f.y, f.height, gen(s))).filter((t) => !ended.has(roomOfTall(t)))
    .map((t) => wells.reduce((q, w) => (!w.level && !t.drum && ownWell(w, t) ? behindCrossing(q, w) : q), t));
};

const underOf = (specs: readonly HeroSpec[], f: InteriorFloor, base: number) => {
  const y = base + f.y, under = specs.flatMap((s) => underSlab(s, f.level, y, gen(s))).map((t) => ({ poly: t.r.room.polygon, hi: t.hi - y }));
  const over = specs.flatMap((s) => rakesOn(s, f.level, y, f.height, gen(s))).filter((t) => t.lo < y + f.height + 1.5).map((t) => ({ ...t, lo: t.lo - y }));
  return { under, ...(over.length && { over }) };
};

export function noteUnder(specs: readonly HeroSpec[], f: InteriorFloor, base: number) {
  markTall(f, { rooms: [], ...underOf(specs, f, base), open: [] });
}

const mark = (t: Tall, y: number) => ({ id: t.r.room.id, poly: t.r.room.polygon, lo: t.lo - y, hi: t.hi - y, up: t.up, ...(t.sky && { sky: true }), ...(t.drum && { drum: true }), ...(t.hall && { hall: true }) });

function doorways(f: InteriorFloor): XZ[][] {
  return (coredOf(f)?.doors ?? []).map((d) => {
    const h = d.width / 2 + 0.05, far = Math.max(1.8, Math.hypot(d.stand[0] - d.at[0], d.stand[1] - d.at[1]) + 0.8);
    const q = (a: number, s: number): XZ => [d.at[0] + d.n[0] * a - d.n[1] * s, d.at[1] + d.n[1] * a + d.n[0] * s];
    return [q(0, -h), q(far, -h), q(far, h), q(0, h)];
  });
}
const openings = (f: InteriorFloor, wells: Well[], land: (w: Well) => XZ[] = landOf) => [...wells.flatMap((w) => (w.level ? [landOf(w)] : [w.well, land(w)])), ...doorways(f)];

export function cutSky(f: InteriorFloor, list: Tall[], base: number, wells: Well[] = []) {
  cutOut(f, list.filter((t) => t.sky || t.drum), base, wells, [], new Set());
}

function cutOut(f: InteriorFloor, sky: Tall[], base: number, wells: Well[], held: Polygon[], twins: ReadonlySet<string>) {
  if (!sky.length) return;
  const y = base + f.y, cut = [...sky.map((t) => t.r.room.polygon), ...held], open = openings(f, wells);
  f.rooms = f.rooms.flatMap((r) => {
    if (r.kind === 'void' || !r.polygon?.[0]?.length) return [r];
    if (twins.has(r.id) && !open.some((q) => q.some(([x, z]) => inPoly(r.polygon, x, z)))) return [];
    const left = without(r.polygon, cut, open.map((q) => [q])).filter((q) => polyArea(q) >= 1).sort((a, c) => polyArea(c) - polyArea(a));
    return left.map((q, n) => (q === r.polygon ? r : { ...r, id: n ? `${r.id}-k${n}` : r.id, polygon: q, ...(r.furniture && { furniture: r.furniture.filter((o) => inPoly(q, o.at[0], o.at[1])) }) }));
  });
  const inside = (at: XZ) => cut.some((q) => inPoly(q, at[0], at[1])) && !open.some((q) => inRing(q, at[0], at[1]));
  f.openings = f.openings.filter((o) => !inside(o.at));
  if (f.links) f.links = f.links.filter((l) => !inside(l.at));
  const over = tallOf(f)?.over;
  markTall(f, { rooms: sky.map((t) => mark(t, y)), under: tallOf(f)?.under ?? [], ...(over && { over }), open });
}

export function holdTall(C: Around, list: Tall[], f?: InteriorFloor) {
  if (tallOf(f)?.over) raked.add(C);
  if (!list.length) return;
  tall.set(C, list);
  C.held = heldWithTall(C, C.held);
}

export const heldWithTall = (C: Around, held: Polygon[]) => (hasTallFor(C) ? [...held, ...tallFor(C).map((t) => t.r.room.polygon)] : held);
export const heldWithoutTall = (C: Around) => C.held.slice(0, C.held.length - tallFor(C).length);

export function refitTall(C: Around, f: InteriorFloor, specs: readonly HeroSpec[], base: number, wells: readonly Well[] = []) {
  if (!hasTallFor(C) && !raked.has(C)) { noteUnder(specs, f, base); return; }
  const held = heldWithoutTall(C), list = tallOver(specs, f, base, wells);
  tall.delete(C);
  C.held = held;
  holdTall(C, list);
  noteUnder(specs, f, base);
  if (tallOf(f)?.over) raked.add(C);
}

export function fitTall(C: Around, f: InteriorFloor, rooms: HeroRoom[], wells: Well[], fit: () => string, base: number, specs: readonly HeroSpec[], kept: () => Well[], again?: () => Polygon[]): string {
  const list = tallFor(C);
  if (!list.length) return fit();
  const hops = C.hops.slice(), walks = C.walks;
  const why = fit();
  if (why === 'empty' && !rooms.length && !wells.length && !hops.length && !C.gates.length && !C.crossings.length && !C.cores) {
    const cut = list.map((t) => t.r.room.polygon);
    f.rooms = f.rooms.flatMap((r) => {
      if (r.kind === 'void' || !r.polygon?.[0]?.length) return [r];
      const left = without(r.polygon, cut).sort((a, c) => polyArea(c) - polyArea(a)).filter((q) => polyArea(q) >= 1);
      return left.slice(0, list.some((t) => t.sky || t.drum) ? left.length : 1).map((q, n) => ({ ...r, id: n ? `${r.id}-k${n}` : r.id, polygon: q }));
    });
    const inside = (at: XZ) => cut.some((q) => inPoly(q, at[0], at[1]));
    f.openings = f.openings.filter((o) => !inside(o.at));
    if (f.links) f.links = f.links.filter((l) => !inside(l.at));
    markFitted(f, { held: cut, starts: [], exits: f.openings.filter((o) => o.kind === 'exit').map((o) => o.at), landings: [] });
  }
  if (why === 'ok' || why === 'clear' || (why === 'empty' && fittedOf(f) && !rooms.length && !wells.length && !hops.length && !C.gates.length && !C.crossings.length && !C.cores)) {
    const y = base + f.y, open = openings(f, kept(), (w) => C.walks?.[wells.findIndex((q) => q.id === w.id)]?.land ?? landOf(w));
    const m: TallMark = { rooms: list.map((t) => mark(t, y)), ...underOf(specs, f, base), open };
    markTall(f, m);
    follow(f, m);
    dropCutOff(C, f, specs, kept());
    return 'ok';
  }
  const held = again ? again() : heldWithoutTall(C);
  tall.delete(C);
  C.held = held;
  C.hops = hops; C.walks = walks;
  const why2 = rooms.length || wells.length || C.cores ? fit() : 'none';
  if (list.some((t) => t.drum)) {
    console.warn(`[interiors] generated floor ${f.level} could not be kept out of tall authored rooms (${why})`);
    cutSky(f, list, base, kept());
    return why2;
  }
  const whole = why2 !== 'ok' && why2 !== 'clear';
  cutOut(f, list, base, kept(), whole ? [...held, ...(coredOf(f)?.held ?? [])] : [], whole ? C.twins : new Set());
  const fitted = fittedOf(f), cut = [...(fitted?.held ?? (whole ? held : [])), ...list.map((t) => t.r.room.polygon)];
  const lone = !hops.length && !kept().length && !C.gates.length && !C.crossings.length && !coredOf(f)?.doors.length;
  markFitted(f, { ...(fitted ?? { starts: [], exits: f.openings.filter((o) => o.kind === 'exit').map((o) => o.at), landings: [] }), held: cut, ...(lone && { lone }) });
  const m = tallOf(f);
  if (m) markTall(f, { ...m, ...underOf(specs, f, base) });
  return why2;
}

export function tallRects(list: readonly Tall[], local: (p: Polygon) => Polygon, walks: readonly Walk[], doors: readonly Rect[] = []): Rect[] {
  const open = [...walks.flatMap((w) => [rectOf(local([w.well])[0]), rectOf(local([w.land])[0])]).map((r) => ({ x0: r.x0 - 0.15, z0: r.z0 - 0.15, x1: r.x1 + 0.15, z1: r.z1 + 0.15 })), ...doors];
  const out: Rect[] = [];
  for (const t of list) for (const r of stripsOf(local(t.r.room.polygon), 0.3)) {
    let rest = [r];
    for (const k of open) rest = rest.flatMap((q) => {
      if (!overlaps(q, k)) return [q];
      const a = Math.max(q.x0, k.x0), b = Math.min(q.x1, k.x1);
      return [{ x0: q.x0, x1: a, z0: q.z0, z1: q.z1 }, { x0: b, x1: q.x1, z0: q.z0, z1: q.z1 }, { x0: a, x1: b, z0: q.z0, z1: Math.max(q.z0, k.z0) }, { x0: a, x1: b, z0: Math.min(q.z1, k.z1), z1: q.z1 }]
        .filter((e) => e.x1 - e.x0 > 0.02 && e.z1 - e.z0 > 0.02);
    });
    out.push(...rest);
  }
  return out;
}

function follow(f: InteriorFloor, m: TallMark) {
  const sky = m.rooms.some((t) => t.sky || t.drum), cut = m.rooms.map((t) => t.poly), open = m.open.map((r) => [r]);
  const edges = cut.flatMap((p) => p.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]] as [XZ, XZ])));
  const near = (x: number, z: number) => {
    let best: XZ | null = null, d = 0.9;
    for (const [a, b] of edges) {
      const s = segDist(x, z, a, b);
      if (s.d < d) { d = s.d; best = [a[0] + (b[0] - a[0]) * s.t, a[1] + (b[1] - a[1]) * s.t]; }
    }
    return best;
  };
  const free = (x: number, z: number) => m.open.some((r) => inRing(r, x, z) || edgeDist([r], x, z) < 0.3);
  f.rooms = f.rooms.flatMap((r) => {
    if (r.kind === 'void' || !r.polygon?.[0]?.length) return [r];
    const b = rectOf(r.polygon[0]);
    if (!cut.some((p) => overlaps(rectOf(p[0]), { x0: b.x0 - 1, z0: b.z0 - 1, x1: b.x1 + 1, z1: b.z1 + 1 }))) return [r];
    const poly = r.polygon.map((ring) => snap(ring, near, free));
    const all = without(poly, cut, open).sort((a, c) => polyArea(c) - polyArea(a));
    return all.slice(0, sky ? all.length : 1).filter((q, n) => polyArea(q) >= (n ? 2 : 1)).map((left, n) => ({ ...r, id: n ? `${r.id}-k${n}` : r.id, polygon: left, ...(r.furniture && { furniture: r.furniture.filter((o) => inPoly(left, o.at[0], o.at[1])) }) }));
  });
  f.openings = f.openings.filter((o) => free(o.at[0], o.at[1]) || !cut.some((p) => inPoly(p, o.at[0], o.at[1]) && edgeDist(p, o.at[0], o.at[1]) > 0.2));
  if (sky && f.links) f.links = f.links.filter((l) => !m.rooms.some((t) => (t.sky || t.drum) && inPoly(t.poly, l.at[0], l.at[1])));
  const fitted = fittedOf(f);
  if (fitted) markFitted(f, { ...fitted, held: [...fitted.held, ...cut] });
}

function snap(ring: XZ[], near: (x: number, z: number) => XZ | null, free: (x: number, z: number) => boolean): XZ[] {
  const n = ring.length, moved = ring.map((p, i) => {
    if (free(p[0], p[1])) return p;
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], q = near(p[0], p[1]);
    if (!q || (!near(a[0], a[1]) && !near(b[0], b[1]))) return p;
    return q;
  });
  const out = moved.filter((p, i) => { const q = moved[(i + 1) % n]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  return out.length > 2 && Math.abs(area(out)) > 0.8 * Math.abs(area(ring)) ? out : ring;
}
