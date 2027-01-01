import type { Entrance, Floor, Polygon, XZ } from '../../../core/data.ts';
import { boundsOf, wrapAngle } from '../../../core/geo.ts';
import type { FloorInfo, InteriorFloor, InteriorRoom, RoomDoor, RoomInfo, SurveyGrid } from '../../interiors/api.ts';
import { dist, isXZ } from '../util.ts';
import { fold } from './names.ts';
import { across, addWay, around, blank, Grid, isCore, isPoly, gridOver, makeRoom, nearPoly, neighbours, quad, roomAt, squareYaw, union, WAY_NAME, type FloorPlan, type Naming, type PlanRoom, type Storey } from './plan.ts';
import { nameWays, type WayContext } from './ways.ts';
import { beyond, type Prompt } from './prompts.ts';

function cut(out: number[], a: XZ, b: XZ, gaps: { at: XZ; w: number; tol: number }[]) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const ux = dx / len, uz = dz / len, holes: [number, number][] = [];
  for (const g of gaps) {
    const px = g.at[0] - a[0], pz = g.at[1] - a[1], t = px * ux + pz * uz;
    if (t < -g.w / 2 || t > len + g.w / 2 || Math.abs(px * uz - pz * ux) > g.tol) continue;
    holes.push([t - g.w / 2, t + g.w / 2]);
  }
  holes.sort((m, n) => m[0] - n[0]);
  let t = 0;
  const seg = (s: number, e: number) => { if (e - s > 0.08) out.push(a[0] + ux * s, a[1] + uz * s, a[0] + ux * e, a[1] + uz * e); };
  for (const [s, e] of holes) { seg(t, s); t = Math.max(t, e); }
  seg(t, len);
}

function walkGrid(s: SurveyGrid): Grid {
  const k = s.w * s.h > 200000 && s.cell < 0.4 ? 2 : 1, g = new Grid(s.origin, s.yaw, s.cell * k, Math.ceil(s.w / k), Math.ceil(s.h / k));
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (s.reach[j * s.w + i]) g.free[Math.floor(j / k) * g.w + Math.floor(i / k)] = 1;
  return g;
}

export interface Named extends Naming, WayContext {   entrances?: readonly Entrance[]; tenant?: (id: string) => string | undefined; homeName?: (id: string) => string | undefined;   recorded?: (level: number) => InteriorFloor | undefined }

export const numberedNames = (list: readonly { name: string }[]) => [...new Set(list.map((b) => b.name).filter((n) => /\d/.test(n ?? '')))];

export function namingIn(title: string, also: (string | undefined)[], shops: readonly { id: string; name: string; category?: string }[], homeName?: Named['homeName'], brands: readonly string[] = []): Named {
  const traders = shops.filter((b) => b.category !== 'apartments'), by = new Map<string, string>();
  for (const b of traders) { by.set(b.id, b.name); by.set(fold(b.name), b.name); }
  return { tenant: (t) => by.get(t) ?? by.get(fold(t)), homeName, keep: [...traders.map((b) => b.name), ...brands], building: [title, ...also].filter(Boolean).join(' '), titles: [...new Set([title, ...also].filter((s): s is string => !!s))] };
}

function named(r: InteriorRoom, n: Named): InteriorRoom {
  const home = r.home ? n.homeName?.(r.home) : undefined;
  if (home) return { ...r, name: home, number: undefined, use: undefined, tenant: undefined };
  return r.tenant ? { ...r, tenant: n.tenant?.(r.tenant) } : r;
}

const isClimb = (k: string): k is 'stairs' | 'elevator' | 'ramp' => k === 'stairs' || k === 'elevator' || k === 'ramp';

