import type { Bounds, Polygon, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, ringArea } from '../../../core/geo.ts';
import { dist, edgeDist, isXZ, labelPoint } from '../util.ts';
import { roomName, type RoomFacts } from './names.ts';
import type { Occupant } from './title.ts';

export type IndoorKind = 'generated' | 'hero' | 'home';

export type Use = 'way' | 'study' | 'work' | 'food' | 'social' | 'shop' | 'sport' | 'stage' | 'living' | 'care' | 'wet' | 'core' | 'service' | 'home' | 'plain';

const USES: [RegExp, Use][] = [
  [/stair|elevat|\blift\b|escalat/, 'core'],
  [/restroom|toilet|bath|washroom|lavator|shower|locker|\bwc\b/, 'wet'],
  [/corridor|circulation|passage|hallway|^hall$|concourse|tunnel|walkway|breezeway|lobby|vestibule|foyer|atrium|rotunda|entr(y|ance)|reception|narthex|landing|waiting|commons/, 'way'],
  [/storage|stock|mech|utility|janitor|closet|chase|server|loading|garage|parking|kitchen_pro|commercial_kitchen|prep|data/, 'service'],
  [/dining|cafe|café|coffee|restaurant|\bbar\b|^bar|food|servery|kitchen|cafeteria|concession|canteen|pantry|break_room/, 'food'],
  [/clinic|exam|patient|treatment|nurse|pharm|medic|ward|health/, 'care'],
  [/gym|(?<!food_)court(?!yard)|fitness|pool|rink|track|field|arena|climb|weight|exercise/, 'sport'],
  [/theat|stage|auditorium|ballroom|event|worship|chapel|sanctuary|concert|recital|music|rehears|perform|gallery|exhibit|museum|stands|seating/, 'stage'],
  [/shop|retail|sales|grocery|store|bank|salon|checkout|counter/, 'shop'],
  [/bed|dorm|living|apartment|suite|loft|hotel|residence/, 'living'],
  [/class|lecture|seminar|lab|library|stack|reading|study|teach|instruction|studio|maker|computer/, 'study'],
  [/lounge|game|rec|patio|terrace|roof|social|chapter|bowling/, 'social'],
  [/office|admin|meeting|conference|work|laundry|mail/, 'work'],
];
export function useOf(kind: string | undefined, name?: string): Use {
  const k = String(kind ?? '').toLowerCase();
  if (k === 'reserved') return 'home';
  if (k === 'counter' && /desk|circulation|reference|loan/i.test(name ?? '')) return 'study';
  for (const [re, u] of USES) if (re.test(k)) return u;
  return 'plain';
}
export const isWay = (kind: string) => /corridor|^hall$|hallway|passage|circulation$|walkway|tunnel/.test(kind);
export const isCore = (kind: string) => /stair|elevat|^lift$/.test(kind);

export interface PlanRoom {
  id: string; name: string; kind: string; use: Use;
  poly: Polygon; box: Bounds; area: number;
  at: XZ; w: number; d: number;
  listed: boolean;
  num?: string;
  tenant?: string;
  closed?: boolean;
}

export type WayKind = 'exit' | 'stairs' | 'elevator' | 'ramp' | 'door' | 'home';
export interface PlanWay {
  kind: WayKind;
  at: XZ;
  land: XZ;
  name: string;
  said?: string;
  up?: boolean; down?: boolean;
  to?: number[];
  stops?: boolean;
  main?: boolean;
  beyond?: boolean;
  yaw?: number;
  street?: XZ;
}

export interface PlanSpot { at: XZ; name: string; icon: string; color: string; detail?: string }

