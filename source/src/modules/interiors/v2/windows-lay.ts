import type { Building, Entrance, Facade, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { followsGlass } from '../fix/windowfix-glass.ts';
import { enclosedGarage } from '../fix/windowfix-garage.ts';
import { edgeDist } from '../geom.ts';
import { tenantKind } from '../kinds.ts';
import { groundFloor, type Cut, type Plan, type PRoom, type Wall } from '../plan.ts';
import { anyOn } from './adopt-on.ts';
import { styledBy } from './claimed.ts';
import type { Site } from './pass.ts';
import { noteDress } from './tpl-windows-dress.ts';
import { LIVED, dark, familyOf, forRoom, frontPattern, glazed, lidOf, onSide, patternOf, roomFamily, shopfront, stocked, under, windowless, type Family, type Pattern } from './windows-style.ts';
import { airy, cutOf, cutWindow, dropWindows, free, isOuter, outside, outward, pointAt, roomOf, toLocalDir, toWorldDir } from './windows-wall.ts';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const END = 0.4, JAMB = 0.4, NARROW = 0.7;
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];

const laid = new WeakSet<PRoom>();
export const relaid = (r: PRoom) => laid.has(r);

export function kept(p: Plan, r: PRoom) {
  const s = r.src.space, L = r.look;
  return !!r.src.home || r.kind === 'reserved' || (!!s && !s.shared && !s.derived && !r.src.spaceOf) || !!L?.bays || !!L?.stained || (!!L?.tall && r.h > p.height + 1);
}

const spans = (z: Partial<Facade>) => Math.max(1, z.floors ?? 1);
function zoned(f: Partial<Facade>, i: number, n: number): Partial<Facade> {
  const z = f.ground && i < spans(f.ground) ? f.ground : f.top && n > 1 && i >= n - spans(f.top) ? f.top : undefined;
  return z ? { ...f, ...z } : f;
}

function sidesOf(b: Building, p: Plan, i: number, n: number) {
  const all: Partial<Facade> = b.facade ?? {}, base = zoned(all, i, n), sides = all.sides && typeof all.sides === 'object' ? all.sides : {};
  const panels = (b.panels ?? []).filter((q) => q?.windowStyle && q.windowStyle !== 'none');
  const courts = (b.polygon ?? []).slice(1);
  return (w: Wall): Partial<Facade> => {
    const [x, z] = toWorldDir(p, outward(w));
    let name = '', best = 0.72;
    COMPASS.forEach((c, k) => {
      const a = (k * Math.PI) / 4, v = x * Math.sin(a) - z * Math.cos(a);
      if (v > best && Object.hasOwn(sides, c) && sides[c]) { best = v; name = c; }
    });
    if (!name) return base;
    const side = zoned({ ...base, ...sides[name] }, i, n);
    if (side.windowStyle !== 'none') return side;
    const [mx, mz] = p.frame.toWorld(...pointAt(w, w.len / 2, 1));
    if (courts.some((c) => edgeDist([c], mx, mz) < edgeDist([b.polygon[0]], mx, mz))) return base;
    if (panels.some((q) => !q.side || q.side === name || q.side === 'all') || (Array.isArray(b.bayWindows) && b.bayWindows.some((q) => q?.side === name))) return { ...side, windowStyle: 'sparse' };
    return side;
  };
}

const publicDoor = (e: Entrance) => !/service|garage|loading|gate|exit/.test(e.kind ?? '');

function frontOf(s: Site, p: Plan): XZ | null {
  const main = s.ents.find((e) => e.main && publicDoor(e)) ?? s.ents.find(publicDoor);
  const yaw = typeof s.b.front === 'number' ? s.b.front : main?.yaw;
  return typeof yaw === 'number' && Number.isFinite(yaw) ? toLocalDir(p, yawForward(yaw)) : null;
}

