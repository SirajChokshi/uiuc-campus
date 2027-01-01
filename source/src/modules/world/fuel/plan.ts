
import type { Building, Business, Prop, Road, WorldData, XZ } from '../../../core/data.ts';
import { letterSigns } from '../storefronts/fuel-lettering.ts';
import { area, bbox, clamp, cleanRing, dist, edgeDist, inPoly, inRing, obb, segDist, type OBB } from '../util.ts';
import { knownBrand, lookOf } from './brands.ts';
import { KNOWN, type Known, type KnownIsland } from './known.ts';
import { PUMP, SIZE, type Fixture, type Look } from './look.ts';

export interface Island {
  at: XZ; yaw: number;
  hw: number; hl: number;
  pumps: number[]; columns: number[]; bins: number[]; guards: number[];
}
export interface Spot { at: XZ; yaw: number }
export interface Station {
  id: string;
  name: string;
  look: Look;
  canopy?: string;
  store?: string;
  roof: XZ[];
  under: number; top: number;
  islands: Island[];
  lanes: [XZ, XZ][];
  apron: XZ[];
  surface: 'concrete' | 'asphalt';
  signs: { at: XZ; w: number; lettered?: { facing: XZ; bare: [XZ, XZ] } }[];
  price: Spot & { height: number; width: number; monument: boolean; prices: string[] };
  fixtures: (Spot & { kind: Fixture })[];
  stalls: NonNullable<Known['stalls']>;
}

const SELLS = /\b(gas|fuel|filling|petrol|service) station\b|\btruck stop\b|^fuel$|^gas$/i;
const NOT_FUEL = /charg|\bev\b|utility|propane|natural gas|pipeline|meter/i;
const STREET = /^(primary|secondary|tertiary|residential|busway)$/;
const CANOPY = /canopy|^roof$/i;
export const LANE = 3.2;

export const sellsFuel = (b: Business) => {
  const what = `${b.category ?? ''} ${b.subcategory ?? ''}`.trim();
  if (NOT_FUEL.test(what) || (b.level ?? 0) > 0) return false;
  return SELLS.test(b.category ?? '') || SELLS.test(b.subcategory ?? '') || /\bfuel\b/i.test(b.subcategory ?? '');
};

export const yawOf = ([x, z]: XZ) => Math.atan2(x, z);
export const place = ({ at, yaw }: Spot, x: number, z: number): XZ => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [at[0] + x * c + z * s, at[1] - x * s + z * c];
};

export function islandOf(k: KnownIsland): Island {
  const n = clamp(Math.round(k.pumps ?? 2), 1, 4), col = k.column !== false, hw = clamp((k.width ?? 1.3) / 2, 0.55, 0.9);
  if (k.set) {
    const hl = (k.length ?? 7) / 2;
    return { at: k.at, yaw: yawOf(k.dir), hw, hl, ...k.set, guards: [0.45 - hl, hl - 0.45] };
  }
  const need = n === 1 ? (col ? 5.4 : 3.8) : n * 3.1 + 0.6;
  const hl = clamp(Math.max(k.length ?? need, need), need, 16) / 2, end = hl - 0.45;
  let pumps: number[], columns: number[] = [], bins: number[] = [];
  if (n === 1) {
    if (col) { columns = [-1.6]; pumps = [-0.25]; bins = [1.3]; }
    else { pumps = [-0.45]; bins = [0.8]; }
  } else {
    const pitch = Math.min(4.2, (2 * (end - 0.5) - PUMP.w) / (n - 1));
    pumps = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * pitch);
    const mid = (i: number) => (pumps[i] + pumps[i + 1]) / 2, c = Math.floor((n - 1) / 2);
    if (col) columns = [mid(c)];
    for (let i = 0; i < n - 1; i++) if (!(col && i === c)) bins.push(mid(i));
    const room = end - pumps[n - 1] - PUMP.w / 2;
    if (!bins.length && room >= 1.0) bins.push(pumps[n - 1] + PUMP.w / 2 + room / 2);
  }
  return { at: k.at, yaw: yawOf(k.dir), hw, hl, pumps, columns, bins, guards: [-end, end] };
}