export class Grid {
  readonly ox: number; readonly oz: number; readonly c: number; readonly s: number;
  readonly yaw: number; readonly cell: number; readonly w: number; readonly h: number;
  free: Uint8Array;
  constructor(origin: XZ, yaw: number, cell: number, w: number, h: number) {
    this.ox = origin[0]; this.oz = origin[1]; this.yaw = yaw; this.c = Math.cos(yaw); this.s = Math.sin(yaw);
    this.cell = cell; this.w = w; this.h = h; this.free = new Uint8Array(w * h);
  }
  u(x: number, z: number) { return (x - this.ox) * this.c - (z - this.oz) * this.s; }
  v(x: number, z: number) { return (x - this.ox) * this.s + (z - this.oz) * this.c; }
  world(u: number, v: number): XZ { return [this.ox + u * this.c + v * this.s, this.oz - u * this.s + v * this.c]; }
  index(x: number, z: number) {
    const i = Math.floor(this.u(x, z) / this.cell), j = Math.floor(this.v(x, z) / this.cell);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  center(k: number): XZ { return this.world(((k % this.w) + 0.5) * this.cell, (Math.floor(k / this.w) + 0.5) * this.cell); }
  fill(poly: Polygon, fn: (k: number) => void) {
    const rings = poly.map((r) => r.map(([x, z]) => [this.u(x, z) / this.cell, this.v(x, z) / this.cell] as XZ)), b = boundsOf(rings[0]), xs: number[] = [];
    for (let j = Math.max(0, Math.floor(b.minZ)); j < Math.min(this.h, Math.ceil(b.maxZ)); j++) {
      const y = j + 0.5;
      xs.length = 0;
      for (const r of rings) for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
        const a = r[i], q = r[p];
        if (a[1] > y !== q[1] > y) xs.push(a[0] + ((y - a[1]) / (q[1] - a[1])) * (q[0] - a[0]));
      }
      xs.sort((m, n) => m - n);
      for (let n = 0; n + 1 < xs.length; n += 2) for (let i = Math.max(0, Math.ceil(xs[n] - 0.5)), e = Math.min(this.w, Math.ceil(xs[n + 1] - 0.5)); i < e; i++) fn(j * this.w + i);
    }
  }
  nearest(x: number, z: number, r = 4) {
    const k0 = this.index(x, z);
    if (k0 >= 0 && this.free[k0]) return k0;
    const ci = Math.floor(this.u(x, z) / this.cell), cj = Math.floor(this.v(x, z) / this.cell), n = Math.ceil(r / this.cell);
    let best = -1, bd = Infinity;
    for (let d = 1; d <= n && d - 1.5 < bd; d++) {
      for (let j = cj - d; j <= cj + d; j++) {
        if (j < 0 || j >= this.h) continue;
        const edge = j === cj - d || j === cj + d;
        for (let i = ci - d; i <= ci + d; i += edge ? 1 : 2 * d) {
          if (i < 0 || i >= this.w) continue;
          const q = Math.hypot(i - ci, j - cj);
          if (q < bd && this.free[j * this.w + i]) { bd = q; best = j * this.w + i; }
        }
      }
    }
    return best;
  }
  clear(a: number, b: number) {
    const ai = a % this.w, aj = Math.floor(a / this.w), di = (b % this.w) - ai, dj = Math.floor(b / this.w) - aj, n = Math.max(Math.abs(di), Math.abs(dj)) * 2;
    for (let t = 1; t < n; t++) {
      const i = Math.round(ai + (di * t) / n), j = Math.round(aj + (dj * t) / n);
      if (!this.free[j * this.w + i]) return false;
    }
    return true;
  }
}

export interface Trace { grid: Grid; cells: Uint8Array; room: Int16Array;   rise: Float32Array }
export const FLOOR = 1, FURNITURE = 2, WALL = 3;

export interface Flight { poly: Polygon; yaw: number }

export interface FloorPlan {
  level: number;
  name: string;
  y: number;
  bounds: Bounds;
  rooms: PlanRoom[];
  walls: number[];
  outer: number[];
  windows: number[];
  furniture: XZ[][];
  flights: Flight[];
  ways: PlanWay[];
  spots: PlanSpot[];
  trace?: Trace;
  grid: Grid | null;
  sketch?: boolean;
  focus?: Bounds;
  context?: { titles?: readonly string[]; keep?: readonly string[] };
}

export interface Storey { level: number; name: string; y: number; exit: boolean; rooms: Polygon[] }

export interface Indoor {
  kind: IndoorKind;
  buildingId: string;
  title: string;
  level: number;
  here?: string;
  me: XZ;
  storeys: Storey[];
  footprint?: Polygon;
  sited: boolean;
  underground: boolean;
  joined: string[];
  tenants?: Occupant[];
  plan(level: number): FloorPlan | null;
  ms: number;
}

export const isPoly = (p: unknown): p is Polygon => Array.isArray(p) && Array.isArray(p[0]) && p[0].length >= 3 && isXZ(p[0][0]);

export function blank(level: number, name: string, y: number): FloorPlan {
  return { level, name, y, bounds: { minX: 0, minZ: 0, maxX: 0, maxZ: 0 }, rooms: [], walls: [], outer: [], windows: [], furniture: [], flights: [], ways: [], spots: [], grid: null };
}