function streetWalls(p: Plan, r: PRoom, walls: Wall[], front: XZ | null): Set<Wall> {
  const doors = p.exits.filter((e) => e.door.a === r.i && publicDoor(e.out));
  const dirs: XZ[] = doors.filter((e) => e.out.main || e.out.kind === 'storefront').map((e) => [-e.door.n[0], -e.door.n[1]] as XZ);
  if (!dirs.length && front && doors.some((e) => dot([-e.door.n[0], -e.door.n[1]], front) > 0.7)) dirs.push(front);
  if (!dirs.length && doors.length) dirs.push([-doors[0].door.n[0], -doors[0].door.n[1]]);
  if (!dirs.length && front) dirs.push(front);
  return new Set(walls.filter((w) => dirs.some((d) => dot(outward(w), d) > 0.7)));
}

function row(p: Plan, w: Wall, P: Pattern, most = Infinity, end = END) {
  const runs = free(w, end, w.len - end, JAMB).filter(([a, b]) => b - a >= Math.min(P.w, 0.9));
  let left = most;
  for (const [a, b] of runs.sort((m, n) => n[1] - n[0] - (m[1] - m[0]))) {
    const len = b - a, n = Math.max(1, Math.min(left, Math.round((len + 2 * end) / P.bay), Math.floor((len + 0.5) / (P.w + 0.5))));
    const width = Math.min(P.w, len), step = n > 1 ? Math.min(P.bay, (len - width) / (n - 1)) : 0;
    for (let i = 0; i < n && left > 0; i++) {
      const t = (a + b) / 2 + (i - (n - 1) / 2) * step;
      if (!airy(p, w, t)) continue;
      cutWindow(p, w, t - width / 2, t + width / 2, P.y0, P.y1); left--;
    }
    if (left <= 0) break;
  }
}

function anyOne(p: Plan, walls: Wall[], P: Pattern) {
  for (const w of walls) for (const [a, b] of free(w, 0.3, w.len - 0.3, 0.3)) {
    const width = Math.min(P.w, b - a, 1.6);
    if (width < NARROW) continue;
    for (const k of [0.5, 0.25, 0.75, 0, 1]) {
      const t = a + width / 2 + (b - a - width) * k;
      if (airy(p, w, t)) { cutWindow(p, w, t - width / 2, t + width / 2, P.y0, P.y1); return true; }
    }
  }
  return false;
}

function limit(r: PRoom, w: Wall, fam: Family, first: boolean) {
  if (r.src.kind === 'hotel_room') return first ? 1 : 0;
  if (r.kind === 'bedroom' || r.kind === 'dorm') return first ? (w.len > 5.5 ? 2 : 1) : w.len > 4.5 && r.area > 16 ? 1 : 0;
  if (r.kind === 'kitchen' || r.kind === 'laundry' || r.src.kind === 'exam_room' || r.src.kind === 'practice_room') return first ? Math.max(1, Math.floor(w.len / 6)) : 0;
  if (r.kind === 'hall' && fam === 'home') return first ? 1 : 0;
  return Infinity;
}

const glass = (r: PRoom) => outside(r).reduce((t, d) => t + d.w * d.h, 0);

function keepLight(p: Plan, r: PRoom, was: [Wall, Cut][], few: boolean) {
  const before = was.reduce((t, [, c]) => t + (c.t1 - c.t0) * (c.y1 - c.y0), 0), now = glass(r);
  if (!before || (now > 0 && (few || now >= before * 0.6))) return;
  dropWindows(p, r, outside(r));
  for (const [w, c] of was) cutWindow(p, w, c.t0, c.t1, r.src.kind === 'exam_room' ? Math.min(Math.max(c.y0, 1.2), c.y1 - 0.6) : c.y0, c.y1);
}

