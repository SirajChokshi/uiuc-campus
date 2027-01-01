import { exactDoor } from './storefronts/exact-bays.ts';
import { entranceSigns } from './storefronts/entrance.ts';
import { drawnSigns } from './storefronts/art.ts';
import { onlyDecals } from './storefronts/decal-fit.ts';
import { fuelSigns } from './storefronts/fuel.ts';
import { arcadeSigns } from './storefronts/world-harvest.ts';
import type { Area, Bounds, Building, Business, Entrance, Polygon, Prop, Road, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, SpatialHash, yawForward, yawFromDir, type Geo } from '../../core/geo.ts';
import { clearAround, mapped, ROOM, wider, type Standing } from './standing.ts';
import { normalize } from './brands.ts';
import { toEntranceSide } from './sideentry.ts';
import { bladeU, controlsOf, extraControls, PLACED, SUPPRESSED, type Controls } from './controls.ts';
import { siteGardens } from './garden-site.ts';
import { longestWall } from './storefronts/titan-games.ts';
import { adoptable, entranceWall, oneWallEach } from './onedoor.ts';
import { describeGate, describeHost, shellTop, straySigns, type Gate, type Host } from './host.ts';
import { parseHours, type Hours } from './hours.ts';
import { unlisted } from './realism/hero-tenants.ts';
import { detailFor, extraStyle, FOOD, freshen, furnish, overridden, shopHeight, stated, styleFor, VARIANTS, type Detail, type ExtraSign, type Style } from './style.ts';
import { TRUCK, TruckSites, type Site, type TruckSpot } from './trucks.ts';
import { clamp, lazy, mulberry, hashStr } from './util.ts';
import { seatSigns, type Seat, type SignWall } from './seat.ts';

export interface Wall {
  ox: number; oz: number; tx: number; tz: number; nx: number; nz: number;
  len: number;
  top: number;
  score: number;
  road?: string;
  convexL: boolean; convexR: boolean;
  entrances: number[];
  gates?: number[];
  ground?: number;
  doors?: (Gate & { e: Entrance; taken?: boolean })[];
  main?: number;
}

export type FrontMode = 'full' | 'office' | 'wall' | 'directory' | 'kiosk';

export interface Frontage {
  id: string;
  business: Business;
  building?: Building;
  style: Style;
  hours: Hours;
  mode: FrontMode;
  ox: number; oz: number;
  tx: number; tz: number; nx: number; nz: number;
  width: number;
  y: number; lowY: number;
  top: number;
  door: number;
  doorWidth?: number;
  authored?: boolean;
  doorNth?: number;
  yaw: number;
  clear: number;
  abutL: boolean; abutR: boolean;
  nearby: Prop[];
  index: number;
  detail: Detail;
  side?: boolean;
  back?: number;
  storey?: number;
  height?: number;
  arch?: string;
  stand?: boolean;
  truck?: TruckSpot['kind'];
  variant?: number;
  bladeLeft?: boolean;
  bladeIn?: number;
  hemL?: number; hemR?: number;
  post?: [number, number];
  replacedPost?: boolean;
  ctl?: Controls;
  carrier?: Carrier;
  seat?: Seat;
  extras?: Extra[];
  claimed?: boolean;
}

export interface Extra { style: Style; ctl: Controls; carrier?: Carrier; u?: number }

export interface Carrier {
  ox: number; oz: number; tx: number; tz: number; nx: number; nz: number; len: number; mid: number;
  ground: number; lo: number; hi: number; y?: number;
  edge: boolean;
}

export interface LayoutWorld {
  geo: Geo;
  businesses: Business[];
  areas?: Area[];
  props?: Prop[];
  groundY?: (x: number, z: number) => number;
  entrances?: (b: Building) => Entrance[];
  seed?: number;
  landmark?: (b: Building) => boolean;
  hero?: (b: Building) => boolean;
  owns?: (id: string, b?: Building) => boolean | 'outright';
  details?: Record<string, Detail>;
  groundFloor?: (b: Building, at: Span, all: Span[], reach: number) => GroundFloor | undefined;
  signWall?: (b: Building, at: Span, all: Span[], lo: number, hi: number) => SignWall | undefined;
  later?: boolean;
  standing?: (x: number, z: number, r: number) => Standing[] | undefined;
  site?: (x: number, z: number, r: number) => Site;
}

const RANK: Record<string, number> = { primary: 10, secondary: 9.5, tertiary: 8.5, residential: 7, busway: 5, cycleway: 2.5, footway: 2.5, path: 1.5, service: 1.5 };
const INSTITUTIONAL = /academic|library|dorm|stadium|arena|dining|religious|universit|research|hospital|school|lab/;
const blocksFront = (r: Road) => !r.tunnel && !r.bridge && (isDrivable(r) || r.kind === 'cycleway' || r.kind === 'rail');
const CANOPY = /canopy|^roof$|carport|shelter|gazebo/i;
const ON_FACE = 0.6;
const MIN_W = 3.4, HARD_MIN = 2.6;

const keys = new Map<string, string>();
export function streetKey(s: string | undefined): string {
  if (!s) return '';
  let k = keys.get(s);
  if (k === undefined) keys.set(s, (k = keyOf(s)));
  return k;
}
function keyOf(s: string): string {
  let t = normalize(s.split(',')[0]);
  t = t.replace(/\b(suite|ste|apt|unit|room|rm|fl|floor)\b.*$/, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(\d+[a-z]?\s+)+/, '').replace(/^(north|south|east|west|n|s|e|w)\s+/, '');
  t = t.replace(/\b(street|st|avenue|ave|av|road|rd|drive|dr|boulevard|blvd|lane|ln|parkway|pkwy|court|ct|place|pl|way|circle|cir)\b$/, '').trim();
  const ord: Record<string, string> = { first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th' };
  return ord[t] ?? t;
}

interface Edge { ax: number; az: number; bx: number; bz: number; top: number; convexA: boolean; convexB: boolean }

function simplify(ring: XZ[]): XZ[] {
  const pts = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  const n = pts.length;
  if (n < 4) return pts;
  const dev = (a: XZ, b: XZ, c: XZ) => {
    const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1e-6;
    const along = ((b[0] - a[0]) * dx + (b[1] - a[1]) * dz) / (l * l);
    return along > 0 && along < 1 ? Math.abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / l : Infinity;
  };
  let s0 = 0, worst = -1;
  for (let i = 0; i < n; i++) { const d = dev(pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n]); if (d > worst) { worst = d; s0 = i; } }
  const P = (i: number) => pts[(s0 + i) % n], out: XZ[] = [P(0)];
  let a = 0;
  for (let i = 1; i < n; i++) {
    let ok = true;
    for (let k = a + 1; k <= i && ok; k++) ok = dev(P(a), P(k), P(i + 1)) < 0.1;
    if (!ok) { out.push(P(i)); a = i; }
  }
  return out.length >= 3 ? out : pts;
}

function ringEdges(ring0: XZ[], top: number): Edge[] {
  let ring = simplify(ring0);
  if (ring.length < 3) return [];
  if (ringArea(ring) > 0) ring = [...ring].reverse();
  const n = ring.length;
  const convex = (i: number) => {
    const a = ring[(i + n - 1) % n], b = ring[i], c = ring[(i + 1) % n];
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0;
  };
  return ring.map((a, i) => { const b = ring[(i + 1) % n]; return { ax: a[0], az: a[1], bx: b[0], bz: b[1], top, convexA: convex(i), convexB: convex((i + 1) % n) }; });
}

