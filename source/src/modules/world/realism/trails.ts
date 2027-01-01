import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { GroundDressing, GroundPatch } from '../api.ts';
import { farCascade } from '../bake.ts';
import { Lent, lend } from '../hillclimb/mem-wgeo-lend.ts';
import { indexRoom, resizeIndex, vertexRoom } from '../hillclimb/mem-wgeo-room.ts';
import type { MeshData } from '../mesh.ts';
import type { Model } from '../model.ts';
import { L } from '../surfaces.ts';
import type { TrailsData } from './trails-build.ts';
import { DEPTH } from './trails-fields.ts';
import { hubPatches } from './trails-hub.ts';
import { makeTrailsMaterials, type TrailsMaterials } from './trails-material.ts';
import { K, S, SURF, TILE_STRIDE, hideTagged, type Geo, type SurfId } from './trails-mesh.ts';
import { planOf } from './trails-plan.ts';

interface Slot { n: number; d?: Geo; tiles?: Float32Array; src?: Uint32Array; lent?: Lent; at: number; idx: Uint32Array; box: THREE.Box3; cast: boolean }
const NEAR = 55;
const sph = new THREE.Sphere();
type Arr = Float32Array | Int8Array | Uint8Array;
const ATTRS = [['position', 'pos', 3, Float32Array], ['normal', 'nor', 3, Int8Array], ['uv', 'uv', 2, Float32Array], ['tcol', 'col', 4, Uint8Array], ['taux', 'aux', 4, Float32Array]] as const;

class Batch {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private slots: Slot[] = [];
  private hidden = 0;
  private tags = false;
  epoch = 0;
  private bufs: Arr[] = [];
  private cap = 0; private used = 0;
  private index = new Uint32Array(0);
  private reach: number; private keep: boolean;
  private stale = true; private viewN = 0; private castN = 0;
  private runs: number[] = []; private from: Slot[] = []; private key = new THREE.Matrix4();

