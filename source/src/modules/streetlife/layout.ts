import type { Bounds, Building, Business, Road, XZ } from '../../core/data.ts';
import { groundsOf } from '../../core/building-grounds.ts';
import { boundsOf, isDrivable, ringArea, yawForward, yawFromDir } from '../../core/geo.ts';
import type { WallFace } from '../buildings/api.ts';
import { SHORT, bayStations, blankStretches, clearBefore, clearOfGlass, edgeAhead, glassBetween, trimFromGlass } from '../world/terrainfix/grade/service.ts';
import { mountOf, specOf, type Kind, type Variant } from './catalog.ts';
import { hash, onRect, overlap, pick, random, rect, type Rect, type Rng } from './geom.ts';
import { openBeds } from './terrainfix/bakes/bed-gaps.ts';
import { tiltAll } from './terrainfix/props/tilt.ts';
import { AlleyBins } from './ncol4/alleybins.ts';
import { Site, WALKABLE, halfWidth, isAlley, isStreet, type Allowance, type Env } from './site.ts';

export interface Item { kind: Kind; model: number; x: number; y: number; z: number; yaw: number;   tiltX?: number; tiltZ?: number;   tone: number; host?: string;   apron?: { x: number; z: number; yaw: number; w: number; d: number;   tops: number[];   soil: number } }
export const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

type Use = 'annex' | 'house' | 'flats' | 'garage' | 'shop' | 'office' | 'campus' | 'works';
const NEVER = /parking|stadium|arena|canopy|greenhouse|roof|carport|chapel|memorial/;
const FOOD = /restaurant|fast_?food|cafe|pizza|bakery|asian|dessert|boba|dining/, BAR = /^(bar|club|pub|nightclub)/;

export function useOf(b: Building, area: number): Use | null {
  const k = b.kind ?? '';
  if (NEVER.test(k) || /^(gate|shelter|pavilion)\b/i.test(b.name ?? '') || b.facade?.features?.some((f) => /no.?clutter/.test(f)) || b.height < 2.3) return null;
  if (/utilit|garage|shed|industr|warehouse|agricult|service/.test(k)) return area < 90 && !b.name ? (area > 14 ? 'garage' : null) : area > 40 ? 'works' : null;
  if (area < 35) return null;
  if (k === 'house' || (k === 'residential' && area < 230 && (b.units ?? 1) <= 2 && b.levels <= 2)) return 'house';
  if (k === 'residential') return 'flats';
  if (k === 'commercial' || k === 'retail') return 'shop';
  if (/academic|dorm|library|dining|hospital|medical/.test(k)) return area > 350 ? 'campus' : null;
  if (/office|hotel/.test(k)) return 'office';
  return null;
}