export function pack(centers: number[], widths: number[], len: number): number[] {
  const off: number[] = [];
  let acc = 0;
  for (const w of widths) { off.push(acc); acc += w; }
  const blocks: { sum: number; n: number }[] = [];
  centers.forEach((c, i) => {
    blocks.push({ sum: c - widths[i] / 2 - off[i], n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
      if (a.sum / a.n <= b.sum / b.n) break;
      a.sum += b.sum; a.n += b.n; blocks.pop();
    }
  });
  const out: number[] = [];
  const hi = Math.max(0, len - acc);
  for (const b of blocks) for (let k = 0; k < b.n; k++) out.push(clamp(b.sum / b.n, 0, hi) + off[out.length]);
  return out;
}

export interface Span { center: XZ; yaw: number; width: number }
export interface GroundFloor { top: number; marked: boolean; sill?: number; ledge?: number; porch?: number; eave?: number }

const LOWEST = 3.3, LOWEST_BARE = 2.8;
export function fitted(H: number, g: GroundFloor, y: number, bandless = false): number | undefined {
  const line = g.top - y, over = H - line, sill = (g.sill ?? Infinity) - y, ledge = (g.ledge ?? Infinity) - y;
  if (g.eave !== undefined) {
    const under = Math.max(3, g.eave - y - 0.25);
    return H - under >= 0.1 ? under : undefined;
  }
  if (over <= 0.15 || line < 2.3) return;
  if (H - sill <= 0.1 && H <= ledge && over <= (g.marked ? 0.7 : 0.8)) {
    const under = Math.max(LOWEST, sill - 0.45);
    return H - under >= 0.1 && !(g.porch !== undefined && g.porch - y > under - 1) ? under : undefined;
  }

  const least = bandless ? Math.max(LOWEST_BARE, Math.min(LOWEST, sill - 0.45)) : LOWEST;
  const to = Math.max(least, Math.min(line - 0.08, ledge - 0.08));
  if (g.porch !== undefined && g.porch - y > to - 1) return;
  return H - to >= 0.2 ? to : undefined;
}

interface Slot { f: Pending; s: number; w: number }
interface Pending { b: Business; at: XZ; style: Style; detail: Detail; level: number; mode: FrontMode; yaw?: number; street: string; want: number; fixed: boolean; inner: boolean; side?: boolean; seg?: number[]; own?: Wall; on?: Wall; ctl: Controls; turned?: Wall }

const validSeg = (s: unknown): s is number[] => Array.isArray(s) && s.length === 4 && s.every(Number.isFinite) && Math.hypot(s[2] - s[0], s[3] - s[1]) > 1.5;

export function doorShare(openings: string | undefined, near?: number): number | undefined {
  if (typeof openings !== 'string') return undefined;
  let t = 0;
  const doors: number[] = [];
  for (const tok of openings.trim().split(/\s+/)) {
    const m = /^([a-zA-Z])(\d*\.?\d*)$/.exec(tok); if (!m) continue;
    const isDoor = /^d/i.test(m[1]), w = (isDoor && m[1] === 'D' ? 1.5 : 1) * (Number(m[2]) || 1);
    if (isDoor) doors.push(t + w / 2);
    t += w;
  }
  if (!doors.length || t <= 0) return undefined;
  return doors.map((d) => d / t).reduce((p, q) => (near !== undefined && Math.abs(q - near) < Math.abs(p - near) ? q : p));
}
export class Layout {
  readonly fronts: Frontage[] = [];
  private w: LayoutWorld;
  private ground: (x: number, z: number) => number;
  private parking = new SpatialHash<Area>(64);
  private props = new SpatialHash<Prop>(16);
  private walls = new Map<string, Wall[]>();
  private upperFrom = 1;
  private kiosks: XZ[] = [];

  constructor(w: LayoutWorld) {
    this.w = w;
    this.ground = w.groundY ?? ((x, z) => w.geo.height(x, z));
    for (const a of w.areas ?? []) if ((a.kind === 'parking' || a.kind === 'plaza') && a.polygon?.[0]?.length) this.parking.insert(a, boundsOf(a.polygon[0]));
    const put = (p: Prop) => this.props.insert(p, { minX: p.at[0], maxX: p.at[0], minZ: p.at[1], maxZ: p.at[1] });
    const cells = new Set<string>();
    for (const b of w.businesses) if (Array.isArray(b?.at)) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add(`${Math.floor(b.at[0] / 64) + i},${Math.floor(b.at[1] / 64) + j}`);
    const relevant = (x: number, z: number) => cells.has(`${Math.floor(x / 64)},${Math.floor(z / 64)}`);
    for (const p of w.props ?? []) {
      if (!p || /crossing|crosswalk/.test(p.kind)) continue;
      if (Array.isArray(p.points) && p.points.length > 1) {
        for (let i = 0; i + 1 < p.points.length; i++) {
          const [ax, az] = p.points[i], [bx, bz] = p.points[i + 1];
          if (!relevant(ax, az) && !relevant(bx, bz)) continue;
          const n = Math.min(200, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8));
          for (let k = 0; k <= n; k++) put({ id: p.id, kind: 'barrier', radius: 0.4, at: [ax + ((bx - ax) * k) / (n || 1), az + ((bz - az) * k) / (n || 1)] });
        }
      } else if (Array.isArray(p.at) && relevant(p.at[0], p.at[1])) put(p);
    }
  }

  private cells = new Map<number, { o: Building; box: Bounds; low: boolean; polys: Polygon[] }[]>();
  private blocked(x: number, z: number, self: Building) {
    const i = Math.floor(x / 16), j = Math.floor(z / 16), k = i * 65536 + j;
    let cell = this.cells.get(k);
    if (!cell) {
      cell = [];
      for (const o of this.w.geo.buildingsNear(i * 16 + 8, j * 16 + 8, 0)) {
        const polys = o.parts?.length ? this.hostInfo(o).masses.map((p) => p.polygon) : [o.polygon], box = boundsOf(polys.length === 1 ? polys[0][0] : polys.flatMap((p) => p[0]));
        if (box.maxX < i * 16 || box.minX > i * 16 + 16 || box.maxZ < j * 16 || box.minZ > j * 16 + 16) continue;
        cell.push({ o, box, low: (o.height < 2.2 && o.height > 0.5) || CANOPY.test(o.kind ?? ''), polys });
      }
      this.cells.set(k, cell);
    }
    for (let n = 0; n < cell.length; n++) {
      const { o, box, low, polys } = cell[n];
      if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ || (low && o !== self)) continue;
      for (let m = 0; m < polys.length; m++) if (inPolygon(polys[m], x, z)) return true;
    }
    return false;
  }
  private hosts = new Map<Building, Host>();
  private tenanted = new Set<string>();
  private names = new Map<string, unknown[]>();
  hostInfo(b: Building) { let h = this.hosts.get(b); if (!h) this.hosts.set(b, (h = describeHost(b, this.tenanted.has(b.id)))); return h; }

  private split(b: Building, found: Wall[], g: Pending[], institutional: boolean): Wall[] {
    const out: Wall[] = [], shops = g.filter((p) => (p.mode === 'full' || p.mode === 'office') && !p.level);
    const total = shops.filter((p) => !p.side).reduce((t, p) => t + p.want, 0);
    const alone = shops.filter((p) => !p.side).length === 1 && g.filter((p) => !p.side && !p.inner && !p.level).length === 1;
    for (const wall of found) {
      const keep: [number, number][] = [];
      for (const d of wall.doors ?? []) {
        if (d.keep <= 0) continue;
        const soft = d.kind !== 'garage' || shops.some((p) => p.ctl.exact && p.seg);
        const inside = soft && shops.some((p) => {
          if (p.yaw !== undefined) { const [fx, fz] = yawForward(p.yaw); if (fx * wall.nx + fz * wall.nz < 0.8) return false; }
          const dx = p.at[0] - wall.ox, dz = p.at[1] - wall.oz, u = dx * wall.tx + dz * wall.tz, v = Math.abs(dx * wall.nx + dz * wall.nz);
          const whole = alone && !p.side && !institutional && p.mode === 'full' && p.detail.kind === 'whole_building' && (d.kind === 'canopy' || d.kind === 'awning') && d.keep < 3
            && !wall.doors!.some((o) => o !== d && o.keep > 0) && !!(p.b as { detail?: Detail }).detail && (!!p.seg || (!!d.e.inferred && !p.fixed));
          if (alone && !institutional && p.mode === 'full' && !p.seg && !p.fixed && !p.side && v < 8 && adoptable(b, wall, d)) return true;
          if (v > (p.seg ? (whole ? 8 : 2.5) : 4) || Math.abs(u - d.at) > p.want / 2 + 1) return false;
          if (d.kind === 'garage') return !!(p.ctl.exact && p.seg);
          if (whole) return true;
          if (p.seg || d.kind === 'flush' || (p.turned === wall && d.at === wall.main)) return true;
          if (institutional || !d.e.inferred || p.mode !== 'full') return false;
          const lo = u - p.want / 2, hi = u + p.want / 2, room = Math.max(d.at - d.keep - Math.max(0, lo), Math.min(wall.len, hi) - d.at - d.keep);
          return wall.len - 2 * d.keep < total * 0.9 || room < p.want * 0.45;
        });
        d.taken = inside;
        if (!inside) keep.push([d.at - d.keep, d.at + d.keep]);
      }
      if (!keep.length) { out.push(wall); continue; }
      let a = 0;
      const pieces: [number, number][] = [];
      for (const [k0, k1] of keep.sort((p, q) => p[0] - q[0])) { if (k0 - a >= 3) pieces.push([a, k0]); a = Math.max(a, k1); }
      if (wall.len - a >= 3) pieces.push([a, wall.len]);
      for (const [p0, p1] of pieces) {
        const doors = wall.doors!.filter((d) => d.at >= p0 && d.at <= p1).map((d) => ({ ...d, at: d.at - p0 }));
        const part: Wall = { ...wall, ox: wall.ox + wall.tx * p0, oz: wall.oz + wall.tz * p0, len: p1 - p0, convexL: p0 === 0 && wall.convexL, convexR: p1 === wall.len && wall.convexR, doors, main: wall.main === undefined ? undefined : wall.main - p0, entrances: doors.map((d) => d.at), gates: wall.doors!.filter((d) => !d.taken && d.keep > 0).map((d) => d.at - p0) };
        this.streets.set(part, this.streets.get(wall)!); out.push(part);
      }
    }
    return out.length ? out : found.map((w) => ({ ...w, doors: w.doors?.map((d) => ({ ...d, taken: true })) })).map((w, i) => { this.streets.set(w, this.streets.get(found[i])!); return w; });
  }

  wallsOf(b: Building): Wall[] {
    let res = this.walls.get(b.id);
    if (res) return res;
    res = [];
    this.walls.set(b.id, res);
    const info = this.hostInfo(b);
    const bb = boundsOf(b.polygon[0]), [cx, cz] = [(bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2];
    const reach = Math.hypot(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2 + 90;
    const segs = this.roadSegs(cx, cz, reach);
    let ents: Entrance[] = [];
    try { ents = this.w.entrances?.(b) ?? b.entrances ?? []; } catch { ents = b.entrances ?? []; }

    const mainE = ents.find((e) => e?.main) ?? ents[0];
    const massOf = info.masses;
    for (const [mi, e] of massOf.flatMap((p, i) => ringEdges(p.polygon[0], p.top).map((e) => [i, e] as const))) {
      const L = Math.hypot(e.bx - e.ax, e.bz - e.az);
      if (L < HARD_MIN) continue;
      const tx = (e.bx - e.ax) / L, tz = (e.bz - e.az) / L, nx = -tz, nz = tx;
      const step = 1, n = Math.max(2, Math.ceil(L / step));
      let start = -1;
      for (let i = 0; i <= n; i++) {
        const s = ((i + 0.5) / n) * L, px = e.ax + tx * s, pz = e.az + tz * s;
        const free = i < n && !this.blocked(px + nx * 0.6, pz + nz * 0.6, b) && !this.blocked(px + nx * 2.2, pz + nz * 2.2, b);
        if (free && start < 0) start = i;
        if (!free && start >= 0) {
          const s0 = (start / n) * L, s1 = (i / n) * L;
          if (s1 - s0 >= HARD_MIN) {
            const wall: Wall = { ox: e.ax + tx * s0, oz: e.az + tz * s0, tx, tz, nx, nz, len: s1 - s0, top: e.top, score: 0, convexL: start === 0 ? e.convexA : false, convexR: i === n ? e.convexB : false, entrances: [] };
            this.rate(wall, b, segs);
            wall.ground = info.sideGround(massOf[mi], nx, nz);
            for (const en of (ents ?? []).slice(0, 24)) {
              if (!en?.at) continue;
              const dx = en.at[0] - wall.ox, dz = en.at[1] - wall.oz, u = dx * tx + dz * tz, d = dx * nx + dz * nz;
              const [fx, fz] = Number.isFinite(en.yaw) ? yawForward(en.yaw) : [nx, nz];
              if (u > -0.5 && u < wall.len + 0.5 && Math.abs(d) < 3.5 && fx * nx + fz * nz > 0.3) {
                const x = wall.ox + tx * u, z = wall.oz + tz * u, rd = this.w.geo.nearestRoad(x, z, 15);
                const clear = rd && (rd.x - x) * nx + (rd.z - z) * nz >= 0 ? Math.max(0.5, rd.dist - rd.road.width / 2) : 20;
                const gate = { ...describeGate(b, info, en, en === mainE, wall.len, u, clear, e.top), e: en };
                wall.entrances.push(gate.at);
                (wall.doors ??= []).push(gate);
                if (en === mainE) wall.main = gate.at;
              }
            }
            if (wall.entrances.length) wall.score += 1.5;
            res.push(wall);
          }
          start = -1;
        }
      }
    }
    longestWall(b, res);
    oneWallEach(res);
    if (!res.length) {
      const e = ringEdges(b.polygon[0], b.height).sort((p, q) => Math.hypot(q.bx - q.ax, q.bz - q.az) - Math.hypot(p.bx - p.ax, p.bz - p.az))[0];
      if (e) {
        const L = Math.hypot(e.bx - e.ax, e.bz - e.az) || 1, tx = (e.bx - e.ax) / L, tz = (e.bz - e.az) / L;
        res.push({ ox: e.ax, oz: e.az, tx, tz, nx: -tz, nz: tx, len: Math.max(L, 2), top: e.top, score: 0, convexL: e.convexA, convexR: e.convexB, entrances: [] });
      }
    }
    return res;
  }

  private roadSegs(cx: number, cz: number, r: number) {
    const out: { r: Road; ax: number; az: number; bx: number; bz: number; rank: number }[] = [];
    for (const h of this.w.geo.roadsNear(cx, cz, r)) {
      const road = h.road;
      let rank = RANK[road.kind] ?? 0;
      if (!rank || road.tunnel || road.bridge || (road.layer ?? 0) < 0) continue;
      const hw = road.tags?.highway, svc = road.tags?.service;
      if (hw === 'pedestrian' || hw === 'living_street') rank = 7.5;
      else if (road.kind === 'footway' && road.name) rank = 5;
      if (road.tags?.footway === 'crossing') continue;
      if (road.kind === 'service' && (road.name || (svc === undefined && road.width >= 6))) rank = 3.5;
      if (svc === 'driveway' || svc === 'drive-through') rank = 0.5;
      for (let i = 0; i + 1 < road.points.length; i++) {
        const [ax, az] = road.points[i], [bx, bz] = road.points[i + 1];
        if (Math.max(ax, bx) < cx - r || Math.min(ax, bx) > cx + r || Math.max(az, bz) < cz - r || Math.min(az, bz) > cz + r) continue;
        out.push({ r: road, ax, az, bx, bz, rank });
      }
    }
    return out;
  }

  private rate(w: Wall, b: Building, segs: ReturnType<Layout['roadSegs']>) {
    const hits = new Map<Road, { d: number; rank: number }>();
    for (const f of w.len > 12 ? [0.2, 0.5, 0.8] : [0.5]) {
      const px = w.ox + w.tx * w.len * f, pz = w.oz + w.tz * w.len * f;
      for (const s of segs) {
        const ex = s.bx - s.ax, ez = s.bz - s.az, den = w.nx * ez - w.nz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const qx = s.ax - px, qz = s.az - pz;
        const d = (qx * ez - qz * ex) / den, u = (qx * w.nz - qz * w.nx) / den;
        if (d < -1 || d > 90 || u < -0.02 || u > 1.02) continue;
        const cos = Math.abs(den) / (Math.hypot(ex, ez) || 1);
        const rank = s.rank * (0.55 + 0.45 * cos);
        const prev = hits.get(s.r);
        if (!prev || d < prev.d) hits.set(s.r, { d: Math.max(0, d), rank });
      }
    }
    let best = 0;
    for (const [road, h] of hits) {
      let sc = h.rank - h.d * 0.09;
      if (sc <= best) continue;
      const px = w.ox + w.tx * w.len / 2, pz = w.oz + w.tz * w.len / 2;
      for (let d = 3; d < h.d; d += 4) if (this.blocked(px + w.nx * d, pz + w.nz * d, b)) { sc -= 6; break; }
      if (sc > best) { best = sc; w.road = road.name; }
    }
    const mx = w.ox + w.tx * w.len / 2, mz = w.oz + w.tz * w.len / 2;
    for (const a of this.parking.query(mx + w.nx * 12, mz + w.nz * 12)) if (inPolygon(a.polygon, mx + w.nx * 12, mz + w.nz * 12)) { best = Math.max(best, a.kind === 'plaza' ? 6 : 3.5); break; }
    const named = new Set<string>();
    for (const [road, h] of hits) if (road.name && h.d < 70) named.add(streetKey(road.name));
    this.streets.set(w, named);
    w.score = best;
  }
  private streets = new Map<Wall, Set<string>>();

  clearance(ox: number, oz: number, tx: number, tz: number, nx: number, nz: number, width: number, b: Building | undefined): number {
    const lanes = clamp(Math.ceil(width / 3), 3, 8), res: number[] = [];
    const near = this.w.geo.roadsNear(ox + (tx * width) / 2 + nx * 5, oz + (tz * width) / 2 + nz * 5, width / 2 + 20, blocksFront).some((h) => h.dist < h.road.width / 2 + width / 2 + 8);
    for (let i = 0; i <= lanes; i++) {
      const m = Math.min(1, width * 0.15), s = m + ((width - 2 * m) * i) / lanes, px = ox + tx * s, pz = oz + tz * s;
      let min = 10;
      for (let d = 0.5; d < 10; d += 0.5) {
        const x = px + nx * d, z = pz + nz * d;
        const inside = b ? this.blocked(x, z, b) : !!this.w.geo.buildingAt(x, z);
        if (inside || (near && this.w.geo.roadsNear(x, z, 14, blocksFront).some((h) => h.dist < h.road.width / 2 + 0.2 && !(h.road.kind === 'service' && Math.abs(h.dx * nx + h.dz * nz) > 0.8)))) { min = d - 0.5; break; }
      }
      res.push(min);
    }
    res.sort((p, q) => p - q);
    return Math.max(0, res[0] < 1 && res[1] > 3 && lanes > 3 ? res[1] : res[0]);

  }

  private host(b: Business): Building | undefined {
    const g = this.w.geo;
    const own = b.buildingId !== undefined && b.buildingId !== null ? g.buildings.get(b.buildingId) : undefined;
    if (own && !CANOPY.test(own.kind ?? '')) return own;
    const at = g.buildingAt(b.at[0], b.at[1]);
    if (at && !CANOPY.test(at.kind ?? '')) return at;
    let best: Building | undefined, bd = 15;
    for (const o of g.buildingsNear(b.at[0], b.at[1], 15)) {
      if (CANOPY.test(o.kind ?? '')) continue;
      const r = o.polygon[0];
      for (let i = 0; i < r.length; i++) {
        const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], ex = bx - ax, ez = bz - az;
        const t = clamp(((b.at[0] - ax) * ex + (b.at[1] - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
        const d = Math.hypot(b.at[0] - ax - ex * t, b.at[1] - az - ez * t) + (o.height < 2.5 ? 10 : 0);
        if (d < bd) { bd = d; best = o; }
      }
    }
    return best;
  }

  private researched(b: Business): Detail | undefined {
    const d = this.w.details?.[b.id];
    if (d && Array.isArray(d.at)) {
      const far = Math.hypot(d.at[0] - b.at[0], d.at[1] - b.at[1]);
      if (far > 150 || (far > 60 && normalize(d.n ?? '') !== normalize(b.name ?? ''))) return undefined;
    }
    return d;
  }

  run(): Frontage[] {
    const list = this.w.businesses.filter((b) => b && Array.isArray(b.at) && Number.isFinite(b.at[0]) && Number.isFinite(b.at[1]) && (b.name || b.brand)).map((b) => freshen(b, this.researched(b)));
    const levels = list.filter((b) => b.level !== undefined && b.level !== null).map((b) => Number(b.level)).filter(Number.isFinite);
    if (levels.length > 5 && levels.length === list.length && !list.some((b) => b.storefront) && !levels.some((l) => l <= 0)) this.upperFrom = 2;
    for (const b of this.w.businesses) if (b?.buildingId && !(b.level && b.level > 0) && !/interior|upper|basement|mobile|kiosk/.test(b.storefront ?? '')) this.tenanted.add(b.buildingId);
    for (const b of list) if (b.buildingId) { const l = this.names.get(b.buildingId) ?? []; l.push(b.name, b.brand, b.sign?.text); this.names.set(b.buildingId, l); }
    const groups = new Map<Building, Pending[]>(), loose: Pending[] = [];
    const join = (host: Building, p: Pending) => { const g = groups.get(host); if (g) g.push(p); else groups.set(host, [p]); };
    for (const b of list) {
      const detail = detailFor(b, this.researched(b));
      const style = furnish(styleFor(b, mulberry(hashStr(`${b.id}|${b.name}`) ^ (this.w.seed ?? 0)), detail), b, detail);
      const host = detail.kind === 'mobile' ? undefined : this.host(b), lv = Number(b.level ?? 0);
      let level = Number.isFinite(lv) && lv >= this.upperFrom ? Math.round(lv - this.upperFrom + 1) : 0;
      if (detail.kind === 'upper_floor' && !level) level = 1;
      if (detail.kind === 'street' || detail.kind === 'whole_building') level = 0;
      const p: Pending = { b, at: b.at, style, detail, level, mode: 'full', yaw: Number.isFinite(b.yaw) ? b.yaw : undefined, street: streetKey(typeof b.address === 'string' ? b.address : undefined), want: style.width, fixed: false, inner: detail.kind === 'interior', ctl: controlsOf(b, detail) };
      if (p.inner && Array.isArray(detail.entrance) && Math.hypot(detail.entrance[0] - b.at[0], detail.entrance[1] - b.at[1]) < 120) p.at = detail.entrance;
      if (Number(detail.w) > 1.5) { p.want = clamp(Number(detail.w), 2.6, 60); p.fixed = true; }
      if (validSeg(detail.front)) {
        const [x0, z0, x1, z1] = (p.seg = detail.front), l = Math.hypot(x1 - x0, z1 - z0);
        p.at = [(x0 + x1) / 2, (z0 + z1) / 2]; p.want = l; p.fixed = true;
        if (p.yaw === undefined || (overridden(b, 'detail.front') && !overridden(b, 'yaw'))) p.yaw = yawFromDir(-(z1 - z0), x1 - x0);
      }
      const claim = this.w.owns?.(b.id, host), whole = claim === 'outright' && !!host;
      const own = whole || p.ctl.form === 'none' || (!p.ctl.form && !p.ctl.mount && !!claim)
        || (!!host && !!this.w.hero?.(host) && unlisted(b, detail, p.ctl, { level, surveyed: !!p.seg, landmark: !!host.landmark || !!this.w.landmark?.(host) }));
      if (own) p.ctl = SUPPRESSED;
      if (!host) { p.mode = 'kiosk'; loose.push(p); continue; }
      if (own) {
        const walls = this.wallsOf(host), gate = (p.inner || p.level) && !validSeg(detail.front) && !Array.isArray(detail.entrance) ? walls.find((w) => w.main !== undefined) : undefined;
        if (gate) { p.at = frontPoint(gate, gate.main!, 0); p.yaw = yawFromDir(gate.nx, gate.nz); p.want = 3; }
        this.anchor(p, host, walls);
        if (whole) this.fronts[this.fronts.length - 1].claimed = true;
        continue;
      }
      join(host, p);
      if (Array.isArray(detail.sides)) for (const [i, seg] of detail.sides.slice(0, 2).entries()) if (validSeg(seg)) {
        const [x0, z0, x1, z1] = seg;
        const over = Array.isArray(detail.sideDetail) && detail.sideDetail[i] && typeof detail.sideDetail[i] === 'object' ? detail.sideDetail[i] : null;
        const bladed = !!over && (over.blade !== undefined || over.bladeAt !== undefined || over.mount === 'blade');
        const sd: Detail = { ...detail };
        for (const k of PLACED) delete sd[k];

        const ownBand = detail.fascia === false && detail.mount !== 'window' && over?.band !== undefined && over.mount === undefined;
        if (!ownBand && (detail.fascia === false || ['door', 'window', 'awning', 'blade'].includes(String(detail.mount)))) sd.mount = detail.mount === 'awning' ? 'awning' : 'window';
        let ss: Style = { ...style, vertical: undefined };
        if (over) {
          Object.assign(sd, over);
          const sb = { ...b, detail: { ...(b as Business & { detail?: Detail }).detail, ...over }, sign: { ...b.sign }, provenance: { ...b.provenance, overridden: [...(b.provenance?.overridden ?? [])] } };
          const reword = typeof over.text === 'string' && !!over.text.trim() && !over.runs;
          if (reword) { delete sd.runs; delete (sb.detail as Detail).runs; }
          if (typeof over.text === 'string' && over.text.trim()) { sb.sign.text = over.text; sb.provenance.overridden.push('sign.text'); }
          sb.detail.bladeAt = sd.bladeAt;
          ss = furnish(styleFor(sb, mulberry(hashStr(`${b.id}|${b.name}`) ^ (this.w.seed ?? 0)), sd), sb, sd);
        }
        join(host, { ...p, detail: sd, ctl: ownBand ? { ...controlsOf(b, sd, over), onBand: true } : controlsOf(b, sd, over), seg, at: [(x0 + x1) / 2, (z0 + z1) / 2], want: Math.hypot(x1 - x0, z1 - z0), yaw: yawFromDir(-(z1 - z0), x1 - x0), side: true, fixed: true, style: { ...ss, patio: over?.patio === true || !!sd.patioAt, board: false, blade: bladed ? ss.blade : 'none', planters: false } });
      }
    }
    for (const [host, g] of groups) {
      const n = this.fronts.length;
      this.layoutBuilding(host, g);
      if (g.some((p) => p.own)) trimOverlaps(this.fronts.slice(n));
    }
    this.settle();
    for (const f of this.fronts) if (f.ctl && f.building && f.mode !== 'directory') {
      f.carrier ??= this.carry(f, f.ctl);
      const more = f.detail.extraSigns;
      if (f.ctl !== SUPPRESSED && Array.isArray(more)) f.extras = more.filter((x) => x && typeof x === 'object').slice(0, 16).map((x) => this.extra(f, x));
    }
    drawnSigns(this.fronts, SUPPRESSED);
    fuelSigns(this.fronts, SUPPRESSED, (f, x) => this.extra(f, x));
    entranceSigns(this.fronts, SUPPRESSED, (b) => this.wallsOf(b), (x, z) => this.ground(x, z), (f, x) => this.extra(f, x));
    arcadeSigns(this.fronts);
    reconcile(this.fronts);
    if (this.w.signWall) seatSigns(this.fronts.filter((f) => f.building && !f.building.landmark && !this.w.landmark?.(f.building)), this.w.signWall, heightOf(this.w), !!this.w.later, this.spans);
    for (const [host, g] of groups) if (g.some((p) => p.on)) joinCorners(this.fronts.filter((f) => f.building === host && isShop(f)));
    for (const f of this.fronts) if (f.bladeLeft !== undefined && f.ctl?.bladeAt === undefined && f.top < 4.2 && f.width >= 4) {
      const [x, z] = frontPoint(f, f.bladeLeft ? -1 : f.width + 1, -1.5);
      if (this.w.geo.buildingsNear(x, z, 1).some((o) => o.id !== f.building?.id && (o.baseY ?? 0) + o.height > f.y + f.top + 1 && inPolygon(o.polygon, x, z))) f.bladeIn = Math.min(1.2, f.width * 0.2);
    }
    for (const p of loose) this.kiosk(p);
    siteGardens(this.fronts, this.w, (x, z, r) => this.props.query(x, z, r));
    return this.fronts;
  }

  private spans = new Map<string, Span[]>();
  private settle() {
    const span = (f: Frontage): Span => ({ center: frontPoint(f, f.width / 2, 0), yaw: f.yaw, width: f.width });
    const lead = new Set<string>(), spans = new Map<string, Span[]>();
    for (const f of this.fronts) if (!f.side && !lead.has(f.id)) {
      lead.add(f.id);
      if (f.building && isShop(f) && f.width > 0) (spans.get(f.building.id) ?? spans.set(f.building.id, []).get(f.building.id)!).push(span(f));
    }
    for (const f of this.fronts) {
      if (!f.building || !isShop(f)) continue;
      const c = f.ctl ?? {};
      if (c.squat) { f.height = f.top - 0.04; continue; }
      if (c.sized) { f.height = clamp(Math.min(f.top - 0.12, Math.max(3.2, Number(f.detail.h))), 2.6, 5); continue; }
      if (!this.w.groundFloor || f.building.landmark || this.w.landmark?.(f.building)) continue;
      const more = Array.isArray(f.detail.extraSigns) && f.detail.extraSigns.some((x) => x?.signY !== undefined);
      if (((c.h || c.y !== undefined || more) && !onlyDecals(f)) || f.style.marquee || f.style.sign === 'marquee') continue;
      const H = c.bandless ? Math.min(shopHeight(f), 3.5) : shopHeight(f);
      if (H < LOWEST + 0.2) continue;
      const probe = this.w.groundFloor, fit = () => {
        let g: GroundFloor | undefined;
        try { g = probe(f.building!, span(f), spans.get(f.building!.id) ?? [], f.y + H - 0.15); } catch {   }
        return (g && fitted(H, g, f.y, !!c.bandless)) || undefined;
      };
      if (this.w.later && !c.wrap) lazy(f, 'height', fit);
      else { const to = fit(); if (to) f.height = to; }
    }
    this.spans = spans;
  }

  private extra(f: Frontage, x: ExtraSign): Extra {
    const style = extraStyle(f.style, x), ctl = extraControls(f.business, x), u = Number.isFinite(x.signX) ? clamp(x.signX!, -60, 120) : undefined;
    const free = !ctl.at && !ctl.edge;
    if (ctl.mount === 'window') return { style, ctl, u: u ?? f.width / 2 };
    if (ctl.mount === 'awning' && isShop(f) && free) return { style, ctl, u };
    if (ctl.mount === 'awning') ctl.mount = 'wall';
    if (ctl.mount === 'blade') {
      if (free) return { style, ctl, u: u ?? 0.25 };
      return { style, ctl, carrier: this.carry(f, ctl) };
    }
    if (ctl.mount === 'canopy') return { style, ctl, carrier: this.canopyEdge(f, ctl) ?? this.onWall(f, ctl, u) };
    ctl.y ??= isShop(f) ? shopHeight(f) + 0.6 : free ? 1.2 : 2.8;
    if (free && isShop(f) && ctl.y < shopHeight(f)) {
      const c = clamp(u ?? f.width / 2, 0, f.width), g = this.ground(...frontPoint(f, c, 0.8));
      return { style, ctl, u, carrier: { ox: f.ox, oz: f.oz, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz, len: f.width, mid: c, ground: g, lo: g, hi: f.y + f.top, y: g + ctl.y, edge: false } };
    }
    return { style, ctl, u, carrier: ctl.edge ? this.carry(f, ctl) : this.onWall(f, ctl, u) };
  }

  private cost(p: Pending, w: Wall, institutional: boolean): { c: number; s: number } {
    const dx = p.at[0] - w.ox, dz = p.at[1] - w.oz;
    const raw = dx * w.tx + dz * w.tz, s = clamp(raw, 0, w.len), d = Math.hypot(raw - s, dx * w.nx + dz * w.nz);
    let c = d * (p.seg ? 2 : p.fixed ? 0.8 : institutional || p.inner ? 0.5 : 0.32) - (p.seg ? 0 : w.score * (institutional || p.inner ? 0.6 : p.fixed ? 0.6 : 1.5));
    if (p.street && !p.seg && this.streets.get(w)?.has(p.street)) c -= 7;
    if (p.yaw !== undefined && !p.inner) {
      const [fx, fz] = yawForward(p.yaw), dot = fx * w.nx + fz * w.nz;
      c -= dot > 0.7 ? (p.seg ? 30 : 14) : dot * 6;
    }
    const need = p.seg ? Math.min(p.want, 12) * 0.7 : Math.min(p.want, 6);
    if (w.len < need) c += (need - w.len) * 3 + 2;
    c -= Math.min(w.len, 30) * 0.08;
    if ((institutional || p.inner) && !p.seg && (w.entrances.length || w.gates)) c -= 8;
    return { c, s };
  }

  private chooseModes(b: Building, g: Pending[], kind: string, institutional: boolean) {
    const offices = g.filter((p) => ['office', 'civic', 'clinic'].includes(p.style.kind)).length;
    const shops = g.filter((p) => !p.inner && !p.level).length;
    for (const p of g) {
      const k = p.style.kind, dk = p.detail.kind, type = String(p.detail.type ?? '');
      const form = p.ctl.form;
      if (!form && p.ctl.mount === 'door' && !p.side && !p.level && (k === 'housing' || p.inner || dk === 'kiosk' || b.landmark || this.w.landmark?.(b) || (!p.seg && (institutional || /directory/.test(type))))) {
        p.mode = 'full'; p.inner = false;
        if (!p.seg) { const own = overridden(p.b, 'detail.w') || overridden(p.b, 'frontageWidth'); if (!own) { p.want = Math.max(3, (p.ctl.entryW ?? 0) + 0.6); p.fixed = true; } }
        if (!p.ctl.laid) p.ctl.entryW ??= 0;
        p.ctl.entrance = true;
        continue;
      }
      if (form === 'shop') { p.mode = 'full'; p.level = 0; p.inner = false; continue; }
      if (form === 'directory') { this.toDirectory(p); continue; }
      if (form === 'wall' || (p.ctl.mount && p.ctl.mount !== 'hidden' && (k === 'housing' || p.level > 0))) {
        p.mode = 'wall'; p.inner = false; if (form) p.level = 0;
        if (!p.seg) { p.fixed = false; p.want = Math.max(5, (p.ctl.w ?? 0) + 0.6); }
        continue;
      }
      const professional = k === 'office' || k === 'civic' || (k === 'clinic' && offices > 2);
      const surveyed = !!p.seg;
      if (!surveyed && (b.landmark || this.w.landmark?.(b))) this.toDirectory(p);
      else if (dk === 'interior' || type === 'directory' || dk === 'kiosk') this.toDirectory(p);
      else if (p.level > 0) { p.mode = 'wall'; p.fixed = false; p.want = professional ? 3.6 : Math.min(p.want, 5.5); }
      else if (k === 'housing') { p.mode = 'wall'; p.fixed = false; p.want = 5; }
      else if (!surveyed && /stadium|arena/.test(kind)) {
        this.toDirectory(p);
      }
      else if (!surveyed && professional && (institutional || offices > 4 || (type === 'plaque' && shops > 1))) { p.inner = true; p.mode = 'directory'; }
      else if (!surveyed && institutional && !FOOD.has(k) && !['books', 'convenience', 'store'].includes(k)) { p.inner = true; p.mode = 'directory'; }
      else if (professional && !surveyed) { p.mode = 'office'; if (!p.fixed) p.want = offices > 3 ? 4.5 : Math.min(p.want, 8); }
      else if (professional && offices > 3) p.mode = 'office';
      if (p.mode === 'directory' && p.ctl.mount && p.ctl.mount !== 'hidden') { p.mode = 'wall'; p.inner = false; p.level = 0; if (!surveyed) { p.fixed = false; p.want = 4; } }
      if (!surveyed && institutional && p.mode === 'full' && !p.ctl.exact) { p.want = Math.min(p.want, 8); }
      if (!surveyed && p.mode === 'full' && !p.ctl.exact) p.want = Math.min(p.want, k === 'grocery' ? 45 : 28);
    }
  }

  private withhold(p: Pending, b: Building, raw: Wall[]) { this.anchor({ ...p, ctl: SUPPRESSED }, b, raw); }

  private toDirectory(p: Pending) { p.inner = true; p.mode = 'directory'; p.level = 0; }

  private layoutBuilding(b: Building, g: Pending[]) {
    const raw = this.wallsOf(b);
    if (!raw.length) { g.forEach((p) => { if (!p.side) this.kiosk(p); }); return; }
    const kind = (b.kind ?? '').toLowerCase(), host = this.hostInfo(b);
    const hero = !!b.landmark || !!this.w.landmark?.(b);
    const institutional = INSTITUTIONAL.test(kind) || hero;
    g.sort((p, q) => (String(p.b.id) < String(q.b.id) ? -1 : 1));
    this.chooseModes(b, g, kind, institutional);
    if (g.length === 1 && !institutional && g[0].mode === 'full' && !g[0].level && !g[0].fixed) g[0].turned = toEntranceSide(b, raw, g[0]);
    const free = g.filter((p) => p.mode === 'wall' && (p.ctl.at || p.ctl.edge || p.ctl.canopy || p.ctl.y !== undefined || p.ctl.postAt || (p.seg && (p.ctl.form || p.ctl.mount))));
    if (free.length) {
      for (const p of free) this.anchor(p, b, raw);
      g = g.filter((p) => !free.includes(p));
      if (!g.length) return;
    }
    if (g.some((p) => p.detail.wrap && !p.side)) g = this.wrap(b, g, raw);
    const found = this.split(b, raw, g, institutional);
    const extra: Wall[] = [], H = b.height > 0.5 ? b.height : 4;
    for (const p of g) {
      if (!p.seg) continue;
      if (p.on && found.includes(p.on)) continue;
      const [x0, z0, x1, z1] = p.seg, len = p.want, tx = (x1 - x0) / len, tz = (z1 - z0) / len, nx = -tz, nz = tx;
      const covers = (p.ctl.exact ? found : raw).some((w) => {
        if (w.nx * nx + w.nz * nz < 0.95) return false;
        const s0 = (x0 - w.ox) * w.tx + (z0 - w.oz) * w.tz, s1 = (x1 - w.ox) * w.tx + (z1 - w.oz) * w.tz;
        return Math.abs((p.at[0] - w.ox) * w.nx + (p.at[1] - w.oz) * w.nz) < 2.5 && p.ctl.exact ? Math.min(s1, w.len) - Math.max(s0, 0) > len - 0.6 : Math.min(s1, w.len) - Math.max(s0, 0) > len * 0.7;
      });
      if (covers) continue;
      const at = (f: number, d: number): XZ => [x0 + tx * len * f + nx * d, z0 + tz * len * f + nz * d];
      if ((!p.ctl.exact && [0.2, 0.5, 0.8].some((f) => this.blocked(...at(f, 1), b))) || ![0.2, 0.5, 0.8].some((f) => this.blocked(...at(f, -4), b) || this.blocked(...at(f, -1.5), b))) continue;
      let lo = 0, hi = len;
      for (const q of g) {
        if (q === p || !q.seg || p.ctl.exact) continue;
        const rel = (k: number) => [(q.seg![k] - x0) * tx + (q.seg![k + 1] - z0) * tz, (q.seg![k] - x0) * nx + (q.seg![k + 1] - z0) * nz];
        const [a, da] = rel(0), [c, dc] = rel(2);
        if (Math.abs(da) > 3 || Math.abs(dc) > 3 || c <= a) continue;
        if (a < 0 && c > lo && c < len / 2) lo = c; else if (c > len && a < hi && a > len / 2) hi = a;
      }
      p.want = hi - lo;
      const pad = p.on ? 0 : 0.2, wall: Wall = { ox: x0 + tx * (lo - pad), oz: z0 + tz * (lo - pad), tx, tz, nx, nz, len: p.want + 2 * pad, top: (p.on?.top ?? found.find((w) => w.nx * nx + w.nz * nz > 0.9)?.top ?? H), score: 8, convexL: true, convexR: true, entrances: [], ground: host.ground };
      p.own = wall; extra.push(wall);
    }
    const walls = extra.length ? [...found, ...extra] : found;
    const floorH = clamp(H / Math.max(1, b.levels || Math.round(H / 3.8)), 3, 4.6);
    const groundCount = g.filter((p) => !p.side && !p.inner && !p.level).length;

    const inner = g.filter((p) => p.mode === 'directory' && !p.side && !p.ctl.form);
    const namesake = !groundCount && b.name && !hero ? inner.find((p) => normalize(p.b.name) === normalize(b.name!) && p.detail.kind !== 'interior') : undefined;
    if (namesake) { namesake.mode = 'wall'; namesake.fixed = false; namesake.want = 7; inner.splice(inner.indexOf(namesake), 1); }
    if (!hero && !groundCount && inner.length && inner.length <= 2 && !g.some((p) => p.mode === 'wall')) for (const p of inner) { p.mode = 'wall'; p.fixed = false; p.want = 4; }

    const assigned = new Map<string, { w: Wall; level: number; items: Slot[]; used: number }>();
    const capacity = (w: Wall) => Math.max(1.5, w.len - 0.4);
    const floorY = (lvl: number) => (lvl === 0 ? 0 : (host.ground ? Math.min(host.ground, 5.5) : Math.max(floorH, 4.5)) + 0.6 + (lvl - 1) * floorH);
    const stray = hero ? [] : straySigns(b, host, this.names.get(b.id) ?? []);
    const directory: Pending[] = [];

    const prio = (p: Pending) => (pinned(p) ? -5 : 0) + (p.side ? 3 : 0) + (p.seg ? 0 : p.mode === 'full' ? 1 : 2);
    for (const p of [...g].sort((a, c) => prio(a) - prio(c))) {
      if (p.mode === 'directory') { if (!p.side) directory.push(p); continue; }
      const ranked = (p.own ? [p.own] : p.on ? [p.on] : found).map((w) => ({ w, ...this.cost(p, w, institutional) })).sort((a, c) => a.c - c.c);
      if (groundCount === 1 && !institutional && p.mode === 'full' && !p.seg && !p.fixed && !p.side && !p.on && !p.own && ranked.length > 1) {
        const home = entranceWall(found, ranked[0].w), i = home ? ranked.findIndex((r) => r.w === home) : -1;
        if (i > 0) ranked.unshift({ ...ranked.splice(i, 1)[0], c: ranked[0].c });
      }
      const minW = (w: Wall) => Math.min(capacity(w), p.mode === 'wall' ? 3 : p.seg ? Math.min(p.want * 0.8, 6) : HARD_MIN + 0.4);
      let placed = false;
      if (p.turned) ranked.splice(0, ranked.length, ...ranked.filter((r) => r.w === p.turned));
      const lvl = Math.min(p.level, 12);
      const tryLevel = (l: number, limit: number) => {
        for (const r of ranked.slice(0, limit)) {
          if (p.side && r.c > 10) return false;
          if (p.yaw !== undefined && p.fixed && !institutional && r !== ranked[0] && r.c > ranked[0].c + 25) return false;

          if (l === 0 && p.mode !== 'full' && r !== ranked[0] && r.w.score < Math.min(2.5, ranked[0].w.score - 2)) continue;
          if (l > 0 && floorY(l) + 1.6 > r.w.top) continue;
          const key = `${walls.indexOf(r.w)}:${l}`;
          let slot = assigned.get(key);
          if ((slot?.used ?? 0) + minW(r.w) > capacity(r.w) + 1e-6) continue;
          let free: [number, number] | undefined;
          if (slot && (pinned(p) ? false : slot?.items.some((i) => pinned(i.f)) || (!p.seg && slot?.items.some((i) => i.f.seg)))) {
            free = gapNear(slot.items, r.s, r.w.len, Math.max(minW(r.w), Math.min(p.want, 4.5)));
            if (!free) continue;
          }
          if (!slot) assigned.set(key, (slot = { w: r.w, level: l, items: [], used: 0 }));
          let s = r.s;
          if (free) {
            const fw = Math.min(p.want, free[1] - free[0]);
            slot.items.push({ f: p, s: clamp(s, free[0] + fw / 2, free[1] - fw / 2), w: fw });
            slot.used += fw;
            return (placed = true);
          }
          if ((institutional || p.inner || p.style.kind === 'housing') && !p.seg && p.mode === 'wall') s = byGate(r.w, s);
          slot.items.push({ f: p, s, w: p.want });
          slot.used += pinned(p) ? Math.min(p.want, r.w.len) : p.seg ? Math.min(p.want, capacity(r.w)) * 0.85 : minW(r.w);
          return (placed = true);
        }
        return false;
      };
      if (lvl === 0) tryLevel(0, p.side ? 1 : p.mode === 'full' ? 99 : 2);
      else if (!tryLevel(lvl, 4)) tryLevel(0, 2);
      if (placed || p.side) continue;
      if (FOOD.has(p.style.kind) && lvl === 0) tryLevel(1, 3);
      if (!placed) { if (this.w.hero?.(b) && !p.ctl.form && !p.ctl.mount) this.withhold(p, b, raw); else directory.push(p); }
    }

    if (this.w.hero?.(b)) for (const p of directory.splice(0)) { if (p.ctl.form || p.ctl.mount) directory.push(p); else this.withhold(p, b, raw); }
    const boards: Pending[][] = [];
    const own = directory.filter((p) => boardAt(p));
    if (own.length) directory.splice(0, directory.length, ...directory.filter((p) => !boardAt(p)));
    const per = directory.length > 20 ? 10 : 5, nb = Math.ceil(directory.length / per);
    for (let i = 0; i < nb; i++) boards.push(directory.slice(Math.round((i * directory.length) / nb), Math.round(((i + 1) * directory.length) / nb)));

    const carrier = new Map<Pending, Pending[]>();
    for (const list of boards) {
      const lead: Pending = { ...list[0], mode: 'directory', want: 2.8, fixed: true, seg: undefined, inner: true, yaw: undefined };
      carrier.set(lead, list);
      const ranked = found.map((w) => {
        if (w.main !== undefined) {
          const s = clamp(w.main, 0, w.len), open = !hero || this.clearance(...frontPoint(w, clamp(s - 1.4, 0, Math.max(0, w.len - 2.8)), 0), w.tx, w.tz, w.nx, w.nz, 2.8, b) >= 5;
          if (open) return { w, s, c: Math.abs(w.main - s) - 60 };
        }
        return { w, ...this.cost(lead, w, true) };
      }).sort((a, c) => a.c - c.c);
      let done = false;
      for (const [l, slack] of [[0, 1.15], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1]]) {
        for (const r of l === 0 && slack > 1 ? ranked : ranked.slice(0, 8)) {
          if (l > 0 && floorY(l) + 2.2 > r.w.top) continue;
          const key = `${walls.indexOf(r.w)}:${l}`;
          let slot = assigned.get(key);
          if ((slot?.used ?? 0) * slack + 2.8 > capacity(r.w)) continue;
          const gap = slot?.items.some(held) ? gapNear(slot.items, byGate(r.w, r.s), r.w.len, 2.8) : undefined;
          const side = r.w.entrances.some((e) => Math.abs(e - (r.w.main ?? -9)) < 0.1);
          if (!gap && slot?.items.some(held)) continue;
          if (!slot) assigned.set(key, (slot = { w: r.w, level: l, items: [], used: 0 }));
          const want = hero && r.w.main !== undefined && Math.abs(r.w.main - r.s) < 12 ? clamp(r.w.main + (r.w.main > r.w.len * 0.6 ? -14 : 7), 0, r.w.len) : r.w.main !== undefined && Math.abs(r.w.main - r.s) < 8 ? clamp(r.w.main + (side ? 2.8 : 0), 0, r.w.len) : byGate(r.w, r.s);
          const s = gap ? clamp(want, gap[0] + 1.4, gap[1] - 1.4) : want;
          slot.items.push({ f: lead, s, w: 2.8 }); slot.used += 2.8; done = true; break;
        }
        if (done) break;
      }
      if (!done) {
        const w = [...walls].sort((a, c) => c.len - a.len)[0], key = `${walls.indexOf(w)}:0`;
        let slot = assigned.get(key);
        if (!slot) assigned.set(key, (slot = { w, level: 0, items: [], used: 0 }));
        slot.items.push({ f: lead, s: w.len / 2, w: 2.8 });
      }
    }

    for (const p of own) {
      const [x, z] = boardAt(p)!, w = found.map((q) => {
        const s = clamp((x - q.ox) * q.tx + (z - q.oz) * q.tz, 0, q.len);
        return { q, s, c: Math.hypot(x - q.ox - q.tx * s, z - q.oz - q.tz * s) + (q.len < 2.8 ? 2.8 - q.len : 0) };
      }).sort((a, c) => a.c - c.c)[0];
      if (!w) continue;
      const width = Math.min(2.8, w.q.len), s0 = clamp(w.s - width / 2, 0, w.q.len - width), base = { ox: w.q.ox + w.q.tx * s0, oz: w.q.oz + w.q.tz * s0, tx: w.q.tx, tz: w.q.tz, nx: w.q.nx, nz: w.q.nz, width };
      const gs = [0.05, 0.5, 0.95].map((f) => this.ground(...frontPoint(base, width * f, 0.6))), hi = Math.max(...gs), lo = Math.min(...gs), bY = Number.isFinite(b.baseY) ? b.baseY : hi;
      const y = hi - bY > -0.5 ? hi : bY;
      this.add(p, b, { ...base, stand: false, mode: 'directory', y: y + 1, lowY: lo, top: 0.42, door: -1, clear: 0, abutL: false, abutR: false });
    }

    for (const { w, level, items } of assigned.values()) {
      const pins = items.some((i) => pinned(i.f)), cap = pins ? w.len : capacity(w), inset = Math.max(0, (w.len - cap) / 2);
      items.sort((a, c) => a.s - c.s || (a.f.at[0] * w.tx + a.f.at[1] * w.tz) - (c.f.at[0] * w.tx + c.f.at[1] * w.tz));
      const full = level === 0 && items.every((i) => i.f.mode === 'full' || i.f.mode === 'office');
      let total = items.reduce((s, i) => s + i.w, 0);
      if (full && !pins && !items.some((i) => i.f.seg)) {
        const one = items.length === 1 && groundCount === 1 ? items[0] : undefined;
        if (one?.f.detail.kind === 'whole_building') one.w = Math.min(cap, one.f.turned ? 16 : one.f.style.kind === 'grocery' ? 45 : 28);
        else if (!institutional && !items.some((i) => i.f.fixed)) {
          if (one && /commercial|retail|mixed|supermarket|shop|^$|other|yes/.test(kind)) one.w = cap <= 22 ? cap : clamp(Math.max(one.w, Math.min(cap * 0.55, 28)), 1, cap);
          else if (total > cap * (g.length > 1 ? 0.6 : 0.75)) for (const i of items) i.w = Math.min(i.w * (cap / total), i.w * 2.2);
        }
      }
      for (const i of items) i.w = Math.min(i.w, cap);
      total = items.reduce((s, i) => s + i.w, 0);
      if (total > cap && !pins) {
        const floor = Math.min(MIN_W - 0.6, cap / items.length), k0 = cap / total;
        let fixed = 0, flex = 0;
        for (const i of items) if (i.w * k0 < floor) fixed += floor; else flex += i.w;
        for (const i of items) i.w = i.w * k0 < floor ? floor : (i.w * (cap - fixed)) / flex;
      }
      const centers = items.map((i) => i.s - inset);
      if (level === 0 && items.length === 1 && !items[0].f.seg && (items[0].f.mode === 'full' || items[0].f.mode === 'office') && w.entrances.length) {
        const e = nearest(w.entrances, items[0].s) - inset;
        if (Math.abs(e - centers[0]) < (institutional ? 25 : 12)) centers[0] = e;
      }
      let lefts: number[];
      if (pins) {
        const kept = packAround(items, cap);
        items.splice(0, items.length, ...kept.map((q) => q.it));
        lefts = kept.map((q) => q.left);
      } else lefts = pack(centers, items.map((i) => i.w), Math.max(cap, 0));
      if (level === 0 && full && items.some((i) => i.f.seg)) {
        items.forEach((it, k) => {
          const next = items[k + 1];
          const hold = pinned(it.f);
          if (next && (hold || pinned(next.f))) return;
          if (next) { const gap = lefts[k + 1] - lefts[k] - it.w; if (gap > 0 && gap < 2.5) { it.w += gap / 2; lefts[k + 1] -= gap / 2; next.w += gap / 2; } }
          else if (!hold && w.convexR && cap - lefts[k] - it.w < 3.5) it.w = cap - lefts[k];
        });
        if (w.convexL && lefts[0] < 3.5 && !pinned(items[0].f)) { items[0].w += lefts[0]; lefts[0] = 0; }
      }

      items.forEach((it, k) => {
        const s0 = lefts[k] + inset, width = it.w, base = { ox: w.ox + w.tx * s0, oz: w.oz + w.tz * s0, tx: w.tx, tz: w.tz, nx: w.nx, nz: w.nz, width };
        const gs = [0.05, 0.5, 0.95].map((f) => this.ground(...frontPoint(base, width * f, 0.6)));
        const hi = Math.max(...gs), lo = Math.min(...gs);
        const bY = Number.isFinite(b.baseY) ? b.baseY : hi, ceiling = bY + w.top;
        const r = mulberry(it.f.style.seed);
        let door = -1;
        if (level === 0 && (it.f.mode === 'full' || it.f.mode === 'office') && !it.f.side) {
          const margin = Math.min(0.95, width / 2);
          const ent = w.entrances.map((e) => e - s0).find((e) => e > 0 && e < width);
          const inside = (w.doors ?? []).filter((d) => d.kind !== 'garage' && d.at > s0 && d.at < s0 + width), name = normalize(it.f.b.name ?? '');
          const way = inside.find((d) => d.e.name && normalize(d.e.name) === name) ?? inside.find((d) => d.at === w.main);
          let share = it.f.seg || overridden(it.f.b, 'detail.openings') ? doorShare(it.f.detail.openings) : undefined;
          if (share !== undefined && way && !it.f.ctl.exact && !it.f.ctl.laid && it.f.ctl.entryW === undefined) {
            const near = (way.at - s0) / width, pick = doorShare(it.f.detail.openings, near)!;
            if (pick !== share) share = Math.abs(pick - near) * width < 2.5 ? near : pick;
          }
          const roll = r();
          door = it.f.on ? width / 2 : share !== undefined ? share * width : ent ?? (width < 4.5 || width > 13 || roll < 0.45 ? width / 2 : roll < 0.72 ? 0.95 : width - 0.95);
          door = (it.f.side ? undefined : exactDoor(it.f.detail.exactBays, width)) ?? clamp(door, margin, width - margin);
        }
        let y = door >= 0 ? Math.max(this.ground(...frontPoint(base, door, 0.6)), hi - 0.22) : it.f.side ? Math.max(gs[1], hi - 0.3) : hi - bY > -0.5 ? hi : bY;
        let top = ceiling - y;
        const seam = w.ground && w.ground < w.top - 0.5 ? bY + w.ground - y - 0.12 : undefined;
        let storey = seam === undefined ? undefined : seam >= 2.95 || (host.overhung && seam >= 2.6) ? seam : undefined;
        for (const s of stray) if (s.yaw === undefined || yawForward(s.yaw)[0] * w.nx + yawForward(s.yaw)[1] * w.nz > 0.6) {
          const under = bY + s.under(w.ground ?? 0, w.top) - y - 0.08;
          if (under >= 3.2) storey = Math.min(storey ?? (Number(it.f.detail.h) > 2.8 ? Math.max(3.2, Number(it.f.detail.h)) : 4.7), under);
        }
        for (const p of host.raised) if ([0.2, 0.5, 0.8].some((k) => inPolygon(p.polygon, ...frontPoint(base, width * k, 0.4)))) top = Math.min(top, bY + p.from - y);
        let mode: FrontMode = level > 0 && it.f.mode !== 'directory' ? 'wall' : it.f.mode;
        if (level > 0) { y = bY + floorY(level) + 0.2; top = Math.min(floorH - 0.4, ceiling - y); }
        else if (top < 2.7 && top >= 2.15 && width >= 1.6 && (mode === 'full' || mode === 'office') && (it.f.ctl.form === 'shop' || ['awning', 'canopy', 'window', 'door', 'blade', 'monument', 'pylon'].includes(it.f.ctl.mount ?? '') || !!(it.f.ctl.awningD || (it.f.ctl.exact && !it.f.on)))) {
          const k: Controls = (it.f.ctl = { ...it.f.ctl });
          k.squat = true;
          if (!k.bandless && it.f.detail.fascia !== true && (!k.mount || k.mount === 'wall') && !k.at && !k.edge) k.mount = it.f.style.awning !== 'none' ? 'awning' : 'window';
          k.bandless = it.f.detail.fascia !== true || undefined;
        } else if ((top < 2.7 || (width < 2.2 && !it.f.on)) && mode !== 'directory') mode = 'wall';
        if (mode !== 'full' && mode !== 'office') door = -1;
        if (level === 0) top = Math.max(top, 2.4);
        const lowY = level > 0 ? y : lo;

        const list = carrier.get(it.f);
        if (list) {
          const sh = Math.min(hero && list.length === 1 ? 0.7 : hero && list.length > 2 ? 0.34 : 0.42, (Math.min(top, 3) - 0.5) / list.length), y0 = y + (level ? 0.2 : Math.max(0.3, Math.min(1, top - 0.3 - sh * list.length)));
          const [shift, off] = hero && !level ? this.standSpot(base, width, b) : [0, 0];
          const [dx, dz] = frontPoint(base, shift + (off ? 0.4 : 0), off);
          const gy = off ? this.ground(...frontPoint(base, width / 2 + shift, off)) : lowY, b0 = off ? gy + (list.length < 3 ? 0.9 : 0.6) : y0;
          list.forEach((p, i) => this.add(p, b, { ...base, ox: dx, oz: dz, stand: !!off, width: off ? width - 0.8 : width, mode: 'directory', y: b0 + sh * (list.length - 1 - i), lowY: i === list.length - 1 ? gy : b0 + sh * (list.length - 1 - i), top: sh, door: -1, clear: 0, abutL: false, abutR: false }));
          return;
        }
        const clear = level > 0 ? 6 : this.clearance(base.ox, base.oz, w.tx, w.tz, w.nx, w.nz, width, b);
        const type = String(it.f.detail.type ?? '').toLowerCase();
        const listed = it.f.detail.type && (it.f.b.sign?.style ? stated(it.f.b, 'sign.style') : true);
        let post: [number, number] | undefined;
        const want = it.f.ctl.mount;
        if (want) { if (!it.f.side && (want === 'monument' || want === 'pylon')) post = this.postFor(it.f.ctl, base, door >= 0 && door < width / 3 ? width - 1.8 : 1.8, clamp(clear - 2.2, 1.5, 9)); }
        else if (!level && !it.f.side && (type === 'monument' || type === 'pylon' || (!listed && !it.f.seg && width >= 8 && [...(it.f.style.extras ?? [])].some((e) => e === 'pylon' || e === 'monument')) || (it.f.style.kind === 'housing' && mode === 'wall')) && clear >= 5) post = [door >= 0 && door < width / 3 ? width - 1.8 : 1.8, Math.min(clear - 2.2, 9)];
        this.add(it.f, b, {
          ...base, mode, y, lowY, top, door, clear, post, back: it.f.own && !it.f.on ? 4 : 0.1, storey, arch: host.arch,
          abutL: k > 0 ? lefts[k] - (lefts[k - 1] + items[k - 1].w) < 0.8 : !w.convexL && s0 < 1.5,
          abutR: k < items.length - 1 ? lefts[k + 1] - (lefts[k] + width) < 0.8 : !w.convexR && w.len - s0 - width < 1.5,
        });
      });
    }
  }

  private wrap(b: Building, g: Pending[], raw: Wall[]): Pending[] {
    const host = this.hostInfo(b), rings = host.masses.map((m) => ringEdges(m.polygon[0], m.top).map(line));
    const tops = host.masses.map((m) => m.top), dot = (a: Line, c: Line) => a.nx * c.nx + a.nz * c.nz;
    const turn = (a: Line, c: Line) => a.tx * c.tz - a.tz * c.tx < 0;
    const wallAt = (e: Line, u: number) => raw.find((w) => {
      if (dot(w, e) < 0.999) return false;
      const [x, z] = frontPoint(e, u, 0), s = (x - w.ox) * w.tx + (z - w.oz) * w.tz;
      return Math.abs((x - w.ox) * w.nx + (z - w.oz) * w.nz) < 0.2 && s > -0.2 && s < w.len + 0.2;
    });
    const along = (e: Line, x: number, z: number) => (x - e.ox) * e.tx + (z - e.oz) * e.tz, off = (e: Line, x: number, z: number) => (x - e.ox) * e.nx + (z - e.oz) * e.nz;
    const expose = (e: Run, top: number): Wall => wallAt(e, e.len / 2) ?? { ...e, top, score: 0, convexL: true, convexR: true, entrances: [] };
    const out = [...g], taken = new Set<Run>();
    for (const p of g) {
      const ask = p.detail.wrap;
      if (!ask || p.side || p.level || (p.mode !== 'full' && p.mode !== 'office')) continue;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, 30) : undefined);
      const reach = Array.isArray(ask) ? [num(ask[0]), num(ask[1])] : [num(ask), num(ask)];
      type Cut = { m: Run; l: Run; r: Run; top: number };
      const cuts: [number, Cut][] = [];
      for (const [k, R] of rings.entries()) for (const [i, m] of R.entries()) {
        const l = R[(i + R.length - 1) % R.length], r = R[(i + 1) % R.length];
        if (m.len < 1.6 || m.len > 9 || tops[k] < 2.7 || taken.has(m) || !turn(l, m) || !turn(m, r)) continue;
        if ([dot(l, m), dot(m, r)].some((q) => q < 0.15 || q > 0.985) || dot(l, r) > 0.8 || dot(l, r) < -0.7) continue;
        if (this.blocked(...frontPoint(m, m.len / 2, 1), b)) continue;
        const [x, z] = frontPoint(m, m.len / 2, 0), d = Math.hypot(x - p.at[0], z - p.at[1]) - (p.seg ? Math.max(0, p.want / 2) : 0);
        if (d < 15) cuts.push([d, { m, l, r, top: tops[k] }]);
      }
      if (!cuts.length) continue;
      const { m, l, r, top } = cuts.sort((a, c) => a[0] - c[0])[0][1];
      taken.add(m);
      const mine = out.filter((q) => q.b === p.b && q.side);
      const segs = [p.seg, ...mine.map((q) => q.seg)].filter((s): s is number[] => !!s);
      const rest = segs.some((s) => Math.abs(off(m, s[0], s[1])) + Math.abs(off(m, s[2], s[3])) > 3 || Math.hypot(s[2] - s[0], s[3] - s[1]) > m.len + 1) ? 0 : clamp((p.want - m.len) / 2, 2.5, 6);
      const place = (q: Pending, e: Run, a: number, c: number, w: Wall) => {
        const seg = [...frontPoint(e, a, 0), ...frontPoint(e, c, 0)];
        Object.assign(q, { seg, at: frontPoint(e, (a + c) / 2, 0), want: c - a, fixed: true, on: w, yaw: yawFromDir(e.nx, e.nz) });
        q.ctl = { ...q.ctl, exact: true };
      };
      const wings: Pending[] = [];
      let home: Pending | undefined;
      ([[l, true], [r, false]] as const).forEach(([e, left], i) => {
        const lies = (s: number[]) => Math.abs(off(e, s[0], s[1])) < 2.5 && Math.abs(off(e, s[2], s[3])) < 2.5 && ((s[2] - s[0]) * e.tx + (s[3] - s[1]) * e.tz) / Math.hypot(s[2] - s[0], s[3] - s[1]) > 0.9;
        const given = segs.find(lies), old = given && mine.find((q) => q.seg === given);
        const hit = wallAt(e, left ? e.len - 0.5 : 0.5), w = hit ?? expose(e, top);
        const len = Math.min(w.len, reach[i] ?? (given ? (left ? e.len - along(e, given[0], given[1]) : along(e, given[2], given[3])) : rest));
        if (len < 1) return;
        const d = p.detail, sd: Detail = { ...d };
        for (const k of PLACED) delete sd[k];
        const q: Pending = old ?? { ...p, side: true, inner: false, detail: sd, ctl: controlsOf(p.b, sd, null), style: { ...p.style, vertical: undefined, mark: undefined, patio: false, board: false, blade: 'none', bladeSet: undefined, planters: false } };
        if (!old) {
          q.ctl.mount = 'hidden';
          if (!q.style.cloth?.each) q.style = { ...q.style, cloth: undefined };
          if (q.style.sign === 'marquee' || q.style.marquee) q.style = { ...q.style, sign: 'channel', marquee: undefined };
        }
        if (given && given === p.seg && m.len < 3 && len >= 3.5 && !p.ctl.at && !p.ctl.edge) home = q;
        q.ctl.bandless = p.ctl.bandless; q.ctl.awningD = p.ctl.awningD; q.ctl.span = p.ctl.span === 'door' ? 'door' : undefined;
        q.style = { ...q.style, awning: p.style.awning, awningColor: p.style.awningColor };
        wings.push(q);
        place(q, e, left ? e.len - len : 0, left ? e.len : len, w);
      });
      place(p, m, 0, m.len, expose(m, top));
      if (home && (!p.ctl.mount || ['wall', 'awning', 'window', 'canopy'].includes(p.ctl.mount))) {
        const { mount, w, h, y, top: up } = p.ctl;
        home.ctl = { ...home.ctl, mount, w, h, y, top: up };
        home.style = { ...home.style, cloth: p.style.cloth };
        p.ctl = { ...p.ctl, mount: 'hidden', w: undefined, h: undefined, y: undefined, top: undefined };
        if (!p.style.cloth?.each) p.style = { ...p.style, cloth: undefined };
      }
      const whole = p.want + wings.reduce((t, q) => t + q.want, 0);
      for (const q of [p, ...wings]) q.ctl.wrap = { whole, head: 0, clear: 0, lip: 0, drop: 0, val: 0 };
      for (const q of wings) if (!out.includes(q)) out.push(q);
    }
    return out;
  }

  postFor(c: Controls, f: Line, u: number, d: number): [number, number] {
    if (!c.postAt) return [u, d];
    const dx = c.postAt[0] - f.ox, dz = c.postAt[1] - f.oz;
    return [dx * f.tx + dz * f.tz, dx * f.nx + dz * f.nz];
  }

  private anchor(p: Pending, b: Building, raw: Wall[]) {
    const c = p.ctl, at = c.at ?? (c.edge ? [(c.edge[0] + c.edge[2]) / 2, (c.edge[1] + c.edge[3]) / 2] as XZ : p.at);
    if (!raw.length) return this.kiosk(p);
    const best = raw.map((w) => ({ w, ...this.cost({ ...p, at, seg: p.seg ?? [0, 0, 0, 0], want: 2 }, w, false) })).sort((m, n) => m.c - n.c)[0];
    const w = best.w, width = Math.min(w.len, Math.max(2, p.want)), s0 = clamp(best.s - width / 2, 0, w.len - width);
    const [ox, oz] = frontPoint(w, s0, 0), base = { ox, oz, tx: w.tx, tz: w.tz, nx: w.nx, nz: w.nz, width };
    const y = this.ground(...frontPoint(base, width / 2, 0.6)), bY = Number.isFinite(b.baseY) ? b.baseY : y;
    const post = !p.side && (c.mount === 'monument' || c.mount === 'pylon') ? this.postFor(c, base, 1.8, 3) : undefined;
    this.add(p, b, { ...base, mode: 'wall', y, lowY: y, top: Math.max(2.4, bY + w.top - y), door: -1, clear: this.clearance(ox, oz, w.tx, w.tz, w.nx, w.nz, width, b), post, back: 0.1, arch: this.hostInfo(b).arch, abutL: false, abutR: false });
    const f = this.fronts[this.fronts.length - 1];
    if (!post && c.mount !== 'hidden' && !(c.mount === 'blade' && !c.at && !c.edge)) f.carrier = this.carry(f, c) ?? this.onWall(f, c);
  }

  private surfaces(b: Building, overhead: boolean) {
    const bY = Number.isFinite(b.baseY) ? b.baseY : 0;
    const parts = (b.parts ?? []).filter((p) => p?.polygon?.[0]?.length >= 3 && p.height - Math.max(0, p.minHeight || 0) > 0.3);
    const slab = (from: number, to: number) => from >= 1.8 && (to - from <= 2.5 || CANOPY.test(b.kind ?? ''));
    const vols = parts.length ? parts.map((p) => ({ ring: p.polygon[0], poly: p.polygon, lo: bY + Math.max(0, p.minHeight || 0), hi: bY + p.height, edge: slab(p.minHeight || 0, p.height) || /canopy/.test(p.kind ?? '') }))
      : [{ ring: b.polygon[0], poly: b.polygon, lo: CANOPY.test(b.kind ?? '') ? bY + b.height - 0.4 : bY, hi: bY + (b.height > 0.5 ? b.height : 4), edge: CANOPY.test(b.kind ?? '') }];
    if (overhead) return vols.filter((v) => v.edge && v.lo > bY + 1.5);
    const shell = parts.length && !CANOPY.test(b.kind ?? '') ? shellTop(b, parts) : undefined;
    return shell === undefined ? vols : [{ ring: b.polygon[0], poly: b.polygon, lo: bY, hi: bY + shell, edge: false }, ...vols];
  }

  private carry(f: Frontage, c: Controls): Carrier | undefined {
    if (c.mount === 'hidden' || c.mount === 'monument' || c.mount === 'pylon') return;
    if (c.edge) {
      const [x0, z0, x1, z1] = c.edge, len = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / len, tz = (z1 - z0) / len, g = this.ground((x0 + x1) / 2, (z0 + z1) / 2);
      const y = g + (c.y ?? 3);
      return { ox: x0, oz: z0, tx, tz, nx: -tz, nz: tx, len, mid: len / 2, ground: g, lo: y, hi: y + (c.h ?? 0.8), y, edge: true };
    }
    if (c.mount === 'canopy') return this.canopyEdge(f, c) ?? (c.y !== undefined || c.at ? this.onWall(f, c) : undefined);
    if (c.mount === 'awning' || c.mount === 'window') return;
    if (c.at) return this.onWall(f, c);
    if (c.mount !== undefined && c.mount !== 'wall') return;
    if (!isShop(f)) return c.y !== undefined ? this.onWall(f, c) : undefined;
    if (c.y === undefined && (!c.h || c.onBand)) return;
    const H = shopHeight(f), tall = f.style.vertical || f.style.mark || (c.h ?? 0) > 2.4;
    if (tall && (c.y !== undefined || c.h || f.style.vertical || f.style.mark)) return this.onWall(f, { ...c, y: c.y ?? Math.max(0, Math.min(H - 1, 2.6)) + (f.y - this.ground(...frontPoint(f, f.width / 2, 0.6))) });
    return c.y !== undefined && (c.y < 2.3 || c.y > H - 0.75) ? this.onWall(f, c) : undefined;
  }

  private onWall(f: Frontage, c: Controls, along = f.width / 2): Carrier {
    const b = f.building!, [x, z] = c.at ?? frontPoint(f, along, 0), g = this.ground(x + f.nx * 0.8, z + f.nz * 0.8);
    const lift = c.y ?? (isShop(f) ? f.y - g + shopHeight(f) - (c.h ?? 0.9) - 0.07 : 2.8), probe = g + lift + Math.min(0.4, (c.h ?? 0.8) / 2);
    const vols = this.surfaces(b, false), walled = vols.some((q) => !q.edge);
    const pinned = !!c.at && c.mount === 'wall' && c.y !== undefined && !CANOPY.test(b.kind ?? '');
    let best: Carrier | undefined, bc = Infinity;
    for (const v of vols) {
      const miss = probe < v.lo ? v.lo - probe : probe > v.hi ? probe - v.hi : 0;
      const slab = v.edge && walled;
      if (slab && (!pinned || miss > 0)) continue;
      for (const e of ringEdges(v.ring, 0)) {
        const L = line(e);
        if (L.len < 0.6) continue;
        const u = (x - L.ox) * L.tx + (z - L.oz) * L.tz, d = (x - L.ox) * L.nx + (z - L.oz) * L.nz;
        const gap = Math.hypot(u - clamp(u, 0, L.len), d), dot = L.nx * f.nx + L.nz * f.nz;
        if (!c.at && (dot < 0.9 || u < 0 || u > L.len)) continue;
        if (slab && gap > ON_FACE) continue;
        const [qx, qz] = frontPoint(L, clamp(u, 0, L.len), 0.5);
        if (vols.some((q) => q !== v && (slab || !q.edge) && probe > q.lo && probe < q.hi && inPolygon(q.poly, qx, qz))) continue;
        const cost = gap * (c.at ? 1 : 0.5) + miss * 6 + (1 - dot) * (c.at ? 2 : 10) + (slab ? 0.05 : 0);
        if (cost < bc) { bc = cost; best = { ...L, mid: clamp(u, 0, L.len), ground: g, lo: v.lo, hi: v.hi, y: g + lift, edge: false }; }
      }
    }
    return best ?? { ox: f.ox, oz: f.oz, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz, len: f.width, mid: clamp(along, 0, f.width), ground: g, lo: g, hi: f.y + f.top, y: c.y === undefined ? undefined : g + lift, edge: false };
  }

  private canopyEdge(f: Frontage, c: Controls): Carrier | undefined {
    const [x, z] = c.at ?? frontPoint(f, f.width / 2, 0), g = this.w.geo, named = c.canopy ? g.buildings.get(c.canopy) : undefined;
    if (c.canopy && !named) return;
    const around = named ? [named] : g.buildingsNear(x, z, 35);
    let best: Carrier | undefined, bc = named ? Infinity : 32;
    const guess = !named && !c.at;
    for (const o of around) for (const v of this.surfaces(o, true)) {
      if (v.hi - v.lo > 4 && !named) continue;
      if (guess && !this.shelters(f, o, v.ring)) continue;
      for (const e of ringEdges(v.ring, 0)) {
        const L = line(e);
        if (L.len < 1.5) continue;
        const [ex, ez] = frontPoint(L, L.len / 2, 0.6);
        if (this.w.geo.buildingsNear(ex, ez, 0).some((q) => q !== o && !CANOPY.test(q.kind ?? '') && inPolygon(q.polygon, ex, ez)) || (o === f.building && this.blocked(ex, ez, o))) continue;
        const u = (x - L.ox) * L.tx + (z - L.oz) * L.tz, d = (x - L.ox) * L.nx + (z - L.oz) * L.nz, gap = Math.hypot(u - clamp(u, 0, L.len), d), dot = L.nx * f.nx + L.nz * f.nz;
        const cost = c.at ? gap : gap * (d > 0.5 ? 2 : 1) + (1 - dot) * 14 + (o === f.building && o.parts ? 3 : 0) - Math.min(L.len, 12) * 0.5;
        if (cost >= bc) continue;
        bc = cost;
        const floor = this.ground(ex, ez), mid = c.at || L.len > 16 ? clamp(u, 0, L.len) : L.len / 2;
        best = { ...L, mid, ground: floor, lo: v.lo, hi: v.hi, y: c.y === undefined ? undefined : floor + c.y, edge: true };
      }
    }
    return best;
  }

  private shelters(f: Frontage, o: Building, ring: XZ[]) {
    const rel = ring.map(([x, z]) => [(x - f.ox) * f.tx + (z - f.oz) * f.tz, (x - f.ox) * f.nx + (z - f.oz) * f.nz]);
    const a = Math.min(...rel.map((p) => p[0])), b = Math.max(...rel.map((p) => p[0])), d0 = Math.min(...rel.map((p) => p[1])), d1 = Math.max(...rel.map((p) => p[1]));
    if (d1 < 0.3 || Math.min(b, f.width) - Math.max(a, 0) < Math.min(1, (b - a) / 2, f.width / 2)) return false;
    if (o === f.building) return true;
    if (!CANOPY.test(o.kind ?? '') && (this.names.has(o.id) || this.surfaces(o, false).some((v) => !v.edge && v.hi - v.lo > 2.5))) return false;
    const u = (Math.max(a, 0) + Math.min(b, f.width)) / 2;
    for (let d = 1; d < d0; d += 1.5) if (this.blocked(...frontPoint(f, u, d), f.building!)) return false;
    return true;
  }

  private truck(p: Pending) {
    const W = TRUCK.length, H = TRUCK.width / 2, [x0, z0] = p.at;
    this.sites ??= new TruckSites(this.w.geo, this.ground, this.w.areas ?? []);
    let site: Site = {};
    try { site = this.w.site?.(x0, z0, 50) ?? {}; } catch {   }
    const own = this.props.query(x0, z0, 50).filter((q) => !/manhole|parking_meter/.test(q.kind) && !(site.obstacles && !/barrier|stop|shelter/.test(q.kind)))
      .map((q) => ({ x: q.at[0], z: q.at[1], r: /stop|shelter/.test(q.kind) ? 8 : /hydrant/.test(q.kind) ? 3 : Math.min(q.radius ?? (/tree|bench|rack/.test(q.kind) ? 1 : 0.5), 6) }));
    const key = streetKey(typeof p.b.address === 'string' ? p.b.address.split(/\s+(?:at|near|and|&)\s+/i)[0] : '');
    const spot = this.sites.find(p.at, p.yaw, { surface: site.surface, obstacles: [...own, ...(site.obstacles ?? [])] }, (r) => !!key && streetKey(r.name) === key);
    const { x, z, nx, nz } = spot, tx = nz, tz = -nx;
    this.kiosks.push([x, z]);
    const ox = x - (tx * W) / 2 + nx * H, oz = z - (tz * W) / 2 + nz * H;
    const gs = [1.1, W - 0.9].flatMap((u) => [-0.1, -2 * H + 0.1].map((d) => this.ground(ox + tx * u + nx * d, oz + tz * u + nz * d)));
    const style = { ...p.style, board: p.style.board || !p.style.extras?.has('plain') };
    this.add({ ...p, mode: 'kiosk', style }, undefined, { mode: 'kiosk', truck: spot.kind, ox, oz, tx, tz, nx, nz, width: W, y: gs.reduce((a, c) => a + c, 0) / gs.length + (spot.kind === 'open' ? TRUCK.pad : 0), lowY: Math.min(...gs), top: 4, door: TRUCK.hatch, clear: 4, abutL: false, abutR: false });
  }
  private sites?: TruckSites;

  private standSpot(f: Pick<Frontage, 'ox' | 'oz' | 'tx' | 'tz' | 'nx' | 'nz'>, width: number, b: Building): [number, number] {
    let doors: Entrance[] = [];
    try { doors = (this.w.entrances?.(b) ?? b.entrances ?? []).filter((e) => e?.at); } catch {   }
    const [cx, cz] = frontPoint(f, width / 2 + 6, 5), R = 32, half = Math.max(0.5, width / 2 - 0.5);
    let live: Standing[] | undefined;
    try { live = this.w.standing?.(cx, cz, R); } catch {   }
    const things = [...(live ?? []), ...this.props.query(cx, cz, R).filter((q) => !live || /stop|shelter/.test(q.kind)).flatMap(mapped)];
    const usual = Array.from({ length: 12 }, (_, i) => [3, 4.5, 6, 2].map((o): [number, number] => [i * 2.6, o])).flat();
    const free = (u: number, o: number, paths: boolean, room: number) => {
      const at = (k: number, q = 0) => frontPoint(f, width / 2 + u + k, o + q), [x, z] = at(0);
      if (doors.some((e) => { const dx = x - e.at[0], dz = z - e.at[1]; return Math.abs(dx * f.tx + dz * f.tz) < 2.6 && Math.abs(dx * f.nx + dz * f.nz) < 8; })) return false;
      if (!clearAround(things, f, at(0, 0.1), half, room)) return false;
      if (!paths && this.w.geo.roadsNear(x, z, 4).some((r) => r.dist < r.road.width / 2 + 0.8)) return false;
      if (paths && this.w.geo.roadsNear(x, z, 12, blocksFront).some((r) => r.dist < r.road.width / 2 + 1)) return false;
      if (!this.blocked(...at(0, -o - 1), b) || this.stood.some((q) => Math.hypot(q[0] - x, q[1] - z) < 2.6)) return false;
      return ![-1.3, 0, 1.3].some((k) => [-1, 0, 1.5].some((q) => this.blocked(...at(k, q), b)));
    };
    const spots = [...usual, ...wider()], home = usual.find(([u, o]) => free(u, o, false, 0)) ?? usual.find(([u, o]) => free(u, o, true, 0));
    const near = home ? spots.filter(([u, o]) => Math.hypot(u - home[0], o - home[1]) <= 8) : [];
    for (const list of [near, spots]) for (const room of [ROOM, 0.6]) for (const paths of [false, true]) for (const [u, o] of list) {
      if (!free(u, o, paths, room)) continue;
      this.stood.push(frontPoint(f, width / 2 + u, o));
      return [u, o];
    }
    return [0, 0];
  }
  private stood: XZ[] = [];

  private kiosk(p: Pending) {
    if (p.detail.kind === 'mobile') return this.truck(p);
    let [x, z] = p.ctl.postAt ?? p.at;
    const pinned = !!p.ctl.postAt;
    if (pinned && p.ctl.postYaw !== undefined) p.yaw = p.ctl.postYaw;
    const h = this.w.geo.nearestRoad(x, z, 150);
    let nx: number, nz: number;
    if (p.yaw !== undefined) [nx, nz] = yawForward(p.yaw);
    else if (h && h.dist > 0.1) { nx = (h.x - x) / h.dist; nz = (h.z - z) / h.dist; }
    else if (h) { nx = -h.dz; nz = h.dx; } else { nx = 0; nz = 1; }
    if (!pinned && h && h.dist < h.road.width / 2 + 2.5) {
      const back = h.road.width / 2 + 2.5 - h.dist, [ax, az] = h.dist > 0.1 ? [(x - h.x) / h.dist, (z - h.z) / h.dist] : [-nx, -nz];
      x += ax * back; z += az * back;
    }
    const tx = nz, tz = -nx, width = FOOD.has(p.style.kind) || p.style.kind === 'store' || p.style.kind === 'convenience' ? 3.6 : 3;
    const bad = (u: number) => this.kiosks.some((k) => Math.hypot(k[0] - (x + tx * u), k[1] - (z + tz * u)) < 4.5) || !!this.w.geo.buildingAt(x + tx * u, z + tz * u);
    for (let i = 0; i < 24 && !pinned; i++) { const u = Math.ceil(i / 2) * 4.6 * (i % 2 ? 1 : -1); if (!bad(u)) { x += tx * u; z += tz * u; break; } }
    this.kiosks.push([x, z]);
    const ox = x - (tx * width) / 2, oz = z - (tz * width) / 2;
    const gs = [0, 0.5, 1].flatMap((f) => [0, -2.4].map((d) => this.ground(ox + tx * width * f + nx * d, oz + tz * width * f + nz * d)));
    this.add({ ...p, mode: 'kiosk' }, undefined, { mode: 'kiosk', ox, oz, tx, tz, nx, nz, width, y: Math.max(...gs), lowY: Math.min(...gs), top: 4, door: -1, clear: 4, abutL: false, abutR: false });
  }

  private add(p: Pending, building: Building | undefined, f: Omit<Frontage, 'id' | 'business' | 'building' | 'style' | 'hours' | 'yaw' | 'nearby' | 'index' | 'detail' | 'side'>) {
    const cx = f.ox + (f.tx * f.width) / 2 + f.nx * 3, cz = f.oz + (f.tz * f.width) / 2 + f.nz * 3, R = f.width / 2 + 8;
    const nearby = f.mode === 'directory' ? [] : this.props.query(cx, cz, R).filter((q) => Math.hypot(q.at[0] - cx, q.at[1] - cz) < R);
    const hrs = typeof p.b.hours === 'string' ? p.b.hours : (p.b.hours as { text?: string } | undefined)?.text;
    this.fronts.push({ ...f, id: p.b.id, business: p.b, building, style: p.style, detail: p.detail, side: p.side, ctl: p.ctl, hours: parseHours(hrs) ?? (f.truck ? [[10, 18]] : [p.style.hours]), yaw: yawFromDir(f.nx, f.nz), nearby, index: this.fronts.length });
  }
}

