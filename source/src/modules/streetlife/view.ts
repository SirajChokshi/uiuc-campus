import { counted, settleWork } from '../../core/progress.ts';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compressTexture } from '../../core/slim/compress.ts';
import { KeptMerge } from '../../core/kept-merge.ts';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { fileOf, geometryBytes, textureBytes, texturesOf, type Tenant } from '../../core/stream.ts';
import { startupFor } from '../../core/startup.ts';
import { Again, WAIT, atMost, within } from '../../core/stream/queue.ts';
import type { Quality } from '../../core/types.ts';
import type { Weathering } from '../materials/api.ts';
import { specOf, type Variant } from './catalog.ts';
import { Lifted } from './clutter.ts';
import type { Item } from './layout.ts';
import type { Entry } from './library.ts';
import type { ClutterBudget } from './popin/clutter.ts';
import { blobShape, slabShape, type Shape } from './shapes.ts';
import { ageAt, rusts, wearOf, weatherPad, weatherProp } from './wear.ts';

const T = TSL as any;

export const PRESET: Record<Quality, { lod: [number, number, number]; shadow: number; density: number; best: number }> = {
  low: { lod: [0, 0, 70], shadow: 0, density: 0.6, best: 2 },
  medium: { lod: [0, 40, 120], shadow: 30, density: 0.85, best: 1 },
  high: { lod: [28, 65, 170], shadow: 50, density: 1, best: 0 },
  ultra: { lod: [45, 100, 240], shadow: 70, density: 1, best: 0 },
};

class Soup {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry>;
  private pos = new Float32Array(0); private nor = new Float32Array(0); private col = new Float32Array(0); private idx = new Uint32Array(0);
  private nv = 0;
  raw = false;
  uv: Float32Array | null = null;
  worn: [Float32Array, Float32Array] | null = null;
  private lit: boolean; private still: boolean;
  private kept: KeptMerge<Shape, Item>;
  constructor(name: string, mat: THREE.Material, still = false) {
    this.still = still; this.lit = !still;
    this.mesh = new THREE.Mesh(still ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), mat);
    Object.assign(this.mesh, { name, frustumCulled: false, matrixAutoUpdate: false, visible: false, receiveShadow: !still, castShadow: still });
    if (still) {
      const m = this.mesh, count = (n: number) => { (m.geometry as THREE.InstancedBufferGeometry).instanceCount = n; };
      m.onBeforeShadow = (_r, _o, c) => count((c as THREE.OrthographicCamera).right > 110 ? 0 : 1);
      m.onAfterShadow = () => count(0);
    }
    const one: Shape[] = [];
    this.kept = new KeptMerge<Shape, Item>({ mesh: this.mesh, room: (nv, ni) => this.room(nv, ni), parts: (s) => ((one[0] = s), one), put: (s, it, at) => { this.nv = at; this.add(s, it); } });
  }
  begin(list: [Shape, Item][]) {
    const K = this.kept;
    K.begin();
    for (let i = 0; i < list.length; i++) K.add(list[i][0], list[i][1]);
    K.commit();
  }
  private room(nv: number, ni: number) {
    if (nv * 3 > this.pos.length || ni > this.idx.length) {
      const V = Math.ceil(nv * 1.4) + 512, old = this.mesh.geometry, g = this.still ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
      const attr = (a: Float32Array | Uint32Array, n: number) => new THREE.BufferAttribute(a, n);
      this.pos = new Float32Array(V * 3); this.idx = new Uint32Array(Math.ceil(ni * 1.4) + 1024);
      g.setAttribute('position', attr(this.pos, 3)); g.setIndex(attr(this.idx, 1));
      if (this.lit) {
        this.nor = new Float32Array(V * 3); g.setAttribute('normal', attr(this.nor, 3));
        if (this.worn) { this.worn = [new Float32Array(V * 4), new Float32Array(V * 4)]; g.setAttribute('pad', attr(this.worn[0], 4)); g.setAttribute('stain', attr(this.worn[1], 4)); }
        if (this.uv) g.setAttribute('uv', attr((this.uv = new Float32Array(V * 2)), 2));
        else g.setAttribute('tint', attr((this.col = new Float32Array(V * 4)), 4));
      }
      else (g as THREE.InstancedBufferGeometry).instanceCount = 0;
      this.mesh.geometry = g; old.dispose();
    }
  }
  private add(s: Shape, it: Item) {
    const c = Math.cos(it.yaw), n = Math.sin(it.yaw), q = s.pos, r = s.nor, P = this.pos, N = this.nor, base = this.nv, t = this.raw ? 1 : it.tone, tx = it.tiltX ?? 0, tz = it.tiltZ ?? 0;
    for (let i = 0, k = base * 3; i < q.length; i += 3, k += 3) {
      const x = q[i], z = q[i + 2];
      P[k] = it.x + x * c + z * n; P[k + 1] = it.y + q[i + 1] + x * tx + z * tz; P[k + 2] = it.z - x * n + z * c;
      if (this.lit) { N[k] = r[i] * c + r[i + 2] * n; N[k + 1] = r[i + 1]; N[k + 2] = -r[i] * n + r[i + 2] * c; }
    }
    if (this.uv) for (let i = 0, k = base * 2; i < q.length; i += 3, k += 2) {
      const up = Math.abs(r[i + 1]) > 0.9;
      this.uv[k] = (it.x % 7) + (up ? q[i] : q[i] + q[i + 2]); this.uv[k + 1] = (it.z % 7) + (up ? -q[i + 2] : q[i + 1]);
    }
    else if (this.lit) for (let i = 0, k = base * 4; i < s.col.length; i += 4, k += 4) { this.col[k] = s.col[i] * t; this.col[k + 1] = s.col[i + 1] * t; this.col[k + 2] = s.col[i + 2] * t; this.col[k + 3] = s.col[i + 3]; }
    if (this.worn && s.pad) for (let i = 0; i < s.pad.length / 8; i++) for (let j = 0; j < 4; j++) { this.worn[0][(base + i) * 4 + j] = s.pad[i * 8 + j]; this.worn[1][(base + i) * 4 + j] = s.pad[i * 8 + 4 + j]; }
    this.nv += q.length / 3;
  }
}