export function generatedPlan(f: FloorInfo, storeys: Storey[], prompts: Prompt[] = [], n: Named = {}): FloorPlan {
  const st = storeys.find((s) => s.level === f.level), p = blank(f.level, st?.name ?? `Floor ${f.level + 1}`, f.floorY), S = f.survey;
  const { above, below } = neighbours(storeys, f.level);
  const doors: RoomDoor[] = [], done = new Set<string>(), walls = new Set<string>();
  const key = (q: XZ) => `${Math.round(q[0] * 20)},${Math.round(q[1] * 20)}`;

  f.rooms.forEach((r, i) => {
    if (!isPoly(r.room?.polygon)) return;
    const room = makeRoom(named(r.room, n), r.kind, r.box, n);
    if (r.area > 0) room.area = r.area;
    if (S && !S.reached(i) && r.kind !== 'reserved' && !isCore(r.kind)) { room.closed = true; room.listed = false; }
    if (room.tenant) room.listed = !!room.name && !room.closed;
    p.rooms.push(room);
    const gaps = (r.doors ?? []).filter((d) => isXZ(d.at));
    for (const d of gaps) { const k = key(d.at); if (!done.has(k)) { done.add(k); doors.push(d); } }
    const cutters = gaps.map((d) => ({ at: d.at, w: d.width, tol: d.kind === 'open' ? 1.2 : 0.9 }));
    const ws = r.walls ?? [];
    for (const w of ws) {
      const ka = key(w.a), kb = key(w.b), k = ka < kb ? ka + kb : kb + ka;
      if (walls.has(k)) continue;
      walls.add(k);
      cut(w.exterior ? p.outer : p.walls, w.a, w.b, cutters);
    }
    if (!ws.length) for (const ring of r.room.polygon) for (let e = 0; e < ring.length; e++) cut(p.walls, ring[e], ring[(e + 1) % ring.length], cutters);
    for (const w of r.windows ?? []) if (isXZ(w.at)) across(p.windows, w.at, w.yaw, w.width);
  });

  if (S) {
    for (const it of S.items()) {
      const [w, h, d] = it.size;
      if (!it.solid || it.y > 0.6 || h < 0.3 || w * d < 0.2 || w * d > 400) continue;
      p.furniture.push(quad(it.at, w, d, it.yaw));
    }
    p.grid = walkGrid(S.grid);
  }

  const prompt = (at: XZ, re: RegExp, r = 0.3) => prompts.find((q) => dist(q.at, at) < r && re.test(q.label));
  const used = new Set<Prompt>();
  const ways = S?.ways ?? [];
  ways.forEach((w) => {
    if (w.kind === 'exit') {
      const d = doors.filter((q) => (q.kind === 'exit' || q.to == null) && dist(q.at, w.at) < Math.max(2.5, w.radius)).sort((m, q) => dist(m.at, w.at) - dist(q.at, w.at))[0];
      const at = d?.at ?? w.at, through = prompt(w.at, /^Enter /);
      for (const q of prompts) if (/^Leave /.test(q.label) && (dist(q.at, w.at) < 0.5 || dist(q.at, w.land) < 2.5)) used.add(q);
      if (through) { used.add(through); addWay(p.ways, { kind: 'door', at, land: w.land, name: beyond(through.label), said: beyond(through.label) }); return; }
      const out = (n.entrances ?? []).filter((e) => isXZ(e.at) && dist(e.at, at) < 4).sort((m, q) => dist(m.at, at) - dist(q.at, at))[0];
      addWay(p.ways, { kind: 'exit', at, land: w.land, name: WAY_NAME.exit, said: out?.name ?? '', main: !!out?.main, street: out?.at, yaw: d ? wrapAngle(d.yaw + Math.PI) : undefined });
      return;
    }
    if (isClimb(w.kind)) {
      const core = coreNear(f.rooms, w.at, w.kind);
      const at = core ? core.box.center : w.at;
      if (core && w.kind === 'stairs') flightIn(p, core);
      const to = w.kind === 'elevator' ? w.stops ?? storeys.map((s) => s.level).filter((l) => l !== f.level) : [w.up && above, w.down && below].flatMap((s) => (s ? [s.level] : []));
      addWay(p.ways, { kind: w.kind, at, land: w.land, name: WAY_NAME[w.kind], said: core?.room.name || recordedName(n.recorded?.(f.level), w.at, w.kind) || '', up: w.up, down: w.down, to, ...(w.stops ? { stops: true } : {}) });
      return;
    }
    const q = prompt(w.at, /^(Enter|Go to) /, 0.5);
    if (q) used.add(q);
    const home = p.rooms.some((r) => r.kind === 'reserved' && nearPoly(r.poly, r.box, w.at[0], w.at[1], 4));
    addWay(p.ways, { kind: home ? 'home' : 'door', at: w.at, land: w.land, name: q ? beyond(q.label) : home ? 'Home' : 'Passage', said: q ? beyond(q.label) : '' });
  });
  for (const q of prompts) {
    if (used.has(q) || !q.on || q.priority < 1 || f.rooms.length === 0 || !roomAt(p, q.at[0], q.at[1], 1)) continue;
    if (!/^(Enter|Go |Back to|Return|Take |Walk |Head |Follow|Cross|Continue|Climb)/.test(q.label) || /^(Take (stairs|elevator|ramp)|Go to my room)/.test(q.label)) continue;
    if (p.ways.some((w) => dist(w.land, q.at) < 1.2 || dist(w.at, q.at) < 1.2)) continue;
    if (q.priority === 1 && !/^(Back to|Return|Enter|Go )/.test(q.label)) continue;
    addWay(p.ways, { kind: /^Go to /.test(q.label) ? 'home' : 'door', at: q.at, land: q.at, name: beyond(q.label) });
  }
  if (!S) sketchWays(p, { level: f.level, y: 0, height: f.height, rooms: [], openings: doors.map((d) => ({ ...d })), links: [] }, storeys);
  p.bounds = union([...p.rooms.map((r) => r.box), ...p.ways.map((w) => around(w.at, 0.5))]);
  if (!p.grid) p.grid = openGrid(p);
  nameWays(p, { titles: n.titles, keep: n.keep });
  return p;
}