function trimOverlaps(list: Frontage[]) {
  for (const f of list) {
    if (f.ctl?.exact) continue;
    for (const o of list) {
      if ((f.back ?? 0) < 1 && !(o.ctl?.exact && (o.back ?? 0) >= 1 && isShop(f))) continue;
      if (o === f || o.nx * f.nx + o.nz * f.nz < 0.95 || Math.abs(o.y - f.y) > 2) continue;
      const dx = o.ox - f.ox, dz = o.oz - f.oz, a = dx * f.tx + dz * f.tz, c = a + o.width;
      if (Math.abs(dx * f.nx + dz * f.nz) > 3 || a >= f.width || c <= 0) continue;
      if ((a + c) / 2 > f.width / 2) { if (a > 2.2) { f.width = a; f.abutR = true; } }
      else if (f.width - c > 2.2) { [f.ox, f.oz] = frontPoint(f, c, 0); f.width -= c; f.abutL = true; if (f.door >= 0) f.door -= c; }
      if (f.door !== -1) f.door = clamp(f.door, 0.95, f.width - 0.95);
    }
  }
}

const pinned = (p: Pending) => !!p.ctl.exact && (p.mode === 'full' || p.mode === 'office');
const held = (i: Slot) => !!i.f.seg || pinned(i.f);
const boardAt = (p: Pending) => { const a = p.detail.boardAt; return Array.isArray(a) && a.length === 2 && a.every(Number.isFinite) ? a : undefined; };