export function union(list: Bounds[]): Bounds {
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const q of list) { b.minX = Math.min(b.minX, q.minX); b.minZ = Math.min(b.minZ, q.minZ); b.maxX = Math.max(b.maxX, q.maxX); b.maxZ = Math.max(b.maxZ, q.maxZ); }
  return b;
}
export const around = (p: XZ, r: number): Bounds => ({ minX: p[0] - r, minZ: p[1] - r, maxX: p[0] + r, maxZ: p[1] + r });
export const polyArea = (p: Polygon) => p.reduce((a, r, i) => a + (i ? -1 : 1) * Math.abs(ringArea(r)), 0);
export const nearPoly = (p: Polygon, b: Bounds, x: number, z: number, r: number) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r && (inPolygon(p, x, z) || (r > 0 && edgeDist(p[0], x, z) < r));

export function quad(c: XZ, w: number, d: number, yaw: number): XZ[] {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), ax = (cs * w) / 2, az = (-sn * w) / 2, bx = (sn * d) / 2, bz = (cs * d) / 2;
  return [[c[0] - ax - bx, c[1] - az - bz], [c[0] + ax - bx, c[1] + az - bz], [c[0] + ax + bx, c[1] + az + bz], [c[0] - ax + bx, c[1] - az + bz]];
}
export function across(out: number[], at: XZ, yaw: number, w: number) {
  const dx = (Math.cos(yaw) * w) / 2, dz = (-Math.sin(yaw) * w) / 2;
  out.push(at[0] - dx, at[1] - dz, at[0] + dx, at[1] + dz);
}

const EVERYDAY = /^(?:office|restrooms?|bathroom|closet|corridor|hallway|bedroom|dorm room|kitchen|vestibule|back room)$/i;

export interface Naming { keep?: readonly string[]; building?: string }

export function makeRoom(r: RoomFacts & { id: string; polygon: Polygon }, kind = r.kind, box?: { center: XZ; yaw: number; width: number; depth: number }, n: Naming = {}): PlanRoom {
  const b = boundsOf(r.polygon[0]), area = polyArea(r.polygon), k = String(kind || r.kind || '');
  const label = roomName(r, k, n.keep, n.building), name = label.name;
  let at = labelPoint(r.polygon), w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  if (box && box.width > 0.5 && box.depth > 0.5) {
    const cs = Math.abs(Math.cos(box.yaw)), sn = Math.abs(Math.sin(box.yaw));
    at = box.center; w = box.width * cs + box.depth * sn; d = box.width * sn + box.depth * cs;
  } else {
    const span = (dx: number, dz: number) => { let n = 0; while (n < 60 && inPolygon(r.polygon, at[0] + dx * (n + 0.5), at[1] + dz * (n + 0.5))) n += 0.5; return n + 0.25; };
    w = Math.min(w, span(1, 0) + span(-1, 0)); d = Math.min(d, span(0, 1) + span(0, -1));
  }
  const listed = !!name && !isCore(k) && !isWay(k) && area >= 12 && !EVERYDAY.test(name) && (label.own || area > 60 && !/apartment|guest room|(?:single|double|triple|quad) room/.test(name.toLowerCase()));
  return { id: r.id, name, kind: k, use: useOf(k, r.name), poly: r.polygon, box: b, area, at, w, d, listed, ...(label.num ? { num: label.num } : {}), ...(label.tenant ? { tenant: label.tenant } : {}) };
}

export const roomAt = (p: FloorPlan, x: number, z: number, r = 0): PlanRoom | undefined => {
  let best: PlanRoom | undefined;
  for (const q of p.rooms) if ((!best || q.area < best.area) && nearPoly(q.poly, q.box, x, z, 0)) best = q;
  if (best || !r) return best;
  return p.rooms.find((q) => nearPoly(q.poly, q.box, x, z, r));
};

export function addWay(ways: PlanWay[], w: PlanWay) {
  const climb = w.kind === 'stairs' || w.kind === 'elevator' || w.kind === 'ramp';
  const o = ways.find((q) => q.kind === w.kind && dist(q.at, w.at) < (climb ? (w.kind === 'elevator' ? 6 : 3.5) : 1.5));
  if (!o) { ways.push(w); return w; }
  o.up ||= w.up; o.down ||= w.down; o.main ||= w.main;
  if (w.to) o.to = [...new Set([...(o.to ?? []), ...w.to])];
  o.said ||= w.said;
  return o;
}
export const WAY_NAME: Record<WayKind, string> = { exit: 'Exit', stairs: 'Stairs', elevator: 'Elevator', ramp: 'Ramp', door: 'Passage', home: 'Home' };

