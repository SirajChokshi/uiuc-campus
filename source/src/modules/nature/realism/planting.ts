

import { hardGrounds, type HardRect } from '../../../core/hard-ground.ts';
import * as THREE from 'three/webgpu';
import { plantingInside } from '../outlook.ts';
import { streetFocus } from '../../../core/seamless/leave-anchor.ts';
import { Cover } from '../climb/maple-a/cover.ts';
import type { Vacancy } from '../../../core/vacancy.ts';
import { plantVacancy, wholeOut } from '../terrainfix/water/indoors.ts';
import { bushOut, planted } from '../vacancy.ts';
import type { Assets } from '../../../core/assets.ts';
import { startupFor } from '../../../core/startup.ts';
import { outdoorScenery } from '../../../core/indoors-hop.ts';
import { streamFor, type Priority, type ReadOptions } from '../../../core/stream.ts';
import type { Building } from '../../../core/data.ts';
import { GROUP, RAPIER, groups } from '../../../core/physics.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { Ranked, reach as within } from '../budget.ts';
import { fetchFile } from '../gltf.ts';
import { yawForward } from '../../../core/geo.ts';
import { beside, type Library, type Skip } from '../library.ts';
import type { Layout, Plant, PlantKind } from '../layout.ts';
import { crush } from '../ncol3/crush.ts';
import { arrange, drawBeds } from '../exterior/planting-beds.ts';
import { bedSoil } from '../exterior/planting-soil.ts';
import { once } from '../once.ts';
import type { Mip } from '../pixels.ts';
import { STRIDE, stagger, type Batch } from '../shading.ts';
import { Easing } from './planting-stream.ts';
import { packColour } from '../slim/surfaces.ts';
import { OWN, URN, fillUrn, Gardens, urnsAt, type Copy, type Patch, type Pot } from './planting-beds.ts';
import type { Baked, Order } from './planting-bake.ts';
import { Held } from './planting-stream.ts';
import { type Cells, type Grown, type Kind } from './planting-grow.ts';
import { Pace } from '../rendering/glide-speed.ts';
import { BAND, batchOf, leafMaterial, reach, shadowMaterial, type Maps, longer } from './planting-shading.ts';
import { laidCarpets, laidOf, shapedLods } from '../showcase/plants.ts';
import { gatherers, type Gathered } from '../showcase/gather.ts';
import { bedEdging, bedModels, bedSoils, footOf, sizeOf } from '../showcase/beds.ts';
import { geometry, joinsOf, soil, urnGeometry, type Soup } from './planting-soil.ts';
import { atlasUser, shareAtlas } from '../../world/climb/street/atlas-share.ts';
import { groundsOf } from '../../../core/building-grounds.ts';
import { chipMulch, markChips } from '../showcase/leaf-chips.ts';
import { doubled, leafModels, refine } from '../showcase/leaf.ts';
import { leavesFor, needsPaint } from '../showcase/leaf-grow.ts';

export const ATLAS = 'veg_planting_atlas';
type Ground = (x: number, z: number) => number;
const PRESET: Partial<Record<Quality, { near: number; mid: number; far: number; shadow: number; budget: [number, number, number, number]; full: boolean }>> = {
  medium: { near: 10, mid: 26, far: 90, shadow: 22, budget: [60e3, 38e3, 32e3, 12e3], full: false },
  high: { near: 14, mid: 36, far: 120, shadow: 30, budget: [100e3, 52e3, 38e3, 18e3], full: true },
  ultra: { near: 22, mid: 50, far: 160, shadow: 45, budget: [260e3, 130e3, 60e3, 50e3], full: true },
};
const MARGIN = 4, URNS = 48;
const isBed = (p: Plant) => p.kind === 'bed';

function work(o: Order): Promise<Baked> {
  return new Promise((done, fail) => {
    const w = new Worker(new URL('./planting-worker.ts', import.meta.url), { type: 'module' });
    const end = () => w.terminate();
    w.onmessage = (e: MessageEvent<{ r?: Baked; err?: string }>) => { end(); if (e.data.r) done(e.data.r); else fail(new Error(e.data.err)); };
    w.onerror = (e) => { end(); e.preventDefault(); fail(new Error(e.message)); };
    w.postMessage(o, o.files);
  });
}
type Files = Record<string, string>;
const KEYS = ['basecolor', 'alpha', 'detail'];
const files = (m: Files, read: (p: string) => Promise<Blob | Response>) => Promise.all(KEYS.map(async (k) => (await read(m[k])).arrayBuffer())) as Promise<Order['files']>;

