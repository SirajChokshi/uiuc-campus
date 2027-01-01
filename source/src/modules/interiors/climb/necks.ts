
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, inset, overlaps, polyArea, rPoly, segDist } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { Shell, flushExits } from './clear-b-body.ts';
import { fixed, mendDoors, passes, straight, suspect, walkable, welcome } from './clear-b-doors.ts';
import { setOpener } from './necks-hook.ts';
import { Cells, carvings, fillGap, handOver, square, unite, type Move } from './necks-shape.ts';

const allowed = new WeakSet<InteriorLayout>(), done = new WeakSet<InteriorFloor>();

export function allowNecks(L: InteriorLayout, skip: boolean) {
  setOpener(openNecks);
  if (!skip && L.provenance?.status !== 'fixture' && !/parking|garage|stadium/.test(String(L.kind))) allowed.add(L);
}

const core = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit;
const GRAND = new Set<Kind>(['lecture', 'theater', 'worship', 'gym', 'ballroom']);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);

const pliable = (r: PRoom) => !fixed(r) && !GRAND.has(r.kind) && square(r.poly) && !(r.src.space && !r.src.spaceOf && !r.src.space.shared && !r.src.space.derived && r.src.space.features?.length);

function doubtful(sh: Shell) {
  const p = sh.p;
  for (const d of p.doors) {
    if (d.b < 0 || d.kind === 'exit' || d.kind === 'window') continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (!A.reached || !B.reached || A.faces?.door === d || B.faces?.door === d) continue;
    if (d.gap || (!straight(sh, d) && !passes(sh, d))) return true;
  }
  return suspect(sh);
}

function survey(p: Plan, mend = true) {
  flushExits(p);
  const sh = new Shell(p);
  if (mend) mendDoors(sh);
  const { got, all, A } = walkable(sh);
  const open = new Set<string>(), small = new Set<string>(), lost: PRoom[] = [];
  for (const r of p.rooms) {
    if (all[r.i] * A < 1) small.add(r.src.id);
    if (got[r.i] * A >= 0.3) open.add(r.src.id);
    else if (r.reached && r.kind !== 'reserved' && all[r.i] * A >= 1) lost.push(r);
  }
  return { open, lost, small };
}

interface Change { a: PRoom; b: PRoom; m: Move; score: number;   c?: { r: PRoom; poly: Polygon } }

const SPARE = new Set<Kind>(['dorm', 'bedroom', 'office', 'storage', 'mechanical', 'lounge', 'living', 'meeting', 'open_office', 'laundry']);

function choices(p: Plan, r: PRoom, open: Set<string>): Change[] {
  if (!pliable(r)) return [];
  const joined = new Set(r.doors.filter((d) => d.b >= 0).map((d) => across(d, r.i)));
  const near = inset(r.box, -1.1), found: Change[] = [];
  for (const o of p.rooms) {
    if (o === r || !open.has(o.src.id) || !overlaps(near, o.box) || !pliable(o)) continue;
    const v = joined.has(o.i) ? 20 : welcome(r, o);
    if (v === -Infinity) continue;
    const C = new Cells(r.poly, o.poly, p.rooms.filter((q) => q !== r && q !== o).map((q) => q.poly));
    if (!C.ok || C.parts(C.lab, 1).length !== 1 || C.parts(C.lab, 2).length !== 1) continue;
    const tries: (Move | null)[] = [];
    if (!core(r)) tries.push(handOver(C, 1, 2, Math.min(8, r.area * 0.4)));
    if (!core(o)) tries.push(handOver(C, 2, 1, Math.min(8, o.area * 0.4)));
    if (r.walls.some((w) => w.gap && (w.left === o.i || w.right === o.i))) tries.push(fillGap(C, hall(o) || core(r) ? 2 : 1), fillGap(C, hall(o) || core(r) ? 1 : 2));
    for (const m of tries) {
      if (!m) continue;
      const held = [...p.exits.map((e) => e.spot), ...p.links.map((l) => l.at)];
      if (held.some(([x, z]) => inPoly(r.poly, x, z) !== inPoly(m.a, x, z) || inPoly(o.poly, x, z) !== inPoly(m.b, x, z))) continue;
      found.push({ a: r, b: o, m, score: v + Math.min(m.len, 3) - m.moved * 0.5 });
    }
  }
  if (found.length) return found.sort((m, n) => n.score - m.score).slice(0, 2);
  const c = carve(p, r, open, joined);
  return c ? [c] : [];
}