function packAround(items: Slot[], cap: number) {
  const out: { it: Slot; left: number }[] = [];
  const pins = items.filter((i) => pinned(i.f));
  const spans: [number, number, Slot[]][] = [];
  let a = 0.2;
  for (const it of pins) {
    const left = clamp(it.s - it.w / 2, 0, cap - it.w);
    out.push({ it, left });
    spans.push([a, left, []]); a = Math.max(a, left + it.w);
  }
  spans.push([a, cap - 0.2, []]);
  for (const it of items) if (!pinned(it.f)) {
    const miss = ([l, r]: [number, number, Slot[]]) => (r - l < 1.5 ? Infinity : Math.max(l - it.s, it.s - r, 0));
    const best = spans.reduce((m, q) => (miss(q) < miss(m) ? q : m));
    if (miss(best) < Infinity) best[2].push(it);
    else out.push({ it, left: clamp(it.s - it.w / 2, 0, cap - it.w) });
  }
  for (const [l, r, list] of spans) if (list.length) {
    const k = Math.min(1, (r - l) / list.reduce((t, i) => t + i.w, 0));
    for (const i of list) i.w *= k;
    pack(list.map((i) => i.s - l), list.map((i) => i.w), r - l).forEach((x, n) => out.push({ it: list[n], left: l + x }));
  }
  return out.sort((p, q) => p.left - q.left);
}

