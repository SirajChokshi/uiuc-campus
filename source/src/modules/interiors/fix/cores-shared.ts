
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, clamp, edgeDist, inPoly, inRect, inset, maxRect, overlaps, polyArea, rArea, rectOf, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';
import { cutPassage, scrap, union, usable } from './cores-landing.ts';

const HOMES = /apartment|dorm|residence|mixed/;
const SHARED = new Set<Kind>(['laundry', 'lounge', 'game_room', 'fitness', 'mailroom', 'library', 'ballroom', 'computer_lab', 'music']);
const NAMED = /study|pet wash|leas|community|resident|multipurpose|multi-purpose|club ?room|amenit|cowork|package|mail/i;
const NOT = /commercial|vacant|retail|courtyard|patio|terrace|roof|in-unit|in unit|en.?suite|suite|closet|townho|duplex|loft/i;

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const beyond = (w: Wall, i: number) => (w.left === i ? w.right : w.left);
const isCore = (k: Kind) => k === 'stairs' || k === 'elevator';
const isHome = (k: Kind, r: InteriorRoom) => k === 'apartment' || k === 'dorm' || k === 'bedroom' || !!r.unit;
const hall = (r: PRoom | undefined) => !!r && isCirculation(r.kind) && !r.src.unit && !r.src.home;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function common(k: Kind, r: InteriorRoom) {
  if (r.unit || r.home || r.tenant || r.space?.tenant) return false;
  const text = `${r.kind.replace(/_/g, ' ')} ${r.name ?? ''}`;
  if (NOT.test(text) || (k === 'laundry' && /private/i.test(text))) return false;
  return SHARED.has(k) || ((k === 'meeting' || k === 'office' || k === 'kitchen') && NAMED.test(text));
}
function yields(r: PRoom) {
  const s = r.src, sp = s.space;
  if (s.tenant || s.home || s.unit || s.furniture?.length || r.faces) return false;
  if (sp && (sp.stair || (sp.spanLevels ?? 1) > 1 || sp.tenant)) return false;
  return r.kind === 'apartment' || r.kind === 'dorm' || r.kind === 'storage' || r.kind === 'mechanical';
}

export function openShared(L: InteriorLayout, i: number, probe: () => Plan) {
  const f = L.floors[i];
  if (!HOMES.test(String(L.kind ?? '')) || L.provenance?.status === 'verified' || !needs(L, f)) return;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    let p = probe();
    const tried = new Set<string>();
    const fresh = () => groups(p).filter((g) => !g.some((r) => tried.has(r.src.id)));
    const ids = (g: PRoom[]) => g.map((r) => r.src.id);
    const all = fresh();
    if (all.length > 1) {
      const taken: Rect[] = [], did: string[] = [];
      for (const g of all) {
        const box = inset(rectOf(g.flatMap((r) => [...r.poly[0], ...hostsOf(p, g).flatMap((h) => h.poly[0])])), -3);
        if (taken.some((t) => overlaps(t, box))) continue;
        const before = { rooms: f.rooms, openings: f.openings };
        const n = did.length;
        for (const fix of fixes(L, i, p, g)) {
          if (fix()) { taken.push(box); did.push(...ids(g)); break; }
          Object.assign(f, before);
        }
        if (did.length === n) for (const id of ids(g)) tried.add(id);
      }
      if (did.length) {
        const q = probe();
        if (sound(p, q, did)) p = q; else Object.assign(f, was);
      }
    }
    for (let n = 0; n < 5; n++) {
      const G = fresh()[0];
      if (!G) break;
      for (const id of ids(G)) tried.add(id);
      const before = { rooms: f.rooms, openings: f.openings };
      let checks = 0;
      for (const fix of fixes(L, i, p, G)) {
        if (!fix()) { Object.assign(f, before); continue; }
        const q = probe();
        if (sound(p, q, ids(G))) { p = q; break; }
        Object.assign(f, before);
        if (++checks > 1) break;
      }
    }
  } catch (err) { Object.assign(f, was); console.warn(`[interiors] could not open shared rooms in ${L.buildingId}`, err); }
}

