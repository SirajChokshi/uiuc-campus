
import * as THREE from 'three/webgpu';
import { away, canGoAway } from '../../../../core/away.ts';
import { boundsOf, inPolygon } from '../../../../core/geo.ts';
import { carry, rushing } from '../../../../core/seamless/tripcalm.ts';
import { uberOf } from '../../../../core/seamless/uber.ts';
import type { Ctx } from '../../../../core/types.ts';
import { covered } from '../../../../core/warmup.ts';
import type { EstateSpec } from '../../estate.ts';
import { shared, T, type N } from '../../hifi-reflect.ts';
import { buffersOf, shapeOf, type Shape } from '../shapes.ts';
import { occluded } from '../../hifi-bounce.ts';
import { convert } from '../../hifi-shade.ts';
import { albedo, reader, type RGB } from './colour.ts';
import { ARRIVE, BLEND, BLEND_STEPS, DOOR, ease, span, toward } from './fade.ts';
import { Field, type Around, type Gathered } from './field.ts';
import { compose, HOMEBOUNCE_STRENGTH, LOOK } from './look.ts';
import { revive, type Job, type Scene, type Solved } from './solver.ts';
import { Voxels, type Soup } from './voxels.ts';

export interface Piece { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; role: string; indoor: boolean; shell: boolean; leaf: boolean }

const BUDGET = 2, NEARBY = 3, HIDDEN = 12;
let sliceFrom = 0, sliceUsed = 0;
const PATIENCE = 20000;
const spawn = () => new Worker(new URL('./bounce-worker.ts', import.meta.url), { type: 'module' });
const VOXELS = 700000, PROBES = 30000;
const TURNED = Math.cos((4 * Math.PI) / 180);

const NOT = /backdrop|window|glass|glaz|interior|room|leaf|leaves|foliage|plant|ivy|tree|shrub|hedge|bush|flower|water/i;
const GREEN = /grass|lawn|turf/i;

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function wanted(config: { quality: string; params?: URLSearchParams }) {
  const fx = (config.params?.get('fx') ?? '').split(',').map((s) => s.replace(/^ /, '+'));
  if (HOMEBOUNCE_STRENGTH <= 0 || fx.includes('none') || fx.includes('-homebounce')) return false;
  if (fx[0]?.startsWith('only:')) return [fx[0].slice(5), ...fx.slice(1)].includes('homebounce');
  return fx.includes('+homebounce') || config.quality === 'high' || config.quality === 'ultra';
}

export function receives(m: THREE.MeshStandardMaterial) {
  return !!m?.isMeshStandardMaterial && !m.transparent && !(m.alphaTest > 0) && !m.alphaMap && !m.lightMap && m.userData?.keep_backface_normal !== true
    && m.userData?.ownLight !== true && !(m.metalness > 0.5 && !m.metalnessMap) && !(m.roughness < 0.2 && !m.roughnessMap) && !NOT.test(m.name ?? '');
}

export const daytime = (y: number, night: number) => smooth(0.02, 0.18, y) * (1 - smooth(0.3, 0.8, night));

interface Source { mesh: THREE.Mesh; M: THREE.Matrix4; mat: number; count: number }
interface Stuff { m: THREE.MeshStandardMaterial | null; read: ReturnType<typeof reader>; tint: RGB; area: number; fixed?: RGB }

let serial = 0;
const lit = new WeakSet<object>();
export const hasVolume = (m: object) => lit.has(m);

const homes = new WeakMap<object, HomeBounce>();
const usable = (ctx: Ctx) => !!ctx.renderer && !!ctx.services?.env?.uniforms && wanted(ctx.config);

