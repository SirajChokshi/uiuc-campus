
import type { AssetEntry } from '../../../core/assets.ts';
import type { Area, Bounds, Entrance, Road, WorldData, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, yawForward, yawFromDir } from '../../../core/geo.ts';
import { inPiece } from '../carve.ts';
import { pt2 } from '../mesh.ts';
import { inMass, isOpen, type City, type Door, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { furnish, isPassage, type Fit } from '../place.ts';
import { distToRing, edgesOf, type Edge } from '../poly.ts';
import { MODE } from '../style.ts';

const LEFT_ALONE = new Set(['osm:way/507664136']);
const NEVER = new Set<string>(['canopy', 'greenhouse', 'arena', 'house']);
const NAMED = /\b(garage|vehicle|parking)\b.*\b(entrance|entry|exit|gate|door|drive)\b|\b(parking|garage) (drive|ramp)\b/i;
const NOT_NAMED = /\b(court|lot|deck access|access|to|from|corridor|pedestrian|stair)\b/i;
const MINOR = /chimney|smokestack|silo|spire/;

interface Drive { at: XZ; nx: number; nz: number; gap: number; width: number; gate: boolean; aisle: boolean; pair: boolean }
interface End { road: Road; end: number }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const solid = (q: Mass) => q.grounded && !isOpen(q) && !MINOR.test(q.kind);
const inside = (m: Model, p: XZ) => m.masses.some((q) => solid(q) && inMass(q, p[0], p[1]));
const named = (e: Entrance) => !!e.name && !e.door && !e.kind && NAMED.test(e.name) && !NOT_NAMED.test(e.name);
const pos = (d: Door) => pt2(d.wall.e, d.s);
const along = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
const out = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz;
const faces = (e: Edge, d: Drive) => e.nx * d.nx + e.nz * d.nz > 0.9;

const authored = new WeakMap<City, Set<string>>();
export function spareDriveDoors(city: City, entries: Iterable<AssetEntry>) {
  const ids = new Set<string>(), obj = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : undefined);
  const take = (v: unknown) => { for (const id of [v].flat()) if (typeof id === 'string' && id) ids.add(id); };
  for (const e of entries) {
    const hero = e?.category === 'heroes' ? obj(e.extra?.hero) : undefined, inner = e?.category === 'interiors' ? obj(e.extra?.interior) : undefined;
    if (hero) { take(hero.buildings); take(obj(hero.inset)?.building); }
    if (inner) { take(inner.buildingId || inner.interiorId); take(inner.alsoBuildings); }
  }
  authored.set(city, ids);
}
const isAuthored = (city: City, m: Model) => { const ids = authored.get(city); return !!ids && (ids.has(m.id) || ids.has(m.b.interiorId ?? '')); };

interface Ground { gates: XZ[]; lots: { a: Area; b: Bounds }[]; homes: Set<string | undefined> }
const maps = new WeakMap<City, Ground | null>();

function mapOf(city: City): Ground | null {
  let k = maps.get(city);
  if (k !== undefined) return k;
  const data: Partial<WorldData> = city.geo.world;
  k = data.props && data.areas ? {
    gates: data.props.filter((p) => p.kind === 'parking_entrance' && p.at).map((p) => p.at),
    lots: data.areas.filter((a) => (a.kind === 'parking' || a.kind === 'plaza') && a.polygon?.[0]?.length).map((a) => ({ a, b: boundsOf(a.polygon[0]) })),
    homes: new Set((data.homes ?? []).map((h) => h?.buildingId)),
  } : null;
  maps.set(city, k);
  return k;
}

const tip = (r: Road, end: number) => r.points[end ? r.points.length - 1 : 0];
const nodeOf = (r: Road, end: number) => (end ? r.to : r.from);
function joined(city: City, r: Road, end: number): End[] {
  const p = tip(r, end), n = nodeOf(r, end), out: End[] = [];
  for (const { road } of city.geo.roadsNear(p[0], p[1], 0.5, isDrivable)) {
    if (road === r) continue;
    for (const k of [0, 1]) if (n !== undefined ? nodeOf(road, k) === n : gap(tip(road, k), p) < 0.1) out.push({ road, end: k });
  }
  return out;
}
const isDrive = (r: Road) => r.kind === 'service' && !r.bridge && !(Number(r.layer ?? 0) > 0) && r.points.length > 1 && !/alley|drive-through|emergency/.test(r.tags?.service ?? '') && !isPassage(r);

