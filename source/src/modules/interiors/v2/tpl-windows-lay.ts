import type { Building, Entrance, Facade, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { edgeDist, inPoly } from '../geom.ts';
import { tenantKind } from '../kinds.ts';
import { toward } from '../looks/site.ts';
import { groundFloor, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';
import type { Site } from './pass.ts';
import { discreet, screenPrivate } from './tpl-windows-privacy.ts';
import { noteDress } from './tpl-windows-dress.ts';
import { LIVED, familyOf, forRoom, frontPattern, glazed, lidOf, onSide, patternOf, roomFamily, shopfront, stocked, under, wantsLight, windowless, type Family, type Pattern } from './tpl-windows-style.ts';
import { airy, cutOf, cutWindow, moveWindow, dropWindows, free, isOuter, outside, outward, pointAt, roomOf, toLocalDir, toWorldDir } from './windows-wall.ts';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const END = 0.4, JAMB = 0.4, NARROW = 0.7;
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];

const laid = new WeakSet<PRoom>();
export const relaid = (r: PRoom) => laid.has(r);
const mended = new WeakSet<PRoom>();
export const spared = (r: PRoom) => mended.has(r);

export function kept(p: Plan, r: PRoom) {
  const s = r.src.space, L = r.look;
  return !!r.src.home || r.kind === 'reserved' || (!!s && !s.shared && !s.derived && !r.src.spaceOf) || !!L?.bays || !!L?.stained || (!!L?.tall && r.h > p.height + 1);
}

const spans = (z: Partial<Facade>) => Math.max(1, z.floors ?? 1);
function zoned(f: Partial<Facade>, i: number, n: number): Partial<Facade> {
  const z = f.ground && i < spans(f.ground) ? f.ground : f.top && n > 1 && i >= n - spans(f.top) ? f.top : undefined;
  return z ? { ...f, ...z } : f;
}

const lit = (f: Partial<Facade> | undefined) => !!f?.windowStyle && f.windowStyle !== 'none';
const bearing = (c: string): XZ => { const a = (COMPASS.indexOf(c) * Math.PI) / 4; return [Math.sin(a), -Math.cos(a)]; };

function sidesOf(b: Building, p: Plan, i: number, n: number) {
  const all: Partial<Facade> = b.facade ?? {}, base = zoned(all, i, n), sides = all.sides && typeof all.sides === 'object' ? all.sides : {};
  const y = p.floor.y + 1.5;
  const panels = (b.panels ?? []).filter((q) => lit(q) && (!q.storeys || (i + 1 >= q.storeys[0] && i + 1 <= q.storeys[1])) && (!q.heights || (y > q.heights[0] - 1 && y < q.heights[1] + 1)));
  const bays = Array.isArray(b.bayWindows) ? b.bayWindows.filter(Boolean) : [];
  const parts = base.windowStyle === 'none' ? (b.parts ?? []).filter((q) => q?.polygon?.[0]?.length && (q.minHeight ?? 0) <= y && q.height > y && lit(q.facade && zoned(q.facade, i, n))) : [];
  const courts = (b.polygon ?? []).slice(1);
  return (w: Wall): Partial<Facade> => {
    const dir = toWorldDir(p, outward(w));
    let name = '', best = 0.72;
    for (const c of COMPASS) {
      if (!Object.hasOwn(sides, c) || !sides[c]) continue;
      const v = dot(dir, bearing(c));
      if (v > best) { best = v; name = c; }
    }
    const side = name ? zoned({ ...base, ...sides[name] }, i, n) : base;
    if (side.windowStyle !== 'none') return side;
    const [mx, mz] = p.frame.toWorld(...pointAt(w, w.len / 2, 1));
    if (name && courts.some((c) => edgeDist([c], mx, mz) < edgeDist([b.polygon[0]], mx, mz))) return base;
    const faces = (q: { side?: string; yaw?: number }) => (q.side && COMPASS.includes(q.side) ? dot(dir, bearing(q.side)) > 0.72 : typeof q.yaw === 'number' ? dot(dir, yawForward(q.yaw)) > 0.72 : !q.side || q.side === 'all');
    if (panels.some(faces) || bays.some((q) => !!q.side && faces(q))) return { ...side, windowStyle: 'sparse' };
    if (parts.length) {
      const [ix, iz] = p.frame.toWorld(...pointAt(w, w.len / 2, -1)), part = parts.find((q) => inPoly(q.polygon, ix, iz));
      if (part?.facade) return zoned({ ...side, ...part.facade }, i, n);
    }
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
      if (!airy(p, w, t) || !discreet(p, w, t - width / 2, t + width / 2)) continue;
      cutWindow(p, w, t - width / 2, t + width / 2, P.y0, P.y1); left--;
    }
    if (left <= 0) break;
  }
}