export function layWindows(s: Site, p: Plan) {
  const f = p.floor;
  if (followsGlass(p) || f.basement || f.level < 0 || f.under?.length || f.openings?.some((o) => o?.kind === 'window')) return;
  const fam = familyOf(s.b, s.use), up = s.L.floors.filter((g) => !g.basement && g.level >= 0);
  const storey = Math.max(0, up.indexOf(f)), storeys = Math.max(up.length, s.b.levels || 0), side = sidesOf(s.b, p, storey, storeys);
  const whole = zoned(s.b.facade ?? {}, storey, storeys), patterns = new Map<Family, Pattern>();
  const patternFor = (k: Family) => patterns.get(k) ?? patterns.set(k, patternOf(k, whole.windowStyle === 'none' ? {} : whole, s.b)).get(k)!;
  const street = groundFloor(s.L) === f, front = frontOf(s, p);
  const shopWalls = new WeakSet<Wall>();
  if (anyOn()) noteDress(p, { b: s.b, use: s.use, facade: whole, side, owns: (r) => laid.has(r) && !!styledBy(p, r.i), fronts: shopWalls });
  const byRoom = new Map<number, Wall[]>();
  for (const w of p.walls) if (isOuter(w) && w.len >= 1.3) { const i = roomOf(w), l = byRoom.get(i); if (l) l.push(w); else byRoom.set(i, [w]); }

  for (const r of p.rooms) {
    if (!glazed(r) || kept(p, r) || enclosedGarage(p, r, s.b)) continue;
    const walls = (byRoom.get(r.i) ?? []).sort((a, b) => b.len - a.len);
    if (!walls.length) continue;
    const lid = lidOf(r);
    if (lid < 1.9) continue;
    if (r.kind === 'garage' && s.use === 'parking') continue;
    const had = outside(r), was = had.flatMap((d): [Wall, Cut][] => { const c = cutOf(d); return c ? [[d.wall, { ...c }]] : []; });
    relay(r, walls, lid, had);
    if (!dark(r)) keepLight(p, r, was, (r.area <= 40 && limit(r, walls[0], fam, false) === 0) || stocked(r));
  }

  function relay(r: PRoom, walls: Wall[], lid: number, had: ReturnType<typeof outside>) {
    dropWindows(p, r, had);
    laid.add(r);
    if (windowless(r)) return;

    const own = roomFamily(fam, r), tenant = r.src.tenant ? s.tenant(r.src.tenant) : undefined;
    const shop = street && shopfront(r, fam, tenant ? tenantKind(tenant) : null, whole.windowStyle === 'storefront');
    const fronts = shop ? streetWalls(p, r, walls, front) : new Set<Wall>();
    const open = walls.filter((w) => side(w).windowStyle !== 'none');
    const usual = (w: Wall) => under(forRoom(onSide(patternFor(own), own, side(w)), r, own, p), lid);

    for (const w of fronts) shopWalls.add(w);
    for (const w of fronts) {
      const F = side(w);
      if (F.windowStyle === 'none' && had.length === 0) return;
      const P = under(frontPattern(r, F), lid);
      if (P) row(p, w, { ...P, bay: Math.max(P.bay, P.w + 0.5) }, Infinity, 0.35);
    }
    const rest = open.filter((w) => !fronts.has(w));
    if (shop && stocked(r)) {
      if (!r.windows.length && rest.length) { const P = usual(rest[0]); if (P) row(p, rest[0], P, 2); }
      return;
    }
    const dir = fronts.size ? outward([...fronts][0]) : front;
    for (const w of rest) {
      if (w.len < 1.7) return;
      const P = usual(w);
      if (!P) continue;
      const first = !outside(r).length;
      if (shop) {
        if (dir && dot(outward(w), dir) < -0.7 && !first) return;
        row(p, w, { ...P, bay: Math.max(P.bay, 5) });
        return;
      }
      const most = limit(r, w, own, first);
      if (most > 0) row(p, w, P, most);
    }
    if (!outside(r).length && (LIVED.has(r.kind) || (had.length && rest.length))) {
      const P = usual(rest[0] ?? walls[0]);
      if (P && !anyOne(p, rest, P) && LIVED.has(r.kind)) anyOne(p, walls, P);
    }
  }
}