interface Near { roads: Road[]; solids: Building[]; props: Prop[] }
const roadGap = (r: Road, x: number, z: number) => {
  let d = Infinity;
  for (let i = 1; i < r.points.length; i++) d = Math.min(d, segDist(x, z, r.points[i - 1], r.points[i]));
  return d - (r.width || 4) / 2;
};
const gapTo = (roads: Road[], x: number, z: number) => roads.reduce((d, r) => Math.min(d, roadGap(r, x, z)), Infinity);
const built = (n: Near, x: number, z: number, r = 0) => n.solids.some((b) => inPoly(b.polygon, x, z) || (r > 0 && edgeDist(b.polygon, x, z) < r));

interface Frame { c: XZ; u: XZ; v: XZ; hu: number; hv: number }
const at = (f: Frame, u: number, v: number): XZ => [f.c[0] + f.u[0] * u + f.v[0] * v, f.c[1] + f.u[1] * u + f.v[1] * v];
const local = (f: Frame, [x, z]: XZ): XZ => [(x - f.c[0]) * f.u[0] + (z - f.c[1]) * f.u[1], (x - f.c[0]) * f.v[0] + (z - f.c[1]) * f.v[1]];
function frameOf(o: OBB, along: boolean): Frame {
  const a: XZ = [o.ux, o.uz], b: XZ = [-o.uz, o.ux];
  return along ? { c: [o.cx, o.cz], u: a, v: b, hu: o.hl, hv: o.hw } : { c: [o.cx, o.cz], u: b, v: a, hu: o.hw, hv: o.hl };
}

function drivesUnder(f: Frame, roads: Road[]): number[] {
  const out: number[] = [];
  for (const r of roads) if (r.kind === 'service') for (let i = 1; i < r.points.length; i++) {
    const a = local(f, r.points[i - 1]), b = local(f, r.points[i]), du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv);
    if (l < 1 || Math.abs(du) / l < 0.9 || Math.min(a[0], b[0]) > 0 || Math.max(a[0], b[0]) < 0) continue;
    const v = a[1] + (dv * -a[0]) / du;
    if (Math.abs(v) < f.hv + 1 && !out.some((q) => Math.abs(q - v) < 3)) out.push(v);
  }
  return out.sort((p, q) => p - q);
}

function fits(i: Island, n: Near, roof: XZ[]) {
  for (const s of [-1, 0, 1]) {
    const [x, z] = place(i, 0, s * i.hl);
    if (!inRing(roof, x, z) || built(n, x, z, 1)) return false;
    for (const side of [-1, 1]) if (built(n, ...place(i, side * (i.hw + LANE), s * i.hl))) return false;
  }
  return true;
}

function layOut(o: OBB, roof: XZ[], n: Near): Island[] {
  const A = frameOf(o, true), B = frameOf(o, false), da = drivesUnder(A, n.roads), db = drivesUnder(B, n.roads);
  const along = da.length !== db.length ? da.length > db.length : o.hl / o.hw > 2.2 || o.hl < 8;
  const f = along ? A : B, drives = along ? da : db;
  let rows: number[] = [];
  for (let i = 1; i < drives.length; i++) {
    const gap = drives[i] - drives[i - 1], k = Math.max(1, Math.round(gap / 10));
    if (gap >= 6) for (let j = 0; j < k; j++) rows.push(drives[i - 1] + (gap * (j + 0.5)) / k);
  }
  if (!rows.length) {
    const k = Math.max(1, Math.floor((2 * f.hv - 2) / 8.5)), span = (2 * f.hv) / k;
    rows = Array.from({ length: k }, (_, i) => -f.hv + span * (i + 0.5));
    if (drives.length === 1 && k === 1 && f.hv > 5) rows = [drives[0] + (drives[0] > 0 ? -4 : 4)];
  }
  const per = Math.max(1, Math.round((2 * f.hu) / 11)), step = (2 * f.hu) / per;
  const pumps = step >= 7.5 ? 2 : 1, length = pumps === 2 ? Math.min(7.4, step - 1) : 5.4;
  const out: Island[] = [];
  for (const v of rows) for (let i = 0; i < per; i++) {
    const isl = islandOf({ at: at(f, -f.hu + step * (i + 0.5), v), dir: f.u, pumps, length });
    if (fits(isl, n, roof)) out.push(isl);
  }
  if (out.length) return out;
  for (const g of [f, along ? B : A]) for (let r = 0; r <= Math.max(g.hu, g.hv); r += 1) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
    const isl = islandOf({ at: at(g, a, b), dir: g.u, pumps: 1, length: 5.4 });
    if (fits(isl, n, roof)) return [isl];
  }
  return [islandOf({ at: f.c, dir: f.u, pumps: 1, length: 5.4 })];
}