type Line = Pick<Frontage, 'ox' | 'oz' | 'tx' | 'tz' | 'nx' | 'nz'>;
type Run = Line & { len: number };
function line(e: Edge) { const len = Math.hypot(e.bx - e.ax, e.bz - e.az) || 1e-6, tx = (e.bx - e.ax) / len, tz = (e.bz - e.az) / len; return { ox: e.ax, oz: e.az, tx, tz, nx: -tz, nz: tx, len }; }
const isShop = (f: Frontage) => f.mode === 'full' || f.mode === 'office';

function reconcile(all: Frontage[]) {
  const shops = all.filter(isShop), hash = new SpatialHash<Frontage>(32);
  for (const f of shops) { const [x, z] = frontPoint(f, f.width / 2, 0); hash.insert(f, { minX: x - f.width / 2, maxX: x + f.width / 2, minZ: z - f.width / 2, maxZ: z + f.width / 2 }); }
  const around = (f: Frontage) => hash.query(...frontPoint(f, f.width / 2, 0), f.width / 2 + 4).filter((o) => o !== f);
  const done = new Set<Frontage>(), blades: XZ[] = [];
  const inside = (o: Frontage, [x, z]: XZ, deep: number) => { const dx = x - o.ox, dz = z - o.oz, u = dx * o.tx + dz * o.tz, d = dx * o.nx + dz * o.nz; return u > -0.1 && u < o.width + 0.1 && d > -0.3 && d < deep; };
  for (const f of [...shops].sort((a, b) => a.ox + a.oz * 0.37 - (b.ox + b.oz * 0.37))) {
    const near = around(f), bent = near.filter((o) => o.nx * f.nx + o.nz * f.nz < 0.95);
    if (bent.length) {
      const hem = (left: boolean) => { let k = 0; while (k < 1.6 && bent.some((o) => inside(o, frontPoint(f, left ? k + 0.2 : f.width - k - 0.2, 1.4), o.style.awning === 'none' ? 0.8 : 1.8))) k += 0.4; return k || undefined; };
      f.hemL = hem(true); f.hemR = hem(false);
    }
    if (f.style.blade !== 'none') {
      const first = f.door >= 0 && Math.abs(f.door - f.width / 2) > 0.3 ? f.door > f.width / 2 : (f.style.seed & 1) === 0;
      const at = (left: boolean) => frontPoint(f, left ? 0.2 : f.width - 0.2, 1.2);
      const room = (left: boolean) => { const p = at(left); return (left ? f.hemL : f.hemR) || bent.some((o) => inside(o, p, 1.8)) ? 0 : Math.min(6, ...blades.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))); };
      const asked = f.ctl?.bladeAt;
      f.bladeLeft = asked !== undefined ? bladeU(asked, f.width, 0.2) < f.width / 2 : room(first) < 3 && room(!first) > room(first) ? !first : first;
      blades.push(at(f.bladeLeft));
    }
    const twin = f.side ? near.find((o) => o.id === f.id && o.variant !== undefined) : undefined;
    const [first, n] = f.style.rooms ?? [0, VARIANTS[f.style.scene]];
    const rivals = near.filter((o) => done.has(o) && o.id !== f.id), seen = rivals.filter((o) => o.style.scene === f.style.scene).map((o) => o.variant);
    let v = first + ((f.style.seed >>> 7) % n);
    for (let i = 1; i < n && seen.includes(v); i++) v = first + ((v - first + 1) % n);
    let look = f.style.look ?? (f.style.seed >>> 11) % 6;
    for (let i = 0; i < 6 && rivals.some((o) => o.style.look === look); i++) look = (look + 1) % 6;
    if (look !== f.style.look) f.style = { ...f.style, look };
    f.variant = twin?.variant ?? v;
    done.add(f);
  }
}