function inAlley(b: Building, q: Bounds, env: Env) {
  if (!/^(religious|other|dorm|library|academic|medical)$/.test(b.kind ?? '') || b.height < 2.3 || b.facade?.features?.some((f) => /no.?clutter/.test(f))) return false;
  return env.geo.roadsNear((q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, Math.max(q.maxX - q.minX, q.maxZ - q.minZ) / 2 + 18, isAlley).length > 0;
}

const SERVICE = new Set<Kind>(['dumpster', 'grease', 'pallets', 'kegs', 'cone', 'crates', 'boxes', 'trashbags']);
const PADDED = new Set<Kind>(['dumpster', 'grease', 'pallets', 'kegs', 'crates', 'boxes']);
export const PAD = 0.04;
const SOFT = /grass|dirt|mulch|gravel/;
const SLABBED = new Set<Kind>(['condenser', 'transformer', 'cabinet']);
interface Bay { f: Face; it: Item; s0: number; s1: number; o1: number }
interface Face extends WallFace {   alley?: number;   yard?: boolean;   behind?: Face;
    from: number; to: number; yaw: number; score: number; back: boolean; lane: Road | null; gap: number; mid: XZ }
interface Search { off?: number; near?: Spot | null; spread?: number; model?: number; want?: Allowance['want']; ends?: boolean }
interface Spot { f: Face; s: number; m?: number }

const along = (f: Face, s: number, out: number): XZ => [f.at[0] + f.dir[0] * s + f.normal[0] * out, f.at[1] + f.dir[1] * s + f.normal[1] * out];
export const CELL = 64;
type Owner = { x: number; z: number; b?: Building; r?: Road; i?: number; tree?: [number, number] };

export interface Kept {
  take(i: number, j: number, owned: Building[]): Item[] | undefined;
}

export class Layout {
  readonly site: Site;
  private env: Env;
  private owners = new Map<number, Owner[]>();
  private done = new Map<number, Item[]>();
  private shops = new Map<string, Business[]>();
  private models = new Map<Kind, number[]>();
  private variants: readonly Variant[];
  private out: Item[] = [];
  private taken: Rect[] = [];
  private hung: XZ[] = [];
  private bays: Bay[] = [];
  private stands: Bay[] = [];
  private quads: XZ[];
  density: number;
  private bins: AlleyBins;
  kept?: Kept;

  constructor(env: Env, variants: readonly Variant[], density = 1) {
    this.env = env; this.site = new Site(env); this.variants = variants; this.density = density;
    variants.forEach((v, i) => this.models.set(v.kind, [...(this.models.get(v.kind) ?? []), i]));
    for (const s of env.data.businesses ?? []) if (s.buildingId) this.shops.set(s.buildingId, [...(this.shops.get(s.buildingId) ?? []), s]);
    this.quads = (env.data.places ?? []).filter((p) => p.kind === 'quad' && p.at).map((p) => p.at);
    for (const b of env.data.buildings ?? []) {
      const r = b.polygon?.[0];
      if (!r || r.length < 3 || b.landmark || env.authored?.(b)) continue;
      const q = boundsOf(r);
      if (!useOf(b, Math.abs(ringArea(r))) && !inAlley(b, q, env)) continue;
      this.own({ x: (q.minX + q.maxX) / 2, z: (q.minZ + q.maxZ) / 2, b });
    }
    for (const r of env.data.roads ?? []) {
      if (!isStreet(r) || r.bridge || !(r.points?.length > 1)) continue;
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1];
        if (Math.hypot(bx - ax, bz - az) >= 8) this.own({ x: (ax + bx) / 2, z: (az + bz) / 2, r, i });
      }
    }
    this.bins = new AlleyBins(env.alleys, variants, env.seed, (x, z) => env.groundY(x, z), (x, z) => Layout.key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!env.trees) for (const p of env.data.props ?? []) if (p.kind === 'tree' && p.at) this.own({ x: p.at[0], z: p.at[1], tree: p.at });
  }

  private own(o: Owner) {
    const k = Layout.key(Math.floor(o.x / CELL), Math.floor(o.z / CELL)), l = this.owners.get(k);
    if (l) l.push(o); else this.owners.set(k, [o]);
  }
  static readonly SPILL = 50;
  static key(i: number, j: number) { return (i + 2048) * 4096 + j + 2048; }
  has(i: number, j: number) { return this.done.has(Layout.key(i, j)); }
  ready(i: number, j: number) { return this.done.get(Layout.key(i, j)); }
  *cells(): Generator<[number, number]> { for (const k of this.owners.keys()) yield [Math.floor(k / 4096) - 2048, (k % 4096) - 2048]; }
  owned(i: number, j: number): Building[] { return (this.owners.get(Layout.key(i, j)) ?? []).flatMap((o) => (o.b && this.dresses(this.rng(o.b.id)) ? [o.b] : [])); }

  cell(i: number, j: number): Item[] {
    const k = Layout.key(i, j);
    let l = this.done.get(k);
    while (!l) { this.step(i, j); l = this.done.get(k); }
    return l;
  }

  private part = new Map<number, { n: number; l: Item[] }>();
  step(i: number, j: number, gently = false): boolean {
    const k = Layout.key(i, j);
    if (this.done.has(k)) return true;
    const os = this.owners.get(k) ?? [];
    let p = this.part.get(k);
    if (!p && this.kept && os.length) { const had = this.kept.take(i, j, this.owned(i, j)); if (had) { this.finish(k, had); return true; } }
    if (!p) this.part.set(k, (p = { n: 0, l: os.length || this.env.trees ? this.grates(i, j) : [] }));
    this.out = p.l;
    for (let n = 0; n < 6 && p.n < os.length; n++) {
      const o = os[p.n];
      if (gently && o.b && this.env.warmWalls && this.dresses(this.rng(o.b.id)) && !this.env.warmWalls(o.b.id)) return false;
      p.n++;
      if (o.b) { this.bays = []; this.stands = []; const use = this.building(o.b); this.pave(use !== 'house' && use !== 'garage'); openBeds(o.b, this.stands, this.env, (c, yaw, hw, hd) => this.tops(c, yaw, hw, hd)); break; }
      if (o.r) this.street(o.r, o.i!);
      if (o.tree) this.grate(o.tree[0], o.tree[1], 0.2);
    }
    if (p.n < os.length) return false;
    const g = groundsOf(this.env.data);
    if (g?.clearings.length) p.l = p.l.filter((it) => !g.clears(it.kind, it.x, it.z, it.host));
    p.l.push(...this.bins.in(k));
    this.part.delete(k);
    tiltAll(p.l, this.variants, this.env.groundY);
    this.finish(k, p.l);
    return true;
  }

  private finish(k: number, l: Item[]) {
    this.done.set(k, l);
    for (const it of l) {
      if (it.apron) this.cover(it.apron.x, it.apron.z, it.apron.yaw, it.apron.w + 0.2, it.apron.d + 0.2);
      else if (SLABBED.has(it.kind)) {
        const v = this.variants[it.model], [fx, fz] = yawForward(it.yaw), o = specOf(it.kind).wall ? (v.d + 0.3) / 2 : 0;
        this.cover(it.x + fx * o, it.z + fz * o, it.yaw, v.w + 0.2, o ? v.d - 0.1 : v.d + 0.2);
      }
    }
  }

  private covers = new Map<number, { x: number; z: number; yaw: number; sx: number; sy: number; sz: number }[]>();
  private cover(x: number, z: number, yaw: number, sx: number, sz: number) {
    const c = { x, z, yaw, sx, sy: 0, sz }, R = Math.hypot(sx, sz) / 2 + 6;
    for (let i = Math.floor((x - R) / 16); i <= Math.floor((x + R) / 16); i++) for (let j = Math.floor((z - R) / 16); j <= Math.floor((z + R) / 16); j++) {
      const k = Layout.key(i, j), l = this.covers.get(k);
      if (l) l.push(c); else this.covers.set(k, [c]);
    }
  }
  covered(x: number, z: number) { return this.covers.get(Layout.key(Math.floor(x / 16), Math.floor(z / 16))) ?? []; }

  knows(x: number, z: number, r: number) {
    const m = r + Layout.SPILL;
    for (let i = Math.floor((x - m) / CELL); i <= Math.floor((x + m) / CELL); i++) for (let j = Math.floor((z - m) / CELL); j <= Math.floor((z + m) / CELL); j++) if (!this.has(i, j)) return false;
    return true;
  }

  near(x: number, z: number, r: number): Item[] {
    const out: Item[] = [], m = r + Layout.SPILL;
    for (let i = Math.floor((x - m) / CELL); i <= Math.floor((x + m) / CELL); i++) for (let j = Math.floor((z - m) / CELL); j <= Math.floor((z + m) / CELL); j++)
      for (const it of this.cell(i, j)) if (Math.hypot(it.x - x, it.z - z) <= r) out.push(it);
    return out;
  }

  private rng(id: string) { return random(hash(id) ^ this.env.seed); }
  private chance(R: Rng, p: number) { return R() < p * this.density; }
  private model(R: Rng, k: Kind, among = this.models.get(k)) {
    if (!among?.length) return -1;
    if (among.length === 1) return among[0];
    const w = (i: number) => this.variants[i].weight ?? 1;
    let t = R() * among.reduce((s, i) => s + w(i), 0);
    for (const i of among) if ((t -= w(i)) < 0) return i;
    return among[among.length - 1];
  }
  private other(R: Rng, m: number) {
    const k = this.variants[m].kind, l = this.models.get(k)!;
    return l.length > 1 ? this.model(R, k, l.filter((i) => i !== m)) : m;
  }
  private add(model: number, kind: Kind, x: number, y: number, z: number, yaw: number, R: Rng, host?: string) {
    const it: Item = { kind, model, x, y, z, yaw, tone: 0.86 + R() * 0.24, host };
    this.out.push(it);
    return it;
  }


  private free(r: Rect, a: Allowance): number | null {
    if (this.taken.some((t) => overlap(r, t, 0.1))) return null;
    return this.site.fits(r, a);
  }

  private faces(b: Building, use: Use): Face[] {
    const given = this.env.walls ? this.env.walls(b.id) : this.outline(b);
    if (!given) return [];
    const ents = this.site.entrances(b), main = ents.find((e) => e.main) ?? ents[0];
    let front = b.front ?? main?.yaw;
    if (front === undefined) { const c = b.polygon[0][0], h = this.env.geo.nearestRoad(c[0], c[1], 80, isStreet); if (h) front = yawFromDir(h.x - c[0], h.z - c[1]); }
    const [fx, fz] = yawForward(front ?? 0);
    return given.map((w) => {
      const [nx, nz] = w.normal, mid: XZ = [w.at[0] + (w.dir[0] * w.length) / 2, w.at[1] + (w.dir[1] * w.length) / 2];
      const facing = front === undefined ? 0 : nx * fx + nz * fz;
      let lane: Road | null = null, gap = 40, street = 60, alley: number | undefined;
      for (const h of this.env.geo.roadsNear(mid[0] + nx * 6, mid[1] + nz * 6, 36, isDrivable)) {
        const ahead = (h.x - mid[0]) * nx + (h.z - mid[1]) * nz, along2 = Math.abs(h.dx * nx + h.dz * nz);
        if (ahead < 0 || along2 > 0.5) continue;
        const g = ahead - halfWidth(h.road);
        if (isAlley(h.road) && g > 2 && g < 18 && Math.abs((h.x - mid[0]) * w.dir[0] + (h.z - mid[1]) * w.dir[1]) < w.length / 2 && !this.between(mid, w.normal, g)) alley = Math.min(alley ?? g, g);
        if (h.road.kind === 'service' && h.road.tags?.service !== 'driveway') { if (g < gap) { gap = g; lane = h.road; } }
        else if (h.road.kind !== 'service') street = Math.min(street, g);
      }
      if (lane && street < gap) { lane = null; gap = 40; }
      const lot = this.site.areaAt(mid[0] + nx * 3, mid[1] + nz * 3)?.kind === 'parking';
      const back = facing < -0.7;
      const score = (back ? 3 : 1) + (lane ? 2 : 0) + (lot ? 1 : 0) - (street < 15 && !back ? 2.5 : 0) + Math.min(w.length, 20) / 20;
      const f: Face = { ...w, alley, yaw: yawFromDir(nx, nz), score, back, lane, gap, mid, from: 0, to: w.length };
      const toward = w.dir[0] * fx + w.dir[1] * fz;
      if (Math.abs(toward) > 0.7 && street < 40 && use !== 'house' && !lane) { if (toward > 0) f.to = w.length * 0.6; else f.from = w.length * 0.4; }
      return facing > 0.6 || w.front || (use !== 'house' && (street < 12 || w.street) && ((!back && !(lane && street >= 12)) || (!lane && !lot))) ? { ...f, front: true } : f;
    });
  }

  private between(at: XZ, n: XZ, d: number) {
    for (let o = 1.5; o < d; o += 2) if (this.env.geo.buildingAt(at[0] + n[0] * o, at[1] + n[1] * o)) return true;
    return false;
  }

  private outline(b: Building): WallFace[] {
    const r = b.polygon[0], g = ringArea(r) > 0 ? 1 : -1, out: WallFace[] = [];
    r.forEach((a, i) => {
      const c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (L < 2) return;
      const tx = (c[0] - a[0]) / L, tz = (c[1] - a[1]) / L, nx = tz * g, nz = -tx * g;
      const use = L > 5 && b.facade?.windowStyle !== 'none' ? [{ s0: 2.4, s1: L - 2.4, y0: b.baseY + 0.9, y1: b.baseY + 2.6, out: 0, kind: 'window' as const }] : [];
      out.push({ at: a, dir: [tx, tz], normal: [nx, nz], length: L, top: b.baseY + b.height, clear: 20, front: false, street: false, plinth: 0.07, use });
    });
    return out;
  }

  private bare(f: Face, s: number, half: number, y: number, v: Variant) {
    const mount = mountOf(v), tall = y + v.h;
    if (PADDED.has(v.kind) && !clearOfGlass(f, s, half, y, v.h, v.kind)) return false;
    for (const u of f.use) {
      const margin = u.kind === 'door' ? 1.3 + (mount ? 0 : 0.4) : u.kind === 'bay' ? 1.2 : u.kind === 'solid' ? 0.15 : v.kind === 'dumpster' ? 0.2 : 0.08;
      if (u.s1 < s - half - margin || u.s0 > s + half + margin) continue;
      if (u.kind === 'door' || u.kind === 'bay') return false;
      if (u.y0 > Math.max(tall, y + 1.9) || u.y1 < y + 0.12) continue;
      if (u.kind === 'solid') return false;
      if (u.kind === 'window') {
        if (mount) { if (u.y1 > y + mount[0] && u.y0 < y + mount[1]) return false; }
        else if (u.y0 < tall - (v.kind === 'dumpster' ? (this.crowding ? 1 : 0.25) : this.crowding ? 0.6 : 0.5)) return false;
      } else if (mount && u.y1 > y + mount[0] + 0.1 && u.y0 < y + mount[1] && !wide(u)) return false;
    }
    return !mount || y + Math.max(mount[1], v.h - 0.3) < f.top - 0.1;
  }

  private at(b: Building, f: Face, s: number, kind: Kind, model: number, R: Rng, off = 0.25, a: Allowance = {}): Spot | null {
    const v = this.variants[model], k = specOf(kind), half = v.w / 2;
    if (s < f.from + half + 0.4 || s > f.to - half - 0.4) return null;
    const gap = k.wall ? f.plinth : f.plinth + off;
    if (!k.high && f.clear < gap + v.d + 0.5) return null;
    const [cx, cz] = along(f, s, gap + v.d / 2), turn = k.loose ? (R() - 0.5) * 2 * Math.min(k.loose, 0.5) : 0;
    const g = this.env.groundY(cx, cz);
    if (!this.bare(f, s, half, g, v)) return null;
    if (this.crowding && !k.wall && !f.yard && this.paving(f, s, gap + v.d, 0.75) >= 0) return null;
    if (!k.wall && this.env.surfaceAt(cx, cz) === 'mulch') return null;
    if (SERVICE.has(kind) && !(this.crowding && f.yard) && !this.served(f, s, gap + v.d, (f.lane && isAlley(f.lane) ? 9 : kind === 'dumpster' ? 6 : 7))) return null;
    const foot = rect(cx, cz, f.yaw + turn, v.w, v.d);
    if ((kind === 'dumpster' || kind === 'grease') && !f.yard && SOFT.test(this.env.surfaceAt(cx, cz)) && this.paving(f, s, gap + v.d, SHORT) < 0) return null;
    if (f.behind && PADDED.has(kind) && !clearBefore(f.behind, cx, cz, half, g, v.h, kind)) return null;
    let y = g;
    if (k.high) {
      if (f.clear < 1.5 || this.hung.some((o) => Math.hypot(o[0] - cx, o[1] - cz) < 2)) return null;
      for (const e of this.site.entrances(b)) if (Math.hypot(e.at[0] - cx, e.at[1] - cz) < 2.5) return null;
      if (this.taken.some((t) => overlap(rect(...along(f, s, 1.5), f.yaw, v.w + 1.5, 3), t))) return null;
      this.hung.push([cx, cz]);
    } else {
      const probe = rect(...along(f, s, gap + v.d / 2 + 0.05), f.yaw + turn, v.w, Math.max(0.05, v.d - 0.1));
      const got = this.free(probe, { host: b, slim: !!k.wall && v.d < 0.6, service: !k.wall, ...a });
      if (got === null) return null;
      y = got;
      if (k.solid && !k.wall) {
        const [px, pz] = along(f, s, gap + v.d + 1.5);
        if (this.env.geo.buildingAt(px, pz)) return null;
      }
      this.taken.push(foot);
    }
    const [x, z] = k.wall ? along(f, s, gap) : [cx, cz];
    const it = this.add(model, kind, x, y, z, f.yaw + (k.loose && k.loose > 1 ? R() * 6.283 : turn), R, b.id);
    if (!k.high && this.env.planting) this.stands.push({ f, it, s0: s - half, s1: s + half, o1: gap + v.d });
    if (!k.wall && !k.high && !SLABBED.has(kind) && this.soft(foot)) this.bays.push({ f, it, s0: s - half, s1: s + half, o1: gap + v.d });
    return { f, s, m: model };
  }

  private paving(f: Face, s: number, from: number, max: number) {
    for (let o = 0; o <= max; o += 0.25) {
      const [x, z] = along(f, s, from + o);
      if (o > 0 && this.env.geo.buildingAt(x, z)) return -1;
      const g = this.env.surfaceAt(x, z);
      if (SOFT.test(g)) continue;
      if (!/asphalt/.test(g) && this.site.areaAt(x, z)?.kind !== 'parking') {
        const h = this.env.geo.nearestRoad(x, z, 8, isDrivable);
        if (!h || h.dist > halfWidth(h.road) + 0.5) return -1;
      }
      return o;
    }
    return -1;
  }

  private served(f: Face, s: number, from: number, max: number) {
    const [x, z] = along(f, s, from + 0.5);
    const hard = this.env.surfaceAt(x, z);
    if (!/grass|dirt|mulch|sidewalk|paver|brick/.test(hard)) return true;
    for (const h of this.env.geo.roadsNear(x, z, max + 8, isDrivable)) {
      const ahead = (h.x - x) * f.normal[0] + (h.z - z) * f.normal[1];
      if (ahead > 0 && h.road.kind === 'service' && h.dist - halfWidth(h.road) < (h.road.tags?.service === 'driveway' || h.road.tags?.service === 'drive-through' ? 2.5 : max)) return true;
    }
    return [2.5, max].some((o) => this.site.areaAt(...along(f, s, from + o))?.kind === 'parking');
  }

  private soft(r: Rect) {
    return [[0, 0], [-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]].some(([u, f]) => SOFT.test(this.env.surfaceAt(...onRect(r, u * r.hw, f * r.hd))));
  }

  private tops([x, z]: XZ, yaw: number, hw: number, hd: number) {
    const c = Math.cos(yaw), n = Math.sin(yaw), level = (a: number, b: number) => this.env.groundY(a, b) + PAD, mid = level(x, z);
    const t = CORNERS.map(([u, w]) => level(x + u * hw * c * 0.9 + w * hd * n * 0.9, z - u * hw * n * 0.9 + w * hd * c * 0.9)), lift = Math.max(0, mid - t.reduce((s, y) => s + y, 0) / 4 - 0.015);
    return t.map((y) => Math.max(y + lift, mid - 0.4));
  }

  private pave(carts: boolean) {
    const needs = (b: Bay) => PADDED.has(b.it.kind) || (carts && (b.it.kind === 'cart' || b.it.kind === 'trashbags'));
    for (const f of new Set(this.bays.filter(needs).map((b) => b.f))) {
      const row = this.bays.filter((b) => b.f === f).sort((a, b) => a.s0 - b.s0);
      for (let i = 0, j = 0; i < row.length; i = j) {
        for (j = i + 1; j < row.length && row[j].s0 - row[j - 1].s1 < 3 && !glassBetween(f, row[j - 1].s1, row[j].s0, row[j].it.y); j++);
        const g = row.slice(i, j);
        if (!g.some(needs)) continue;
        if (g.every((b) => !SOFT.test(this.env.surfaceAt(b.it.x, b.it.z)))) continue;
        const heavy = g.some((b) => PADDED.has(b.it.kind));
        const rim = heavy ? 0.35 : 0.22;
        let s0 = g[0].s0 - rim, s1 = g[g.length - 1].s1 + rim;
        for (const u of f.use) {
          if (u.kind !== 'door' && u.kind !== 'bay') continue;
          if (u.s1 < g[0].s0) s0 = Math.max(s0, u.s1); else if (u.s0 > g[g.length - 1].s1) s1 = Math.min(s1, u.s0);
        }
        [s0, s1] = trimFromGlass(f, s0, s1, g[0].s0, g[g.length - 1].s1, g[0].it.y);
        s0 = Math.max(0.1, s0); s1 = Math.min(f.length - 0.1, s1);
        const deep = Math.max(...g.map((b) => b.o1)), mid = (s0 + s1) / 2, back = f.yard ? -0.35 : 0;
        const most = heavy ? SHORT + 0.75 : 2.5, r0 = this.paving(f, s0, deep, most), r1 = this.paving(f, s1, deep, most), reach = Math.min(r0, r1);
        const front = deep + (reach >= 0 ? Math.max(0.25, Math.min(most, Math.max(r0, r1))) : heavy ? 1 : 0.4), [x, z] = along(f, mid, (back + front) / 2);
        const c = Math.cos(f.yaw), n = Math.sin(f.yaw), hw = (s1 - s0) / 2, hd = (front - back) / 2;
        const tops = this.tops([x, z], f.yaw, hw, hd);
        const at = (px: number, pz: number) => {
          const u = ((px - x) * c - (pz - z) * n) / hw / 2 + 0.5, w = ((px - x) * n + (pz - z) * c) / hd / 2 + 0.5;
          return (tops[0] * (1 - u) + tops[1] * u) * (1 - w) + (tops[3] * (1 - u) + tops[2] * u) * w;
        };
        for (const b of g) b.it.y = at(b.it.x, b.it.z);
        g[0].it.apron = { x, z, yaw: f.yaw, w: hw * 2, d: hd * 2, tops: tops.map((t) => t - g[0].it.y), soil: heavy ? 0.8 : 0.45 };
      }
    }
  }

  private seek(b: Building, faces: Face[], kind: Kind, R: Rng, o: Search = {}): Spot | null {
    const l = this.models.get(kind);
    if (o.model !== undefined || !l || l.length < 2 || !faces.length) return this.seekOne(b, faces, kind, R, o);
    const m = this.model(R, kind), s = this.seekOne(b, faces, kind, R, { ...o, model: m });
    if (s) return s;
    const size = (i: number) => this.variants[i].w + (mountOf(this.variants[i])?.[1] ?? 0), small = l.reduce((p, q) => (size(q) < size(p) ? q : p));
    return size(small) < size(m) - 0.2 ? this.seekOne(b, faces, kind, R, { ...o, model: small }) : null;
  }
  private seekOne(b: Building, faces: Face[], kind: Kind, R: Rng, o: Search): Spot | null {
    let m = o.model ?? this.model(R, kind);
    if (o.model === undefined && o.near?.m === m) m = this.other(R, m);
    if (m < 0) return null;
    const half = this.variants[m].w / 2 + 0.5, a = { want: o.want };
    if (o.near) {
      const sp = o.spread ?? 2.4, dir = R() < 0.5 ? 1 : -1;
      if (sp > 1.5) for (const d of [-0.5, -0.25]) for (const sg of [dir, -dir]) { const got = this.at(b, o.near.f, o.near.s + sg * (sp + d), kind, m, R, o.off, a); if (got) return got; }
      for (const d of [0, 0.6, 1.2, 2.2, 3.2]) for (const sg of [dir, -dir]) { const got = this.at(b, o.near.f, o.near.s + sg * (sp + d), kind, m, R, o.off, a); if (got) return got; }
      return null;
    }
    let tries = 0;
    for (const f of faces) {
      const room = f.to - f.from - 2 * half;
      if (room < 0) continue;
      const start = R(), flip = R() < 0.5, n = Math.min(10, Math.ceil(room / 1.5) + 1);
      if (PADDED.has(kind)) {
        const v = this.variants[m];
        for (const s of blankStretches(f, f.from, f.to, v.w / 2, this.env.groundY(...along(f, f.length / 2, 1)), v.h, kind)) { const got = this.at(b, f, s, kind, m, R, o.off, a); if (got) return got; }
      }
      for (let i = 0; i < n; i++, tries++) {
        let t = ((start + i * 0.618034) % 1) * room;
        if (o.ends) { t = (i >> 1) * 1.1; if (t > room) break; if ((i & 1) !== +flip) t = room - t; }
        const got = this.at(b, f, f.from + half + t, kind, m, R, o.off, a);
        if (got) return got;
        if (tries > 28) return null;
      }
    }
    return null;
  }


  private dresses(R: Rng) { return this.density >= 1 || R() <= 0.4 + 0.6 * this.density; }

  private building(b: Building): Use {
    const area = Math.abs(ringArea(b.polygon[0])), use = useOf(b, area) ?? 'annex', R = this.rng(b.id);
    if (!this.dresses(R)) return use;
    const all = this.faces(b, use).map((f) => ({ ...f, score: f.score + R() * 1.5 })), first = this.out.length;
    if (!all.length) return use;
    this.taken = []; this.hung = [];
    if (use !== 'annex') this.furnish(b, area, use, all, R);
    if (use !== 'garage') this.alleyway(b, use, all, this.out.slice(first));
    return use;
  }

  private alleyway(b: Building, use: Use, all: Face[], had: Item[]) {
    const R = this.rng(`${b.id}/alley`);
    const walls = all.filter((f) => f.alley !== undefined && !f.front && f.length > 6).sort((p, q) => q.length - p.length);
    let groups = 0;
    for (const f of walls) {
      if (groups > (use === 'house' ? 0 : 1)) break;
      if (use === 'house' && (f.alley! > 9 || !this.chance(R, 0.35))) break;
      const busy = (it: Item) => { const dx = it.x - f.mid[0], dz = it.z - f.mid[1]; return Math.abs(dx * f.dir[0] + dz * f.dir[1]) < f.length / 2 + 12 && Math.abs(dx * f.normal[0] + dz * f.normal[1]) < 22; };
      if ([...had, ...this.out.slice(-6)].some((it) => SERVICE.has(it.kind) && busy(it)) || this.enclosed(f)) continue;
      this.crowding = true;
      const big = use !== 'house', here = { ...f, from: 0, to: f.length, lane: this.env.geo.nearestRoad(...along(f, f.length / 2, f.alley!), 8, isAlley)?.road ?? f.lane, gap: f.alley! };
      let s: Spot | null = big && f.alley! < 10 ? this.seek(b, [here], 'dumpster', R, { off: 0.3 }) : null;
      s ??= big && f.alley! >= 5 && f.alley! < 14 && !this.env.geo.nearestRoad(...along(f, f.length / 2, f.alley!), 22, isStreet) ? this.kerb(b, here, this.model(R, 'dumpster'), R) : null;
      s ??= this.row(b, [here], 'cart', big ? 3 : 2, R) ?? (big ? this.seek(b, [here], 'pallets', R) ?? this.kerb(b, here, this.model(R, 'cart'), R) : null);
      if (s) {
        groups++;
        this.seek(b, [], pick(R, big ? (['pallets', 'boxes', 'trashbags', 'cart'] as const) : (['trashbags', 'boxes'] as const)), R, { near: s, spread: 2.3, off: 0.3 });
        if (big && s.f.yard) this.seek(b, [], 'boxes', R, { near: s, spread: 2.2 });
      }
      this.crowding = false;
      if (big && !had.some((it) => specOf(it.kind).wall && busy(it))) this.seek(b, [here], 'power_box', R, { ends: true }) ?? this.seek(b, [here], 'electric_meter', R, { ends: true });
    }
  }
  private crowding = false;

  private furnish(b: Building, area: number, use: Use, all: Face[], R: Rng) {
    const hiddenSides = all.filter((f) => !f.front).sort((p, q) => q.score - p.score), back = hiddenSides.filter((f) => f.back || f.lane || f.score > 3);
    const sides = hiddenSides.filter((f) => !f.back), service = back.length ? back : use === 'campus' ? [] : hiddenSides;
    const trade = this.shops.get(b.id) ?? [], fronts = this.env.fronts?.(b) ?? [];
    const cats = [...trade.map((t) => `${t.category} `), ...fronts.map((f) => f.kind)].map((c) => c.trim());
    const food = cats.filter((c) => FOOD.test(c) || BAR.test(c)).length, bars = cats.some((c) => BAR.test(c)), stock = cats.some((c) => /grocery|convenience|store|liquor|auto/.test(c));

    if (use === 'house') {
      const wall = sides.length ? [...sides, ...back] : hiddenSides;
      if (this.chance(R, 0.85)) {
        const m = this.seek(b, wall, 'gas_meter', R, { ends: true });
        this.seek(b, wall, 'electric_meter', R, m && R() < 0.7 ? { near: m, spread: 0.9 } : { ends: true });
      }
      if (!b.absent?.includes('hvac') && this.chance(R, 0.7)) this.seek(b, [...hiddenSides].reverse(), 'condenser', R);
      if (this.chance(R, 0.5)) this.row(b, hiddenSides, 'cart', 1 + (R() < 0.6 ? 1 : 0), R);
      return;
    }
    if (use === 'garage') {
      if (this.chance(R, 0.45)) { const c = this.row(b, [...back, ...sides], 'cart', 1 + (R() < 0.5 ? 1 : 0), R); if (c && R() < 0.25) this.seek(b, [], 'trashbags', R, { near: c, spread: 1.4 }); }
      return;
    }
    if (use === 'flats') {
      const many = (b.units ?? area / 150) >= 4;
      this.seek(b, [...sides, ...back], many ? 'meter_bank' : 'electric_meter', R, { ends: true }) ?? this.seek(b, hiddenSides, 'electric_meter', R, { ends: true });
      if (this.chance(R, 0.8)) (many ? this.seek(b, service, 'gas_bank', R) : null) ?? this.seek(b, hiddenSides, 'gas_meter', R, { ends: true });
      if (!b.absent?.includes('hvac') && !b.facade?.features?.includes('window_ac') && b.levels <= 4 && this.chance(R, 0.6)) this.row(b, hiddenSides.slice().reverse(), 'condenser', 1 + Math.floor(R() * Math.min(4, 1 + area / 250)), R);
      if (area > 350 || b.levels >= 3) {
        const d = this.bin(b, service, R);
        if (d && this.chance(R, 0.55)) this.seek(b, [], pick(R, ['boxes', 'trashbags'] as const), R, { near: d, spread: 2.1 });
        if (!d && !this.enclosed(service[0])) this.row(b, service, 'cart', 2 + Math.floor(R() * 2), R);
      } else this.row(b, hiddenSides, 'cart', 2 + Math.floor(R() * 3), R);
      if (area > 1200 && this.chance(R, 0.5)) this.seek(b, service, 'transformer', R, { off: 1.2 });
      return;
    }
    if (use === 'campus') {
      const yard = hiddenSides.filter((f) => (f.lane && f.gap < 25) || f.use.some((u) => u.kind === 'bay'));
      if (yard.length) {
        if (area > 800 && this.chance(R, food ? 1 : 0.6)) {
          const d = this.bin(b, yard, R);
          if (d && food && this.chance(R, 0.6)) this.seek(b, [], 'grease', R, { near: d, spread: 2.6, off: 0.4 });
          if (d && this.chance(R, 0.3)) this.seek(b, [], pick(R, ['pallets', 'cone'] as const), R, { near: d, spread: 2.6 });
        }
        if (this.chance(R, 0.5)) this.seek(b, yard, 'transformer', R, { off: 1.5 });
        if (this.chance(R, 0.4)) this.seek(b, yard, R() < 0.5 ? 'gas_bank' : 'power_box', R);
      }
      if (this.chance(R, 0.5)) this.seek(b, all.filter((f) => f.front), 'fdc', R, { ends: true });
      return;
    }
    const works = use === 'works', shop = use === 'shop' || food > 0;
    const d = (area > 120 || food) && this.chance(R, works ? 0.5 : 0.95) ? this.bin(b, service, R) : null;
    if (d && (food > 2 || area > 1500) && this.chance(R, 0.7)) this.seek(b, [], 'dumpster', R, { near: d, spread: 2.9, off: 0.35 }) ?? this.bin(b, service, R);
    if (!d && shop && !works && !this.enclosed(service[0])) this.row(b, service, 'cart', 1 + Math.floor(R() * 2), R);
    const extras: [Kind, number][] = works ? [['pallets', 0.9], ['pallets', 0.4], ['cone', 0.4], ['crates', 0.3]]
      : food ? [['grease', 0.85], [bars ? 'kegs' : 'crates', bars ? 1 : 0.75], ['kegs', bars ? 0.6 : 0.15], ['trashbags', 0.7], ['boxes', 0.55], ['pallets', 0.6]]
      : stock ? [['pallets', 0.9], ['boxes', 0.8], ['trashbags', 0.4]] : shop ? [['boxes', 0.5], ['pallets', 0.4], ['trashbags', d ? 0.3 : 0]] : [];
    for (const [k, p] of extras) if (this.chance(R, p)) (d && this.seek(b, [], k, R, { near: d, spread: 2.3, off: 0.3 })) || this.seek(b, service, k, R, { want: d || works || food ? undefined : 'hard', off: 0.15 });
    (trade.length > 3 && this.seek(b, service, 'meter_bank', R)) || this.seek(b, service, 'electric_meter', R, { ends: true });
    let big: Spot | null = null;
    if (this.chance(R, 0.85)) (food > 1 && (big = this.seek(b, service, 'gas_bank', R))) || this.seek(b, service, 'gas_meter', R, { ends: true });
    if (this.chance(R, works ? 0.6 : 0.35)) this.seek(b, service, 'power_box', R);
    if (!b.absent?.includes('hvac')) {
      if (this.chance(R, shop ? 0.4 : 0.2)) this.seek(b, service, 'split_ac', R);
      else if (b.levels <= 2 && !works && this.chance(R, 0.35)) this.row(b, service, 'condenser', 1 + (R() < 0.4 ? 1 : 0), R);
    }
    if ((area > 1000 || works) && this.chance(R, works ? 0.4 : 0.5)) this.seek(b, service, 'transformer', R, { off: 1.2 });
    if ((b.levels >= 3 || area > 1500) && this.chance(R, 0.6)) this.seek(b, all.filter((f) => f.front), 'fdc', R, { ends: true });
    if (area > 150 || works) this.guard(b, service, R, big);
  }

  private enclosed(f: Face | undefined) { return !!f && !!this.env.alleys && !!this.env.props?.(...f.mid, 30).some((p) => p.kind === 'dumpster' && p.id.startsWith('alley:')); }

  private bin(b: Building, faces: Face[], R: Rng): Spot | null {
    const m = this.model(R, 'dumpster');
    if (m < 0 || !faces.length) return null;
    const [cx, cz] = faces[0].mid;
    if (this.env.props?.(cx, cz, 30).some((p) => p.kind === 'dumpster')) return null;
    const s = this.seek(b, faces.filter((f) => !f.lane || f.gap < 11 || this.site.areaAt(...along(f, f.length / 2, 1))?.kind === 'parking'), 'dumpster', R, { off: 0.3, model: m });
    if (s) return s;
    for (const f of faces) if (f.lane && isAlley(f.lane) && f.gap >= 7 && f.gap <= 25) { const k = this.kerb(b, f, m, R); if (k) return k; }
    return this.seek(b, faces, 'dumpster', R, { off: 0.3, model: m, want: 'hard' }) ?? this.bay(b, faces.filter((f) => f.back || f.lane), m, R);
  }

  private bay(b: Building, faces: Face[], m: number, R: Rng): Spot | null {
    const v = this.variants[m], reach = (f: WallFace, s: number, from: number, most: number) => this.paving(f as Face, s, from, most);
    let tries = 0;
    for (const f of faces.slice(0, 4)) {
      const room = f.to - f.from - 4;
      if (room < 0) continue;
      for (const s of bayStations(f, f.from + 2, f.to - 2, v.w / 2, this.env.groundY(...along(f, f.length / 2, 1)), R())) {
        if (++tries > 12) return null;
        const e = edgeAhead(f, s, v.d, 0.7, reach);
        if (!e) continue;
        const L: Face = { ...f, at: e.at, dir: e.dir, normal: e.normal, yaw: e.yaw, yard: true, behind: f, from: 0, to: f.length, clear: 30, plinth: 0, use: [], top: 1e9 };
        const [x, z] = along(L, e.s, v.d / 2);
        if (!SOFT.test(this.env.surfaceAt(x, z)) || this.env.geo.nearestRoad(x, z, 12, isStreet)) continue;
        const r = [-1.3, 0, 1.3].map((q) => this.paving(L, e.s + q, v.d, 1.5));
        if (Math.min(...r) < 0 || Math.max(...r) - Math.min(...r) > 0.5) continue;
        const got = this.at(b, L, e.s, 'dumpster', m, R, 0, { pad: 0.2 });
        if (got) return got;
      }
    }
    return null;
  }

  private kerb(b: Building, f: Face, m: number, R: Rng): Spot | null {
    if (m < 0 || !f.lane) return null;
    const v = this.variants[m], kind = v.kind;
    const h = this.env.geo.nearestRoad(...along(f, f.length / 2, f.gap), 12, (r) => r === f.lane);
    if (!h) return null;
    const l = Math.hypot(f.mid[0] - h.x, f.mid[1] - h.z) || 1, nx = (f.mid[0] - h.x) / l, nz = (f.mid[1] - h.z) / l, o = halfWidth(h.road) + 0.7 + v.d / 2;
    const yaw = yawFromDir(-nx, -nz), L: Face = { ...f, yard: true, behind: f, at: [h.x + nx * (o + v.d / 2) - h.dx * 12, h.z + nz * (o + v.d / 2) - h.dz * 12], dir: [h.dx, h.dz], normal: [-nx, -nz], yaw, length: 24, from: 0, to: 24, clear: 30, plinth: 0, use: [], top: 1e9 };
    for (const t of [12, 8, 16, 4, 20, 10, 14]) {
      const [x, z] = along(L, t, v.d / 2);
      const rear = along(L, t, -2);
      if (this.site.areaAt(x, z)?.kind === 'parking' || (!SOFT.test(this.env.surfaceAt(...rear)) && !this.env.geo.buildingAt(...rear))) continue;
      if (this.env.geo.nearestRoad(x, z, 12, isStreet)) continue;
      const e = [-1.4, 0, 1.4].map((q) => this.paving(L, t + q, v.d, 2.4));
      if (Math.min(...e) < 0 || Math.max(...e) - Math.min(...e) > 0.5) continue;
      const on = this.env.geo.nearestRoad(x, z, 10, (r) => r === f.lane);
      if (!on || Math.abs(on.dist - o) > 0.4) continue;
      const got = this.at(b, L, t, kind, m, R, 0);
      if (got) return got;
    }
    return null;
  }

  private row(b: Building, faces: Face[], kind: Kind, n: number, R: Rng): Spot | null {
    const m = this.model(R, kind);
    if (m < 0) return null;
    const first = this.seek(b, faces, kind, R, { model: m, off: 0.2 });
    let last = first;
    const dir = R() < 0.5 ? 1 : -1, gap = this.variants[m].w + (kind === 'condenser' ? 0.6 : 0.2);
    const next = kind === 'cart' ? this.other(R, m) : m, of = (i: number) => (kind !== 'cart' ? m : i % 2 ? next : this.other(R, next));
    for (let i = 1, w = this.variants[m].w; last && i < n; i++) {
      const k = of(i), step = (w + this.variants[k].w) / 2 + gap - this.variants[m].w;
      w = Math.max(w, this.variants[k].w);
      last = this.at(b, last.f, last.s + dir * step, kind, k, R, 0.2) ?? this.at(b, first!.f, first!.s - dir * (w + gap - this.variants[m].w) * i, kind, k, R, 0.2);
    }
    return first;
  }

  private guard(b: Building, faces: Face[], R: Rng, by?: Spot | null) {
    const m = this.model(R, 'bollard');
    if (m < 0) return;
    if (by?.f.lane && by.f.gap < 8 && by.m !== undefined) {
      const v = this.variants[by.m], pts = [-1, 1].map((q) => along(by.f, by.s + q * (v.w / 2 - 0.1), v.d + 0.5));
      const ys = pts.map(([x, z]) => this.free(rect(x, z, 0, 0.25, 0.25), { host: b, service: true }));
      if (ys.every((y) => y !== null) && !/^grass/.test(this.env.surfaceAt(...pts[0]))) pts.forEach(([x, z], i) => { this.taken.push(rect(x, z, 0, 0.3, 0.3)); this.add(m, 'bollard', x, ys[i]!, z, R() * 6.28, R, b.id); });
    }
    let n = 0;
    for (const f of faces) for (const u of f.use) {
      if (u.kind !== 'bay' || n >= 2 || u.s1 - u.s0 > 8 || u.s0 < 1.5 || u.s1 > f.length - 1.5 || R() < 0.4) continue;
      const pts = [u.s0 - 0.45, u.s1 + 0.45].map((s) => along(f, s, 0.45));
      const ys = pts.map(([x, z]) => this.free(rect(x, z, 0, 0.25, 0.25), { host: b, jamb: true }));
      if (ys.some((y) => y === null)) continue;
      pts.forEach(([x, z], i) => { this.taken.push(rect(x, z, 0, 0.3, 0.3)); this.add(m, 'bollard', x, ys[i]!, z, 0, R, b.id); });
      n++;
    }
  }


  private walk(x: number, z: number, nx: number, nz: number, hw: number): [number, number] | null {
    let a = -1;
    for (let o = hw + 0.35; o < hw + 9; o += 0.25) {
      if (this.env.geo.buildingAt(x + nx * o, z + nz * o)) return a < 0 ? null : [a, o];
      const on = WALKABLE.test(this.env.surfaceAt(x + nx * o, z + nz * o));
      if (on && a < 0) a = o;
      else if (!on && a >= 0) { if (o - a > 0.9) return [a, o]; a = -1; }
    }
    return a < 0 ? null : [a, hw + 9];
  }

  private street(r: Road, i: number) {
    const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1], L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, hw = halfWidth(r);
    const R = this.rng(`${r.id}/${i}`);
    for (let t0 = R() * 20; t0 < L; t0 += 20) for (const sg of [1, -1]) {
      const roll = R(), nx = -dz * sg, nz = dx * sg, t1 = Math.min(Math.max(t0, 2), L - 2);
      const x = ax + dx * t1, z = az + dz * t1;
      let near: Building | undefined, reach = 0;
      for (let o = hw + 2; o < hw + 24 && !near; o += 2) { near = this.env.geo.buildingAt(x + nx * o, z + nz * o); reach = o; }
      if (!near || near.landmark || this.env.authored?.(near)) continue;
      const use = useOf(near, Math.abs(ringArea(near.polygon[0])));
      if (!use || this.quads.some((q) => Math.hypot(q[0] - x, q[1] - z) < 160)) continue;
      const town = (use === 'shop' || (use !== 'campus' && !!this.shops.get(near.id)?.some((c) => c.category !== 'apartments'))) && reach < hw + 16;
      const kind: Kind | null = town ? (roll < 0.4 ? 'litter_bin' : roll < 0.72 ? 'newsbox' : roll < 0.82 ? 'sign' : roll < 0.9 ? 'cabinet' : null)
        : use === 'campus' ? (roll < 0.07 ? 'cabinet' : null)
        : roll < 0.17 ? 'pedestal' : roll < 0.22 ? 'cabinet' : roll < 0.27 && use !== 'house' ? 'transformer' : null;
      if (!kind || !this.chance(R, 1)) continue;
      const m = this.model(R, kind);
      if (m < 0) continue;
      if (kind === 'litter_bin' && this.env.props?.(x + nx * hw, z + nz * hw, 30).some((p) => p.kind === 'bin')) continue;
      if (kind === 'cabinet' && this.env.props?.(x, z, 25).some((p) => p.kind === 'cabinet')) continue;
      if (kind === 'newsbox' || kind === 'litter_bin') {
        const along2: XZ = [dx, dz];
        if (!this.furnishWalk(kind, m, x, z, along2, [nx, nz], t1, L, hw, R) && kind === 'litter_bin') {
          const alt = this.model(R, 'newsbox');
          if (alt >= 0) this.furnishWalk('newsbox', alt, x, z, along2, [nx, nz], t1, L, hw, R);
        }
      }
      else this.verge(kind, m, x, z, [dx * sg, dz * sg], [nx, nz], t1, L, hw, R);
    }
  }

  private furnishWalk(kind: Kind, first: number, x: number, z: number, [tx, tz]: XZ, [nx, nz]: XZ, t: number, L: number, hw: number, R: Rng): boolean {
    const narrow = this.models.get(kind)!.reduce((p, q) => (this.variants[q].w < this.variants[p].w ? q : p)), tries = narrow === first ? [first] : [first, narrow];
    const across = yawFromDir(nx, nz);
    const stations: { cx: number; cz: number; w: [number, number] }[] = [];
    for (const sh of [0, 3, -3, 6, -6, 9, -9]) {
      if (t + sh < 1 || t + sh > L - 1) continue;
      const cx = x + tx * sh, cz = z + tz * sh, w = this.walk(cx, cz, nx, nz, hw);
      if (w) stations.push({ cx, cz, w });
    }
    const turn = (face: number) => yawFromDir(-nx * face, -nz * face);
    for (const m of tries) {
      const v = this.variants[m], d = v.d / 2;
      for (const { cx, cz, w } of stations) {
        if (w[1] - w[0] < v.d + 2.5) continue;
        const spots: [number, number][] = [[Math.max(w[0] + 0.15, hw + 0.5) + d + 0.05, -1]];
        if (kind === 'newsbox' && w[1] < hw + 8.9) spots.push([w[1] - d - 0.35, 1]);
        for (const [o, face] of spots) {
          if (o + d > w[1] - 2.2 && face < 0) continue;
          const px = cx + nx * o, pz = cz + nz * o, yaw = turn(face);
          if (!paved(this.env, rect(px, pz, yaw, v.w, v.d))) continue;
          const y = this.site.fits(rect(px, pz, across, v.w, v.d), { pad: 0.1, edge: true, want: 'hard' });
          if (y !== null) { this.add(m, kind, px, y, pz, yaw, R); return true; }
        }
      }
    }
    const side = 0.15, heel = 0.1, toe = 0.25;
    for (const m of tries) for (const { cx, cz, w } of stations.slice(0, 7)) {
      const v = this.variants[m], d = v.d / 2;
      const spots: [number, number, number][] = [];
      if (w[0] - hw > v.d + heel + toe + 0.6) spots.push([w[0], w[0] - toe - d, -1]);
      if (w[1] < hw + 8.9) spots.push([w[1], w[1] + toe + d, 1]);
      for (const [edge, o, face] of spots) {
        const px = cx + nx * o, pz = cz + nz * o, yaw = turn(face), lip = this.lip(cx, cz, nx, nz, edge, face), reach = Math.abs(o - lip) + d + heel;
        const from = face > 0 ? lip - 0.2 : lip + 0.2, mid = from + face * (reach + 0.2) / 2, W = v.w + 2 * side, D = reach + 0.2;
        if (this.env.surfaceAt(px, pz) === 'mulch' || this.site.fits(rect(px, pz, across, W - 0.1, v.d + heel), { pad: 0.05 }) === null) continue;
        if (Math.abs(this.env.groundY(px, pz) - this.env.groundY(cx + nx * (lip - face * 0.3), cz + nz * (lip - face * 0.3))) > 0.15) continue;
        if ([-1, 1].some((k) => { const e = this.lip(cx + tx * k * W / 2, cz + tz * k * W / 2, nx, nz, edge, face); return Math.abs(e - lip) > 0.2; })) continue;
        const c: XZ = [cx + nx * mid, cz + nz * mid], tops = this.tops(c, yaw, W / 2, D / 2);
        const head = Math.max(tops[0], tops[1]), tail = Math.max(tops[2], tops[3]);
        if (Math.abs(tail - head) > 0.14) continue;
        const it = this.add(m, kind, px, head + ((tail - head) * Math.abs(o - from)) / D, pz, yaw, R);
        it.apron = { x: c[0], z: c[1], yaw, w: W, d: D, tops: [head, head, tail, tail].map((h) => h - it.y), soil: 0.15 };
        return true;
      }
    }
    return false;
  }

  private lip(x: number, z: number, nx: number, nz: number, o: number, dir: number) {
    let a = o - dir * 0.4, b = o + dir * 0.4;
    for (let i = 0; i < 5; i++) { const m = (a + b) / 2; if (WALKABLE.test(this.env.surfaceAt(x + nx * m, z + nz * m))) a = m; else b = m; }
    return (a + b) / 2;
  }

  private verge(kind: Kind, m: number, x: number, z: number, [tx, tz]: XZ, [nx, nz]: XZ, t1: number, L: number, hw: number, R: Rng) {
    const v = this.variants[m], d = Math.max(v.d, 0.3) / 2;
    for (const sh of [0, 3, -3, 6, -6]) {
      const t = t1 + sh;
      if (t < 1 || t > L - 1) continue;
      const cx = x + tx * sh, cz = z + tz * sh, w = this.walk(cx, cz, nx, nz, hw);
      if (!w) continue;
      const spots: [number, number, boolean?][] = [];
      if (w[0] - hw > 2 * d + 1.0 && kind !== 'cabinet' && kind !== 'transformer') spots.push([Math.min(w[0] - d - 0.3, hw + 0.8 + d), -1], [w[0] - d - 0.3, -1]);
      if (kind === 'sign' && w[1] - w[0] > 2 * d + 2.9) spots.push([Math.max(w[0] + 0.2, hw + 0.5) + d + 0.1, -1, true]);
      if (kind !== 'sign') spots.push([w[1] + d + 0.5, 1], [w[1] + d + 0.9, 1]);
      for (const [o, face, edge] of spots) {
        const px = cx + nx * o, pz = cz + nz * o;
        const yaw = kind === 'sign' ? yawFromDir(tx, tz) : yawFromDir(-nx * face, -nz * face);
        const y = this.site.fits(rect(px, pz, yawFromDir(nx, nz), kind === 'sign' ? d * 2 : v.w, kind === 'sign' ? Math.max(v.w, d * 2) : d * 2), { pad: 0.1, edge, want: kind === 'pedestal' ? 'soft' : undefined });
        if (y === null) continue;
        this.add(m, kind, px, y, pz, yaw, R);
        return;
      }
    }
  }


  private grates(i: number, j: number): Item[] {
    const keep = (this.out = []);
    if (!this.env.trees || !this.models.has('tree_grate')) return keep;
    for (const t of this.env.trees((i + 0.5) * CELL, (j + 0.5) * CELL, CELL * 0.71))
      if (Math.floor(t.x / CELL) === i && Math.floor(t.z / CELL) === j) this.grate(t.x, t.z, t.trunk);
    return keep;
  }

  private grate(x: number, z: number, trunk: number) {
    const G = this.env.grates, q = G && this.models.has('tree_grate') && !G.has(x, z) ? G.spot(x, z, trunk) : null;
    if (!q) return;
    const r = this.models.get('tree_grate')!.length > 1 ? this.env.geo.nearestRoad(x, z, 30)?.road : undefined;
    this.add(this.model(random(hash(r ? r.name || r.id : '') ^ this.env.seed), 'tree_grate'), 'tree_grate', x, q.y, z, q.yaw, random(hash(`${x},${z}`)));
  }
}

const paved = (env: Env, r: Rect) => [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]].every(([u, f]) => WALKABLE.test(env.surfaceAt(...onRect(r, u * r.hw, f * r.hd))));

const wide = (u: { s0: number; s1: number }) => u.s1 - u.s0 > 6;