function lanesOf(islands: Island[]): [XZ, XZ][] {
  return islands.flatMap((i) => [-1, 1].map((s): [XZ, XZ] => [place(i, s * (i.hw + LANE / 2), -i.hl - 3), place(i, s * (i.hw + LANE / 2), i.hl + 3)]));
}

function apronOf(o: OBB, store: Building | undefined, n: Near): XZ[] {
  const f = frameOf(o, true), streets = n.roads.filter((r) => r.kind !== 'service');
  const reach = (axis: 0 | 1, s: number) => {
    const h = axis ? f.hv : f.hu, w = axis ? f.hu : f.hv;
    let want = 6;
    if (store) for (const p of store.polygon[0]) { const q = local(f, p); if (Math.abs(q[1 - axis]) < w + 4) want = Math.max(want, Math.min(22, s * q[axis] - h + 1)); }
    let d = 1.5;
    for (; d < want; d += 0.5) {
      const pts = [-0.9, 0, 0.9].map((t) => (axis ? at(f, t * w, s * (h + d + 0.5)) : at(f, s * (h + d + 0.5), t * w)));
      if (pts.some(([x, z]) => gapTo(streets, x, z) < 0.3)) break;
    }
    return h + d;
  };
  const u0 = -reach(0, -1), u1 = reach(0, 1), v0 = -reach(1, -1), v1 = reach(1, 1);
  return [at(f, u0, v0), at(f, u1, v0), at(f, u1, v1), at(f, u0, v1)];
}

function signsOf(roof: XZ[], n: Near, faces?: string[]): Station['signs'] {
  const ring = cleanRing(roof), turn = area(ring) > 0 ? 1 : -1, streets = n.roads.filter((r) => STREET.test(r.kind));
  const edges = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], l = dist(a, b), m: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let nx = ((b[1] - a[1]) / l) * turn, nz = (-(b[0] - a[0]) / l) * turn;
    if (inRing(ring, m[0] + nx * 0.2, m[1] + nz * 0.2)) { nx = -nx; nz = -nz; }
    let seen = 80;
    for (let d = 2; d < 80; d += 3) if (gapTo(streets, m[0] + nx * d, m[1] + nz * d) < 0) { seen = d; break; }
    const face = Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 'E' : 'W') : nz > 0 ? 'S' : 'N';
    return { m, l, seen, face, shut: built(n, m[0] + nx * 1.5, m[1] + nz * 1.5) };
  }).filter((e) => e.l >= 5 && !e.shut);
  let pick = faces?.length ? edges.filter((e) => faces.includes(e.face)) : edges.filter((e) => e.seen < 70);
  if (!pick.length) pick = [...edges].sort((a, b) => b.l - a.l).slice(0, 2);
  return pick.map((e) => ({ at: e.m, w: clamp(e.l - 2, 3, 4.6) }));
}