function joinCorners(list: Frontage[]) {
  for (const f of list) {
    const c = f.ctl;
    if (f.side || !c?.wrap) continue;
    const all = list.filter((o) => o.id === f.id && o.ctl?.wrap), st = f.style, wide = c.wrap.whole;
    const y = Math.max(f.y, ...all.map((o) => o.y - 0.4)), top = Math.min(...all.map((o) => o.y + o.top)) - y;
    const storey = f.storey !== undefined && f.storey + f.y - y >= 2.95 ? f.storey + f.y - y : undefined;
    const H0 = f.height ?? shopHeight({ ...f, storey, top, width: wide }), H = Math.min(c.bandless && !c.sized ? Math.min(H0, 3.5) : H0, top - 0.04);
    const S = all.find((o) => o.ctl!.mount !== 'hidden') ?? f, k0 = S.ctl!, onBand = !S.carrier && (!k0.mount || k0.mount === 'wall' || k0.mount === 'canopy');
    let head = H - ((onBand && k0.h && Math.min(k0.h, H - 2.5)) || clamp(H * 0.23, 0.62, wide > 14 ? 1.3 : 1.05)) - 0.16;
    head = c.bandless ? H - 0.2 : Math.max(head, Math.min(st.awning !== 'none' ? 2.45 : 2.3, H - 0.62));
    if (onBand && !c.bandless && k0.y !== undefined) head = clamp(k0.y, 2.4, H - 0.5) - 0.07;
    const named = all.some((o) => o.ctl!.mount === 'awning'), slopes = all.some((o) => o.style.cloth?.on === 'slope' || o.extras?.some((x) => x.ctl.slope));
    const worded = all.some((o) => (o.style.cloth?.each && o.style.cloth.on !== 'slope') || o.extras?.some((x) => x.ctl.mount === 'awning' && !x.ctl.slope));
    const tall = all.some((o) => o.ctl!.mount === 'awning' && o.style.cloth?.on !== 'slope');
    const val = st.awning === 'canopy' ? (named || worded ? clamp((named && k0.h) || 0.45, 0.25, 1.2) : 0.18) : tall ? clamp(k0.h ?? 0.5, 0.3, 1) : worded ? 0.35 : 0.22;
    const want = slopes ? clamp((k0.mount === 'awning' && k0.h) || 0.75, 0.5, 1.4) : tall ? 0.35 : clamp(head - 2.45, 0.25, 0.55), drop = clamp(head + 0.02 - 2.1 - val, Math.min(0.25, want), want);
    const clear = Math.min(...all.map((o) => o.clear)), most = st.awning === 'canopy' ? 1.05 : 1.1;
    const depth = c.awningD ?? (named ? Math.min(Math.max(clear + 0.6, 0.8), most) : clear + 0.6 > 0.9 ? Math.min(clear + 0.6, most) : undefined);
    const shared = { head, clear, depth, val, drop, lip: st.awning === 'canopy' ? head - 0.1 : Math.max(head + 0.02, 2.1 + drop + val) };
    const runs = (o: Frontage) => o.style.awning !== 'none' && depth !== undefined && o.ctl!.span !== 'door';
    for (const o of all) {
      o.lowY = Math.min(o.lowY, y); o.y = y; o.top = top; o.storey = storey; o.height = H;
      const k = Object.assign(o.ctl!.wrap!, shared);
      if (o !== f) { o.variant = f.variant; o.style = { ...o.style, look: f.style.look }; }
      const [x, z] = frontPoint(o, o.width, 0), n = all.find((q) => q !== o && Math.hypot(q.ox - x, q.oz - z) < 0.3);
      if (!n) continue;
      k.r = n.ctl!.wrap!.l = Math.tan(Math.acos(clamp(o.nx * n.nx + o.nz * n.nz, -1, 1)) / 2);
      if (runs(o) && runs(n)) k.runR = n.ctl!.wrap!.runL = true;
    }
  }
}

function gapNear(items: Slot[], s: number, len: number, need: number): [number, number] | undefined {
  const taken = items.map((i) => [i.s - i.w / 2, i.s + i.w / 2]).sort((a, b) => a[0] - b[0]);
  let best: [number, number] | undefined, bd = Infinity, a = 0.2;
  for (const [t0, t1] of [...taken, [len - 0.2, len]]) {
    if (t0 - a >= need) { const d = Math.max(a - s, s - t0, 0); if (d < bd) { bd = d; best = [a, t0]; } }
    a = Math.max(a, t1);
  }
  return best;
}
const byGate = (w: Wall, s: number) => (w.gates?.length ? clamp(nearest(w.gates, s), 0, w.len) : w.entrances.length ? clamp(nearest(w.entrances, s) + 3.5, 0, w.len) : s);
const nearest = (a: number[], v: number) => a.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best));
const heightOf = (w: { geo: Geo }) => (x: number, z: number) => w.geo.height(x, z);

export const frontPoint = (f: Pick<Frontage, 'ox' | 'oz' | 'tx' | 'tz' | 'nx' | 'nz'>, u: number, d: number): XZ => [f.ox + f.tx * u + f.nx * d, f.oz + f.tz * u + f.nz * d];