  constructor(mat: THREE.Material, order: number, reach = 0, keep = false) {
    this.reach = reach; this.keep = keep;
    const m = (this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat));
    Object.assign(m, { name: mat.name, receiveShadow: true, castShadow: reach > 0, frustumCulled: false, matrixAutoUpdate: false, visible: false, renderOrder: order });
    m.userData.tris = 0;
    if (reach) {
      m.onBeforeShadow = (_r, _o, cam) => this.range(this.viewN, farCascade(cam) ? 0 : this.castN);
      m.onAfterShadow = () => this.range(0, this.viewN);
    }
  }
  hide(t = this.hidden) {
    this.tags = true; this.hidden = t; this.epoch++;
    for (const s of this.slots) if (s.src) { this.fill(s); this.stale = true; }
  }
  baked() { return { mesh: this.mesh, slots: this.slots as (Slot & { d: Geo })[], material: this.mesh.material as THREE.Material, epoch: this.epoch, touched: () => { this.stale = true; } }; }
  private range(from: number, n: number) { this.mesh.geometry.setDrawRange(from, n); this.mesh.geometry.instanceCount = n ? 1 : 0; }

  add(d: Geo, cast: boolean, cover?: MeshData) {
    const n = d.pos.length / 3, box = new THREE.Box3();
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < d.pos.length; i += 3) {
      const x = d.pos[i], y = d.pos[i + 1], z = d.pos[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    box.min.set(x0, y0, z0); box.max.set(x1, y1, z1); box.expandByScalar(6);
    let tagged = false;
    if (this.tags) for (let i = 3; i < d.aux.length && !tagged; i += 4) tagged = d.aux[i] > 0;
    const s: Slot = { n, d: this.keep ? d : undefined, tiles: d.tiles, src: tagged ? d.idx : undefined, at: 0, idx: Uint32Array.from(d.idx), box, cast };
    if (this.used + n > this.cap) {
      let live = n;
      for (const q of this.slots) live += q.n;
      const old = this.bufs;
      this.cap = vertexRoom(live, 1.4, this.cap, 8192); this.used = 0; this.bufs = [];
      this.layout();
      for (const q of this.slots) this.place(q, old, q.at, false);
    }
    this.place(s, ATTRS.map(([, key]) => d[key]), 0, true); this.slots.push(s); this.stale = true;
    if (cover) s.lent = lend(cover, new Lent(this.bufs[0] as Float32Array, cover.col, s.idx, s.at, n, s.at));
    return () => { s.lent?.end(); this.slots.splice(this.slots.indexOf(s), 1); this.stale = true; };
  }
  private layout() {
    const g = new THREE.InstancedBufferGeometry();
    ATTRS.forEach(([name, , size, C], i) => { this.bufs[i] ??= new C(this.cap * size); g.setAttribute(name, new THREE.BufferAttribute(this.bufs[i], size, C !== Float32Array)); });
    this.index = new Uint32Array(Math.max(this.index.length, indexRoom(0)));
    g.setIndex(new THREE.BufferAttribute(this.index, 1));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
  private place(s: Slot, from: Arr[], start: number, partial: boolean) {
    const n = s.n, was = s.at; s.at = this.used; this.used += n; this.epoch++;
    ATTRS.forEach(([name, , size], i) => {
      this.bufs[i].set(partial ? from[i] : from[i].subarray(start * size, (start + n) * size), s.at * size);
      const a = this.mesh.geometry.attributes[name] as THREE.BufferAttribute;
      if (partial) a.addUpdateRange(s.at * size, n * size);
      a.needsUpdate = true;
    });
    if (s.src) this.fill(s);
    else if (s.at !== was) for (let i = 0; i < s.idx.length; i++) s.idx[i] += s.at - was;
    s.lent?.moved(this.bufs[0] as Float32Array, s.lent.col, s.at, s.at);
  }
  private fill(s: Slot) {
    const aux = (this.bufs[4] as Float32Array).subarray(s.at * 4, (s.at + s.n) * 4);
    hideTagged({ idx: s.src!, aux }, s.idx, s.at, this.hidden);
  }

  update(view: THREE.Frustum, key: THREE.Matrix4, eye: THREE.Vector3) {
    if (!this.stale && key.equals(this.key)) return;
    this.key.copy(key);
    const runs: number[] = [], from: Slot[] = [];
    let v = 0, c = 0;
    const put = (s: Slot, a: number, n: number) => { if (n) { runs.push(a, n); from.push(s); } return n; };
    for (const s of this.slots) {
      if (!view.intersectsBox(s.box)) continue;
      const t = s.tiles;
      if (!t) { v += put(s, 0, s.idx.length); continue; }
      for (let i = 0; i < t.length; i += TILE_STRIDE) {
        sph.center.set(t[i + 4], t[i + 5], t[i + 6]); sph.radius = t[i + 7] + 6;
        if (!view.intersectsSphere(sph)) continue;
        const k = sph.center.distanceTo(eye) - t[i + 7] < NEAR ? i : i + 2;
        v += put(s, t[k], t[k + 1]);
      }
    }
    if (this.reach) for (const s of this.slots) {
      if (!s.cast || s.box.distanceToPoint(eye) > this.reach) continue;
      const t = s.tiles;
      if (!t) { c += put(s, 0, s.idx.length); continue; }
      for (let i = 0; i < t.length; i += TILE_STRIDE) {
        if (Math.hypot(t[i + 4] - eye.x, t[i + 5] - eye.y, t[i + 6] - eye.z) - t[i + 7] < this.reach) c += put(s, t[i + 2], t[i + 3]);
      }
    }
    if (!this.stale && from.length === this.from.length && runs.every((r, i) => r === this.runs[i]) && from.every((s, i) => s === this.from[i])) return;
    this.stale = false; this.runs = runs; this.from = from; this.viewN = v; this.castN = c;
    if (v + c > this.index.length) {
      let most = 0;
      for (const s of this.slots) most += s.idx.length * (this.reach && s.cast ? 2 : 1);
      this.index = resizeIndex(this.mesh.geometry, indexRoom(v + c, most));
    }
    let o = 0;
    from.forEach((s, i) => { this.index.set(s.idx.subarray(runs[i * 2], runs[i * 2] + runs[i * 2 + 1]), o); o += runs[i * 2 + 1]; });
    const ix = this.mesh.geometry.index;
    this.mesh.userData.tris = v / 3;
    this.mesh.visible = o > 0; this.range(0, v);
    if (ix && o) { ix.clearUpdateRanges(); ix.addUpdateRange(0, o); ix.needsUpdate = true; }
  }
}

export const trailsLevel = (ctx: Ctx) => (ctx.config.quality === 'low' ? 1 : 2);

export function trailsPatches(M: Model): GroundPatch[] {
  const p = planOf(M);
  if (!p) return [];
  const out: GroundPatch[] = p.banks.map((k) => ({ id: `trails:${k.fields[0].z.a.id}`, polygon: [k.ring], clear: true }));
  for (const f of p.fields) if (!f.bank && f.look.base) out.push({ id: `trails:${f.z.a.id}`, polygon: f.z.poly, clear: f.surf !== S.grass });
  out.push(...hubPatches(p.fields));
  for (const q of p.golf) if (q.kind === 'bunker') out.push({ id: `trails:${q.id}`, polygon: [q.ring], clear: true });
  for (const c of p.cages) out.push({ id: `trails:cage:${c.site.building}`, polygon: [c.ring], clear: true });
  return out;
}

const COVER: Partial<Record<SurfId, number>> = { grass: L.grass, turf: L.turf, clay: L.dirt, trail: L.dirt, sand: L.sand, gravel: L.gravel };
function coverOf(g: Geo, solid: boolean): MeshData {
  const col = new Uint8Array(g.col.length);
  for (let i = 0; i < col.length; i += 4) {
    const k = g.col[i + 3], code = Math.floor(g.aux[i + 3] / 4);
    col[i + 3] = k < K.paint && (solid || code >= DEPTH.path) ? (COVER[SURF[k]] ?? L.court) * 8 + Math.floor(code / 8) : L.paint * 8;
  }
  return { pos: g.pos, nor: g.nor, uv: g.uv, col, idx: g.idx };
}

export class TrailsView {
  private b: Record<keyof TrailsData, Batch>;
  private pixel: { value: number };
  private size = new THREE.Vector2();
  private ctx: Ctx;
  dress: (d: GroundDressing) => void;
  private constructor(ctx: Ctx, m: TrailsMaterials, reach: number) {
    this.ctx = ctx; this.pixel = m.pixel; this.dress = m.dress;
    this.b = { ground: new Batch(m.ground, 0), marks: new Batch(m.marks, -2), solid: new Batch(m.solid, 0, Math.min(reach, 120), true), wire: new Batch(m.wire, -1, 0, true) };
    this.hide(0);
    for (const b of Object.values(this.b)) ctx.scene.add(b.mesh);
  }
  static async create(ctx: Ctx, reach: number) {
    const q = ctx.config.quality;
    return new TrailsView(ctx, await makeTrailsMaterials(ctx.services.materials, ctx.assets, q, Math.min(q === 'low' ? 2 : 8, ctx.renderer.getMaxAnisotropy?.() ?? 4), ctx.services.env?.uniforms), reach);
  }
  add(d: TrailsData, lod: number, cover?: { add(m: MeshData): () => void } | null) {
    const under: Partial<Record<keyof TrailsData, MeshData>> = {};
    if (cover && lod === 0) { if (d.ground) under.ground = coverOf(d.ground, true); if (d.marks) under.marks = coverOf(d.marks, false); }
    const off = (Object.keys(this.b) as (keyof TrailsData)[]).flatMap((k) => (d[k] ? [this.b[k].add(d[k], lod === 0, under[k])] : []));
    if (cover) off.unshift(...[under.ground, under.marks].flatMap((m) => (m ? [cover.add(m)] : [])));
    return () => { for (const f of off) f(); };
  }
  baked = (k: 'solid' | 'wire') => this.b[k].baked();
  hide(tag: number) { this.b.solid.hide(tag); this.b.wire.hide(tag); }
  update(view: THREE.Frustum, key: THREE.Matrix4, cam: THREE.PerspectiveCamera) {
    this.ctx.renderer.getDrawingBufferSize(this.size);
    this.pixel.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, this.size.y);
    for (const b of Object.values(this.b)) b.update(view, key, cam.position);
  }
}