function volume(data: Uint16Array, [nx, ny, nz]: number[]) {
  const t = new THREE.Data3DTexture(data, nx, nz, ny * 6);
  t.name = 'home.bounce'; t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

export class HomeBounce {
  private ctx: Ctx; private toWorld: THREE.Matrix4; private toModel: THREE.Matrix4;
  private sources: Source[] = []; private stuff: Stuff[] = [];
  private made: THREE.Material[] = [];
  private far = new Set<THREE.Material>();
  private vol: N; private X: N;
  readonly key = `homebounce${++serial}`;
  private tex: THREE.Data3DTexture; private data = new Uint16Array(24);
  private size: N = shared(new THREE.Vector3(1, 1, 1)); private origin: N = shared(new THREE.Vector4(0, 0, 0, 1));
  private on = shared(0); private scale = shared(1); private sunLevel = shared(1);
  private range: N = shared(new THREE.Vector4(0, 0, 1e5, 2e5));
  private dims = [1, 1, 1]; private min = [0, 0, 0]; private cell = 1;
  private box = new THREE.Box3(); private ball = new THREE.Sphere();
  private job: Generator<void> | null = null; private turn = 0; private begun = false;
  private field: Field | null = null; private got: Gathered | null = null; private work: Float32Array = new Float32Array(24);
  private now: Float32Array | null = null; private from: Float32Array | null = null; private blend = 1; private stepped = 0;
  private solved = new THREE.Vector3(); private ratio = -1; private ready = false; private shown = 0; private out = 1; private gone = false;
  private kept = false;
  private busy = false;
  private landed: (() => void) | null = null;
  readonly spent = { trace: 0, solve: 0 };

  static home(ctx: Ctx, group: object, es: Pick<EstateSpec, 'origin' | 'yaw' | 'rooms'>, reach = 60) {
    let h = homes.get(group);
    if (h || !usable(ctx)) return h ?? null;
    h = new HomeBounce(ctx, new THREE.Matrix4().makeRotationY(es.yaw).setPosition(...es.origin));
    const bb = boundsOf(es.rooms.flatMap((r) => r.poly[0])), radius = Math.max(Math.abs(bb.minX), Math.abs(bb.maxX), Math.abs(bb.minZ), Math.abs(bb.maxZ));
    const [a, b] = span(reach);
    h.range.value.set(es.origin[0], es.origin[2], radius + a, radius + b);
    h.kept = true; homes.set(group, h);
    return h;
  }

  static of(ctx: Ctx, parts: Piece[], toWorld: THREE.Matrix4, floor: number, dry = false, home: HomeBounce | null = null) {
    if (!usable(ctx)) return null;
    try { return HomeBounce.make(ctx, parts, toWorld, floor, dry, home); } catch (err) { console.warn('[homes] bounce', err); return null; }
  }

  private static make(ctx: Ctx, parts: Piece[], toWorld: THREE.Matrix4, floor: number, dry: boolean, home: HomeBounce | null) {
    const takers: Piece[] = [], sources: Source[] = [], stuff: Stuff[] = [{ m: null, read: null, tint: [1, 1, 1], area: 0, fixed: [0.2, 0.2, 0.18] }, { m: null, read: null, tint: [1, 1, 1], area: 0, fixed: [0.25, 0.22, 0.2] }, { m: null, read: null, tint: [1, 1, 1], area: 0, fixed: [0.12, 0.12, 0.13] }];
    const by = new Map<THREE.Material, number>(), box = new THREE.Box3(), b = new THREE.Box3();
    for (const p of parts) {
      const { mesh, mat } = p, g = mesh.geometry, out = mesh.material as THREE.MeshStandardMaterial;
      if (!mat?.isMeshStandardMaterial || !g?.attributes.position?.array?.length || (mesh as THREE.SkinnedMesh).isSkinnedMesh) continue;
      const pane = p.role === 'glass' || p.role === 'frosted' || p.role === 'view' || p.role === 'window';
      if (p.indoor && !p.shell && !pane) continue;
      if (p.leaf) continue;
      if (!pane && (p.role !== 'surface' || mat.transparent || mat.alphaTest > 0 || mat.userData?.keep_backface_normal === true)) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      const inst = mesh as THREE.InstancedMesh, count = inst.isInstancedMesh ? Math.min(inst.count, 200) : 0;
      let k = 2;
      if (!pane && !p.indoor) {
        k = by.get(mat) ?? -1;
        if (k < 0) {
          if (stuff.length >= 250) k = 1;
          else { k = stuff.length; by.set(mat, k); stuff.push({ m: mat, read: null, tint: dry ? [1, 1, 1] : tintOf(mesh, mat), area: 0 }); }
        }
        b.copy(g.boundingBox!).applyMatrix4(mesh.matrixWorld);
        stuff[k].area += (b.max.x - b.min.x + 0.5) * (b.max.y - b.min.y + 0.5) * (b.max.z - b.min.z + 0.5);
        if (b.max.y > floor + 1.5 && !count) box.union(b);
        if (receives(out) && !GREEN.test(mat.name ?? '')) takers.push(p);
      }
      sources.push({ mesh, M: mesh.matrixWorld.clone(), mat: k, count });
    }
    if (!takers.length) return null;
    if (dry) {
      if (home) { home.dress(takers, []); return home; }
      const h = new HomeBounce(ctx, toWorld); h.dress(takers, h.made); return h;
    }
    if (box.isEmpty()) return null;
    const h = home ?? new HomeBounce(ctx, toWorld);
    h.dress(takers, h.made);
    if (h.field || h.begun) return h;
    for (const s of stuff.filter((s) => s.m?.map).sort((a, c) => c.area - a.area).slice(0, 10)) s.read = reader(s.m!.map);
    h.lay(box, floor, sources, stuff);
    return h;
  }

  private constructor(ctx: Ctx, toWorld: THREE.Matrix4) {
    this.ctx = ctx; this.toWorld = toWorld.clone(); this.toModel = toWorld.clone().invert();
    this.tex = volume(this.data, this.dims);
    this.vol = T.texture3D(this.tex); this.X = shared(this.toModel);
  }

  private lay(box: THREE.Box3, floor: number, sources: Source[], stuff: Stuff[]) {
    this.sources = sources; this.stuff = stuff;
    this.box = new THREE.Box3(new THREE.Vector3(box.min.x - 2, Math.max(box.min.y, floor - 4) - 0.5, box.min.z - 2), new THREE.Vector3(box.max.x + 2, box.max.y + 1, box.max.z + 2));
    this.box.clone().applyMatrix4(this.toWorld).getBoundingSphere(this.ball);
    const s = this.box.getSize(new THREE.Vector3());
    this.cell = Math.max(1.1, Math.cbrt((s.x * s.y * s.z) / PROBES));
    this.dims = [s.x, s.y, s.z].map((v) => Math.ceil(v / this.cell));
    this.min = this.box.min.toArray();
    const [nx, ny, nz] = this.dims;
    this.size.value.set(nx, ny, nz); this.origin.value.set(this.min[0], this.min[1], this.min[2], this.cell);
    this.data = new Uint16Array(nx * ny * nz * 24); this.work = new Float32Array(this.data.length);
    const old = this.tex;
    this.vol.value = this.tex = volume(this.data, this.dims);
    for (const m of this.far) m.needsUpdate = true;
    old.dispose();
    this.begun = true; void this.begin(++this.turn);
  }

  private dress(takers: { mesh: THREE.Mesh }[], made: THREE.Material[]) {
    const key = `|${this.key}`, twins = new Map<THREE.Material, THREE.Material>();
    for (const { mesh } of takers) {
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (lit.has(m)) continue;
      let q = twins.get(m);
      if (!q) {
        q = (m as N).isNodeMaterial ? m : (convert(m, null)! as unknown as THREE.Material);
        if (q !== m) made.push(q);
        this.install(q, key); twins.set(m, q);
      }
      mesh.material = q;
    }
    return [...twins.values()];
  }

  distant(o: THREE.Object3D, surface: (m: THREE.MeshStandardMaterial) => boolean) {
    const takers: { mesh: THREE.Mesh }[] = [], made: THREE.Material[] = [];
    o.traverse((n) => {
      const mesh = n as THREE.Mesh, m = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.isMesh && !Array.isArray(m) && receives(m) && !GREEN.test(m.name ?? '') && surface(m)) takers.push({ mesh });
    });
    const all = this.dress(takers, made);
    for (const m of all) this.far.add(m);
    return () => { for (const m of all) this.far.delete(m); for (const m of made) m.dispose(); };
  }

  private install(q: N, key: string) {
    const base = q.setupLightingModel, was = q.customProgramCacheKey, self = this;
    lit.add(q);
    q.customProgramCacheKey = function () { return was.call(this) + key; };
    q.setupLightingModel = function (b: N) { const model = base.call(this, b); self.light(model); return model; };
  }

  joins(members: THREE.Material[]) {
    if (!members.some((m) => lit.has(m) || receives(m as THREE.MeshStandardMaterial))) return false;
    for (const m of members) uberOf(m).volume = lit.has(m) ? 1 : 0;
    return true;
  }

  takes(members: THREE.Material[]) {
    for (const m of members) uberOf(m).volume = lit.has(m) ? 1 : 0;
    return true;
  }

  light(model: N, share?: N) {
    if (!(model instanceof THREE.PhysicalLightingModel) || Object.hasOwn(model, 'indirect')) return;
    const inner = (model as N).ambientOcclusion, other = Object.hasOwn(model, 'ambientOcclusion');
    (model as N).ambientOcclusion = (bb: N) => {
      const c = bb.context, D = c.reflectedLight.indirectDiffuse;
      const before = other ? vec(D) : null;
      inner.call(model, bb);
      if (c.envInside) this.shade(c, D, before, share);
    };
  }

  private shade(c: N, D: N, before: N, share: N) {
    const { vec3, vec4, float, max, min, mix, clamp, saturate, smoothstep, select, If, abs } = T, { vol, X } = this;
    const size = this.size, cell = this.origin.w, ny = size.y;
    const n = vec3(T.normalWorldGeometry).toVar();
    const alb = vec3(T.diffuseContribution).toVar(), al = max(T.luminance(alb), 0.02).toVar();
    const direct = T.luminance(max(c.envKey ?? c.reflectedLight.directDiffuse, 0)).div(al);
    const R = this.range, away = T.length(T.cameraPosition.xz.sub(R.xy));
    const w = (share ? this.on.mul(share) : this.on).mul(smoothstep(R.z, R.w, away).oneMinus()).mul(c.envInside.oneMinus()).mul(smoothstep(0.03, 0.2, direct.div(this.sunLevel)).oneMinus()).mul(mix(1, LOOK.floors, smoothstep(0.5, 0.9, n.y))).toVar();
    If(w.greaterThan(0.001), () => {
      const p = X.mul(vec4(T.positionWorld.add(n.mul(cell.mul(0.6))), 1)).xyz;
      const d = X.mul(vec4(n, 0)).xyz.toVar(), a = abs(d).toVar();
      const g = clamp(p.sub(this.origin.xyz).div(cell), vec3(0.5), size.sub(0.5)).toVar();
      const read = (slab: N): N => vol.sample(vec3(g.x.div(size.x), g.z.div(size.z), g.y.add(slab.mul(ny)).div(ny.mul(6)))).level(0);
      const sx = select(d.x.greaterThan(0), float(0), float(1)), sy = select(d.y.greaterThan(0), float(2), float(3)), sz = select(d.z.greaterThan(0), float(4), float(5));
      const flat = a.y.greaterThan(max(a.x, a.z));
      const v = read(select(flat, sy, select(a.x.greaterThan(a.z), sx, sz))).toVar();
      const turn = a.z.div(max(a.x.add(a.z), 1e-3)).toVar();
      If(flat.not().and(abs(turn.sub(0.5)).lessThan(0.3)), () => {
        v.assign(mix(v, read(select(a.x.greaterThan(a.z), sz, sx)), smoothstep(0.2, 0.5, min(turn, turn.oneMinus())).mul(0.5)));
      });

      const base = before ?? vec(D), have = max(T.luminance(c.irradiance).div(Math.PI), 0).div(this.scale);
      const favour = clamp(float(LOOK.pivot).div(max(al, 0.03)).pow(LOOK.favour), 0.7, LOOK.favourMost);
      const room = float(1).div(have.div(LOOK.enough).pow(2).add(1)).mul(0.6).add(0.4);
      const ao = saturate(c.ambientOcclusion).toVar();
      const occ = mix(vec3(ao.mul(0.6).add(0.4)), occluded(ao, alb), smoothstep(0.5, 0.9, n.y.negate()));
      let lit: N = base.mul(v.a).add(alb.mul(v.rgb).mul(this.scale.mul(favour).mul(room).mul(occ)));
      if (before) lit = lit.add(max(D.sub(before), 0).mul(v.a.sub(LOOK.keepDeep).mul(2).add(1).clamp(0.55, 1.3).mul(LOOK.overlap)));
      D.assign(mix(D, lit, w));
    });
  }

  private async begin(turn: number) {
    const rgb = new Float32Array(this.stuff.length * 3), seen: (RGB | null)[] = [];
    const todo = this.stuff.map((s, i) => i).filter((i) => this.stuff[i].read);
    const lane = async () => { for (let i = todo.pop(); i !== undefined && !this.gone && turn === this.turn; i = todo.pop()) seen[i] = await this.stuff[i].read!(); };
    await Promise.all([lane(), lane(), lane()]);
    if (this.gone || turn !== this.turn) return;
    this.stuff.forEach((s, i) => rgb.set(s.fixed ?? albedo(s.m!, seen[i] ?? null, s.tint), i * 3));
    this.stuff = [];
    if (!this.ctx.config.capture && canGoAway()) this.job = this.gather(rgb); else this.job = this.build(rgb);
  }

  private *gather(rgb: Float32Array) {
    const lo = this.box.min.clone().add(new THREE.Vector3(-4, -1, -4)), hi = this.box.max.clone().add(new THREE.Vector3(4, 0.5, 4)), s = hi.clone().sub(lo);
    const size = Math.max(0.4, Math.cbrt((s.x * s.y * s.z) / VOXELS));
    const nx = Math.max(1, Math.ceil((hi.x - lo.x) / size)), nz = Math.max(1, Math.ceil((hi.z - lo.z) / size)), under = new Float32Array(nx * nz);
    const geo = this.ctx.geo, at = new THREE.Vector3(), oy = this.toWorld.elements[13];
    const ground = (x: number, z: number) => { at.set(x, 0, z).applyMatrix4(this.toWorld); return geo.height(at.x, at.z) - oy; };
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++) under[k * nx + i] = ground(lo.x + (i + 0.5) * size, lo.z + (k + 0.5) * size);
      if ((k & 15) === 15) yield;
    }
    const shapes: Shape[] = [], known = new Map<THREE.BufferGeometry, number>(), placed: Scene['placed'] = [];
    for (const src of this.sources) {
      const g = src.mesh.geometry, P = g.attributes.position;
      if (!P?.array?.length) continue;
      let shape = known.get(g);
      if (shape === undefined) { known.set(g, (shape = shapes.length)); shapes.push(shapeOf(g)); yield; }
      const inst = src.mesh as THREE.InstancedMesh, M = new THREE.Matrix4(), I = new THREE.Matrix4();
      for (let i = 0; i < Math.max(1, src.count); i++) {
        if (src.count) { inst.getMatrixAt(i, I); M.multiplyMatrices(src.M, I); } else M.copy(src.M);
        placed.push({ shape, m: M.elements.slice(), mat: src.mat });
      }
    }
    const around = yield* this.around(ground);
    const scene: Scene = { lo: lo.toArray(), hi: hi.toArray(), size, ground: under, shapes, placed, around, rgb, min: this.min, dims: this.dims, cell: this.cell };
    const { L, ratio: here } = this.sky(), ratio = this.carried ? this.outdoor(here) : here, sun = L.clone(), d = L.clone().transformDirection(this.toModel), turn = this.turn;
    const job: Job = { scene, sun: { L: [d.x, d.y, d.z], ratio, occluded: this.occluded() } };
    this.busy = true;
    void away<Job, Solved>(spawn, job, '[homes] bounce worker', PATIENCE, [...buffersOf(shapes), under.buffer as ArrayBuffer]).then((done) => {
      if (this.gone || turn !== this.turn) return;
      this.landed = () => {
        this.busy = false;
        if (!done) { this.job = this.build(rgb); return; }
        this.field = revive(done.field); this.got = this.field.blank(); this.sources = [];
        this.job = this.take(done, sun, ratio);
      };
    });
  }

  private *take(d: Solved, L: THREE.Vector3, ratio: number) {
    this.work = d.work;
    yield* this.pack(ratio, d);
    this.solved.copy(L); this.ratio = ratio; this.ready = true;
  }

  private *build(rgb: Float32Array) {
    const lo = this.box.min.clone().add(new THREE.Vector3(-4, -1, -4)), hi = this.box.max.clone().add(new THREE.Vector3(4, 0.5, 4)), s = hi.clone().sub(lo);
    const V = new Voxels(lo.toArray(), hi.toArray(), Math.max(0.4, Math.cbrt((s.x * s.y * s.z) / VOXELS)));
    const geo = this.ctx.geo, at = new THREE.Vector3(), oy = this.toWorld.elements[13];
    const ground = (x: number, z: number) => { at.set(x, 0, z).applyMatrix4(this.toWorld); return geo.height(at.x, at.z) - oy; };
    for (let k = 0; k < V.nz; k++) {
      for (let i = 0; i < V.nx; i++) V.ground[k * V.nx + i] = ground(V.x0 + (i + 0.5) * V.size, V.z0 + (k + 0.5) * V.size);
      if ((k & 15) === 15) yield;
    }
    for (const src of this.sources) {
      const g = src.mesh.geometry, P = g.attributes.position;
      if (!P?.array?.length) continue;
      const idx = g.index?.array ?? null, inst = src.mesh as THREE.InstancedMesh, M = new THREE.Matrix4(), I = new THREE.Matrix4();
      for (let i = 0; i < Math.max(1, src.count); i++) {
        if (src.count) { inst.getMatrixAt(i, I); M.multiplyMatrices(src.M, I); } else M.copy(src.M);
        const soup: Soup = { pos: moved(P, M), idx, mat: src.mat };
        yield* V.fill(soup);
      }
      yield;
    }
    this.sources = [];
    V.close(0);
    yield;
    const around = yield* this.around(ground);
    const F = new Field(V, around, { rgb, ground: 0, wall: 1 }, this.min, this.dims, this.cell);
    yield* F.trace();
    this.field = F; this.got = F.blank();
  }

  private *around(ground: (x: number, z: number) => number): Generator<void, Around> {
    const geo = this.ctx.geo, c = this.box.getCenter(new THREE.Vector3()), n = 80, cell = 2.5, x0 = c.x - (n * cell) / 2, z0 = c.z - (n * cell) / 2;
    const A: Around = { x0, z0, cell, n, top: new Float32Array(n * n), ground: new Float32Array(n * n) };
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) A.top[k * n + i] = A.ground[k * n + i] = ground(x0 + (i + 0.5) * cell, z0 + (k + 0.5) * cell);
    yield;
    const mid = c.clone().applyMatrix4(this.toWorld), oy = this.toWorld.elements[13], p = new THREE.Vector3();
    for (const b of geo.buildingsNear(mid.x, mid.z, n * cell * 0.6)) {
      if (b.kind === 'canopy' || !b.polygon?.[0]?.length || !(b.height > 2)) continue;
      const bb = boundsOf(b.polygon[0]);
      p.set((bb.minX + bb.maxX) / 2, oy, (bb.minZ + bb.maxZ) / 2).applyMatrix4(this.toModel);
      if (inPolygon(b.polygon, mid.x, mid.z) || (p.x > this.box.min.x && p.x < this.box.max.x && p.z > this.box.min.z && p.z < this.box.max.z)) continue;
      const r = new THREE.Box3();
      for (const [x, z] of [[bb.minX, bb.minZ], [bb.maxX, bb.minZ], [bb.minX, bb.maxZ], [bb.maxX, bb.maxZ]]) r.expandByPoint(p.set(x, 0, z).applyMatrix4(this.toModel));
      const top = (Number.isFinite(b.baseY) ? b.baseY - oy : 0) + b.height;
      for (let k = Math.max(0, Math.floor((r.min.z - z0) / cell)); k < Math.min(n, Math.ceil((r.max.z - z0) / cell)); k++) {
        for (let i = Math.max(0, Math.floor((r.min.x - x0) / cell)); i < Math.min(n, Math.ceil((r.max.x - x0) / cell)); i++) {
          p.set(x0 + (i + 0.5) * cell, 0, z0 + (k + 0.5) * cell).applyMatrix4(this.toWorld);
          if (inPolygon(b.polygon, p.x, p.z)) A.top[k * n + i] = Math.max(A.top[k * n + i], top);
        }
      }
      yield;
    }
    return A;
  }

  private outdoor(ratio: number) {
    const env = this.ctx.services.env as N, k = env.host?.shared?.doorLight?.out;
    if (!k) return ratio;
    const A = env.uniforms.ambientColor.value, K = env.uniforms.lightColor.value;
    return Math.min(20, lum(K.x * k.sun[0], K.y * k.sun[1], K.z * k.sun[2]) / Math.max(lum(A.x, A.y, A.z) * k.fill, 1e-3));
  }

  private ahead(ms: number): boolean | 'wait' {
    const env = this.ctx.services.env;
    if (!env?.uniforms || this.gone || !this.begun || daytime(env.sunDirection.y, env.night) <= 0) return false;
    if (this.landed) { const f = this.landed; this.landed = null; f(); }
    if (!this.job && this.field && !this.from && !this.solvedAhead) {
      const { L, ratio } = this.sky(), out = this.outdoor(ratio);
      if (this.ratio < 0 || L.dot(this.solved) < TURNED || Math.abs(out - this.ratio) > 0.2 * this.ratio + 0.5) {
        this.job = this.solve(L.clone(), ratio);
        this.solvedAhead = true;
      }
    }
    if (!this.job) return this.field ? false : 'wait';
    const t0 = performance.now(), kind = this.field ? 'solve' : 'trace';
    try {
      while (performance.now() - t0 < ms) if (this.job.next().done) { this.job = null; break; }
    } catch (err) { console.warn('[homes] bounce', err); this.end(); return false; }
    this.spent[kind] += performance.now() - t0;
    return true;
  }
  private carried = false;
  private tried = false;
  private solvedAhead = false;

  private *solve(L: THREE.Vector3, ratio: number) {
    const env = this.ctx.services.env as N, k = env.host?.shared?.doorLight?.out;
    if (k) {
      ratio = this.outdoor(ratio);
      if (this.ratio >= 0 && L.dot(this.solved) >= TURNED && Math.abs(ratio - this.ratio) <= 0.2 * this.ratio + 0.5) return;
    }
    const F = this.field!, d = L.clone().transformDirection(this.toModel);
    yield* F.gather(ratio > 0 ? [d.x, d.y, d.z] : null, this.got!);
    yield* this.pack(ratio);
    this.solved.copy(L); this.ratio = ratio; this.ready = true;
  }

  private occluded() { return typeof (this.ctx.services.env as N)?.host?.shared?.worldAO === 'function'; }

  private *pack(ratio: number, done?: Solved) {
    if (!done) yield* compose(this.field!, this.got!, ratio, this.work, this.occluded());
    if (this.now && this.shown > 0 && !this.ctx.config.capture) {
      this.from = this.now.slice(); this.blend = 0; this.stepped = 0;
      return;
    }
    if (done) { this.data.set(done.half); this.tex.needsUpdate = true; this.now = done.spare; }
    else { yield* this.write(1); this.now = this.work.slice(); }
    this.blend = 1; this.from = null;
  }

  private *write(k: number) {
    const half = THREE.DataUtils.toHalfFloat, A = this.from, B = this.work, C = this.now ?? B;
    for (let i = 0; i < B.length; i++) {
      const v = A && k < 1 ? A[i] + (B[i] - A[i]) * k : B[i];
      C[i] = v; this.data[i] = half(v);
      if ((i & 16383) === 16383) yield;
    }
    this.tex.needsUpdate = true;
  }

  private *step(k: number) {
    yield* this.write(k);
    if (k >= 1) this.from = null;
  }

  update(dt: number, inside: boolean) {
    const env = this.ctx.services.env, U = env?.uniforms;
    if (!U || this.gone) return;
    const now = this.ctx.config.capture, day = daytime(env.sunDirection.y, env.night);
    const { L, sky, sun, ratio } = this.sky(), hidden = !now && covered();
    if (this.from) {
      this.blend = hidden || this.shown <= 0 ? 1 : Math.min(1, this.blend + dt / BLEND);
      const n = Math.floor(this.blend * BLEND_STEPS);
      if (!this.job && n > this.stepped) { this.stepped = n; this.job = this.step(n / BLEND_STEPS); }
    }
    if (inside && !this.carried && !this.tried && this.begun && this.away() < 0 && rushing()) {
      this.carried = true; this.solvedAhead = false;
      carry((ms) => this.ahead(ms), () => { this.carried = false; this.tried = true; });
    } else if (!this.carried && this.tried && !rushing()) this.tried = false;
    if (this.from || (day > 0 && !inside && (now || hidden || !this.rushing()))) {
      if (this.landed) { const f = this.landed; this.landed = null; f(); }
      if (!this.job && this.field && !this.from) {
        if (this.ratio < 0 || L.dot(this.solved) < TURNED || Math.abs(ratio - this.ratio) > 0.2 * this.ratio + 0.5) this.job = this.solve(L.clone(), ratio);
      }
      if (this.job) {
        const t0 = performance.now(), kind = this.field ? 'solve' : 'trace';
        if (t0 - sliceFrom > 8) { sliceFrom = t0; sliceUsed = 0; }
        const left = (hidden ? HIDDEN : !this.ready && this.away() < 0 ? NEARBY : BUDGET) - sliceUsed;
        try {
          while (now || performance.now() - t0 < left) if (this.job.next().done) { this.job = null; break; }
        } catch (err) { console.warn('[homes] bounce', err); this.end(); return; }
        const took = performance.now() - t0;
        this.spent[kind] += took; sliceUsed += took;
        if (now && kind === 'trace') { this.update(dt, inside); return; }
      }
    }
    const goal = this.ready ? 1 : 0, out = inside ? 0 : 1;
    if (now || hidden || ((this.shown !== goal || this.out !== out) && this.unseen())) { this.shown = goal; this.out = out; }
    else { this.shown = toward(this.shown, goal, dt, ARRIVE); this.out = toward(this.out, out, dt, DOOR); }
    this.on.value = HOMEBOUNCE_STRENGTH * day * ease(this.shown) * ease(this.out);
    this.scale.value = sky; this.sunLevel.value = Math.max(sun / Math.PI, 0.05);
  }

  private sky() {
    const env = this.ctx.services.env, U = env.uniforms!;
    const A = U.ambientColor.value, K = U.lightColor.value, sky = Math.max(lum(A.x, A.y, A.z), 1e-3), sun = lum(K.x, K.y, K.z);
    return { L: (env.lightDirection ?? env.sunDirection) as THREE.Vector3, sky, sun, ratio: Math.min(20, sun / sky) };
  }

  private away() {
    const c = this.ctx.camera?.position, R = this.range.value;
    return c ? Math.hypot(c.x - R.x, c.z - R.y) - R.z : 0;
  }

  private unseen() {
    const c = this.ctx.camera;
    if (!c?.projectionMatrix) return false;
    if (Math.hypot(c.position.x - this.range.value.x, c.position.z - this.range.value.y) > this.range.value.w) return true;
    view.setFromProjectionMatrix(clip.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    return !view.intersectsSphere(this.ball);
  }

  private rushing() {
    const P = this.ctx.services.player, v = P?.vehicle;
    if (!P || (!v && P.mode !== 'drive' && P.mode !== 'ride')) return false;
    return (v ? Math.abs(v.speed) : Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0)) > 5;
  }

  dispose() {
    if (!this.kept) { this.end(); return; }
    for (const m of this.made) m.dispose();
    this.made = [];
    if (!this.field) { this.job = null; this.sources = []; this.stuff = []; this.begun = false; this.turn++; this.busy = false; this.landed = null; }
  }

  private end() {
    this.gone = true; this.job = null; this.landed = null; this.busy = false; this.field = null; this.got = null; this.sources = []; this.on.value = 0;
    this.tex.dispose();
    for (const m of this.made) m.dispose();
  }
}

const vec = (v: N): N => T.vec3(v).toVar();
const view = new THREE.Frustum(), clip = new THREE.Matrix4();

function moved(P: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, M: THREE.Matrix4) {
  const out = new Float32Array(P.count * 3), e = M.elements;
  const raw = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && P.array instanceof Float32Array && P.itemSize === 3 ? P.array : null;
  for (let i = 0; i < P.count; i++) {
    const x = raw ? raw[i * 3] : P.getX(i), y = raw ? raw[i * 3 + 1] : P.getY(i), z = raw ? raw[i * 3 + 2] : P.getZ(i);
    out[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; out[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; out[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return out;
}

function tintOf(mesh: THREE.Mesh, m: THREE.MeshStandardMaterial): RGB {
  const C = mesh.geometry.attributes.color;
  if (!m.vertexColors || !C?.array?.length) return [1, 1, 1];
  const s: RGB = [0, 0, 0], step = Math.max(1, Math.floor(C.count / 200));
  let n = 0;
  for (let i = 0; i < C.count; i += step, n++) { s[0] += C.getX(i); s[1] += C.getY(i); s[2] += C.getZ(i); }
  return [s[0] / n, s[1] / n, s[2] / n];
}