interface Batch { mesh: THREE.InstancedMesh; tris: number; age?: THREE.InstancedBufferAttribute }
interface Level { lod: number; state: 'idle' | 'loading' | 'ready'; batches: Batch[]; shadow?: Shape; used: number; held: boolean; bytes: { texture: number; geometry: number }; again: Again }
interface Model {
  v: Variant; entry: AssetEntry; reach: number; coarse: number;   fine: number;
  far?: Shape;
  levels: Level[];
  state: 'idle' | 'loading' | 'ready' | 'lost';
  again: Again;
  used: number;
  blob?: Shape;
}
const LINGER = [20, 40, 90];

type Std = THREE.MeshStandardMaterial;

function pixels(t: THREE.Texture | null): Uint8ClampedArray | null {
  const img = t?.image as (CanvasImageSource & { width: number; data?: unknown }) | undefined;
  if (!img?.width || img.data) return null;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, 128, 128);
  return g.getImageData(0, 0, 128, 128).data;
}
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

function meshesOf(root: THREE.Object3D) {
  const out: { g: THREE.BufferGeometry; m: Std }[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = [mesh.material].flat()[0] as Std;
    if (m.transparent) return;
    const src = mesh.geometry, g = new THREE.BufferGeometry();
    for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
      const a = src.getAttribute(name);
      if (!a && (name === 'color' || name === 'normal')) continue;
      const f = new Float32Array(src.getAttribute('position').count * n);
      if (a) for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) f[i * n + k] = a.getComponent(i, k);
      g.setAttribute(name, new THREE.BufferAttribute(f, n));
    }
    const idx = src.index ? Uint32Array.from(src.index.array) : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.applyMatrix4(mesh.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.computeBoundingSphere();
    out.push({ g, m });
  });
  const joined = new Map<Std, THREE.BufferGeometry[]>();
  for (const { g, m } of out) joined.set(m, [...(joined.get(m) ?? []), g]);
  return [...joined].flatMap(([m, gs]) => { const one = gs.length > 1 ? mergeGeometries(gs) : gs[0]; return (one ? [one] : gs).map((g) => ({ g, m })); });
}