function anyOne(p: Plan, walls: Wall[], P: Pattern, shy = true) {
  for (const w of walls) for (const [a, b] of free(w, 0.3, w.len - 0.3, 0.3)) {
    const width = Math.min(P.w, b - a, 1.6);
    if (width < NARROW) continue;
    for (const k of [0.5, 0.25, 0.75, 0, 1]) {
      const t = a + width / 2 + (b - a - width) * k;
      if (airy(p, w, t) && (!shy || discreet(p, w, t - width / 2, t + width / 2))) { cutWindow(p, w, t - width / 2, t + width / 2, P.y0, P.y1); return true; }
    }
  }
  return false;
}

function limit(r: PRoom, w: Wall, fam: Family, first: boolean) {
  if (r.src.kind === 'hotel_room') return first ? 1 : 0;
  if (r.kind === 'bedroom' || r.kind === 'dorm') return first ? (w.len > 5.5 ? 2 : 1) : w.len > 4.5 && r.area > 16 ? 1 : 0;
  if (r.area <= 40 && (r.kind === 'kitchen' || r.kind === 'laundry' || r.src.kind === 'exam_room' || r.src.kind === 'practice_room')) return first ? Math.max(1, Math.floor(w.len / 6)) : 0;
  if (r.kind === 'hall' && fam === 'home') return first ? 1 : 0;
  return Infinity;
}

const KEEP = 0.75;
type Had = { w: Wall; c: Cut }[];
const glassOf = (r: PRoom) => outside(r).reduce((s, d) => s + d.w * d.h, 0);

function preserve(p: Plan, r: PRoom, had: Had, usual: (w: Wall) => Pattern | null, few: boolean) {
  if (!had.length) return;
  const lid = lidOf(r);
  const back = ({ w, c }: Had[number], shy = true) => {
    const y1 = Math.min(c.y1, lid), y0 = Math.max(0.45, Math.min(c.y0, y1 - 1));
    if (y1 - y0 < 0.7 || c.t1 - c.t0 < NARROW) return false;
    if (w.cuts.some((o) => o.t0 < c.t1 + 0.25 && o.t1 > c.t0 - 0.25) || (shy && !discreet(p, w, c.t0, c.t1))) return false;
    cutWindow(p, w, c.t0, c.t1, y0, y1);
    return true;
  };
  if (!few) {
    const lit = (w: Wall) => outside(r).some((d) => d.wall === w || dot(outward(d.wall), outward(w)) > 0.7);
    for (const w of new Set(had.map((h) => h.w))) {
      if (lit(w)) continue;
      const P = usual(w);
      if (P && w.len >= 1.7) row(p, w, P);
      if (!lit(w)) for (const h of had) if (h.w === w) back(h);
    }
    const want = had.reduce((s, { c }) => s + (c.t1 - c.t0) * (c.y1 - c.y0), 0) * KEEP, now = glassOf(r);
    if (now > 0 && now < want) {
      const k = want / now, all = outside(r).flatMap((d) => { const c = cutOf(d); return c ? [{ d, c }] : []; });
      for (const { d, c } of all) moveWindow(d, c, c.t0, c.t1, c.y0, Math.max(c.y1, Math.min(lid, 3.2, c.y0 + (c.y1 - c.y0) * k)));
      const left = want / glassOf(r);
      if (left > 1.02) {
        const slack = all.map(({ d, c }) => {
          const run = free(d.wall, 0.35, d.wall.len - 0.35, 0.5, c).find(([a, b]) => a <= c.t0 + 1e-6 && b >= c.t1 - 1e-6);
          return run ? Math.max(0, Math.min(((c.t1 - c.t0) * (left - 1)) / 2, 0.4, (c.t0 - run[0]) / 2, (run[1] - c.t1) / 2)) : 0;
        });
        all.forEach(({ d, c }, i) => moveWindow(d, c, c.t0 - slack[i], c.t1 + slack[i], c.y0, c.y1));
      }
      for (const h of had) { if (glassOf(r) >= want * 0.85) break; back(h); }
    }
  }
  if (!outside(r).length && !had.some((h) => back(h))) had.some((h) => back(h, false));
}