export function pruneWindows(p: FloorPlan) {
  const T = p.trace;
  if (!T) return;
  const g = T.grid, near = (x: number, z: number) => {
    for (const r of [0, 0.5, 0.9]) for (let i = 0; i < 8; i++) {
      const c = g.index(x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r);
      if (c >= 0 && T.cells[c]) return true;
    }
    return false;
  };
  const out: number[] = [];
  for (let i = 0; i + 3 < p.windows.length; i += 4) {
    const [a, b, c, d] = p.windows.slice(i, i + 4);
    if (near((a + c) / 2, (b + d) / 2) && near(a * 0.8 + c * 0.2, b * 0.8 + d * 0.2) && near(a * 0.2 + c * 0.8, b * 0.2 + d * 0.8)) out.push(a, b, c, d);
  }
  p.windows = out;
}

const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
export function shortFloors(S: { name: string; level: number }[]) {
  const byLevel = S.map((s) => (s.level < 0 ? `B${s.level < -1 ? -s.level : ''}` : String(s.level + 1)));
  const said = S.map(({ name }) => {
    const n = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(name)?.[1], i = ORD.findIndex((o) => new RegExp(`\\b${o}\\b`, 'i').test(name));
    if (/mezz/i.test(name)) return 'M';
    if (/basement|cellar|ground/i.test(name)) return n && !/^ground/i.test(name) ? `B${n}` : '';
    return n ?? (i >= 0 ? String(i + 1) : '');
  });
  const out = S.map((_, i) => said[i] || (said.includes(byLevel[i]) ? { balcony: 'Bal', penthouse: 'PH' }[S[i].name.toLowerCase()] ?? S[i].name[0]?.toUpperCase() ?? '' : byLevel[i]));
  return new Set(out).size === out.length ? out : byLevel;
}

export function neighbours(storeys: Storey[], level: number) {
  const i = storeys.findIndex((s) => s.level === level);
  return { below: i > 0 ? storeys[i - 1] : undefined, above: i >= 0 ? storeys[i + 1] : undefined };
}

export function squareYaw(polys: Polygon[]) {
  const bins = new Float64Array(90), Q = Math.PI / 2;
  for (const p of polys) {
    const r = p[0];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const dx = r[i][0] - r[j][0], dz = r[i][1] - r[j][1], len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const a = (((Math.atan2(-dz, dx) % Q) + Q) % Q) / Q * 90;
      bins[Math.round(a) % 90] += len;
    }
  }
  let best = 0;
  for (let i = 1; i < 90; i++) if (bins[i] > bins[best]) best = i;
  if (bins[0] + bins[1] + bins[89] >= bins[best] * 0.5) return 0;
  let sx = 0, sy = 0;
  for (const p of polys) {
    const r = p[0];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const dx = r[i][0] - r[j][0], dz = r[i][1] - r[j][1], len = Math.hypot(dx, dz), a = Math.atan2(-dz, dx);
      const off = Math.abs(((((a / Q) * 90 - best) % 90) + 135) % 90 - 45);
      if (off < 1.5) { sx += Math.cos(a * 4) * len; sy += Math.sin(a * 4) * len; }
    }
  }
  return Math.atan2(sy, sx) / 4;
}

export function gridOver(pts: XZ[], yaw: number, pad: number, cell: number, max: number) {
  const g = new Grid(pts[0], yaw, 1, 1, 1), b = boundsOf(pts.map(([x, z]) => [g.u(x, z), g.v(x, z)] as XZ));
  const W = b.maxX - b.minX + 2 * pad, H = b.maxZ - b.minZ + 2 * pad;
  cell = Math.max(cell, Math.sqrt((W * H) / max));
  return new Grid(g.world(b.minX - pad, b.minZ - pad), yaw, cell, Math.ceil(W / cell), Math.ceil(H / cell));
}