function needs(L: InteriorLayout, f: InteriorFloor) {
  const kind = new Map<string, Kind>(), rooms = new Map<string, InteriorRoom>(), seen = new Set<string>();
  let homes = 0;
  for (const r of f.rooms) {
    if (!r?.polygon || r.kind === 'void') continue;
    const k = normKind(r.kind, L.kind);
    kind.set(r.id, k); rooms.set(r.id, r);
    if (isHome(k, r)) homes++; else if (isCirculation(k)) seen.add(r.id);
  }
  if (!homes || !seen.size) return false;
  const next = new Map<string, string[]>();
  for (const o of f.openings ?? []) {
    if (o?.between?.length !== 2 || o.kind === 'exit' || o.kind === 'window') continue;
    const [a, b] = o.between;
    (next.get(a) ?? next.set(a, []).get(a)!).push(b); (next.get(b) ?? next.set(b, []).get(b)!).push(a);
  }
  for (const id of seen) for (const o of next.get(id) ?? []) { const r = rooms.get(o); if (r && !isHome(kind.get(o)!, r)) seen.add(o); }
  for (const [id, r] of rooms) {
    const k = kind.get(id)!;
    if (!seen.has(id) && next.has(id) && !isHome(k, r) && (isCore(k) || common(k, r))) return true;
  }
  return false;
}

function open(p: Plan, from: Iterable<number>, stop?: (r: PRoom) => boolean) {
  const seen = new Set(from);
  for (const i of seen) for (const d of p.rooms[i].doors) {
    if (d.b < 0) continue;
    const o = p.rooms[across(d, i)];
    if (!isHome(o.kind, o.src) && !stop?.(o)) seen.add(o.i);
  }
  return seen;
}
const halls = (p: Plan) => p.rooms.filter((r) => hall(r) && r.reached).map((r) => r.i);
const wanted = (p: Plan, r: PRoom) => (isCore(r.kind) ? !r.src.unit && !r.src.home && p.links.some((l) => l.room === r.i && l.kind !== 'ramp') : common(r.kind, r.src));

const hostsOf = (p: Plan, g: PRoom[]) => g.flatMap((q) => q.doors.filter((d) => d.b >= 0).map((d) => p.rooms[across(d, q.i)])).filter((q) => isHome(q.kind, q.src));

function groups(p: Plan): PRoom[][] {
  const H = halls(p);
  if (!H.length) return [];
  const seen = open(p, H), out: PRoom[][] = [];
  for (const r of p.rooms) {
    if (seen.has(r.i) || !r.reached || isHome(r.kind, r.src) || !wanted(p, r)) continue;
    const g = [...open(p, [r.i])].map((i) => p.rooms[i]);
    for (const q of g) seen.add(q.i);
    if (g.length > 6 || g.some((q) => q.src.tenant || q.kind === 'garage' || q.doors.some((d) => d.kind === 'exit'))) continue;
    const hosts = hostsOf(p, g);
    if (!hosts.length || hosts.some((q) => q.src.unit) || (hosts.length > 2 && !g.some((q) => isCore(q.kind)))) continue;
    out.push(g);
  }
  return out;
}

function sound(a: Plan, b: Plan, ids: string[]) {
  const lost = (p: Plan) => p.rooms.filter((r) => !r.reached && r.kind !== 'reserved').length;
  if (lost(b) > lost(a) || b.links.length < a.links.length || b.exits.length < a.exits.length) return false;
  const now = open(b, halls(b)), had = open(a, halls(a)), byId = new Map(b.rooms.map((r) => [r.src.id, r]));
  if (!ids.every((id) => { const r = byId.get(id); return r && now.has(r.i); })) return false;
  return [...had].every((i) => { const r = byId.get(a.rooms[i].src.id); return !!r && now.has(r.i); });
}

const door = (p: Plan, at: XZ, a: string, b: string, width = 1.3): InteriorOpening => ({ at: p.frame.toWorld(at[0], at[1]), yaw: 0, width, kind: 'door', between: [a, b] });
const joins = (p: Plan, o: InteriorOpening, d: Door) => {
  if (o.kind === 'exit' || o.kind === 'window' || !o.at) return false;
  if (o.between?.length === 2) return o.between.includes(p.rooms[d.a].src.id) && o.between.includes(p.rooms[d.b].src.id);
  return gap(p.frame.toLocal(o.at[0], o.at[1]), d.at) < 1;
};
function close(f: InteriorFloor, p: Plan, G: PRoom[]) {
  const mine = new Set(G.map((r) => r.i)), drop: Door[] = [];
  for (const r of G) for (const d of r.doors) {
    if (d.b < 0 || mine.has(across(d, r.i))) continue;
    const o = p.rooms[across(d, r.i)];
    if (o.doors.some((q) => q.b >= 0 && !mine.has(across(q, o.i)) && !isHome(p.rooms[across(q, o.i)].kind, p.rooms[across(q, o.i)].src))) drop.push(d);
  }
  f.openings = (f.openings ?? []).filter((o) => !drop.some((d) => joins(p, o, d)));
}