const GLASS = new Set(['curtain_wall', 'glass_walls', 'windows_tall']);
const LOOSE = new Set(['columns', 'column_rows', 'rugs', 'chandeliers', 'plants', 'benches', 'sculpture', 'piano', 'fountain', 'skylight', 'indoor_trees']);

function mend(p: Plan, r: PRoom, walls: Wall[], P: Pattern, front: Pattern | null, side: (w: Wall) => Partial<Facade>, sunken: boolean) {
  if (r.src.home || r.kind === 'reserved' || r.look?.bays || r.look?.stained || outside(r).length || windowless(r)) return;
  const feats = r.src.space?.features ?? [];
  const taken = feats.filter((g) => !GLASS.has(g.feature) && !LOOSE.has(g.feature)).map((g) => toward(p, r, g.on)).filter((d): d is XZ => !!d);
  const clear = walls.filter((w) => !taken.some((d) => dot(outward(w), d) > 0.7));
  const asks = feats.filter((g) => GLASS.has(g.feature));
  const sunny = /\b(solarium|sun ?room|conservatory|sun porch)\b/i.test(`${r.src.name ?? ''} ${r.src.space?.name ?? ''}`);
  const tall = { ...P, w: Math.max(P.w, 2.2), bay: Math.max(P.bay, 3.2), y0: 0.6, y1: Math.max(P.y1, Math.min(lidOf(r), 3.4)) };
  for (const g of asks) {
    const d = toward(p, r, g.on);
    for (const w of d ? clear.filter((w) => dot(outward(w), d) > 0.7) : clear.slice(0, 1)) row(p, w, tall);
  }
  if (sunny) for (const w of clear) row(p, w, P, Infinity, 0.25);
  if (!outside(r).length && !asks.length) {
    const doors = new Set(p.exits.filter((e) => e.door.a === r.i && publicDoor(e.out)).map((e) => e.door.wall));
    for (const w of clear) if (doors.has(w) && side(w).windowStyle !== 'none') row(p, w, front ?? P, 2, 0.3);
    if (!outside(r).length && sunken) for (const w of clear) if (side(w).windowStyle !== 'none') row(p, w, P);
  }
  if (outside(r).length) { laid.add(r); mended.add(r); }
}

export function layWindows(s: Site, p: Plan) {
  lay(s, p);
  screenPrivate(p);
}