export function drivesAt(city: City, m: Model): Drive[] {
  const drives: Drive[] = [];
  if (NEVER.has(m.arch) || LEFT_ALONE.has(m.id) || m.b.landmark || !m.b.provenance || m.b.provenance.status === 'fixture') return drives;
  const { minX, maxX, minZ, maxZ } = m.box, cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const near = (p: XZ) => p[0] > minX - 3 && p[0] < maxX + 3 && p[1] > minZ - 3 && p[1] < maxZ + 3;
  for (const { road: r } of city.geo.roadsNear(cx, cz, Math.hypot(maxX - cx, maxZ - cz) + 3, isDrive)) for (const end of [0, 1]) {
    let E = tip(r, end);
    if (!near(E) || joined(city, r, end).length) continue;
    const map = mapOf(city);
    if (!map || map.homes.has(m.id)) return drives;
    let pts = end ? [...r.points].reverse() : [...r.points], cur = r, far = 1 - end, len = 0;
    const measure = () => { len = 0; for (let i = 1; i < pts.length; i++) len += gap(pts[i], pts[i - 1]); };
    measure();
    for (let k = 0; k < 12 && len < 60; k++) {
      const next = joined(city, cur, far), o = next.length === 1 ? next[0] : undefined;
      if (!o || o.road.kind !== 'service') break;
      pts = pts.concat((o.end ? [...o.road.points].reverse() : o.road.points).slice(1));
      cur = o.road; far = 1 - o.end; measure();
    }
    if (m.masses.some((q) => solid(q) && inMass(q, E[0], E[1]) && distToRing(q.poly[0], E[0], E[1]) > 3)) {
      if (!r.tunnel) continue;
      let i = 1;
      while (i < pts.length && inside(m, pts[i])) i++;
      if (i === pts.length) continue;
      let a = pts[i - 1], b = pts[i];
      for (let k = 0; k < 16; k++) { const c: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (inside(m, c)) a = c; else b = c; }
      E = b; pts = [b, ...pts.slice(i)];
    } else if (r.tunnel || r.tags?.tunnel) continue;
    let B = pts[pts.length - 1];
    for (let i = 1, t = 0; i < pts.length; i++) {
      const d = gap(pts[i], pts[i - 1]);
      if (t + d >= 5 && d > 0) { const k = (5 - t) / d; B = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; break; }
      t += d;
    }
    const L = gap(E, B);
    if (L < 1) continue;
    const dx = (E[0] - B[0]) / L, dz = (E[1] - B[1]) / L, ox = E[0] - dx * 6, oz = E[1] - dz * 6;
    let hit: { o: Model; e: Edge; t: number; s: number } | undefined;
    for (const o of city.near(E[0], E[1], 6)) for (const q of o.masses) if (solid(q)) for (const ring of q.poly) for (const e of edgesOf(ring)) {
      if (-(e.nx * dx + e.nz * dz) < 0.3) continue;
      const den = dx * e.tz - dz * e.tx, ax = e.a[0] - ox, az = e.a[1] - oz;
      const t = (ax * e.tz - az * e.tx) / den, s = (ax * dz - az * dx) / den;
      if (s >= 0 && s <= e.len && t >= 0 && t <= 8 && (!hit || t < hit.t)) hit = { o, e, t, s };
    }
    if (hit?.o !== m) continue;
    const { e } = hit, g = hit.t - 6, gate = map.gates.some((p) => gap(p, E) < 3), at = pt2(e, hit.s);
    if (-(e.nx * dx + e.nz * dz) < 0.75 || g > (gate ? 2 : 1.2) || g < -3) continue;
    const inLot = ([x, z]: XZ) => map.lots.some(({ a, b }) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(a.polygon, x, z));
    if (!gate && [1, 3, 6, 10].some((k) => inLot([at[0] + e.nx * k, at[1] + e.nz * k]))) continue;
    drives.push({ at, nx: e.nx, nz: e.nz, gap: g, width: r.width > 0 ? r.width : 4, gate, aisle: r.tags?.service === 'parking_aisle', pair: false });
  }
  return drives;
}

function preview(city: City, m: Model): (w: Wall) => Fit | undefined {
  const b = m.b;
  if (!b.panels && !b.balconies && !b.canopies && !b.bayWindows) return (w) => w.fit;
  const copy = new Map<Wall, Wall>();
  const detail = m.detail!.map((d) => ({ ...d, walls: d.walls.map((w) => {
    const c: Wall = { ...w, fit: w.fit && { ...w.fit, cuts: [...w.fit.cuts], panels: [], balconies: [], shades: [], bows: [], bands: [], crests: [], dormers: [], crossings: [...w.fit.crossings] } };
    copy.set(w, c);
    return c;
  }) }));
  const doors = m.doors!.map((o) => ({ ...o, wall: copy.get(o.wall) ?? o.wall }));
  const add = city.addStyle;
  city.addStyle = () => 0;
  try { furnish(city, { ...m, b: { ...b, parapets: undefined, gables: undefined, dormers: undefined, bands: undefined }, detail, doors, columns: [] }); }
  finally { city.addStyle = add; }
  return (w) => copy.get(w)?.fit;
}