function tiers(e: AssetEntry, top: number): [number, number, number] {
  const c = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level);
  if (c.length < 2) return [c[0]?.level ?? 0, c[0]?.level ?? 0, c[0]?.level ?? 0];
  const n = c.length - 1, a = Math.max(0, Math.min(n - 1, c.findIndex((l, i) => i === n - 1 || (l.triangles ?? 0) <= top)));
  return [c[a].level, c[Math.min(a + 1, n - 1)].level, c[n].level];
}

function flatten(parts: { g: THREE.BufferGeometry; m: Std }[], avg?: unknown): Shape {
  const mean = new THREE.Color(typeof avg === 'string' && /^#[0-9a-f]{6}$/i.test(avg) ? avg : 0x777777);
  const n = parts.reduce((s, p) => s + p.g.index!.count, 0);
  const s: Shape = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 4), idx: Uint32Array.from({ length: n }, (_, i) => i) };
  let o = 0;
  for (const { g, m } of parts) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array, C = g.attributes.color?.array, I = g.index!.array;
    const px = pixels(m.map), orm = pixels(m.roughnessMap);
    const c = m.map && !px ? mean : m.color, tint = [c.r, c.g, c.b];
    const texel = (t: number, w: number) => {
      let u = 0, v = 0;
      for (let k = 0; k < 3; k++) { const f = k === w ? 0.6 : 0.2; u += U[I[t + k] * 2] * f; v += U[I[t + k] * 2 + 1] * f; }
      return (((Math.floor(v * 128) & 127) * 128) + (Math.floor(u * 128) & 127)) * 4;
    };
    for (let t = 0; t + 2 < I.length; t += 3) for (let k = 0; k < 3; k++, o++) {
      const i = I[t + k], q = texel(t, k);
      for (let a = 0; a < 3; a++) {
        s.pos[o * 3 + a] = P[i * 3 + a]; s.nor[o * 3 + a] = N[i * 3 + a];
        s.col[o * 4 + a] = tint[a] * (px ? LIN[px[q + a]] : 1) * (C && c === m.color ? C[i * 3 + a] : 1);
      }
      s.col[o * 4 + 3] = Math.max(0.35, (m.roughness ?? 0.7) * (orm ? orm[q + 1] / 255 : 1));
    }
  }
  return s;
}

function surface(m: Std, tinted: boolean) {
  const out = new THREE.MeshStandardNodeMaterial({ color: m.color, roughness: m.roughness, metalness: m.metalness, map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, aoMap: m.aoMap, vertexColors: tinted, side: m.side, alphaTest: m.alphaTest });
  out.normalScale.copy(m.normalScale);
  out.aoMapIntensity = m.aoMapIntensity;
  out.name = 'paint';
  for (const t of texturesOf(out)) compressTexture(t, { fixed: true });
  return out;
}

const CAP = 32, NONE = new THREE.MeshStandardMaterial();

export class View {
  readonly group = new THREE.Group();
  readonly stats = { calls: 0, triangles: 0, shadowTriangles: 0, drawn: 0, models: 0 };
  private models: Model[];
  private soup: Soup; private soft: Soup | null = null; private shade: Soup | null = null; private slabs: Soup | null = null;
  private assets: Assets; private q: (typeof PRESET)[Quality];
  private loading = new Set<Promise<void>>();
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private ball = new THREE.Sphere();
  private lists: Item[][][] = [];
  dirty = true;
  private clock = 0;

  private files: Pick<Tenant, 'take' | 'give'> | null;
  private W: Weathering | null;
  readonly bytes = { texture: 0, geometry: 0 };
  private budget: ClutterBudget | null;

