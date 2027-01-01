import { afterPlanning } from '../hillclimb/mem-wsub.ts';
import type { Bounds, WorldData, XZ } from '../../../core/data.ts';
import type { Quality } from '../../../core/types.ts';
import type { StreetProp, Structure } from '../api.ts';
import type { Model } from '../model.ts';
import type { Barrier, Item } from '../props.ts';
import { CHUNK, Grid, bbox, cellKey, clamp, hashStr, inPoly, push, rng } from '../util.ts';
import { registerLayer } from './kit.ts';
import type { Body, Draw, InfraInput, Job, Light, Part, Placed, Proto, SiteBuilding, Takeover } from './types.ts';

export const SCALE: Record<Quality, number> = { low: 0.55, medium: 0.8, high: 1, ultra: 1.3 };

export class InfraPlan {
  M: Model;
  input: InfraInput;
  quality: Quality;
  scale: number;
  buildings: Map<string, SiteBuilding>;
  jobs = new Map<number, Job[]>();
  bodies: Body[] = [];
  lights: Light[] = [];
  models = new Map<string, Placed[]>();
  bare: XZ[][][] = [];
  structures: Structure[] = [];
  protos = new Map<string, Proto>();
  took: Takeover = { deck: new Set(), fill: new Set(), track: new Set(), crossing: new Set(), span: new Set(), hidden: new Set(), cleared: new Set() };
  failed: string[] = [];
  private assets: Set<string>;
  private drawn: Set<Item | Barrier>;
  private sites = new Grid<{ x: number; z: number; r: number }>(64);
  private held = new Grid<{ x: number; z: number; r: number }>(16);
  private doors: Grid<XZ> | null = null;
  private trees: Grid<XZ> | null = null;
  private part = '';

  constructor(M: Model, input: InfraInput, parts: Part[]) {
    this.M = M; this.input = input; this.quality = input.quality; this.scale = SCALE[input.quality] ?? 1;
    this.buildings = new Map(input.buildings.map((b) => [b.id, b]));
    this.assets = new Set(M.input.assetKinds);
    const all: (Item | Barrier)[] = [...M.F.items, ...M.F.barriers];
    this.drawn = new Set(input.drawn.filter((i) => i < all.length).map((i) => all[i]));
    const at = new Map(M.input.props.filter((p) => p?.at).map((p) => [p.id, p.at]));
    const site = (p: XZ | undefined, r: number) => { if (p) this.sites.add({ x: p[0], z: p[1], r }, p[0] - r, p[1] - r, p[0] + r, p[1] + r); };
    for (const s of M.input.sites ?? []) site(s.at ?? at.get(s.prop_id ?? ''), s.r);
    for (const p of M.input.props) if (p?.landmark) site(p.at, Math.max(p.radius ?? 3, 3));
    for (const p of parts) {
      if (input.only && !input.only.includes(p.name)) continue;
      this.part = p.name;
      try { p.plan(this); } catch (e) { console.error(`[infra] ${p.name}`, e); this.failed.push(p.name); }
    }
  }

  forget() { this.doors = this.trees = null; }

  key(x: number, z: number) {
    const b = this.M.input.bounds, c = (v: number, lo: number, hi: number) => clamp(Math.floor(v / CHUNK), Math.floor(lo / CHUNK), Math.floor((hi - 1) / CHUNK));
    return cellKey(c(x, b.minX, b.maxX), c(z, b.minZ, b.maxZ));
  }