function taken(o: Door): [number, number] {
  const hood = typeof o.hood?.width === 'number' ? o.hood.width : o.hood ? o.w + 3 : 0;
  const half = Math.max(o.w, hood, o.kind === 'porch' || o.kind === 'portico' ? o.span : 0) / 2;
  let a = o.s - half, b = o.s + half;
  if (o.ramp && o.rise > 0.1) {
    const len = Math.min(o.rise * 8, 10) + 0.4;
    if (o.wall.e.len - o.s >= o.s) b += len; else a -= len;
  }
  return [a, b];
}

export function withDriveDoors(city: City, m: Model, doors: Door[], make: (ents: Entrance[], main: Entrance | undefined) => Door[]): Door[] {
  const list = drivesAt(city, m);
  if (!list.length || isAuthored(city, m) || !city.entrances(m.b).length) return doors;
  const ents = city.entrances(m.b);
  const own = (d: Drive) => ents.find((e) => named(e) && gap(e.at, d.at) < 1.8);
  const drives: Drive[] = [];
  for (const d of list) {
    const twin = drives.find((q) => q.nx * d.nx + q.nz * d.nz > 0.95 && gap(q.at, d.at) < 5 && !(own(q) && own(d) && own(q) !== own(d)));
    if (twin) { twin.at = [(twin.at[0] + d.at[0]) / 2, (twin.at[1] + d.at[1]) / 2]; twin.pair = true; twin.gate ||= d.gate; } else drives.push({ ...d });
  }
  const onSide = (o: Door, d: Drive) => faces(o.wall.e, d) && Math.abs(out(o.wall.e, d.at)) < 3;
  const off = (o: Door, d: Drive) => Math.abs(along(o.wall.e, d.at) - o.s);
  const isG = (o: Door) => o.kind === 'garage';
  const guessed = (o: Door) => !!o.src.inferred || !m.b.entrances?.length;
  const entered = !!(m.b.name || m.b.interiorId || m.tenants.length);
  const fixed = (o: Door) => o.main && entered;

  const used = new Set<Door>(), todo: Drive[] = [];
  for (const d of drives) {
    if ([1, 3].some((k) => m.detail!.some((q) => q.hollows?.some((h) => h.pieces.some((p) => inPiece(p, d.at[0] - d.nx * k, d.at[1] - d.nz * k, 1)))))) continue;
    const g = doors.find((o) => isG(o) && onSide(o, d) && off(o, d) <= Math.max(1, o.w * 0.3));
    if (g) used.add(g); else todo.push(d);
  }
  if (!todo.length) return doors;
  const near = (d: Drive) => Math.min(99, ...doors.filter((o) => isG(o) && onSide(o, d)).map((o) => off(o, d)));
  todo.sort((a, b) => near(a) - near(b));

  let now = doors, fit: ((w: Wall) => Fit | undefined) | undefined;
  for (const d of todo) {
    let hit: { q: Mass; w: Wall; s: number; r: Run; dd: number } | undefined;
    m.masses.forEach((q, mi) => {
      if (!solid(q) || q.y1 - q.y0 < 2.6) return;
      for (const w of m.detail![mi].walls) {
        if (w.arc || w.e.nx * d.nx + w.e.nz * d.nz < 0.95) continue;
        const s = along(w.e, d.at), dd = Math.abs(out(w.e, d.at));
        if (dd > 0.6 || s < -0.3 || s > w.e.len + 0.3 || (hit && dd >= hit.dd)) continue;
        const r = w.runs.find((r) => r.hide <= q.y0 + 1 && s > r.s0 - 0.5 && s < r.s1 + 0.5);
        if (r) hit = { q, w, s, r, dd };
      }
    });
    if (!hit) continue;
    const { q, w, r } = hit, e = w.e, st = w.style, L = r.s1 - r.s0;
    const deck = m.arch === 'parking' || st.arch === 'parking' || (st.ground?.win.mode ?? st.win.mode) === MODE.parking, shed = m.arch === 'shed';
    const label = now.find((o) => !isG(o) && !fixed(o) && named(o.src) && onSide(o, d) && off(o, d) < 4 && (!own(d) || own(d) === o.src));
    const free = label ? [] : now.filter((o) => isG(o) && !used.has(o) && !fixed(o) && !o.wall.arc);
    let src: Door | undefined = free.filter((o) => onSide(o, d) && off(o, d) < (d.gate || guessed(o) ? 20 : 6)).sort((a, b) => off(a, d) - off(b, d))[0];
    if (!src && (shed || m.arch === 'utility') && m.area < 200) src = free.find((o) => guessed(o) && gap(pos(o), d.at) < 12);
    if (!src && d.gate) src = free.find((o) => guessed(o) && gap(pos(o), d.at) < 8);
    if (!src && !label) {
      const block = (m.arch === 'apartment' || m.arch === 'tower') && (m.b.levels ?? 1) >= 3 && m.area >= 300;
      const works = (m.arch === 'utility' || shed) && m.area >= 100;
      if (!(d.gate || deck || block || works) || (d.aisle && !d.gate && !(block && d.gap < 0.5))) continue;
      if (now.some((o) => isG(o) && fixed(o) && !used.has(o) && onSide(o, d) && off(o, d) < 12)) continue;
    }
    let mid = hit.s;
    const beside = label ? drives.filter((k) => k !== d && own(k) && gap(k.at, d.at) < 8) : [];
    if (beside.length) mid = along(e, label!.src.at);
    let W = src ? src.w : deck ? (d.width < 5 ? 4.5 : 6.5) : d.width < 5 ? 3.4 : shed ? 3 : clamp(d.width - 1.2, 3.6, 5.4);
    if (d.pair) W = Math.max(W, 6.5);
    for (const k of beside) W = Math.min(W, gap(own(k)!.at, label!.src.at) - 0.6);
    const old = src ?? label;
    const blocks: [number, number][] = [...w.taken.map(([a, b]): [number, number] => [a - 0.6, b + 0.6]), ...(w.fit?.portals ?? []).map((p): [number, number] => [p.s0 - 0.6, p.s1 + 0.6])];
    for (const o of now) if (o !== old && o.wall === w) { const [a, b] = taken(o), pad = isG(o) ? 0.5 : 0.8; blocks.push([a - pad, b + pad]); }
    for (const [a, b] of blocks) {
      const room = 2 * Math.max(a - mid, mid - b);
      if (room < W) W = room;
    }
    if (!src && L - 0.6 < W) W = Math.max(2.8, L - 0.6);
    W = Math.min(W, L - 0.5);
    if (W < 2.6) continue;
    const place = () => clamp(mid, r.s0 + W / 2 + 0.25, r.s1 - W / 2 - 0.25);
    if (!src && Math.abs(place() - mid) > 0.6) { const room = 2 * (Math.min(mid - r.s0, r.s1 - mid) - 0.25); if (room >= 3) W = room; }
    const s = place();
    if (Math.abs(s - mid) > 1.2 || blocks.some(([a, b]) => b > s - W / 2 + 0.01 && a < s + W / 2 - 0.01)) continue;
    if (city.clearAhead(e, s) < 2.5) continue;

    const y = city.groundY(...pt2(e, s, 2));
    let H = Math.min(src ? src.h : clamp((st.ground?.win.floorH ?? st.floorH) - 0.5, 2.3, deck ? 2.8 : 2.7), q.y1 - y - 0.3);
    if (m.b.columns?.some((c) => { if (!c) return false; if (c.at) return gap(c.at, d.at) < 8; const [fx, fz] = Number.isFinite(c.yaw) ? yawForward(c.yaw!) : m.front!; return fx * e.nx + fz * e.nz > 0.6; })) continue;
    const F = (fit ??= preview(city, m))(w), over = (k: { s0: number; s1: number }) => k.s1 > s - W / 2 && k.s0 < s + W / 2;
    if (F) {
      for (const b of F.balconies) if (over(b) && (b.y < y + H + 0.3 || b.access?.kind === 'stair')) H = b.access?.kind === 'stair' ? 0 : Math.min(H, b.y - 0.35 - y);
      for (const b of F.shades) if (over(b)) { if (b.y < y + H + 0.2) H = Math.min(H, b.y - 0.25 - y); if (b.posts.some((p) => Math.abs(p - s) < W / 2)) H = 0; }
      for (const b of F.bows) if (over(b) && b.y0 < y + H) H = 0;
      for (const p of F.panels) if (over(p) && p.y0 < y + H && p.y1 > y + 0.3 && (Math.abs(p.depth) > 0.15 || (p.pattern === 'storefront' && !d.gate && !old))) H = 0;
    }
    if (H < 2.1) continue;

    const at = pt2(e, s, 0.5), yaw = yawFromDir(e.nx, e.nz);
    const made: Entrance = src ? { ...src.src, at, yaw, width: W, height: H, ...(src.src.door ? {} : { kind: /garage|loading|vehicle|dock|gate/.test(src.src.kind ?? '') ? src.src.kind : 'garage' }) }
      : { ...label?.src, at, yaw, kind: 'garage', treatment: 'flush', width: W, height: H, ...(deck ? {} : { door: 'overhead' as const }), ...(label ? {} : { inferred: true }) };
    if (label) { delete made.steps; delete made.ramp; delete made.canopy; }
    const got = make([made], old?.main ? made : undefined)[0];
    if (!got || !isG(got) || got.wall !== w || Math.abs(got.s - s) > 0.3) continue;
    now = old ? now.map((o) => (o === old ? got : o)) : [...now, got];
    used.add(got);
  }
  return now;
}