  constructor(assets: Assets, quality: Quality, list: Entry[], concrete?: THREE.MeshStandardNodeMaterial, weather?: Weathering, files: Pick<Tenant, 'take' | 'give'> | null = null, budget: ClutterBudget | null = null) {
    this.assets = assets; this.q = PRESET[quality] ?? PRESET.high; this.files = files; this.W = weather?.level ? weather : null;
    this.group.name = 'streetlife';
    const mat = new THREE.MeshStandardNodeMaterial(), tint = T.attribute('tint', 'vec4');
    mat.name = 'paint';
    mat.colorNode = T.min(tint.rgb, 1); mat.roughnessNode = tint.a; mat.metalness = 0;
    this.soup = new Soup('streetlife.merged', mat);
    this.group.add(this.soup.mesh);
    if (concrete) {
      this.slabs = new Soup('streetlife.slabs', this.W ? weatherPad(concrete, this.W) : concrete); this.slabs.uv = new Float32Array(0);
      if (this.W) this.slabs.worn = [new Float32Array(0), new Float32Array(0)];
      this.group.add(this.slabs.mesh);
    }
    if (this.q.best < 2) {
      const soft = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false });
      const across = tint.xy.abs(), core = T.float(1).sub(T.smoothstep(0.0, 0.6, T.length(T.max(across.sub(0.4), 0))));
      soft.opacityNode = core.mul(tint.z).mul(T.float(1).sub(T.smoothstep(35, 55, T.length(T.positionView))));
      this.soft = new Soup('streetlife.contact', soft); this.soft.raw = true;
      this.group.add(this.soft.mesh);
    }
    if (this.q.shadow) { this.shade = new Soup('streetlife.shadows', new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), true); this.group.add(this.shade.mesh); }
    this.models = list.map(({ v, entry }) => {
      const k = specOf(v.kind);
      const [a, b, coarse] = tiers(entry, quality === 'ultra' ? 20000 : 12000);
      const heavy = entry.lods?.find((l) => l.level === a)?.triangles ?? 0, r0 = k.reach ?? 1;
      const m: Model = { v, entry, reach: r0, fine: r0 * (heavy > 5000 ? Math.max(0.65, Math.sqrt(5000 / heavy)) : 1), coarse, levels: [a, b].map((lod): Level => ({ lod, state: 'idle', batches: [], used: 0, held: false, bytes: { texture: 0, geometry: 0 }, again: new Again() })), state: 'idle', again: new Again(), used: 0 };
      if (!k.high && v.h > 0.3 && v.w > 0.35 && v.d > 0.35) m.blob = k.wall ? blobShape(v.w, v.d - 0.3, (v.d + 0.3) / 2, 0.32) : blobShape(v.w, v.d, 0, 0.35);
      this.lists.push([[], [], []]);
      return m;
    });
    (this.budget = budget)?.attach({ models: this.models, lod: this.q.lod, best: this.q.best, bytes: this.bytes, load: (m, l) => this.detail(m as Model, l), drop: (m, l) => this.drop(m as Model, l) });
  }

  lost(model: number) { const m = this.models[model]; return m.state === 'lost' || (m.state === 'loading' && m.again.fails > 0); }
  retry(model: number) { const m = this.models[model]; if (m.state === 'lost' && this.due(m)) { m.used = this.clock; this.load(m); } }
  changes = 0;

  get range() { return this.q.lod[2] * 1.3; }

  stock() {
    const view = this;
    return { group: this.group, models: this.models, lists: this.lists, flat: this.soup.mesh.material as THREE.Material, shadow: this.q.shadow > 0, get clock() { return view.clock; } };
  }

  private batch(g: THREE.BufferGeometry, mat: THREE.Material, name: string, cap = CAP): Batch {
    const mesh = new THREE.InstancedMesh(g, mat, cap);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    let age: THREE.InstancedBufferAttribute | undefined;
    if (g.attributes.wear) g.setAttribute('age', (age = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2).setUsage(THREE.DynamicDrawUsage)));
    Object.assign(mesh, { name, receiveShadow: true, castShadow: false, visible: false, frustumCulled: false, matrixAutoUpdate: false, count: 0 });
    this.group.add(mesh);
    return { mesh, tris: g.index!.count / 3, age };
  }

  private track(job: Promise<void>, what: string) {
    const p: Promise<void> = job.catch((err) => console.warn(`streetlife: ${what}`, err)).finally(() => { this.loading.delete(p); this.dirty = true; });
    this.loading.add(p);
  }

  private take(m: Model, lod: number, again: Again) {
    const ctl = new AbortController(), id = m.entry.id;
    const got = this.files ? this.files.take(id, lod, ctl.signal) : this.assets.gltf(id, lod, ctl.signal);
    return within(got, again.patience, id, () => ctl.abort(), (g) => { if (g && this.files) this.files.give(id, lod); });
  }
  private give(m: Model, lod: number) {
    if (this.files) this.files.give(m.entry.id, lod);
    else if (m.entry.extra?.streetlife && !m.levels.some((L) => L.held && fileOf(m.entry, L.lod) === fileOf(m.entry, lod))) void this.assets.release(m.entry.id, lod);
  }

  private load(m: Model) {
    m.state = 'loading';
    this.track((async () => {
      try {
        const g = await this.take(m, m.coarse, m.again);
        try { const parts = g ? meshesOf(g.scene) : []; if (parts.length) m.far = flatten(parts, (m.entry.extra?.streetlife as { avg?: unknown } | undefined)?.avg); }
        finally { if (g) this.give(m, m.coarse); }
      } finally {
        m.state = m.far ? 'ready' : 'lost';
        if (!m.far || m.again.fails) this.changes++;
        if (m.far) m.again.ok(); else m.again.fail();
      }
      if (m.far) this.stats.models++;
    })(), m.entry.id);
  }
  private due(m: Model) { return m.state === 'idle' || (m.state === 'lost' && !m.far && m.again.due); }

  private detail(m: Model, l: number) {
    const L = m.levels[l], id = m.entry.id, k = m.v.kind;
    L.state = 'loading';
    this.track((async () => {
      const g = await this.take(m, L.lod, L.again).catch((err) => { console.warn(`streetlife: ${id}`, err); return null; });
      L.held = !!g;
      try {
        const parts = g ? meshesOf(g.scene) : [], strength = this.W ? wearOf(k) : 0, maps = new Set<THREE.Texture>();
        L.batches = parts.map((p) => {
          const mat = surface(p.m, !!p.g.attributes.color);
          if (this.W && strength) {
            const P = p.g.attributes.position.array, w = new Float32Array(P.length), foot = Math.max(0, m.v.base ?? 0) * (specOf(k).high ? 1 : 0);
            for (let i = 0; i < P.length; i += 3) { w[i] = P[i + 1] - foot + (foot ? 0.4 : 0); w[i + 1] = strength; w[i + 2] = rusts(k) ? 1 : 0; }
            p.g.setAttribute('wear', new THREE.BufferAttribute(w, 3));
            weatherProp(mat, this.W);
          }
          texturesOf(mat, maps);
          L.bytes.geometry += geometryBytes(p.g);
          return this.batch(p.g, mat, `streetlife.${id}.${l}`);
        });
        if (this.budget) { if (parts.length) L.bytes.texture = this.budget.price(m, l, maps); } else for (const t of maps) L.bytes.texture += textureBytes(t);
        if (l === 1 && parts.length && this.q.best === 0) L.shadow = flatten(parts.map((p) => ({ g: p.g, m: NONE })));
      } catch (err) { this.budget?.forget(L); console.warn(`streetlife: ${id}`, err); }
      this.bytes.texture += L.bytes.texture; this.bytes.geometry += L.bytes.geometry;
      L.state = 'ready';
      if (L.batches.length) L.again.ok();
      else { this.drop(m, l); L.again.fail(); }
    })(), id);
  }
  private drop(m: Model, l: number) {
    const L = m.levels[l];
    for (const b of L.batches) { b.mesh.removeFromParent(); b.mesh.geometry.dispose(); (b.mesh.material as THREE.Material).dispose(); b.mesh.dispose(); }
    const had = L.held; this.budget?.forget(L);
    this.bytes.texture -= L.bytes.texture; this.bytes.geometry -= L.bytes.geometry;
    Object.assign(L, { state: 'idle', batches: [], shadow: undefined, held: false, bytes: { texture: 0, geometry: 0 } });
    if (had) this.give(m, L.lod);
  }

  private want(m: Model, d: number, time: number) {
    m.used = time;
    if (this.due(m)) this.load(m);
    if (m.state !== 'ready') return;
    for (let l = this.q.best; l < 2; l++) {
      if (d > this.q.lod[l] * m.fine + 15 || (l === 0 && this.budget?.owns(m))) continue;
      const L = m.levels[l];
      L.used = time;
      if (L.state === 'idle' && L.again.due) this.detail(m, l);
    }
  }

  async prepare(items: readonly Item[], x: number, z: number, all: boolean) {
    const seen = settleWork();
    for (const it of items) { const m = this.models[it.model]; if (this.due(m)) { m.used = this.clock; this.load(m); } }
    await atMost(Promise.all(counted(seen, this.loading)), all || startupFor(this.assets).pending ? Infinity : WAIT);
    this.budget?.plan(items, { x, y: items[0]?.y ?? 0, z }, this.clock);
    for (const it of items) this.want(this.models[it.model], Math.hypot(it.x - x, it.z - z), this.clock);
    if (all) await Promise.all(counted(seen, this.loading));
  }

  private aprons = new WeakMap<Item, [Shape, Item]>();
  private apron(it: Item) {
    let a = this.aprons.get(it);
    if (!a) {
      const p = it.apron!, dx = it.x - p.x, dz = it.z - p.z, c = Math.cos(p.yaw), n = Math.sin(p.yaw);
      this.aprons.set(it, (a = [slabShape(p.w, p.d, p.tops, [dx * c - dz * n, dx * n + dz * c - 0.2, p.soil, ageAt(p.x, p.z)]), { ...it, x: p.x, z: p.z, yaw: p.yaw, tiltX: 0, tiltZ: 0 }]));
    }
    return a;
  }

  private lifted = new Lifted();
  lift(it: Item) {
    const m = this.models[it.model];
    if (!m.far || !this.group.visible) return null;
    return this.lifted.make(it, this.group, m.far, this.soup.mesh.material as THREE.Material, [m.levels[1], m.levels[0]].find((l) => l.batches.length), this.q.shadow > 0, () => this.clock, () => { this.dirty = true; });
  }

  private evict() {
    for (const m of this.models) {
      if (m.state !== 'ready') continue;
      m.levels.forEach((L, l) => { if (L.state === 'ready' && this.clock - L.used > LINGER[l] && !this.lifted.pinned(L)) this.drop(m, l); });
      if (this.clock - m.used > LINGER[2] && m.levels.every((L) => L.state === 'idle')) { m.far = undefined; m.state = 'idle'; this.stats.models--; }
    }
  }

  draw(items: readonly Item[], cam: THREE.Camera, time: number, eye: THREE.Vector3) {
    this.dirty = false; this.clock = time;
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, (cam as THREE.PerspectiveCamera).reversedDepth);
    for (const l of this.lists) for (const a of l) a.length = 0;
    const flat: [Shape, Item][] = [], soft: [Shape, Item][] = [], slabs: [Shape, Item][] = [], cast: [Shape, Item][] = [], [n0, n1, n2] = this.q.lod;
    let calls = 0, tris = 0, drawn = 0, shadeTris = 0;
    if (this.budget) { const e = cam.matrixWorld.elements; this.budget.plan(items, eye, time, { x: -e[8], z: -e[10] }, cam.projectionMatrix.elements[5] / 2); }
    for (const it of items) {
      const m = this.models[it.model], d = Math.hypot(it.x - eye.x, it.y - eye.y, it.z - eye.z), r = m.reach;
      if (d > n2 * r) continue;
      this.want(m, d, time);
      if (!m.far) continue;
      if (it.apron) { const a = this.apron(it); (this.slabs ? slabs : flat).push(a); tris += a[0].idx.length / 3; }
      if (this.lifted.away.has(it)) continue;
      if (this.shade && d < this.q.shadow && it.kind !== 'tree_grate') { const c = d < 12 && this.q.best === 0 ? m.levels[1].shadow ?? m.far : m.far; cast.push([c, it]); shadeTris += c.idx.length / 3; }
      const size = Math.max(m.v.w, m.v.h, m.v.d) * 0.75;
      this.ball.center.set(it.x, it.y + m.v.h / 2, it.z);
      this.ball.radius = size + 2 + d * 0.22;
      if (!this.frustum.intersectsSphere(this.ball)) continue;
      drawn++;
      if (this.soft && m.blob && d < 58) soft.push([m.blob, it]);
      let lv = d < n0 * m.fine ? 0 : d < n1 * m.fine ? 1 : 2;
      while (lv < 2 && !m.levels[lv].batches.length) lv++;
      if (lv < 2 && m.levels[lv].batches.length) this.lists[it.model][lv].push(it);
      else {
        flat.push([m.far, it]); tris += m.far.idx.length / 3;
      }
    }
    this.models.forEach((m, i) => m.levels.forEach((l, lv) => {
      const list = this.lists[i][lv];
      l?.batches.forEach((b, k) => {
        if (list.length > b.mesh.instanceMatrix.count) {
          const o = b.mesh; o.removeFromParent();
          b = l.batches[k] = this.batch(o.geometry, o.material as THREE.Material, o.name, list.length * 2);
          o.dispose();
        }
        const im = b.mesh, A = im.instanceMatrix.array as Float32Array, C = im.instanceColor!.array as Float32Array;
        im.count = list.length; im.visible = list.length > 0;
        if (!list.length) return;
        list.forEach((it, j) => {
          const c = Math.cos(it.yaw), s = Math.sin(it.yaw), o = j * 16;
          A[o] = c; A[o + 1] = it.tiltX ?? 0; A[o + 2] = -s; A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = 1; A[o + 6] = 0; A[o + 7] = 0;
          A[o + 8] = s; A[o + 9] = it.tiltZ ?? 0; A[o + 10] = c; A[o + 11] = 0; A[o + 12] = it.x; A[o + 13] = it.y; A[o + 14] = it.z; A[o + 15] = 1;
          const w = (((it.x * 7.13 + it.z * 3.71) % 1) + 1) % 1 * 0.06 - 0.03;
          C[j * 3] = it.tone + w; C[j * 3 + 1] = it.tone; C[j * 3 + 2] = it.tone - w;
        });
        if (b.age) list.forEach((it, j) => { const A2 = b.age!.array as Float32Array; A2[j * 2] = 0.1 + 0.9 * ageAt(it.x, it.z); A2[j * 2 + 1] = ageAt(it.z * 1.7, it.x * 0.6); });
        for (const a of [im.instanceMatrix, im.instanceColor!, ...(b.age ? [b.age] : [])]) { a.clearUpdateRanges(); a.addUpdateRange(0, list.length * a.itemSize); a.needsUpdate = true; }
        calls++; tris += b.tris * list.length;
      });
    }));
    this.soup.begin(flat); this.slabs?.begin(slabs); this.soft?.begin(soft); this.shade?.begin(cast);
    Object.assign(this.stats, { calls: calls + (flat.length ? 1 : 0) + (soft.length ? 1 : 0) + (slabs.length ? 1 : 0), triangles: tris + soft.length * 2, shadowTriangles: shadeTris, drawn });
    this.evict();
  }
}
