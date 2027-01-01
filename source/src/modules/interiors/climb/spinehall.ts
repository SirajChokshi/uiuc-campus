
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { stairFlights, stairRect, type Stair } from '../furnish.ts';
import { rayOf, seatedExit } from '../gen/exitseat.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { clamp, inPoly, inRect, overlaps, polyArea, rCenter, rd, rectOf, rw, segDist, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, type Door, type Exit, type PRoom } from '../plan.ts';
import { Field, find, type Found, type Front, type Root } from './spinehall-find.ts';
import { stackStair } from './spinehall-stack.ts';
import { breadth, join, seams, split } from './stairway-shape.ts';
import { setTies, tiesOf } from './stairway-tie.ts';

const HOST = /^(apartments?|mixed_use|residential|condo\w*|senior_living|student_housing)$/;
const laid = new WeakMap<InteriorFloor, string>();
export const spineOn = (f: InteriorFloor) => laid.get(f);

const isFlat = (r: InteriorRoom, kind: string) => normKind(r.kind, kind) === 'apartment';
const bare = (f: InteriorFloor, kind: string) => f.rooms.filter((r) => r?.polygon && isFlat(r, kind)).length >= 4
  && !f.rooms.some((r) => r.kind !== 'void' && !r.unit && isCirculation(normKind(r.kind, kind)));

export function laySpines(L: InteriorLayout, b: Building, ents: Entrance[], skip: boolean) {
  try {
    const kind = String(L.kind ?? '').toLowerCase();
    if (skip || L.provenance?.status !== 'inferred' || !HOST.test(kind) || fitSkips(b.id) || b.id === 'osm:way/621872387') return L;
    if (!L.floors.some((f) => bare(f, kind)) || L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'))) return L;
    const open = (f: InteriorFloor) => bare(f, kind) && !f.under?.length && !(f as { curated?: unknown }).curated && !tiesOf(f).length;
    const moved = new Map<number, () => void>(), street = L.floors.indexOf(groundFloor(L));
    L.floors.forEach((f, i) => {
      const g = L.floors[i + 1];
      if (!g || i <= street || !open(f) || !open(g)) return;
      const undo = stackStair(L, i, frameFor(g, footprintOf(b)));
      if (undo) moved.set(i, undo);
    });
    let below: XZ[][] = [];
    const lay = (f: InteriorFloor, i: number) => {
      if (!open(f)) return;
      const doors = ents.filter((e) => entryFloor(L, ents, e, b.entrances) === f);
      if (doors.length > 1 || (doors.length && (f !== groundFloor(L) || f.basement))) return;
      if (doors.some((e) => !Number.isFinite(e.yaw) || e.door === 'overhead' || (e.kind && !/^(entrance|entry|side|rear|back)$/.test(e.kind)) || /unit|private|patio/i.test(e.name ?? ''))) return;
      const F = frameFor(f, footprintOf(b)), probe = () => new Plan(L, i, b, F, ents, false);
      const P = probe();
      if (!bare(f, kind) || tiesOf(f).length) return;
      const was = { rooms: f.rooms, openings: f.openings }, undo = () => { Object.assign(f, was); setTies(f, []); };
      try {
        const like = below.map((q) => rectOf(q.map((v) => F.toLocal(v[0], v[1]))));
        const got = mend(L, f, P, doors[0], probe, undo, like);
        if (got) { laid.set(f, got.id); below = got.rects.map((q) => [F.toWorld(q.x0, q.z0), F.toWorld(q.x1, q.z1)]); } else undo();
      } catch (err) { undo(); console.warn(`[interiors] could not lay a corridor in ${L.buildingId}`, err); }
    };
    L.floors.forEach(lay);
    for (const [i, undo] of moved) if (!laid.has(L.floors[i]) || !laid.has(L.floors[i + 1])) {
      undo(); laid.delete(L.floors[i + 1]);
      lay(L.floors[i + 1], i + 1);
    }
  } catch (err) { console.warn(`[interiors] could not look for missing corridors in ${b.id}`, err); }
  return L;
}

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const flat = (r: PRoom) => r.kind === 'apartment';
const pub = (r: PRoom) => !r.src.unit && (isCirculation(r.kind) || r.kind === 'stairs');
const editable = (r: PRoom) => !r.src.verified && !r.src.home && !r.src.unit && !r.src.tenant && !r.src.furniture?.length && !r.faces && !r.src.space?.stair && (r.src.space?.spanLevels ?? 1) <= 1;

export function shutIn(P: Plan) {
  return P.rooms.filter((r) => flat(r) && !r.doors.some((d) => d.b >= 0 && pub(P.rooms[across(d, r.i)])));
}

const exitOf = (P: Plan, e: Entrance): Exit | undefined => seatedExit(P, e) ?? P.exits.reduce<Exit | undefined>((m, q) => (!m || exitGap(q, e) < exitGap(m, e) ? q : m), undefined);

function mend(L: InteriorLayout, f: InteriorFloor, P: Plan, e: Entrance | undefined, probe: () => Plan, undo: () => void, like: Rect[]) {
  const flats = P.rooms.filter(flat), need = new Set(shutIn(P).map((r) => r.i));
  if (need.size < 2 || !P.links.length || f.rooms.some((r) => r.unit)) return;
  if (P.rooms.filter((r) => r.kind === 'stairs').length > 1) return;
  const cut = P.rooms.map((r) => editable(r) && (flat(r) || r.kind === 'storage'));
  const F = new Field(P, cut, P.rooms.map(flat));
  const roots: Root[] = [];
  for (const l of P.links) {
    const r = P.rooms[l.room];
    if (!r) continue;
    if (r.kind === 'stairs') { if (!roots.some((q) => q.core === r)) roots.push({ core: r, at: l.at }); }
    else if (flat(r) && l.kind === 'stairs') roots.push({ at: l.at });
  }
  roots.sort((m, n) => +!m.core - +!n.core);
  const root = roots[0];
  if (!root) return;
  let front: Front | undefined;
  if (e && (!exitOf(P, e) || !(front = mouth(P, e, cut)))) return;
  let tries = 0;
  for (const c of find(F, root, front, need, like)) {
    if (tries >= 6) break;
    const ed = write(L, P, c, root, cut);
    if (!ed) continue;
    tries++;
    f.rooms = ed.rooms; f.openings = ed.openings;
    if (e && c.mouth) setTies(f, [{ door: e, room: ed.id, at: P.frame.toWorld(c.mouth.at[0], c.mouth.at[1]), own: true }]);
    const Q = probe();
    if (sound(P, Q, ed.id, e, Math.min(need.size - 2, Math.floor(flats.length / 4)))) return { id: ed.id, rects: c.rects };
    undo();
  }
}

function mouth(P: Plan, e: Entrance, cut: boolean[]): Front | undefined {
  const ray = rayOf(P.frame, e);
  let best: Front | undefined, bd = 8;
  for (const w of P.walls) {
    if ((w.left < 0) === (w.right < 0) || w.len < 2.4 || !cut[Math.max(w.left, w.right)]) continue;
    const n: XZ = w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx];
    if (n[0] * ray.n[0] + n[1] * ray.n[1] < 0.7 || Math.max(Math.abs(n[0]), Math.abs(n[1])) < 0.98) continue;
    const s = segDist(ray.at[0], ray.at[1], w.a, w.b);
    if (s.d >= bd) continue;
    const t = clamp(s.t * w.len, 1.2, w.len - 1.2);
    bd = s.d; best = { at: [w.a[0] + w.dx * t, w.a[1] + w.dz * t], n };
  }
  return best;
}