export interface Kit { baked: Baked; coarse: Files; full?: Files; paint?: Cells }

const wanted = (ctx: Ctx) => !!PRESET[ctx.config.quality] && !ctx.assets.get(ATLAS)?.extra?.set_aside && !!ctx.assets.get(ATLAS)?.extra?.planting_atlas;

export async function loadKit(ctx: Ctx, stream = false): Promise<Kit | null> {
  if (!wanted(ctx)) return null;
  try {
    const e = ctx.assets.get(ATLAS)!, { cells } = e.extra!.planting_atlas as { cells: Cells };
    const levels = [...(e.lods ?? [])].filter((l) => l.maps).sort((a, b) => a.level - b.level).map((l) => l.maps!), full = levels[0] ?? e.maps!, coarse = levels[levels.length - 1] ?? full;
    const up = PRESET[ctx.config.quality]!.full && full !== coarse;
    const first = up && !stream && ctx.config.capture ? full : coarse;
    const leaves = leavesFor(groundsOf(ctx.data)?.plants), paint = needsPaint(leaves) ? cells : undefined;
    const baked = await work({ files: await files(first, (p) => fetchFile(ctx.assets, p)), cells, leaves, paint });
    return { baked, coarse, full: up && first !== full ? full : undefined, paint };
  } catch (err) { console.warn('nature: planting atlas skipped', err); return null; }
}

const kits = new WeakMap<Library, Kit>();

export function preload(ctx: Ctx, stream = false) {
  if (!wanted(ctx)) return;
  const kit = loadKit(ctx, stream);
  beside.set(ctx.assets, (load) => loadBeside(kit, load));
}
export async function loadBeside(kit: Promise<Kit | null>, load: (skip: Skip, again?: boolean) => Promise<Library>): Promise<Library> {
  const mine = (k: string) => OWN.has(k as PlantKind), lib = await load(mine), grown = await kit;
  if (grown) kits.set(lib, grown);
  else {
    const old = await load((k) => !mine(k), true);
    for (const [k, v] of old.plants) lib.plants.set(k, v);
  }
  return lib;
}

function tex(levels: Mip[], srgb: boolean) {
  const [{ data, width, height }] = levels, t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = levels as unknown as THREE.CompressedTextureMipmap[];
  t.generateMipmaps = levels.length < 2 && width > 1;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const mapsOf = (r: Ctx['renderer'], b: Baked): Maps => ({ color: packColour(once(r, tex(b.color, true))), detail: once(r, tex([{ data: b.detail, width: b.size, height: b.size }], false)) });
const blank = (srgb: boolean) => tex([{ data: new Uint8Array(4), width: 1, height: 1 }], srgb);
const drop = (m: Maps) => { m.color.dispose(); m.detail.dispose(); };
const bytesOf = (t: THREE.Texture) => ((t.image as Mip).width ** 2 * 16) / 3;

function mesh(g: Grown) {
  const o = new THREE.BufferGeometry(), f = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n);
  o.setAttribute('position', f(g.pos, 3)); o.setAttribute('normal', f(g.nor, 3)); o.setAttribute('uv', f(g.uv, 2));
  o.setAttribute('tint', f(g.tint, 4)); o.setAttribute('look', f(g.look, 3));
  o.setIndex(new THREE.BufferAttribute(g.pos.length / 3 > 65535 ? g.idx : Uint16Array.from(g.idx), 1));
  o.computeBoundingSphere();
  return o;
}

interface Model { geos: THREE.BufferGeometry[]; lods: Batch[]; cast?: Batch; ref: number; casts: boolean; own?: boolean }
interface Sown { copies: Copy[]; data: Float32Array; models: Model[] }