function carve(p: Plan, r: PRoom, open: Set<string>, joined: Set<number>): Change | null {
  const near = inset(r.box, -2.5);
  let best: Change | null = null;
  for (const o of p.rooms) {
    if (o === r || !hall(o) || !open.has(o.src.id) || !overlaps(near, o.box) || !pliable(o) || (!joined.has(o.i) && welcome(r, o) === -Infinity)) continue;
    for (const c of p.rooms) {
      if (c === r || c === o || !SPARE.has(c.kind) || c.src.tenant || (c.src.unit && c.src.unit !== r.src.unit) || !overlaps(near, c.box) || !overlaps(inset(o.box, -0.2), c.box) || !pliable(c)) continue;
      const d = r.doors.find((d) => d.b >= 0 && across(d, r.i) === o.i) ?? r.doors.find((d) => d.b >= 0);
      if (!d) continue;
      for (const k of carvings(r.poly, o.poly, c.poly, d.at).slice(0, 3)) {
        const took = c.area - polyArea(k.rest);
        if (took > 4 || took > c.area * 0.15 || (best && -k.cost <= best.score)) continue;
        const b = unite([o.poly, rPoly(k.q)]);
        if (!b) continue;
        const C = new Cells(r.poly, b, []);
        if (!C.ok) continue;
        const lab = C.lab.slice();
        for (let i = 0; i < lab.length; i++) if (lab[i] === 1 && inPoly(b, ...C.mid(i))) lab[i] = 2;
        if (C.parts(lab, 1).length !== 1 || C.parts(lab, 2).length !== 1) continue;
        const s = C.seam(lab), a = C.outline(lab, 1);
        if (!s || !a) continue;
        const held = [...p.exits.map((e) => e.spot), ...p.links.map((l) => l.at)];
        if (held.some(([x, z]) => inPoly(c.poly, x, z) && !inPoly(k.rest, x, z))) continue;
        best = { a: r, b: o, m: { a, b, at: s.at, len: s.len, moved: took }, score: -k.cost, c: { r: c, poly: k.rest } };
      }
    }
  }
  return best;
}

function apply(p: Plan, f: InteriorFloor, c: Change) {
  const { a, b, m } = c, F = p.frame, shape = new Map<InteriorRoom, Polygon>([[a.src, m.a], [b.src, m.b]]);
  if (c.c) shape.set(c.c.r.src, c.c.poly);
  const ids = [a.src.id, b.src.id];
  const between = (o: InteriorOpening) => {
    if (!o?.at || o.kind === 'exit' || o.kind === 'window') return false;
    if (o.between?.length === 2) return ids.every((i) => o.between!.includes(i));
    const [x, z] = F.toLocal(o.at[0], o.at[1]);
    return edgeDist(a.poly, x, z) < 1 && edgeDist(b.poly, x, z) < 1 && (inPoly(a.poly, x, z) || inPoly(b.poly, x, z) || edgeDist(a.poly, x, z) < 0.3);
  };
  const open = hall(a) && hall(b);
  const door: InteriorOpening = { at: F.toWorld(m.at[0], m.at[1]), yaw: 0, width: Math.min(1.6, m.len), kind: open ? 'open' : 'door', between: ids };
  const kept = (f.openings ?? []).filter((o) => !between(o)).map((o) => {
    if (!o?.at || o.kind === 'exit' || o.kind === 'window') return o;
    const q = F.toLocal(o.at[0], o.at[1]);
    const d = p.doors.filter((d) => d.b >= 0 && (shape.has(p.rooms[d.a].src) || shape.has(p.rooms[d.b].src)) && (!o.between?.length || o.between.includes(p.rooms[d.a].src.id)))
      .sort((m, n) => Math.hypot(m.at[0] - q[0], m.at[1] - q[1]) - Math.hypot(n.at[0] - q[0], n.at[1] - q[1]))[0];
    if (!d || Math.hypot(d.at[0] - q[0], d.at[1] - q[1]) > 1.6) return o;
    const X = p.rooms[d.a], Y = p.rooms[d.b], x = shape.get(X.src) ?? X.poly, y = shape.get(Y.src) ?? Y.poly;
    const on = (g: Polygon) => inPoly(g, d.at[0], d.at[1]) || edgeDist(g, d.at[0], d.at[1]) < 0.3 + d.gap;
    if (on(x) && on(y)) return o;
    const at = shared(x, y);
    if (at) return { ...o, at: F.toWorld(at[0], at[1]), between: [X.src.id, Y.src.id] };
    const gone = on(x) ? Y : X, third = gone === X ? Y : X;
    const heir = [a, b].find((h) => h !== gone && h !== third && (inPoly(shape.get(h.src)!, d.at[0], d.at[1]) || edgeDist(shape.get(h.src)!, d.at[0], d.at[1]) < 0.3));
    return heir ? { ...o, between: [heir.src.id, third.src.id] } : o;
  });
  for (const d of [...a.doors, ...b.doors]) {
    if (d.b < 0 || d.kind === 'exit') continue;
    const mine = d.a === a.i || d.b === a.i ? a : b, third = p.rooms[across(d, mine.i)], heir = mine === a ? b : a;
    if (third === heir || !core(third)) continue;
    const now = shape.get(mine.src)!, [x, z] = d.at;
    if (edgeDist(now, x, z) < 0.3 || kept.some((o) => o.between?.includes(third.src.id) && o.between.includes(heir.src.id))) continue;
    kept.push({ at: F.toWorld(x, z), yaw: 0, width: 1.4, kind: 'door', between: [heir.src.id, third.src.id] });
  }
  f.rooms = f.rooms.map((s) => (shape.has(s) ? { ...s, polygon: F.polyToWorld(shape.get(s)!) } : s));
  f.openings = [...kept, door];
}