function* fixes(L: InteriorLayout, i: number, p: Plan, G: PRoom[]): Generator<() => boolean> {
  const f = L.floors[i], H = p.rooms.filter((r) => hall(r) && r.reached);
  const far = (r: PRoom) => Math.min(...H.map((h) => edgeDist(h.poly, r.spot[0], r.spot[1])));
  const from = G.filter((r) => r.kind !== 'restroom' && r.kind !== 'bathroom' && !r.src.furniture?.length).sort((m, n) => far(m) - far(n));
  for (const r of from) {
    const w = r.walls.filter((w) => hall(p.rooms[beyond(w, r.i)]) && p.rooms[beyond(w, r.i)].reached && w.len >= 1.3 && (w.gap ?? 0) <= 0.7).sort((m, n) => n.len - m.len)[0];
    if (w) {
      yield () => { close(f, p, G); f.openings.push(door(p, [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], r.src.id, p.rooms[beyond(w, r.i)].src.id)); return true; };
      return;
    }
  }
  const core = G.some((r) => isCore(r.kind));
  const passage = (r: PRoom, most: number) => () => {
    close(f, p, G);
    return cutPassage(L, i, p, r, yields, most);
  };
  const first = from.filter((r) => far(r) < 26).slice(0, 2);
  const way = (r: PRoom, most: number) => () => passage(r, most)() && tidy(f, p);
  for (const r of first) yield way(r, core ? 40 : 9);
  if (core) return;
  if (G.length === 1) for (const m of moves(p, G[0]).slice(0, 2)) yield () => move(f, p, G[0], m);
  for (const r of first) yield way(r, 26);
}

interface Move { host: PRoom; to: PRoom; room: Polygon; rest: Polygon; at: XZ; own: XZ | null; cost: number }