export class Planting {
  private ctx: Ctx;
  private L: Layout;
  private ground: Ground;
  private q: NonNullable<(typeof PRESET)[Quality]>;
  private models = new Map<Kind, Model>();
  private all: Batch[] = [];
  private joined: Gathered[] = [];
  private made = new WeakMap<Plant | Pot | Patch, Sown>();
  private rank = new Ranked();
  private list: { d: Float32Array; o: number; m: Model }[] = [];
  private cut: [number, number, number];
  private soils = new WeakMap<Plant, Soup>();
  private soil: THREE.Mesh;
  private chipped: boolean;
  private soilKey = '';
  private cover = new Cover<Plant>(24);
  private urns: THREE.InstancedMesh;
  private pots = new Map<Building, Pot[][]>();
  private solid = new Map<Pot, RAPIER.Collider>();
  private spots: Pot[][][] = [];
  private urnAt = new THREE.Vector3(1e9, 0, 0);
  private probes = 0;
  private probeIn = 0;
  private free: Vacancy;
  private cleared = new Map<Pot, Plant[]>();
  private shown: Pot[] = [];
  readonly gardens: Gardens;
  private displaced: () => void;
  private mats: THREE.Material[];
  private parent: THREE.Object3D;
  private held?: Held<Maps>;
  private loaded = 0;
  private since = 0;
  private swept = new THREE.Vector2(1e9, 0);
  private changed = false;
  private easing: Easing;
  private pace = new Pace();
  count = 0;

  static claims(lib: Library) { return kits.has(lib); }

  static attach(ctx: Ctx, lib: Library, ...a: [Layout, Ground, THREE.Object3D, () => void]) {
    const kit = kits.get(lib);
    if (!kit) return undefined;
    kits.delete(lib);
    for (const k of OWN) lib.plants.delete(k);
    return new Planting(ctx, kit, ...a);
  }

  constructor(ctx: Ctx, kit: Kit, L: Layout, ground: Ground, parent: THREE.Object3D, displaced: () => void) {
    (this.free = plantVacancy(ctx)).watch(() => { if (this.spots.length) this.probe(false); });
    this.displaced = displaced; this.ctx = ctx; this.L = L; this.ground = ground; this.parent = parent;
    const q = (this.q = PRESET[ctx.config.quality]!);
    this.cut = [q.near, q.mid, q.far];
    this.easing = new Easing(this.cut);
    this.gardens = new Gardens(L, ground); drawBeds(L);
    const assets: Assets = ctx.assets, startup = startupFor(assets), stream = startup.pending ? streamFor(ctx) : null;
    const first = mapsOf(ctx.renderer, kit.baked), none: Maps = { color: blank(true), detail: blank(false) }, maps = { ...first };
    this.mats = [0, 1, 2].map((l) => leafMaterial(maps, l) as THREE.Material).concat(shadowMaterial(maps));
    for (const g of kit.baked.models) this.models.set(g.kind, { geos: shapedLods(g.kind, g.lods, L).map(mesh), lods: [], ref: g.ref, casts: g.kind !== 'cover' && !g.kind.startsWith('ivy') });
    shareAtlas(assets, { maps, cells: (assets.get(ATLAS)!.extra!.planting_atlas as { cells: Cells }).cells, ref: Object.fromEntries(kit.baked.models.map((g) => [g.kind, g.ref])) });
    for (const g of bedModels(L, (ctx.assets.get(ATLAS)?.extra?.planting_atlas as { cells?: Cells } | undefined)?.cells)) this.models.set(g.kind, { geos: g.lods.map(mesh), lods: [], ref: g.ref, casts: g.casts, own: true });
    for (const g of leafModels(L, (ctx.assets.get(ATLAS)?.extra?.planting_atlas as { cells?: Cells } | undefined)?.cells, kit.baked.leaves)) this.models.set(g.kind, { geos: g.lods.map(mesh), lods: [], ref: g.ref, casts: g.casts, own: g.own });
    kit.baked.leaves = undefined;
    this.build();
    const full = kit.full, direct = (p: string) => fetchFile(assets, p);
    this.loaded = bytesOf(first.color) + bytesOf(first.detail);
    kit.baked.color = []; kit.baked.detail = new Uint8Array(0); kit.baked.models = [];
    if (stream) {
      const coarseBytes = this.loaded, fineBytes = coarseBytes * 4, sizes = new Map<Maps, number>([[first, coarseBytes]]);
      const tenant = stream.tenant('planting', { want: { texture: coarseBytes + (full ? fineBytes : 0) }, used: () => ({ texture: this.loaded }) });
      this.held = new Held<Maps>({
        fine: !!full,
        booting: () => startup.pending,
        room: () => !!full && tenant.allowance().texture >= coarseBytes + fineBytes * 0.95,
        load: async (level, { direct: now, lane, signal }) => {
          const priority: Priority = { lane, score: 1 }, o: ReadOptions = { priority, signal };
          const get = async () => {
            const b = await work({ files: await files(level === 'fine' ? full! : kit.coarse, now ? direct : (p) => stream.read(p, o)), paint: kit.paint });
            const m = mapsOf(ctx.renderer, b);
            sizes.set(m, bytesOf(m.color) + bytesOf(m.detail));
            this.loaded += sizes.get(m)!;
            return m;
          };
          return now ? get() : tenant.load(get, { priority, signal });
        },
        show: (m) => {
          const was = this.all.length > 0;
          Object.assign(maps, m ?? none);
          if (!m && was) this.unload(); else if (m && !was) { this.build(); this.changed = true; }
        },
        free: (m) => { this.loaded -= sizes.get(m) ?? 0; sizes.delete(m); drop(m); },
      }, first);
      ctx.chunks.alongside.push(outdoorScenery((x, z) => {
        this.swept.set(x, z);
        return this.held!.prime(Math.min(this.nearest(x, z), atlasUser(assets, x, z)) < q.far + 20, startup.pending ? 20000 : 4000);
      }));
    } else if (full) ctx.events.on('game:ready', () => { files(full, direct).then((f) => work({ files: f, paint: kit.paint })).then((b) => {
      Object.assign(maps, mapsOf(ctx.renderer, b)); this.loaded = bytesOf(maps.color) + bytesOf(maps.detail); drop(first);
    }).catch((err) => console.warn('nature: full planting atlas skipped', err)); });
    const lib = ctx.services.materials;
    const surface = (keys: string[], color: number) => lib ? lib.get(keys.find((x) => lib.resolve(x) && lib.info(x).asset) ?? keys[keys.length - 1], { color, vertexColors: true }) : new THREE.MeshStandardNodeMaterial({ color, roughness: 0.9, vertexColors: true });
    this.chipped = !!L.site?.grounds?.plants.some((p) => p.soil?.tone);
    const mulch = this.chipped ? chipMulch(lib?.clone ? lib.clone('mulch', { color: 0x5a4030, vertexColors: true }) : new THREE.MeshStandardNodeMaterial({ color: 0x5a4030, roughness: 0.9, vertexColors: true })) : surface(['mulch'], 0x5a4030);
    this.soil = new THREE.Mesh(new THREE.BufferGeometry(), mulch);
    this.soil.name = 'nature:planting:mulch'; this.soil.receiveShadow = true; this.soil.visible = false; this.soil.matrixAutoUpdate = false;
    this.urns = new THREE.InstancedMesh(urnGeometry(ctx.config.quality === 'medium' ? 20 : 40), surface(['cast_stone', 'limestone'], 0xb8b0a0), URNS);
    this.urns.name = 'nature:planting:urns'; this.urns.count = 0; this.urns.castShadow = this.urns.receiveShadow = true; this.urns.frustumCulled = false; this.urns.visible = false;
    parent.add(this.soil, this.urns);
  }