function shared(a: Polygon, b: Polygon): XZ | null {
  let best: XZ | null = null, most = 1.2;
  for (const r of a) for (let i = 0; i < r.length; i++) {
    const s = r[i], e = r[(i + 1) % r.length], L = Math.hypot(e[0] - s[0], e[1] - s[1]);
    let run = -1;
    for (let t = 0.05; t <= L + 0.1; t += 0.1) {
      const x = s[0] + ((e[0] - s[0]) * t) / L, z = s[1] + ((e[1] - s[1]) * t) / L;
      const on = t < L && b.some((g) => g.some((u, j) => segDist(x, z, u, g[(j + 1) % g.length]).d < 0.1));
      if (on) { if (run < 0) run = t; continue; }
      if (run >= 0 && t - run > most) { most = t - run; const c = (run + t) / 2 / L; best = [s[0] + (e[0] - s[0]) * c, s[1] + (e[1] - s[1]) * c]; }
      run = -1;
    }
  }
  return best;
}

export function openNecks(L: InteriorLayout, p: Plan, again: () => Plan): Plan {
  const f = p.floor;
  if (!allowed.has(L) || done.has(f)) return p;
  done.add(f);
  if (p.root < 0 || (f as { curated?: unknown }).curated || p.rooms.some((r) => r.kind === 'reserved' || r.src.home)) return p;
  const was = { rooms: f.rooms, openings: f.openings };
  let touched = false;
  try {
    flushExits(p);
    if (!doubtful(new Shell(p)) || !survey(p, false).lost.some(pliable)) return p;
    touched = true;
    let cur = p, now = survey(p);
    const tried = new Set<string>();
    for (let n = 0; n < 3; n++) {
      let list: Change[] = [];
      for (const r of now.lost) {
        if (tried.has(r.src.id)) continue;
        tried.add(r.src.id);
        if ((list = choices(cur, r, now.open)).length) break;
      }
      if (!list.length) break;
      const before = { rooms: f.rooms, openings: f.openings };
      for (const c of list) {
        apply(cur, f, c);
        const next = again();
        const same = next.links.length >= cur.links.length && next.exits.length === cur.exits.length
          && cur.exits.every((e) => next.exits.some((o) => Math.hypot(o.door.at[0] - e.door.at[0], o.door.at[1] - e.door.at[1]) < 0.5));
        const then = same ? survey(next) : null;
        if (then?.open.has(c.a.src.id) && [...now.open].every((id) => then.open.has(id) || then.small.has(id))) { cur = next; now = then; break; }
        Object.assign(f, before);
      }
    }
    return again();
  } catch (err) {
    Object.assign(f, was);
    console.warn(`[interiors] could not open necks in ${L.buildingId}`, err);
    return touched ? again() : p;
  }
}
