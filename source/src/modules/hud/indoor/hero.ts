import { levelOff } from '../../interiors/hillclimb/walkin-dh-seat2-hook.ts';
import type { Floor, Interior, Polygon, XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { HeroInteriorInfo } from '../../interiors/api.ts';
import { withElevators } from '../../interiors/int-interiors/elevator-links.ts';
import { withFill } from '../../interiors/sc-fill/spec.ts';
import { strayClimb } from '../nwater/tidy.ts';
import { dist, isXZ } from '../util.ts';
import { across, addWay, around, blank, pruneWindows, isCore, isPoly, makeRoom, nearPoly, quad, roomAt, union, WAY_NAME, type FloorPlan, type PlanWay, type Storey, type WayKind } from './plan.ts';
import { beyond, type Prompt } from './prompts.ts';
import { fin, list, num, obj, str, type Obj } from './solid.ts';
import { strip, trace, type Geometry, type Seed, type Zone } from './trace.ts';
import { nameWays } from './ways.ts';

interface Spot { at: XZ; y: number; yaw: number; level: number }
interface Link { kind: WayKind; at: Spot; to: number; end?: Spot; walks: boolean; label: string; onward: boolean }
interface End { link: Link; at: Spot; to: number; other?: Spot }
interface Door { at: Spot; inside: Spot; width: number; main: boolean; name: string; street?: XZ }

export interface HeroSource {
  info: HeroInteriorInfo;
  meta: unknown;
  layout: Interior;
  base: number;
  geometry: () => Geometry;
  name: (level: number) => string;
  size?: (asset: string) => number[] | undefined;
  building?: (id: string) => string | undefined;
  title?: string;
  keep?: string[];
}

export interface Built { storeys: Storey[]; plan(level: number, me?: Seed, prompts?: Prompt[]): FloorPlan | null; underground(level: number): boolean; joined: string[]; refresh?(p: FloorPlan): void }

const is3 = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every(fin);
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && v.every(fin);

export function heroSource(src: HeroSource, ground: (x: number, z: number) => number): Built {
  const m = withFill(obj(src.meta)), [ox, oy, oz] = src.info.origin;
  const floors: Floor[] = (src.layout.floors ?? []).filter((f) => f && fin(f.level)).slice().sort((a, b) => a.y - b.y);
  const Y = new Map(floors.map((f) => [f.level, src.base + f.y])), F = new Map(floors.map((f) => [f.level, f]));
  const rawLevels = new Map(list(m.levels).map((l) => [l.level as number, l]));
  const under = (y: number) => (floors.findLast((f) => Y.get(f.level)! <= y + 0.6) ?? floors[0]).level;
  const front = Y.has(0) ? 0 : floors[0].level;
  const place = (v: unknown, level?: number, yaw = 0): Spot | null => {
    const o = obj(v);
    let at: XZ, y: number | undefined;
    if (is2(o.at)) { at = [o.at[0] + ox, o.at[1] + oz]; y = fin(o.y) ? o.y + oy : undefined; }
    else if (is3(o.at)) { at = [o.at[0] + ox, o.at[2] + oz]; y = o.at[1] + oy; }
    else return null;
    const l = level !== undefined && Y.has(level) ? level : fin(o.level) && Y.has(o.level) ? o.level : y !== undefined ? under(y) : front;
    return { at, y: y !== undefined ? y + levelOff(src.info.origin, l) : Y.get(l)!, yaw: num(o.yaw, yaw), level: l };
  };

  const roomsRaw = new Map<string, Obj>(list(m.rooms).map((r) => [String(r.id), r]));
  const doors: Door[] = [];
  for (const x of list(m.exits)) {
    const at = place(x);
    if (!at) continue;
    const given = place(x.inside, fin(x.inside?.level) ? x.inside.level : at.level);
    if (given && !fin(x.inside.y) && is2(x.inside.at)) given.y = at.y;
    if (!fin(x.yaw)) at.yaw = given && dist(given.at, at.at) > 0.1 ? yawFromDir(at.at[0] - given.at[0], at.at[1] - given.at[1]) : floors.flatMap((f) => f.openings ?? []).find((o) => o.kind === 'exit' && dist(o.at, at.at) < 0.5)?.yaw ?? 0;
    const [fx, fz] = yawForward(at.yaw), out = place(x.outside, at.level);
    doors.push({ at, inside: given ?? { ...at, at: [at.at[0] - fx * 1.5, at.at[1] - fz * 1.5] }, width: num(obj(x.portal).width, num(x.width, 1.6)), main: x.main === true, name: str(x.name), street: out?.at });
  }
  for (const f of floors) for (const o of f.openings ?? []) {
    if (o.kind !== 'exit' || !isXZ(o.at) || doors.some((d) => d.at.level === f.level && dist(d.at.at, o.at) < 1)) continue;
    const [fx, fz] = yawForward(o.yaw), at = { at: o.at, y: Y.get(f.level)!, yaw: o.yaw, level: f.level };
    doors.push({ at, inside: { ...at, at: [o.at[0] - fx * 1.5, o.at[1] - fz * 1.5] }, width: o.width || 1.6, main: false, name: '' });
  }
  const spawn = place(m.spawn) ?? doors.find((d) => d.main)?.inside ?? doors[0]?.inside;

  const links: Link[] = [], passes: { at: Spot; name: string }[] = [];
  for (const k of withElevators(m)) {
    const from = fin(k.from) ? k.from : fin(k.level) ? k.level : undefined;
    if (from !== undefined && !Y.has(from)) continue;
    const at = place(k, from);
    if (!at) continue;
    if (k.mode === 'connect') { passes.push({ at, name: beyond(str(k.label)) || src.building?.(str(k.buildingId)) || 'Passage' }); continue; }
    const onward = k.mode === 'leave', to = fin(k.to) ? k.to : at.level;
    if (onward ? m.scope === 'full' : !fin(k.to) || !Y.has(to) || to === at.level) continue;
    const mode = str(k.mode) || (k.kind === 'elevator' ? 'teleport' : 'walk');
    let kind: WayKind = k.kind === 'elevator' || k.kind === 'ramp' || k.kind === 'stairs' ? k.kind : onward ? 'door' : 'stairs';
    if (onward && to === at.level && (kind === 'ramp' || (kind === 'stairs' && !/stair/i.test(str(k.label))))) kind = 'door';
    links.push({ kind, at, to, end: onward ? undefined : place(k.arrive, to) ?? undefined, walks: !onward && mode !== 'teleport', label: str(k.label), onward });
  }
  if (src.info.partial && spawn && !links.some((l) => l.onward)) links.push({ kind: 'door', at: spawn, to: spawn.level, walks: false, label: '', onward: true });

  const ends: End[] = [];
  for (const l of links) {
    ends.push({ link: l, at: l.at, to: l.to, other: l.end });
    if (l.onward) continue;
    const back = l.end ?? { ...l.at, y: Y.get(l.to)!, level: l.to, yaw: wrapAngle(l.at.yaw + Math.PI) };
    if (!l.walks && links.some((q) => !q.onward && q.at.level === l.to && q.to === l.at.level && dist(q.at.at, back.at) < 6)) continue;
    ends.push({ link: l, at: back, to: l.at.level, other: l.at });
  }

  const storeys: Storey[] = floors.map((f) => ({ level: f.level, name: src.name(f.level), y: Y.get(f.level)!, exit: doors.some((d) => d.at.level === f.level), rooms: (f.rooms ?? []).filter((r) => isPoly(r.polygon)).map((r) => r.polygon) }));
  const underground = (l: number) => {
    const r = rawLevels.get(l)?.sunken;
    if (typeof r === 'boolean') return r;
    const raw = rawLevels.get(l)?.y, y = (fin(raw) && is3(m.origin) ? raw + m.origin[1] : Y.get(l)!);
    const tops = (storeys.find((s) => s.level === l)?.rooms ?? []).flatMap((q) => q[0]).map(([x, z]) => ground(x, z)).sort((a, b) => a - b);
    return tops.length > 0 && y < tops[tops.length >> 1] - 2;
  };

  function plan(level: number, me?: Seed, prompts: Prompt[] = []): FloorPlan | null {
    const f = F.get(level);
    if (!f) return null;
    const y = Y.get(level)!, i = floors.indexOf(f), next = floors[i + 1], prev = floors[i - 1];
    const p = blank(level, src.name(level), y), zones: Zone[] = [], seeds: Seed[] = [], extra: Polygon[] = [];
    const up = next ? Y.get(next.level)! : y + 8, down = prev ? Y.get(prev.level)! : y - 8;
    const gapUp = up - y;
    for (const r of f.rooms ?? []) {
      if (!isPoly(r.polygon)) continue;
      const raw = roomsRaw.get(r.id) ?? {}, ry = fin(raw.y) ? raw.y + oy : y, s = place(raw.spot, level);
      const sy = s && (fin(raw.spot.y) || is3(raw.spot.at)) ? s.y : ry;
      const title = src.title ?? src.layout.name ?? '';
      const room = makeRoom({ ...r, tenant: undefined }, r.kind, undefined, { keep: src.keep, building: title });
      if (r.id === `${src.info.id}:${level}`) { room.use = 'plain'; room.name = title; delete room.num; room.listed = false; }
      p.rooms.push(room);
      zones.push({ poly: r.polygon, y: sy, lo: Math.min(ry, sy) - (sy < ry - 0.3 ? 1 : 0.4), hi: Math.max(ry, sy) + 0.4 });
      seeds.push({ at: s?.at ?? room.at, y: sy });
    }
    if (!zones.length && isPoly(f.outline)) zones.push({ poly: f.outline, y, lo: y - 0.4, hi: y + 0.4 });
    if (me) seeds.unshift(me);
    const used = new Set<Prompt>();
    if (spawn?.level === level) seeds.push(spawn);
    for (const d of doors) if (d.at.level === level) {
      seeds.push(d.inside);
      extra.push(strip(d.inside.at, d.at.at, Math.max(0.8, d.width / 2), 0.3));
      for (const q of prompts) if (/^Leave /.test(q.label)) used.add(q);
      addWay(p.ways, { kind: 'exit', at: d.at.at, land: d.inside.at, name: 'Exit', said: d.name, main: d.main, yaw: d.at.yaw, street: d.street });
    }
    for (const e of ends) {
      if (e.at.level !== level) continue;
      const l = e.link, climb = e.to > level, flatly = e.to === level;
      seeds.push(e.at);
      if (l.walks && e.other && dist(e.other.at, e.at.at) < 60) extra.push(strip(e.at.at, e.other.at, 2.2, 1.5));
      const said = prompts.find((q) => dist(q.at, e.at.at) < 0.4 && (q.label === l.label || /^(Take |Go on into)/.test(q.label)));
      for (const q of prompts) if (dist(q.at, e.at.at) < 0.4) used.add(q);
      const own = e.at === l.at ? l.label : '';
      const told = l.onward ? beyond(own || said?.label || '') : own;
      const w: PlanWay = { kind: l.kind, at: e.at.at, land: e.at.at, name: WAY_NAME[l.kind], said: told, up: !flatly && climb, down: !flatly && !climb, to: flatly ? [] : [e.to], beyond: l.onward };
      addWay(p.ways, w);
    }
    for (const w of p.ways) if (w.kind === 'elevator') {
      const all = new Set([...(w.to ?? []), ...ends.filter((e) => e.link.kind === 'elevator' && dist(e.at.at, w.at) < 10).map((e) => e.to)]);
      all.delete(level);
      w.to = [...all]; w.up = w.to.some((l) => l > level); w.down = w.to.some((l) => l < level);
    }
    for (const q of passes) if (q.at.level === level) { seeds.push(q.at); addWay(p.ways, { kind: 'door', at: q.at.at, land: q.at.at, name: q.name }); }
    for (const q of prompts) {
      if (used.has(q) || q.priority < 1 || !/^(Enter|Go |Back to|Return|Take |Walk |Head |Follow|Cross|Continue|Through|Climb)/.test(q.label)) continue;
      if (p.ways.some((w) => dist(w.at, q.at) < 1) || strayClimb(p.ways, q, storeys, level)) continue;
      addWay(p.ways, { kind: 'door', at: q.at, land: q.at, name: beyond(q.label) });
    }

    const lo = Math.min(y - Math.min(1.6, (y - down) * 0.4), ...seeds.map((s) => s.y - 0.5).filter((v) => v > down + 0.5));
    const hi = Math.max(y + Math.min(2.2, gapUp * 0.55), y + 0.6);
    const G = src.geometry();
    for (const b of G.boxes) b.role = b.h > 2.2 ? 'wall' : 'furniture';
    const got = trace(G, { y, lo, hi, zones, seeds, extra, spill: 1.2 });
    if (got) {
      p.trace = got.trace; p.grid = got.trace.grid; p.walls = got.walls; p.bounds = got.bounds;
      for (const e of ends) if (e.at.level === level && e.link.walks && e.link.kind === 'stairs') flight(p, e.at.at, e.other?.at, e.at.yaw);
    } else {
      for (const r of p.rooms) for (const ring of r.poly) for (let k = 0; k < ring.length; k++) p.walls.push(...ring[k], ...ring[(k + 1) % ring.length]);
      p.bounds = union([...p.rooms.map((r) => r.box), ...p.ways.map((w) => around(w.at, 1))]);
    }
    for (const q of list(m.furniture)) {
      if (q.solid === true) continue;
      const s = place(q), size = s?.level === level ? src.size?.(str(q.asset)) : undefined;
      if (!s || !size || size.length < 3) continue;
      const k = num(q.scale, 1), w = size[0] * k, h = size[1] * k, d = size[2] * k;
      if (h < 0.35 || h > 3 || w * d < 0.25 || Math.min(w, d) < 0.25 || /rug|mat|lamp|light|plant|sign|banner|decal/i.test(str(q.asset))) continue;
      const c = p.grid?.index(s.at[0], s.at[1]) ?? -1;
      if (p.trace && (c < 0 || Math.abs(s.y - (y + p.trace.rise[c])) > 0.5)) continue;
      p.furniture.push(quad(s.at, w, d, s.yaw));
    }
    for (const q of list(m.windows)) {
      if (!fin(q.yaw)) continue;
      const s = place(q);
      if (s?.level === level && p.rooms.some((r) => !isCore(r.kind) && nearPoly(r.poly, r.box, s.at[0], s.at[1], 1.5))) across(p.windows, s.at, s.yaw, Math.min(40, num(q.width, 1.5)));
    }
    pruneWindows(p);
    p.rooms.forEach((r, n) => settleLabel(p, r, n));
    const keep = [...(src.keep ?? []), ...passes.map((q) => q.name)];
    nameWays(p, { titles: [src.title ?? '', src.layout.name ?? ''].filter(Boolean), keep });
    return p;
  }
  return { storeys, plan, underground, joined: Array.isArray(m.alsoBuildings) ? m.alsoBuildings.filter((s: unknown) => typeof s === 'string') : [] };
}

export function settleLabel(p: FloorPlan, r: FloorPlan['rooms'][number], id: number) {
  const T = p.trace;
  if (!T) return;
  const g = T.grid;
  let sx = 0, sz = 0, n = 0;
  const mine: number[] = [];
  const step = Math.max(1, Math.floor(Math.sqrt(r.area / (g.cell * g.cell) / 1500)));
  let lo = Infinity, hi = -Infinity, lo2 = Infinity, hi2 = -Infinity;
  for (const [x, z] of r.poly[0]) { const u = g.u(x, z) / g.cell, v = g.v(x, z) / g.cell; lo = Math.min(lo, u); hi = Math.max(hi, u); lo2 = Math.min(lo2, v); hi2 = Math.max(hi2, v); }
  for (let j = Math.max(0, Math.floor(lo2)); j < Math.min(g.h, hi2); j += step) for (let i = Math.max(0, Math.floor(lo)); i < Math.min(g.w, hi); i += step) {
    const c = j * g.w + i;
    if (T.room[c] === id && T.cells[c] && T.cells[c] !== 3) { mine.push(c); sx += i; sz += j; n++; }
  }
  if (!n) return;
  const c0 = g.index(r.at[0], r.at[1]);
  let best = c0;
  if (c0 < 0 || T.room[c0] !== id || !T.cells[c0]) {
    sx /= n; sz /= n;
    let bd = Infinity;
    for (const c of mine) { const i = c % g.w, d = (i - sx) ** 2 + ((c - i) / g.w - sz) ** 2; if (d < bd) { bd = d; best = c; } }
    r.at = g.center(best);
  }
  const ci = best % g.w, cj = (best - ci) / g.w;
  const run = (di: number, dj: number) => { let k = 0; while (k < 400) { const i = ci + di * (k + 1), j = cj + dj * (k + 1); if (i < 0 || j < 0 || i >= g.w || j >= g.h) break; const c = j * g.w + i; if (T.room[c] !== id || !T.cells[c] || T.cells[c] === 3) break; k++; } return k * g.cell; };
  const w = run(1, 0) + run(-1, 0) + g.cell, d = run(0, 1) + run(0, -1) + g.cell, cs = Math.abs(g.c), sn = Math.abs(g.s);
  r.w = Math.max(w * cs + d * sn, 1); r.d = Math.max(w * sn + d * cs, 1);
}

function flight(p: FloorPlan, a: XZ, b: XZ | undefined, yaw: number) {
  if (!b) return;
  const r = roomAt(p, a[0], a[1]);
  const len = dist(a, b);
  if (r && isCore(r.kind) && r.area < 120) {
    if (!p.flights.some((f) => f.poly === r.poly)) p.flights.push({ poly: r.poly, yaw: len > 2 ? yawFromDir(b[0] - a[0], b[1] - a[1]) : yaw });
    return;
  }
  if (len < 2.5 || len > 30 || !p.trace) return;
  const { grid: g, rise, cells } = p.trace, d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  let s = -1, e = -1;
  for (let t = 0; t <= len; t += 0.25) {
    const c = g.index(a[0] + d[0] * t, a[1] + d[1] * t);
    if (c >= 0 && cells[c] === 1 && Math.abs(rise[c]) > 0.25) { if (s < 0) s = t; e = t; }
  }
  if (s < 0 || e - s < 0.6) return;
  const A: XZ = [a[0] + d[0] * s, a[1] + d[1] * s], B: XZ = [a[0] + d[0] * (e + 0.3), a[1] + d[1] * (e + 0.3)];
  p.flights.push({ poly: strip(A, B, 0.8, 0.2), yaw: yawFromDir(d[0], d[1]) });
}