export function route(g: Grid, from: XZ, to: XZ): XZ[] {
  const a = g.nearest(from[0], from[1], 5), b = g.nearest(to[0], to[1], 6);
  if (a < 0 || b < 0) return [];
  if (a === b || g.clear(a, b)) return [from, g.center(b), to].filter((p, i, l) => i === 0 || dist(p, l[i - 1]) > 0.05);
  const { w, h, free } = g, N = w * h, cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const bi = b % w, bj = (b - bi) / w;
  const guess = (i: number, j: number) => { const x = Math.abs(i - bi), y = Math.abs(j - bj); return Math.max(x, y) + 0.414 * Math.min(x, y); };
  const heapK: number[] = [], heapF: number[] = [];
  const push = (k: number, f: number) => {
    let i = heapK.length; heapK.push(k); heapF.push(f);
    while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapK[i] = heapK[p]; heapF[i] = heapF[p]; i = p; }
    heapK[i] = k; heapF[i] = f;
  };
  const pop = () => {
    const top = heapK[0], k = heapK.pop()!, f = heapF.pop()!, n = heapK.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && heapF[c + 1] < heapF[c]) c++;
        if (heapF[c] >= f) break;
        heapK[i] = heapK[c]; heapF[i] = heapF[c]; i = c;
      }
      heapK[i] = k; heapF[i] = f;
    }
    return top;
  };
  cost[a] = 0; push(a, 0);
  let seen = 0;
  while (heapK.length) {
    const k = pop();
    if (k === b) break;
    if (done[k]) continue;
    done[k] = 1;
    if (++seen > 250000) return [];
    const i = k % w, j = (k - i) / w;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const x = i + di, y = j + dj;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const m = y * w + x;
      if (!free[m] || done[m] || (di && dj && (!free[j * w + x] || !free[y * w + i]))) continue;
      const tight = x > 0 && y > 0 && x < w - 1 && y < h - 1 && (!free[m - 1] || !free[m + 1] || !free[m - w] || !free[m + w]);
      const c = cost[k] + (di && dj ? 1.414 : 1) + (tight ? 1.5 : 0);
      if (c < cost[m]) { cost[m] = c; prev[m] = k; push(m, c + guess(x, y) * 1.05); }
    }
  }
  if (prev[b] < 0) return [];
  const cells: number[] = [];
  for (let k = b; k >= 0; k = prev[k]) cells.push(k);
  cells.reverse();
  const out: XZ[] = [from];
  for (let i = 0; i < cells.length - 1;) {
    let j = Math.min(cells.length - 1, i + 1);
    let step = 2;
    while (j < cells.length - 1 && g.clear(cells[i], cells[Math.min(cells.length - 1, i + step)])) { j = Math.min(cells.length - 1, i + step); step *= 2; }
    let hi = Math.min(cells.length - 1, i + step);
    while (hi - j > 1) { const mid = (j + hi) >> 1; if (g.clear(cells[i], cells[mid])) j = mid; else hi = mid; }
    if (g.clear(cells[i], cells[hi])) j = hi;
    out.push(g.center(cells[j]));
    i = j;
  }
  if (dist(out[out.length - 1], to) > 0.3) out.push(to); else out[out.length - 1] = to;
  return out;
}

const parts = new WeakMap<Grid, Int32Array>();
function partAt(g: Grid, [x, z]: XZ) {
  let part = parts.get(g);
  if (!part) {
    const { w, free } = g, N = free.length, q = new Int32Array(N);
    parts.set(g, (part = new Int32Array(N)));
    let id = 0;
    for (let c = 0; c < N; c++) {
      if (!free[c] || part[c]) continue;
      let n = 0; q[n++] = c; part[c] = ++id;
      const visit = (m: number) => { if (free[m] && !part![m]) { part![m] = id; q[n++] = m; } };
      while (n) { const k = q[--n], i = k % w; if (i > 0) visit(k - 1); if (i < w - 1) visit(k + 1); if (k >= w) visit(k - w); if (k + w < N) visit(k + w); }
    }
  }
  return part[g.nearest(x, z, 5)] ?? 0;
}
export const walkable = (p: FloorPlan, a: XZ, b: XZ) => { if (!p.grid) return true; const m = partAt(p.grid, a); return !m || m === partAt(p.grid, b); };
const apart = (p: FloorPlan, a: XZ, b: XZ) => (walkable(p, a, b) ? 0 : 10000);

export function climbToward(plan: FloorPlan, storeys: Storey[], me: XZ, level: number, there: XZ): PlanWay | undefined {
  const at = (l: number) => { const i = storeys.findIndex((s) => s.level === l); return i >= 0 ? i : storeys.filter((s) => s.level < l).length - 0.5; };
  const d = at(level) - at(plan.level);
  if (!d) return undefined;
  let best: PlanWay | undefined, bc = Infinity;
  for (const w of plan.ways) {
    if (!(d > 0 ? w.up : w.down)) continue;
    const direct = w.to?.includes(level);
    const c = dist(me, w.land) + dist(w.land, there) * 0.7 - (w.kind === 'elevator' && Math.abs(d) > 1 && (direct || !w.stops) ? 25 : 0) - (direct ? 8 : 0) + apart(plan, me, w.land);
    if (c < bc) { bc = c; best = w; }
  }
  return best;
}
export function exitToward(plan: FloorPlan, me: XZ, there: XZ): PlanWay | undefined {
  let best: PlanWay | undefined, bc = Infinity;
  for (const w of plan.ways) if (w.kind === 'exit') {
    const c = dist(me, w.land) * 1.5 + dist(w.street ?? w.at, there) - (w.main ? 10 : 0) + apart(plan, me, w.land);
    if (c < bc) { bc = c; best = w; }
  }
  return best;
}