function lay(s: Site, p: Plan) {
  const f = p.floor;
  if (f.basement || f.level < 0 || f.openings?.some((o) => o?.kind === 'window')) return;
  const sunken = !!f.under?.length;
  const fam = familyOf(s.b, s.use), up = s.L.floors.filter((g) => !g.basement && g.level >= 0);
  const storey = Math.max(0, up.indexOf(f)), storeys = Math.max(up.length, s.b.levels || 0), side = sidesOf(s.b, p, storey, storeys);
  const whole = zoned(s.b.facade ?? {}, storey, storeys), patterns = new Map<Family, Pattern>();
  const sample = whole.windowStyle !== 'none' ? whole : Object.values(s.b.facade?.sides ?? {}).find((q) => lit(q ?? undefined)) ?? (s.b.panels ?? []).find((q) => lit(q)) ?? {};
  const patternFor = (k: Family) => patterns.get(k) ?? patterns.set(k, patternOf(k, sample, s.b)).get(k)!;
  const street = groundFloor(s.L) === f, front = frontOf(s, p);
  const shopWalls = new WeakSet<Wall>();
  noteDress(p, { b: s.b, use: s.use, facade: { ...whole, ...sample }, side, owns: (r) => laid.has(r) && !mended.has(r), fronts: shopWalls });
  const byRoom = new Map<number, Wall[]>();
  for (const w of p.walls) if (isOuter(w) && w.len >= 1.3) { const i = roomOf(w), l = byRoom.get(i); if (l) l.push(w); else byRoom.set(i, [w]); }

  for (const r of p.rooms) {
    if (!glazed(r)) continue;
    const walls = (byRoom.get(r.i) ?? []).sort((a, b) => b.len - a.len);
    if (!walls.length) continue;
    const lid = lidOf(r);
    if (lid < 1.9) continue;
    if (r.kind === 'garage' && s.use === 'parking') continue;
    const own = roomFamily(fam, r), tenant = r.src.tenant ? s.tenant(r.src.tenant) : undefined;
    const shop = street && shopfront(r, fam, tenant ? tenantKind(tenant) : null, whole.windowStyle === 'storefront');
    const usual = (w: Wall) => under(forRoom(onSide(patternFor(own), own, side(w)), r, own, p), lid);
    const daylit = wantsLight(r, s.b);
    if (kept(p, r)) {
      const P = daylit || (sunken && LIVED.has(r.kind)) ? usual(walls[0]) : null;
      if (P) mend(p, r, walls, P, shop ? under(frontPattern(r, whole), lid) : null, side, sunken);
      continue;
    }
    const had = outside(r), before: Had = had.flatMap((d) => { const c = cutOf(d); return c && isOuter(d.wall) ? [{ w: d.wall, c: { ...c } }] : []; });
    dropWindows(p, r, had);
    laid.add(r);
    if (windowless(r)) continue;
    relay(r, walls, had, usual, shop, own, daylit);
    preserve(p, r, before, usual, LIVED.has(r.kind) || (shop && stocked(r)) || limit(r, walls[0], own, false) < Infinity);
  }

  function relay(r: PRoom, walls: Wall[], had: Door[], usual: (w: Wall) => Pattern | null, shop: boolean, own: Family, daylit: boolean) {
  const lid = lidOf(r);

    const fronts = shop ? streetWalls(p, r, walls, front) : new Set<Wall>();
    for (const w of fronts) shopWalls.add(w);
    const open = walls.filter((w) => side(w).windowStyle !== 'none');

    for (const w of fronts) {
      const F = side(w);
      if (F.windowStyle === 'none' && had.length === 0) continue;
      const P = under(frontPattern(r, F), lid);
      if (P) row(p, w, { ...P, bay: Math.max(P.bay, P.w + 0.5) }, Infinity, 0.35);
    }
    if (daylit && !r.windows.length) for (const w of fronts) {
      const P = under(frontPattern(r, side(w)), lid);
      if (P) row(p, w, { ...P, bay: Math.max(P.bay, P.w + 0.5) }, 2, 0.35);
    }
    const rest = open.filter((w) => !fronts.has(w));
    if (shop && stocked(r)) {
      if (!r.windows.length && rest.length) { const P = usual(rest[0]); if (P) row(p, rest[0], P, 2); }
      if (!outside(r).length && daylit) {
        const order = [...rest, ...walls.filter((w) => !rest.includes(w))], P = usual(order[0]);
        if (P) { for (const w of order) { row(p, w, P, 2); if (outside(r).length) break; } if (!outside(r).length) anyOne(p, order, P) || anyOne(p, order, P, false); }
      }
      return;
    }
    const dir = fronts.size ? outward([...fronts][0]) : front;
    for (const w of rest) {
      if (w.len < 1.7) continue;
      const P = usual(w);
      if (!P) continue;
      const first = !outside(r).length;
      if (shop) {
        if (dir && dot(outward(w), dir) < -0.7 && !first && !had.some((d) => d.wall === w)) continue;
        row(p, w, { ...P, bay: Math.max(P.bay, 4) });
        continue;
      }
      const most = limit(r, w, own, first);
      if (most > 0) row(p, w, P, most);
    }
    const home = LIVED.has(r.kind);
    if (!outside(r).length && (home || daylit || (had.length && rest.length))) {
      const P = usual(rest[0] ?? walls[0]);
      if (!P || anyOne(p, rest, P)) return;
      if (home) anyOne(p, walls, P) || anyOne(p, walls, P, false);
      else if (daylit) {
        for (const w of walls) { row(p, w, { ...P, bay: Math.max(P.bay, 4.5) }, Math.max(1, Math.min(4, Math.round(w.len / 5)))); if (outside(r).length) break; }
        if (!outside(r).length) anyOne(p, walls, P) || anyOne(p, [...rest, ...walls], P, false);
      }
    }
  }
}