  private build() {
    for (const [kind, m] of this.models) {
      m.lods = m.geos.map((o, l) => batchOf(`${kind}:${l}`, o, this.mats[l]));
      m.cast = batchOf(`${kind}:shadow`, m.geos[m.geos.length - 1], this.mats[3], true);
      this.all.push(...m.lods, m.cast);
    }
    for (const b of this.all) this.parent.add(b.mesh);
    this.joined = gatherers(this.ctx.config.quality, this.mats, this.models.values(), this.parent);
  }
  private unload() {
    this.easing.stop();
    for (const b of this.all) { b.mesh.removeFromParent(); b.geo.dispose(); }
    for (const g of this.joined) g.dispose();
    this.joined = [];
    this.all = []; this.list = []; this.count = 0;
    this.made = new WeakMap(); this.soils = new WeakMap(); this.gardens.clear();
    this.soil.geometry.dispose(); this.soil.geometry = new THREE.BufferGeometry(); this.soil.visible = false; this.soilKey = ''; this.cover.clear();
    this.urnAt.set(1e9, 0, 0);
  }
  private nearest(x: number, z: number) {
    const R = this.q.far + 20;
    let best = Infinity;
    for (const p of this.L.plantsNear(x, z, R)) if (OWN.has(p.kind)) best = Math.min(best, Math.hypot(p.x - x, p.z - z));
    if (best > R && (this.gardens.any(x, z, this.q.far) || laidCarpets(this.L, this.ground, x, z, this.q.far).length)) best = R - 1;
    return best;
  }

  regrow(p: Plant) { this.made.delete(p); }