function moves(p: Plan, r: PRoom): Move[] {
  const sp = r.src.space;
  if (r.area > 45 || r.doors.length !== 1 || r.src.furniture?.length || sp?.stair || (sp?.spanLevels ?? 1) > 1) return [];
  const host = p.rooms[across(r.doors[0], r.i)];
  if (host.kind !== 'apartment' || !yields(host) || host.doors.some((d) => d.kind === 'exit')) return [];
  if (p.rooms.some((q) => q !== r && q !== host && overlaps(inset(q.box, 0.2), r.box) && inPoly(r.poly, q.spot[0], q.spot[1]))) return [];
  if (p.rooms.some((q) => q !== r && q !== host && inPoly(host.poly, q.spot[0], q.spot[1]))) return [];
  const whole = union([host.poly, r.poly]);
  if (!whole || whole.length > 1) return [];
  const total = polyArea(whole), want = clamp(r.area, 8, 40), out: Move[] = [];
  const others = host.doors.filter((d) => d.b >= 0 && across(d, host.i) !== r.i);
  for (const w of host.walls) {
    const to = p.rooms[beyond(w, host.i)];
    if (!hall(to) || !to.reached || w.gap || w.len < 4.4 || Math.min(Math.abs(w.dx), Math.abs(w.dz)) > 0.02) continue;
    const sg = w.left === host.i ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg];
    const pt = (t: number, s: number): XZ => [w.a[0] + w.dx * t + n[0] * s, w.a[1] + w.dz * t + n[1] * s];
    for (const end of [0, 1]) {
      const t0 = end ? w.len : 0, dir = end ? -1 : 1;
      if (inPoly(whole, ...pt(t0 - dir * 0.4, 0.5))) continue;
      let deep = 0;
      while (deep < 14 && inPoly(whole, ...pt(t0 + dir * 0.5, deep + 0.25))) deep += 0.25;
      const sizes: [number, number][] = [];
      for (const k of [0.8, 1, 1.3]) { const a = Math.max(2.6, Math.sqrt(want * k)); sizes.push([a, Math.max(2.6, want / a)]); }
      if (deep <= 9 && want / deep >= 2.4) sizes.push([want / deep, deep]);
      for (let [a, b] of sizes) {
        if (deep - b < 2.4 && deep - b > -0.01) { b = deep; a = Math.max(2.6, want / b); }
        if (a > w.len - 1.8 || b > deep + 0.01) continue;
        const box = rectOf([pt(t0, 0), pt(t0 + dir * a, b)]);
        const cut = rectOf([pt(t0 - dir * 0.3, -0.3), pt(t0 + dir * a, b >= deep - 0.01 ? b + 0.3 : b)]);
        const P = new Partition(whole, [cut.x0, cut.x1], [cut.z0, cut.z1]), got = P.merge(P.pieces.map((c) => (inRect(cut, c.cx, c.cz) ? 1 : 0)));
        const room = got.get(1), rest = got.get(0);
        if (room?.length !== 1 || rest?.length !== 1 || Math.abs(polyArea(room[0]) - rArea(box)) > 0.6) continue;
        if (polyArea(rest[0]) < Math.max(30, total * 0.5) || !usable(rest[0]) || breadth(rest[0]) < 3) continue;
        const stays = (q: XZ) => edgeDist(rest[0], q[0], q[1]) < 0.3 && edgeDist(room[0], q[0], q[1]) > 0.7;
        const gone = others.filter((d) => !stays(d.at));
        if (gone.some((d) => !hall(p.rooms[across(d, host.i)]))) continue;
        const own = gone.length || !others.some((d) => hall(p.rooms[across(d, host.i)])) ? pt(t0 + dir * (a + Math.min(1.2, (w.len - a) / 2)), 0) : null;
        const cost = scrap(rest[0]) * 0.5 + Math.abs(polyArea(room[0]) - want) + (gone.length ? 2 : 0) + Math.max(a / b, b / a) * 2;
        out.push({ host, to, room: room[0], rest: rest[0], at: pt(t0 + (dir * a) / 2, 0), own, cost });
      }
    }
  }
  return out.sort((m, n) => m.cost - n.cost);
}

function breadth(m: Polygon) {
  const b: Rect = rectOf(m[0]), g = new Grid(b, Math.max(0.4, Math.sqrt(rArea(b) / 3000)), 0), mask = new Uint8Array(g.n);
  g.fill(m, (k) => (mask[k] = 1));
  const q = maxRect(mask, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

function move(f: InteriorFloor, p: Plan, r: PRoom, m: Move) {
  const { host } = m;
  f.rooms = f.rooms.map((s) => (s === r.src ? { ...s, polygon: p.frame.polyToWorld(m.room) } : s === host.src ? { ...s, polygon: p.frame.polyToWorld(m.rest) } : s));
  const stale = host.doors.filter((d) => d.b >= 0 && (across(d, host.i) === r.i || edgeDist(m.rest, d.at[0], d.at[1]) >= 0.3 || edgeDist(m.room, d.at[0], d.at[1]) <= 0.7));
  f.openings = (f.openings ?? []).filter((o) => !stale.some((d) => joins(p, o, d)) && !(o.kind !== 'exit' && o.kind !== 'window' && o.between?.includes(r.src.id)));
  f.openings.push(door(p, m.at, r.src.id, m.to.src.id));
  if (m.own) f.openings.push(door(p, m.own, host.src.id, m.to.src.id));
  return true;
}

function tidy(f: InteriorFloor, p: Plan) {
  const id = f.rooms[f.rooms.length - 1].id, byId = new Map(f.rooms.map((r) => [r.id, r]));
  const spare = new Set<string>();
  for (const r of p.rooms) {
    const now = byId.get(r.src.id);
    if (!isHome(r.kind, r.src) || !now || now === r.src) continue;
    const m = p.frame.polyToLocal(now.polygon);
    if (r.doors.some((d) => d.b >= 0 && hall(p.rooms[across(d, r.i)]) && edgeDist(m, d.at[0], d.at[1]) < 0.3)) spare.add(r.src.id);
  }
  f.openings = f.openings.filter((o) => !(o.between?.[1] === id && spare.has(o.between[0])));
  return true;
}