function recordedName(f: InteriorFloor | undefined, at: XZ, kind: 'stairs' | 'elevator' | 'ramp') {
  if (!f?.rooms || kind === 'ramp') return '';
  for (const r of f.rooms) if (r.name && (kind === 'stairs' ? /stair/ : /elevat/).test(r.kind) && isPoly(r.polygon)) {
    const b = boundsOf(r.polygon[0]);
    if (nearPoly(r.polygon, b, at[0], at[1], 2.5)) return r.name;
  }
  return '';
}

function coreNear(rooms: RoomInfo[], at: XZ, kind: string) {
  let best: RoomInfo | undefined, bd = kind === 'elevator' ? 3.5 : 5;
  for (const r of rooms) {
    if (r.kind !== kind || r.box.width * r.box.depth > 80) continue;
    const d = dist(r.box.center, at);
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}
function flightIn(p: FloorPlan, r: RoomInfo) {
  const { center, yaw, width, depth } = r.box;
  if (width < 0.8 || depth < 0.8) return;
  p.flights.push({ poly: [quad(center, width * 0.86, depth * 0.86, yaw)], yaw: depth >= width ? yaw : yaw + Math.PI / 2 });
}

function openGrid(p: FloorPlan): Grid | null {
  if (!p.rooms.length) return null;
  const g = gridOver(p.rooms.flatMap((r) => r.poly[0]), squareYaw(p.rooms.map((r) => r.poly)), 1, 0.4, 120000);
  for (const r of p.rooms) if (!r.closed) g.fill(r.poly, (k) => { g.free[k] = 1; });
  return g;
}

function sketchWays(p: FloorPlan, f: Floor, storeys: Storey[], under?: Floor['links']) {
  const { above, below } = neighbours(storeys, f.level);
  for (const o of f.openings ?? []) if (o.kind === 'exit' && isXZ(o.at)) addWay(p.ways, { kind: 'exit', at: o.at, land: o.at, name: 'Exit' });
  const climb = (l: NonNullable<Floor['links']>[number], up: boolean, down: boolean) => {
    if (isXZ(l.at) && isClimb(l.kind)) addWay(p.ways, { kind: l.kind, at: l.at, land: l.at, name: WAY_NAME[l.kind], up, down, to: [up && above, down && below].flatMap((s) => (s ? [s.level] : [])) });
  };
  const lower = (under ?? []).filter((l) => isXZ(l.at));
  for (const l of f.links ?? []) climb(l, !!above, !!below && !lower.length);
  for (const l of lower) {
    const twin = p.ways.find((w) => w.kind === l.kind && dist(w.at, l.at) < 6);
    if (twin && below) { twin.down = true; twin.to = [...new Set([...(twin.to ?? []), below.level])]; } else climb(l, false, !!below);
  }
}

export function sketchPlan(f: InteriorFloor, storeys: Storey[], kindOf?: (r: InteriorRoom) => string, n: Named = {}, under?: Floor['links']): FloorPlan | null {
  const st = storeys.find((s) => s.level === f.level);
  if (!st) return null;
  const p = blank(f.level, st.name, st.y);
  p.sketch = true;
  const cutters = (f.openings ?? []).filter((o) => o.kind !== 'window' && isXZ(o.at)).map((o) => ({ at: o.at, w: o.width || 1, tol: 0.8 }));
  for (const r of f.rooms ?? []) {
    if (!isPoly(r.polygon) || r.kind === 'void') continue;
    const room: PlanRoom = makeRoom(named(r, n), kindOf ? kindOf(r) : r.kind, undefined, n);
    p.rooms.push(room);
    for (const ring of r.polygon) for (let e = 0; e < ring.length; e++) cut(p.walls, ring[e], ring[(e + 1) % ring.length], cutters);
    if (room.kind === 'stairs' && room.area < 80) {
      const b = boundsOf(r.polygon[0]);
      p.flights.push({ poly: r.polygon as Polygon, yaw: b.maxX - b.minX > b.maxZ - b.minZ ? Math.PI / 2 : 0 });
      if (![...(f.links ?? []), ...(under ?? [])].some((l) => l.kind === 'stairs' && dist(l.at, room.at) < 6)) {
        const { above, below } = neighbours(storeys, f.level);
        addWay(p.ways, { kind: 'stairs', at: room.at, land: room.at, name: 'Stairs', up: !!above, down: !!below });
      }
    }
  }
  if (!p.rooms.length) return null;
  sketchWays(p, f, storeys, under);
  p.bounds = union(p.rooms.map((r) => r.box));
  p.grid = openGrid(p);
  nameWays(p, { titles: n.titles, keep: n.keep });
  return p;
}