  private grow(of: Plant | Pot | Patch): Sown {
    let g = this.made.get(of);
    if (g) return g;
    const copies: Copy[] = 'copies' in of ? of.copies : [], col = new THREE.Color();
    if ('kind' in of) { arrange(of, this.ground, copies, this.L); refine(laidOf(of), copies, (k) => this.models.has(k)); } else if (!('copies' in of)) fillUrn(of, copies);
    if ('kind' in of) crush(of, copies);
    const data = new Float32Array(copies.length * STRIDE), models = copies.map((c) => this.models.get(c.kind)!);
    copies.forEach((c, i) => {
      const twice = doubled(c.paint);
      col.set(c.color).multiplyScalar((twice ? 2 : 1) / models[i].ref);
      data.set([c.x, c.y, c.z, c.yaw, (c.seed * 31) % 1 < 0.5 ? -c.sx : c.sx, c.sy, c.sz, c.seed, col.r, col.g, col.b, twice ? -0.95 : c.paint], i * STRIDE);
    });
    this.made.set(of, (g = { copies, data, models }));
    return g;
  }

  fill(eye: THREE.Vector3, seen: (x: number, z: number, r: number) => boolean, snap: boolean) {
    if (!this.all.length) return;
    const q = plantingInside(this.q), rank = this.rank, list = this.list;
    for (const b of this.all) b.count = 0;
    rank.clear(); list.length = 0; this.count = 0;
    this.findUrns(eye);
    const plants = this.L.plantsNear(eye.x, eye.z, q.far + MARGIN);
    const take = (of: Plant | Pot | Patch, r = 4) => {
      const d = Math.hypot(of.x - eye.x, of.y - eye.y, of.z - eye.z);
      if (d > q.far + MARGIN + r - 4 || !seen(of.x, of.z, r)) return;
      const g = this.grow(of), crowd = ('kind' in of || 'copies' in of) && this.shown.length ? this.shown.filter((u) => Math.abs(u.x - of.x) < r + 2 && Math.abs(u.z - of.z) < r + 2) : [];
      for (let i = 0; i < g.copies.length; i++) {
        const c = g.copies[i], m = g.models[i];
        if (this.free.now) { const [w, h, d] = sizeOf(c.kind); if (bushOut(this.free, c, w * c.sx, h * c.sy, d * c.sz)) continue; }
        if (crowd.length && crowd.some((u) => Math.hypot(u.x - c.x, u.z - c.z) < 0.6 + 0.4 * footOf(c))) continue;
        rank.push(Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) * stagger(c.seed), list.length);
        list.push({ d: g.data, o: i * STRIDE, m });
      }
    };
    for (const p of plants) if (OWN.has(p.kind) && p.kind !== 'bed' && !this.gardens.replaces(p) && !(this.free.now && wholeOut(this.free, p))) take(p);
    for (const g of this.gardens.near(eye.x, eye.z, q.far, snap ? Infinity : 3)) take(g, 7);
    if (this.joined.length) for (const e of bedEdging(this.L, this.ground, eye.x, eye.z, q.far)) take(e, 20);
    if (this.joined.length) for (const e of laidCarpets(this.L, this.ground, eye.x, eye.z, q.far)) take(e, 8);
    for (const u of this.shown) take(u);
    rank.sort();