function clearSpot(n: Near, apron: XZ[], lanes: [XZ, XZ][], taken: XZ[], [x, z]: XZ, r: number, onApron: boolean) {
  if (!onApron && (inRing(apron, x, z) || edgeDist([apron], x, z) < 0.8)) return false;
  if (onApron && !inRing(apron, x, z)) return false;
  if (built(n, x, z, r + 0.5) || gapTo(n.roads, x, z) < r + 0.4) return false;
  if (lanes.some(([a, b]) => segDist(x, z, a, b) < LANE / 2 + r + 0.5)) return false;
  if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 4)) return false;
  return !n.props.some((p) => Math.hypot(p.at[0] - x, p.at[1] - z) < r + 1.2);
}

function settle(wish: XZ, ok: (p: XZ) => boolean, far = 8): XZ | undefined {
  if (ok(wish)) return wish;
  for (let r = 0.75; r <= far; r += 0.75) for (let i = 0; i < 16; i++) {
    const p: XZ = [wish[0] + Math.cos((i / 8) * Math.PI) * r, wish[1] + Math.sin((i / 8) * Math.PI) * r];
    if (ok(p)) return p;
  }
}

function streetAt(streets: Road[], [x, z]: XZ): { dir: XZ; gap: number } | undefined {
  let best: { dir: XZ; gap: number } | undefined;
  for (const r of streets) for (let i = 1; i < r.points.length; i++) {
    const a = r.points[i - 1], b = r.points[i], gap = segDist(x, z, a, b) - (r.width || 8) / 2, l = dist(a, b);
    if (l > 0.5 && (!best || gap < best.gap)) best = { dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], gap };
  }
  return best;
}

function around(apron: XZ[], off: number): XZ[] {
  const out: XZ[] = [];
  apron.forEach((a, i) => {
    const b = apron[(i + 1) % apron.length], l = dist(a, b);
    if (l < 1) return;
    let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
    if (inRing(apron, (a[0] + b[0]) / 2 + nx * 0.3, (a[1] + b[1]) / 2 + nz * 0.3)) { nx = -nx; nz = -nz; }
    for (let s = 1; s < l; s += 2) out.push([a[0] + ((b[0] - a[0]) * s) / l + nx * off, a[1] + ((b[1] - a[1]) * s) / l + nz * off]);
  });
  return out;
}

function byStore(store: Building, c: XZ, kind: Fixture, taken: XZ[], n: Near, door: XZ): Spot | undefined {
  const ring = store.polygon[0], { w, d } = SIZE[kind];
  let best: Spot | undefined, cost = Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], l = dist(a, b);
    if (l < w + 1) return;
    const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    let nx = tz, nz = -tx;
    if (inRing(ring, (a[0] + b[0]) / 2 + nx * 0.3, (a[1] + b[1]) / 2 + nz * 0.3)) { nx = -nx; nz = -nz; }
    for (const s of [w / 2 + 0.5, l - w / 2 - 0.5]) {
      const p: XZ = [a[0] + tx * s + nx * (d / 2 + 0.15), a[1] + tz * s + nz * (d / 2 + 0.15)];
      if (dist(p, door) < 3.5 || taken.some((t) => dist(t, p) < 3.5) || built(n, p[0] + nx, p[1] + nz) || gapTo(n.roads, ...p) < 0.5) continue;
      if ((store.entrances ?? []).some((e) => e?.at && dist(e.at, p) < 3)) continue;
      const k = dist(p, c) + dist(p, door) * 0.5;
      if (k < cost) { cost = k; best = { at: p, yaw: yawOf([nx, nz]) }; }
    }
  });
  return best;
}