  add(x: number, z: number, draw: Draw, apart?: string) { push(this.jobs, this.key(x, z), { part: this.part, x, z, draw, apart }); }
  area(b: Bounds, draw: (o: Parameters<Draw>[0], clip: Bounds) => void) {
    for (let i = Math.floor(b.minX / CHUNK); i <= Math.floor(b.maxX / CHUNK); i++) for (let j = Math.floor(b.minZ / CHUNK); j <= Math.floor(b.maxZ / CHUNK); j++) {
      const clip = { minX: i * CHUNK, minZ: j * CHUNK, maxX: (i + 1) * CHUNK, maxZ: (j + 1) * CHUNK }, x = clip.minX + CHUNK / 2, z = clip.minZ + CHUNK / 2;
      push(this.jobs, this.key(x, z), { part: this.part, x, z, b: clip, draw: (o) => draw(o, clip) });
    }
  }
  along(len: number, at: (s: number) => ArrayLike<number>, step: number, draw: (o: Parameters<Draw>[0], s0: number, s1: number) => void) {
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 0; i < n; i++) { const s0 = (len * i) / n, s1 = (len * (i + 1)) / n, p = at((s0 + s1) / 2); this.add(p[0], p[1], (o) => draw(o, s0, s1)); }
  }

  proto(name: string, p: Proto) { this.protos.set(name, p); return name; }

  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, kind = 'infra') { this.bodies.push({ type: 'box', x, y, z, w, h, d, yaw, kind }); }
  post(x: number, y: number, z: number, r: number, h: number, kind = 'infra') { this.bodies.push({ type: 'post', x, y, z, r, h, kind }); }
  mesh(x: number, z: number, make: () => { pos: number[]; idx: number[] }, walk = false, kind = walk ? 'ground' : 'infra') { this.bodies.push({ type: 'mesh', x, z, make, walk, kind }); }
  light(l: Light) { this.lights.push(l); }
  hasModel(id: string) { return this.assets.has(id); }
  model(id: string, at: Placed) { if (!this.assets.has(id)) return false; push(this.models, id, at); return true; }
  clearGround(poly: XZ[][]) { this.bare.push(poly); }
  structure(ring: XZ[], lo: number, hi: number) { this.structures.push({ polygon: [ring], lo, hi }); }

  authored(it: Item | Barrier) { return this.drawn.has(it); }
  take(it: Item | Barrier, collider: 'keep' | 'drop') { (collider === 'drop' || this.drawn.has(it) ? this.took.cleared : this.took.hidden).add(it); }

  rng(id: string) { return rng(hashStr(this.part + id) ^ this.M.input.seed); }
  ground(x: number, z: number) { return this.M.ground(x, z, -1e9).y; }

  claimed(x: number, z: number) { return this.sites.at(x, z).some((s) => Math.hypot(s.x - x, s.z - z) < s.r); }
  hold(x: number, z: number, r: number) { this.held.add({ x, z, r }, x - r, z - r, x + r, z + r); }
  free(x: number, z: number, r = 0.5, o: { paths?: boolean; parking?: boolean } = {}) {
    const { M } = this, L = M.L;
    if (M.F.inBuilding(x, z, r) || L.onRoad(x, z, r + 0.3) || this.claimed(x, z)) return false;
    if (this.held.some(x, z, r, (h) => Math.hypot(h.x - x, h.z - z) < h.r + r)) return false;
    for (const h of M.g.near(x, z, r + 12, (e) => !e.hidden && e.cls !== 'drive')) if (h.d < h.e.hw + r && !(o.paths && h.e.cls === 'walk')) return false;
    if (!o.paths && [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => L.band(x + a, z + b))) return false;
    const zn = M.zones.at(x, z);
    if (zn && (zn.water || (!o.parking && /parking|pitch|track|plaza/.test(zn.a.kind)))) return false;
    if (!this.doors) {
      this.doors = new Grid(32); this.trees = new Grid(16);
      for (const b of M.input.buildings) for (const e of b.entrances ?? []) if (e.at) this.doors.add(e.at, e.at[0], e.at[1]);
      for (const p of M.input.props) if (p?.at && p.kind === 'tree') this.trees.add(p.at, p.at[0], p.at[1]);
    }
    const hit = (g: Grid<XZ>, d: number) => g.some(x, z, d, (p) => Math.hypot(p[0] - x, p[1] - z) < d);
    if (hit(this.doors, r + 3) || hit(this.trees!, r + 0.8)) return false;
    for (let i = Math.floor((x - 3) / CHUNK); i <= Math.floor((x + 3) / CHUNK); i++) for (let j = Math.floor((z - 3) / CHUNK); j <= Math.floor((z + 3) / CHUNK); j++)
      for (const it of M.F.byChunk.get(cellKey(i, j)) ?? []) if (Math.abs(it.x - x) < r + 1 && Math.hypot(it.x - x, it.z - z) < r + 1) return false;
    return true;
  }
  buildingsIn(poly: XZ[][]) { return this.input.buildings.filter((b) => { const r = b.polygon[0]; return inPoly(poly, r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length); }); }
}

afterPlanning<InfraPlan>((p) => p.forget());

export function register(parts: Part[]) { for (const p of parts) for (const l of p.layers ?? []) registerLayer(l.id); }

export function roofsOf(d: WorldData): Float32Array {
  const all = d.buildings ?? [], out = new Float32Array(all.length * 2);
  all.forEach((b, i) => {
    const top = (b.baseY || 0) + (b.height || 6);
    out[i * 2] = top; out[i * 2 + 1] = top + (b.roof?.height ?? b.roof?.parapet ?? 0);
    for (const q of b.parts ?? []) out[i * 2 + 1] = Math.max(out[i * 2 + 1], (b.baseY || 0) + (q.height || 0));
  });
  return out;
}

export function sitesOf(d: WorldData): SiteBuilding[] {
  const zones = d.areas.filter((a) => a.polygon?.[0]?.length > 2 && (a.kind === 'construction' || a.kind === 'other')).map((a) => ({ p: a.polygon, b: bbox(a.polygon[0]) }));
  return (d.buildings ?? []).filter((b) => {
    const r = b.polygon?.[0];
    if (!r?.length) return false;
    if (b.kind === 'utility' || b.landmark || /plant|substation|tank|silo|warehouse|storage|station|depot|barn|shed|works|yard/i.test(b.name ?? '')) return true;
    const [x, z] = r[0];
    return zones.some((q) => x > q.b.minX - 30 && x < q.b.maxX + 30 && z > q.b.minZ - 30 && z < q.b.maxZ + 30 && (inPoly(q.p, x, z) || !!b.name));
  }).map((b) => ({ id: b.id, name: b.name, kind: b.kind, polygon: b.polygon, baseY: b.baseY, height: b.height, entrances: b.entrances, parts: b.parts, roof: b.roof, landmark: b.landmark }));
}

export function standIns(p: InfraPlan) {
  const items = [...p.took.cleared].filter((it): it is Item => !('pts' in it));
  const kinds = new Set<string>(items.map((it) => it.kind)), at = new Map(items.map((it) => [`${it.x},${it.z}`, it]));
  const lost = new Set((p.input.lost ?? []).map((i) => p.M.F.items[i])), out = new Grid<StreetProp>(64);
  p.bodies.forEach((b, i) => {
    if (b.type !== 'post' || !kinds.has(b.kind)) return;
    const it = at.get(`${b.x},${b.z}`);
    if (it && lost.has(it)) return;
    out.add({ id: it?.id ?? `infra:${i}`, kind: b.kind, x: b.x, y: it?.y ?? p.ground(b.x, b.z), z: b.z, yaw: it?.yaw ?? 0, inferred: it?.inferred ?? true }, b.x, b.z);
  });
  return (x: number, z: number, r: number, into: StreetProp[]) => { out.some(x, z, r, (o) => { if (Math.hypot(o.x - x, o.z - z) <= r) into.push({ ...o }); return false; }); };
}