    const cost = (l: number) => (i: number) => list[i].m.lods[l].tris, slack = MARGIN + 1;
    const ease = (l: number, want: number) => this.easing.to(l, want, snap);
    const a = ease(0, Math.max(0, within(rank, 0, q.near + slack, q.budget[0], cost(0)) - slack));
    const tail = (e: number) => Math.max(0, e * (1 - BAND) - slack), most = Math.max(q.mid, a * 1.3);
    const b = ease(1, Math.max(a / (1 - BAND), within(rank, tail(a), most + slack, q.budget[1], cost(1)) - slack));
    const end = within(rank, tail(b), q.far * 1.15 + slack, q.budget[2], cost(2));
    const c = ease(2, Math.max(b * 0.5, (end - slack) / 1.15));
    reach.value.set(a, b, c * 0.8, c);
    this.pace.use();
    const a0 = this.pace.from(a, BAND), b0 = this.pace.from(b, BAND, a);
    longer.value.set(a * (1 - BAND) - a0, b * (1 - BAND) - b0);
    let cast = 0;
    for (let j = 0; j < rank.n; j++) {
      const d = rank.dist[j], e = list[rank.id[j]], m = e.m;
      if (d > c * 1.15 + slack) break;
      if (d < a + slack) m.lods[0].push(e.d, e.o);
      if (d > a0 - slack && d < b + slack) m.lods[1].push(e.d, e.o);
      if (d > b0 - slack) m.lods[2].push(e.d, e.o);
      if (m.casts && m.cast && d < q.shadow && (cast += m.cast.tris) < q.budget[3]) m.cast.push(e.d, e.o);
      this.count++;
    }
    if (this.joined.length) { const on = plants.some((p) => laidOf(p)) || bedEdging(this.L, this.ground, eye.x, eye.z, q.far).length > 0 || laidCarpets(this.L, this.ground, eye.x, eye.z, q.far).length > 0; for (const g of this.joined) g.gather(on); }
    for (const x of this.all) x.commit();
    this.lay(planted(this.free, plants), eye, q.far + MARGIN);
  }

  private lay(plants: Plant[], eye: THREE.Vector3, listed: number) {
    const R = this.q.far * 0.8, keep = !this.ctx.config.capture && !this.free.now && listed >= R + this.cover.margin;
    if (keep && this.cover.holds(eye.x, eye.z)) return;
    const beds = keep ? this.cover.lay(plants, eye.x, eye.z, R, isBed) : plants.filter((p) => p.kind === 'bed' && Math.hypot(p.x - eye.x, p.z - eye.z) < R);
    if (!keep) this.cover.clear();
    const more = this.joined.length ? bedSoils(this.L, this.ground, eye.x, eye.z, R, this.q.full) : [];
    const key = `${beds.length}:${beds[0]?.x}:${beds[beds.length - 1]?.z}:${more.length}:${more[0]?.pos[0]}`;
    if (key === this.soilKey) return;
    this.soilKey = key;
    let under: Map<Plant, Copy[]> | null = null, joins: ((b: Plant) => number) | null = null;
    const parts = beds.map((b) => {
      let s = this.soils.get(b);
      if (!s) {
        if (!under) {
          under = new Map(); joins = joinsOf(plants.filter((p) => p.kind === 'bed'));
          for (const p of plants) if (p.bed && p !== p.bed && OWN.has(p.kind)) { const l = under.get(p.bed); if (l) l.push(...this.grow(p).copies); else under.set(p.bed, [...this.grow(p).copies]); }
        }
        this.soils.set(b, (s = bedSoil(b, soil(b, this.ground, under.get(b) ?? [], b.ends === undefined ? joins!(b) : 0), under.get(b) ?? [], this.ground)));
      }
      return s;
    });
    parts.push(...more);
    this.soil.geometry.dispose();
    this.soil.geometry = this.chipped ? markChips(geometry(...parts), more) : geometry(...parts);
    this.soil.visible = parts.length > 0;
  }

  private findUrns(eye: THREE.Vector3) {
    if (this.urnAt.distanceTo(eye) <= 20) return;
    this.urnAt.copy(eye); this.probes = 6; this.probeIn = 0.5;
    const bsvc = this.ctx.services.buildings;
    this.spots = [];
    for (const b of this.ctx.geo.buildingsNear(eye.x, eye.z, this.q.far)) {
      if (!b.polygon?.[0]) continue;
      let l = this.pots.get(b);
      if (!l) {
        let ents = b.entrances ?? [];
        try { ents = bsvc?.entrances(b) ?? ents; } catch {   }
        const doors = ents.filter((x) => x?.at && (x.main || ents.length === 1)).slice(0, 2);
        this.pots.set(b, (l = urnsAt(this.L, b, doors, this.ground)));
      }
      if (l.length && Math.hypot(l[0][0].x - eye.x, l[0][0].z - eye.z) < this.q.far + 20) this.spots.push(l);
    }
    this.probe();
  }

  uncover(b: HardRect) {
    for (const g of this.gardens.uncover(b)) { this.made.delete(g); this.changed = true; }
    if (this.shown.some((u) => hardGrounds.near(u.x, u.z, 0.6))) { this.probes = Math.max(1, this.probes); this.probeIn = 0; }
  }

  watch(dt: number) {
    if (this.held) this.follow(this.held, dt);
    const paced = !this.ctx.config.capture && this.pace.follow(this.ctx.camera.position, dt);
    if (this.easing.due(dt)) this.changed = true;
    const sown = this.gardens.advance(2) || this.changed || paced;
    this.changed = false;
    if (this.probes <= 0 || (this.probeIn -= dt) > 0) return sown;
    this.probeIn = 0.5; this.probes--;
    return this.probe() || sown;
  }

  private follow(held: Held<Maps>, dt: number) {
    const eye = streetFocus(this.ctx, this.ctx.camera.position);
    this.since += dt;
    if (this.since < 0.5 && Math.hypot(eye.x - this.swept.x, eye.z - this.swept.y) < 15) return;
    const d = Math.min(this.nearest(eye.x, eye.z), atlasUser(this.ctx.assets, eye.x, eye.z));
    held.sweep(this.since, d < this.q.far + 20, d < 40);
    this.since = 0; this.swept.set(eye.x, eye.z);
  }

  private hit(u: Pot) {
    const ph = this.ctx.physics, mask = groups(GROUP.all, GROUP.static);
    if (hardGrounds.near(u.x, u.z, 0.6)) return true;
    let hit = false;
    const stop = () => !(hit = true);
    ph.world.intersectionsWithShape({ x: u.x, y: u.y + 0.9, z: u.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(0.6), stop, undefined, mask, undefined, undefined, (c) => !/^(urn|hedge)$/.test(ph.tagOf(c)?.kind ?? ''));
    if (hit) return true;
    const [fx, fz] = yawForward(u.yaw), back = Math.max(0, this.L.site.wallGap(u.x, u.z) - 1.2), front = 2.5, mid = (front - back) / 2;
    ph.world.intersectionsWithShape({ x: u.x + fx * mid, y: u.y + 1, z: u.z + fz * mid }, { x: 0, y: Math.sin(u.yaw / 2), z: 0, w: Math.cos(u.yaw / 2) }, new RAPIER.Cuboid(1, 0.6, (back + front) / 2), stop, undefined, mask, undefined, undefined, (c) => ph.tagOf(c)?.kind === 'building');
    return hit;
  }

  private probe(search = true) {
    const ph = this.ctx.physics, M = new THREE.Matrix4(), shown: Pot[] = [];
    let moved = false, freed = false;
    for (const l of this.spots) {
      if (shown.length + 2 > URNS) break;
      while (search && l.length && l[0].some((u) => this.hit(u))) {
        for (const u of l.shift()!) { for (const p of this.cleared.get(u) ?? []) { p.hidden = false; freed = true; } this.cleared.delete(u); }
        moved = true;
      }
      if (l.length) shown.push(...(this.free.now ? l[0].filter((u) => !this.free.holds(u.x, u.y, u.z, URN.top)) : l[0]));
    }
    this.shown = shown;
    for (const [u, c] of this.solid) if (!shown.includes(u)) { ph.remove(c); this.solid.delete(u); }
    shown.forEach((u, n) => {
      if (!this.cleared.has(u)) {
        const gone = this.L.plantsNear(u.x, u.z, 2).filter((p) => p.bed && p.kind === 'hedge' && Math.hypot(p.x - u.x, p.z - u.z) < 1.7);
        for (const p of gone) p.hidden = freed = true;
        this.cleared.set(u, gone);
      }
      this.urns.setMatrixAt(n, M.makeRotationY(u.yaw).setPosition(u.x, u.y, u.z));
      if (!this.solid.has(u)) this.solid.set(u, ph.addStatic(RAPIER.ColliderDesc.cylinder(0.7, 0.42).setTranslation(u.x, u.y + URN.top - 0.7, u.z), { kind: 'urn' }));
    });
    if (freed) this.displaced();
    this.urns.count = shown.length; this.urns.visible = shown.length > 0; this.urns.instanceMatrix.needsUpdate = true;
    return moved;
  }

  stats(batches = true) {
    let drawCalls = (this.soil.visible ? 1 : 0) + (this.urns.visible ? 1 : 0);
    let triangles = (this.soil.visible ? (this.soil.geometry.index?.count ?? 0) / 3 : 0) + (this.urns.geometry.index!.count / 3) * this.urns.count;
    for (const b of this.all) if (batches && !b.shadowOnly && b.count) { drawCalls++; triangles += b.tris * b.count; }
    return { drawCalls, triangles, copies: this.count, urns: this.urns.count, reach: [...this.cut], atlas: this.held ? this.held.level : 'resident', megabytes: Math.round(this.loaded / 1e5) / 10 };
  }
}