function openRoof(door: XZ, n: Near): XZ[] {
  const st = streetAt(n.roads.filter((r) => STREET.test(r.kind)), door), [ux, uz] = st?.dir ?? [1, 0];
  const rect = (c: XZ, hu: number, hv: number): XZ[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [c[0] + ux * a * hu - uz * b * hv, c[1] + uz * a * hu + ux * b * hv]);
  const hard = n.roads.filter((r) => r.kind !== 'service');
  for (const [hu, hv] of [[6, 5], [4, 4.5]]) for (let r = 8; r <= 40; r += 3) for (let i = 0; i < 24; i++) {
    const c: XZ = [door[0] + Math.cos((i / 12) * Math.PI) * r, door[1] + Math.sin((i / 12) * Math.PI) * r], ring = rect(c, hu, hv);
    if ([c, ...ring].every(([x, z]) => !built(n, x, z, 3) && gapTo(hard, x, z) > 1)) return ring;
  }
  return rect(door, 4, 4.5);
}

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase().replace(/\W/g, '') === b.toLowerCase().replace(/\W/g, '');
const valid = (b: Building) => b?.polygon?.[0]?.length >= 3;
const centre = (b: Building): XZ => { const q = bbox(b.polygon[0]); return [(q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2]; };

export function stationsOf(d: Partial<WorldData>, known: Record<string, Known> = KNOWN, authored: (id: string) => boolean = () => false, fronted: (id: string) => boolean = () => false): Station[] {
  const buildings = (d.buildings ?? []).filter(valid);
  const sellers = (d.businesses ?? []).filter((b) => b && Array.isArray(b.at) && sellsFuel(b));
  const roofs = buildings.filter((b) => CANOPY.test(b.kind ?? '') && Math.abs(area(b.polygon[0])) >= 30);
  const branded = roofs.filter((b) => knownBrand(b.name) || /\b(gas|fuel|filling) station\b/i.test(b.name ?? ''));
  if (!sellers.length && !branded.length) return [];
  const byId = new Map(buildings.map((b) => [b.id, b])), used = new Set<string>();
  const sites: { id: string; b?: Business; roof?: Building }[] = [];
  for (const b of sellers) {
    const k = known[b.id];
    let roof = k?.canopy && !used.has(k.canopy) ? byId.get(k.canopy) : undefined;
    if (!roof) {
      let cost = 70;
      for (const r of roofs) {
        if (used.has(r.id)) continue;
        const mine = r.id === b.buildingId || same(r.name, b.name) || same(r.name, b.brand);
        if (r.name && !mine) continue;
        const c = dist(centre(r), b.at) - (mine ? 30 : 0);
        if (c < cost && (mine || dist(centre(r), b.at) < 45)) { cost = c; roof = r; }
      }
    }
    if (roof) used.add(roof.id);
    sites.push({ id: b.id, b, roof });
  }
  for (const r of branded) if (!used.has(r.id)) sites.push({ id: r.id, roof: r });

  const out: Station[] = [];
  for (const { id, b, roof: mapped } of sites) {
    if (mapped && (mapped.landmark || authored(mapped.id))) continue;
    const k = known[id] ?? {}, c0 = mapped ? centre(mapped) : b!.at, R = 90;
    const close = (pts: XZ[]) => { const q = bbox(pts); return q.maxX > c0[0] - R && q.minX < c0[0] + R && q.maxZ > c0[1] - R && q.minZ < c0[1] + R; };
    const n: Near = {
      roads: (d.roads ?? []).filter((r) => r?.points?.length > 1 && !r.tunnel && !r.bridge && close(r.points)),
      solids: buildings.filter((q) => !CANOPY.test(q.kind ?? '') && close(q.polygon[0])),
      props: (d.props ?? []).filter((p) => p?.at && Math.abs(p.at[0] - c0[0]) < R && Math.abs(p.at[1] - c0[1]) < R),
    };
    const host = b?.buildingId ? byId.get(b.buildingId) : undefined, store = host && host !== mapped && !CANOPY.test(host.kind) ? host : undefined;
    const name = b?.brand || b?.name || mapped?.name || 'Fuel';
    const look = { ...lookOf(name, b), ...k.look };
    const roof = mapped ? mapped.polygon[0] : openRoof(b!.at, n), o = obb(roof), c: XZ = [o.cx, o.cz];
    const base = mapped?.baseY ?? host?.baseY ?? 0;
    const clear = k.clear ?? clamp((mapped?.height ?? 5.5) - 1.1, 4.3, 4.8), under = base + clear, top = under + (k.depth ?? 1.1);

    let islands = (k.islands ?? []).filter((i) => inRing(roof, ...i.at)).map(islandOf);
    if (!islands.length) islands = layOut(o, roof, n);
    const lanes = lanesOf(islands);
    const apron = k.apron ?? apronOf(o, store, n);
    n.props = n.props.filter((p) => !(p.kind === 'tree' && inRing(apron, ...p.at)));
    const taken: XZ[] = [], streets = n.roads.filter((r) => STREET.test(r.kind));

    const offRoad = (p: XZ, r: number) => !built(n, ...p, r) && gapTo(n.roads, ...p) > r * 0.6 && !lanes.some(([a, e]) => segDist(...p, a, e) < LANE / 2 + r);
    let sign = k.price ? settle(k.price.at, (p) => offRoad(p, 1.2), 6) : undefined;
    if (!sign) {
      let cost = Infinity;
      for (const off of [1.6, 2.6, 4]) for (const p of around(apron, off)) {
        const s = streetAt(streets, p), q = (s ? s.gap : 20) + dist(p, c) * 0.3;
        if (q < cost && clearSpot(n, apron, lanes, taken, p, 1.3, false)) { cost = q; sign = p; }
      }
      sign ??= k.price?.at ?? around(apron, 2)[0];
    }
    taken.push(sign);
    const price = {
      at: sign, yaw: yawOf(k.price?.facing ?? streetAt(streets, sign)?.dir ?? [1, 0]),
      height: k.price?.height ?? 6.2, width: k.price?.width ?? 2.4, monument: !!k.price?.monument,
      prices: k.price?.prices ?? ['3.19', '3.89'],
    };

    const fixtures: Station['fixtures'] = [];
    const parked = ([x, z]: XZ) => (k.stalls ?? []).some(({ from, to, depth }) => {
      const l = dist(from, to), tx = (to[0] - from[0]) / l, tz = (to[1] - from[1]) / l, u = (x - from[0]) * tx + (z - from[1]) * tz, v = ((z - from[1]) * tx - (x - from[0]) * tz) * Math.sign(depth);
      return u > -1 && u < l + 1 && v > -1 && v < Math.abs(depth) + 1;
    });
    let air = k.air ? settle(k.air.at, (p) => offRoad(p, 0.6), 6) : undefined;
    if (!air) {
      let cost = Infinity;
      for (const p of around(apron, -1)) {
        const q = dist(p, c) - (streetAt(streets, p)?.gap ?? 0) * 0.5;
        if (q < cost && !inRing(roof, ...p) && !parked(p) && clearSpot(n, apron, lanes, taken, p, 0.8, true)) { cost = q; air = p; }
      }
      air ??= around(apron, 1.5).find((p) => clearSpot(n, apron, lanes, taken, p, 0.6, false)) ?? around(apron, -1)[0];
    }
    taken.push(air);
    fixtures.push({ kind: 'air', at: air, yaw: yawOf(k.air?.facing ?? [c[0] - air[0], c[1] - air[1]]) });
    const dressed = !!store && authored(store.id), front = fronted(id);
    for (const e of k.extras ?? []) if (!(e.unless === 'front' && front) && !(e.unless === 'store' && dressed)) { fixtures.push({ kind: e.kind, at: e.at, yaw: yawOf(e.facing) }); taken.push(e.at); }
    if (!k.extras && store && b && !dressed && !front) for (const kind of ['ice', 'propane'] as const) {
      const s = byStore(store, c, kind, taken, n, b.at);
      if (s) { fixtures.push({ kind, ...s }); taken.push(s.at); }
    }

    out.push({
      id, name, look, canopy: mapped?.id, store: store?.id, roof, under, top, islands, lanes, apron,
      surface: k.surface ?? 'concrete', signs: letterSigns(signsOf(roof, n, k.faces), { id, canopy: mapped?.id, look, roof, depth: top - under, toward: price.at, shut: (p) => built(n, ...p) }), price, fixtures, stalls: k.stalls ?? [],
    });
  }
  return out;
}