const mm = (v: number) => Math.round(v * 1000) / 1000;
const world = (F: Frame2, p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };
const opening = (F: Frame2, at: XZ, n: XZ, width: number, kind: InteriorOpening['kind'], between?: string[]): InteriorOpening =>
  ({ at: world(F, at), yaw: mm(yawFromDir(n[0], n[1]) + F.angle), width: mm(width), kind, ...(between ? { between } : {}) });
type Seam = ReturnType<typeof seams>[number];
const seam = (a: Polygon, b: Polygon): Seam | undefined => seams(a, b, 0.25)[0];
const outOf = (s: Seam, from: Polygon): XZ => {
  const n: XZ = [-(s.b[1] - s.a[1]) / s.len, (s.b[0] - s.a[0]) / s.len];
  return inPoly(from, s.mid[0] + n[0] * 0.3, s.mid[1] + n[1] * 0.3) ? [-n[0], -n[1]] : n;
};
const onSeam = (s: Seam, t: number): XZ => [s.a[0] + ((s.b[0] - s.a[0]) * t) / s.len, s.a[1] + ((s.b[1] - s.a[1]) * t) / s.len];

function dress(L: InteriorLayout, hall: InteriorRoom) {
  const fin = L.finishes ?? {}, rough = (k: string | undefined) => !!k && /concrete|block/.test(`${fin[k]?.floor ?? ''} ${fin[k]?.wall ?? ''}`);
  const halls = L.floors.flatMap((f) => f.rooms).filter((r) => r?.kind && !r.unit && !r.tenant && r.kind !== 'void' && isCirculation(normKind(r.kind, L.kind)) && (r.finish || r.space || r.floorMaterial) && !rough(r.finish));
  const like = halls.find((r) => normKind(r.kind, L.kind) === 'corridor') ?? halls[0];
  if (like) { for (const k of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (like[k]) hall[k] = like[k]; }
  else {
    const k = ['corridor', 'hall', 'hallway', 'common', 'public', 'lobby'].find((q) => fin[q] && !rough(q));
    if (k) hall.finish = k;
    else Object.assign(hall, { floorMaterial: 'carpet', wallMaterial: 'painted_drywall', wallColor: '#ddd8cc', ceilingMaterial: 'painted_drywall' });
  }
  const s = like?.space ?? L.looks?.spaces?.find((q) => !q.rooms?.length && !q.tenant && q.kinds?.some((k) => /corridor|hall/.test(k)));
  if (s) { hall.space = { name: s.name, kinds: [hall.kind], look: s.look && { ...s.look, height: undefined, set: undefined }, surfaces: s.surfaces, ceilingShape: s.ceilingShape, light: s.light }; hall.spaceOf = s.name; }
}

function write(L: InteriorLayout, P: Plan, c: Found, root: Root, cut: boolean[]) {
  const f = P.floor, F = P.frame;
  const take: Polygon[] = [], left = new Map<PRoom, Polygon>();
  for (const r of P.rooms) {
    if (!c.rects.some((q) => overlaps(q, r.box))) continue;
    const rects: Rect[] = c.rects.map((q) => ({
      x0: q.x0 - r.box.x0 < 1.8 && q.x0 > r.box.x0 ? r.box.x0 - 1 : q.x0, x1: r.box.x1 - q.x1 < 1.8 && q.x1 < r.box.x1 ? r.box.x1 + 1 : q.x1,
      z0: q.z0 - r.box.z0 < 1.8 && q.z0 > r.box.z0 ? r.box.z0 - 1 : q.z0, z1: r.box.z1 - q.z1 < 1.8 && q.z1 < r.box.z1 ? r.box.z1 + 1 : q.z1,
    }));
    const parts = split(r.poly, cut[r.i] ? rects : c.rects);
    if (!parts) continue;
    const got = parts.inside.reduce((s, p) => s + polyArea(p), 0);
    if (!cut[r.i]) { if (got > 1 && parts.inside.some((p) => breadth(p) > 0.6)) return; continue; }
    const [keep, ...scraps] = parts.outside;
    if (!keep || polyArea(keep) < Math.max(18, r.area * 0.5) || breadth(keep) < 3) return;
    if (scraps.some((p) => polyArea(p) > 14)) return;
    left.set(r, keep); take.push(...parts.inside, ...scraps);
  }
  const way = join(take);
  if (!way || way.length > 1 || breadth(way) < 1.8) return;
  if (!root.core && !inPoly(way, root.at[0], root.at[1])) return;
  if (c.mouth && !inPoly(way, c.mouth.at[0] + c.mouth.n[0], c.mouth.at[1] + c.mouth.n[1])) return;
  const shape = (r: PRoom) => left.get(r) ?? r.poly;
  for (const core of P.rooms) if (core.kind === 'stairs') for (const r of P.rooms) {
    if (!cut[r.i] || !flat(r) || !seam(shape(r), core.poly)) continue;
    for (const o of P.rooms) {
      if (o === r || !cut[o.i] || !flat(o)) continue;
      const k = rectOf(shape(r)[0]), g = core.box;
      const arms: Rect[] = [{ ...g, x1: g.x0, x0: k.x0 }, { ...g, x0: g.x1, x1: k.x1 }, { ...g, z1: g.z0, z0: k.z0 }, { ...g, z0: g.z1, z1: k.z1 }];
      for (const arm of arms) {
        const thin = arm.x0 === g.x0 ? rd(arm) : rw(arm);
        if (thin < 0.1 || thin > 1.3 || !inPoly(shape(r), ...rCenter(arm))) continue;
        const parts = split(shape(r), [arm]);
        if (parts?.inside.length !== 1 || parts.outside.length !== 1) continue;
        const bit = parts.inside[0], to = seam(bit, shape(o));
        if (!to || to.len < 1.5 || !seam(bit, core.poly)) continue;
        const whole = join([shape(o), bit]);
        if (whole && whole.length === 1 && whole[0].length + parts.outside[0][0].length <= shape(o)[0].length + shape(r)[0].length) { left.set(o, whole); left.set(r, parts.outside[0]); }
      }
    }
  }

  const id = `${f.level}.spinehall`, poly = (p: Polygon): Polygon => p.map((r) => r.map((q) => world(F, q)));
  const swap = new Map([...left].map(([r, p]) => [r.src.id, poly(p)]));
  const hall: InteriorRoom = { id, kind: 'corridor', polygon: poly(way) };
  dress(L, hall);
  const rooms = [...f.rooms.map((r) => (swap.has(r.id) ? { ...r, polygon: swap.get(r.id)! } : r)), hall];

  const out: InteriorOpening[] = [];
  const door = (a: string, pa: Polygon, b: string, pb: Polygon, width = 1.3, want?: XZ) => {
    const s = seam(pa, pb);
    if (!s || s.len < 1.6) return false;
    const m = Math.min(s.len / 2, width / 2 + 0.2);
    let t = want ? clamp(((want[0] - s.a[0]) * (s.b[0] - s.a[0]) + (want[1] - s.a[1]) * (s.b[1] - s.a[1])) / s.len, m, s.len - m) : s.len / 2;
    const off = (v: number) => { const p = onSeam(s, v); return c.mouth ? Math.hypot(p[0] - c.mouth.at[0], p[1] - c.mouth.at[1]) : Infinity; };
    if (off(t) < 2.4) t = [m, s.len - m, t].sort((u, v) => off(v) - off(u))[0];
    out.push(opening(F, onSeam(s, t), outOf(s, pa), Math.min(width, s.len), 'door', [a, b]));
    return true;
  };
  const cores = P.rooms.filter((r) => r.kind === 'stairs');
  const onHall = new Set<PRoom>();
  for (const r of cores) {
    const old = r.doors[0];
    if (door(id, way, r.src.id, r.poly, 1.5, old?.at)) onHall.add(r);
  }
  if (root.core && !onHall.has(root.core)) return;
  const served = new Set<PRoom>();
  for (const r of P.rooms) {
    if (cores.includes(r)) continue;
    if (door(id, way, r.src.id, shape(r))) { served.add(r); continue; }
    if (!flat(r)) continue;
    const d = r.doors.find((q) => q.b >= 0 && onHall.has(P.rooms[across(q, r.i)]));
    if (d) { const g = P.rooms[across(d, r.i)]; if (door(g.src.id, g.poly, r.src.id, shape(r), 1.3, d.at)) served.add(r); }
  }
  const reached = new Set([...served, ...onHall]);
  for (let more = true; more;) {
    more = false;
    for (const d of P.doors) {
      if (d.b < 0) continue;
      const A = P.rooms[d.a], B = P.rooms[d.b];
      if (reached.has(A) === reached.has(B)) continue;
      if (door(A.src.id, shape(A), B.src.id, shape(B), 1.3, d.at)) { reached.add(A); reached.add(B); more = true; }
    }
  }
  for (const o of f.openings ?? []) if (o?.kind === 'window' || (o?.kind === 'exit' && !c.mouth)) out.push(o);
  if (c.mouth) out.push(opening(F, c.mouth.at, c.mouth.n, 1.6, 'exit'));
  return { id, rooms, openings: out };
}

function sound(P: Plan, Q: Plan, id: string, e: Entrance | undefined, most: number) {
  const hall = Q.rooms.find((r) => r.src.id === id);
  if (!hall?.reached || shutIn(Q).length > most) return false;
  if (e) { const x = exitOf(Q, e); if (!x || x.door.a !== hall.i || x.land) return false; }
  for (const dir of ['up', 'down'] as const) if (P.links.some((l) => l[dir]) && !Q.links.some((l) => l[dir])) return false;
  if (Q.links.length < P.links.length) return false;
  const now = new Map(Q.rooms.map((r) => [r.src.id, r]));
  for (const r of P.rooms) if (r.reached && !now.get(r.src.id)?.reached) return false;
  const A = new Map(stairFlights(P).map((s) => [P.rooms[s.link.room].src.id, s])), B = new Map(stairFlights(Q).map((s) => [Q.rooms[s.link.room].src.id, s]));
  for (const [k, s] of A) { const t = B.get(k); if (!t || blocked(Q, t) > blocked(P, s)) return false; }
  return true;
}

function blocked(P: Plan, s: Stair) {
  const r = P.rooms[s.link.room], box = stairRect(s, 0.25), g = P.grid, k0 = g.idx(s.at[0], s.at[1]);
  if (r.doors.length < 2 || k0 < 0) return 0;
  const seen = new Set([k0]);
  for (const k of seen) for (const o of [k - 1, k + 1, k - g.w, k + g.w]) if (o >= 0 && !seen.has(o) && P.cellRoom[o] === r.i && !P.block[o] && !inRect(box, g.cx(o), g.cz(o))) seen.add(o);
  return r.doors.filter((d) => { const sg = d.a === r.i ? 0.6 : -0.6; return P.nearest(d.at[0] + d.n[0] * sg, d.at[1] + d.n[1] * sg, 0.7, (k) => seen.has(k)) < 0; }).length;
}
