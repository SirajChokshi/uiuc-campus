import { awakeTimeout } from '../../../core/awake.ts';
import * as THREE from 'three/webgpu';
import { thrift } from './thrift.ts';
import { writer, type Writer } from '../../../core/gpu-pixels.ts';
import { packedWriter } from '../../../core/hillclimb/load/ldrevisit-atlas-layers.ts';
import type { Model } from '../authored.ts';
import { madeFrom } from '../identity/drawn.ts';
import { lookOf } from '../chain.ts';
import { KitBatch, type Dressed } from '../kit/batch.ts';
import { batchLook } from '../kit/batch-look.ts';
import { seatsOf } from '../kit/cast.ts';
import { floatTex } from '../material.ts';
import { GpuTable } from '../hillclimb/mem-spare.ts';
import { NB } from '../rig.ts';
import { casterOnly, wide, type Member, type Roster } from '../roster.ts';
import type { Budget } from './budget.ts';
import { Casters } from '../lanes/draw/casters.ts';
import type { Merged } from './pack.ts';
import { Poses, TINT_AT } from './poses.ts';
import { GEO_W, casterMaterial, crowdMaterial, foldNormal, liftUniform, packBind, packLook, packMore } from './shader.ts';
import { Folders, jobFor } from './source.ts';
import { surfaceWriter } from '../../../core/hillclimb/mem/tmaps-layers.ts';

export interface Entry { layer: number; first: number[]; corners: number[];   kit?: KitBatch }

function stack(n: number, depth: number) {
  const t = new THREE.DataArrayTexture(new Uint8Array(n * n * 4 * depth), n, n, depth);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  t.onUpdate = () => { t.userData.sent = true; };
  t.needsUpdate = true;
  return t;
}
const direct = new WeakMap<THREE.Texture, Writer>();
function fill(t: THREE.DataArrayTexture, layer: number, px: Uint8Array) {
  const w = direct.get(t), n = t.image.width;
  if (w) { w.put(px, 0, 0, n, n, 0, layer); return; }
  (t.image.data as Uint8Array).set(px, layer * px.length);
  if (t.userData.sent) t.addLayerUpdate(layer);
  t.needsUpdate = true;
}
export const streetside = (m: Model) => m.common && (m.role === 'student' || m.role === 'casual' || m.role === 'athlete');
const span = (tris: number) => Math.ceil((tris * 3) / 4);
const PATIENCE = 20000;

export class Mass {
  readonly budget: Budget; readonly R: Roster; readonly poses: Poses;
  readonly looks: THREE.Material[]; readonly caster: THREE.Material; readonly lift = liftUniform();
  private entries = new Map<Model, Entry | null>();
  private depth: number; private per: number; private next: number; readonly sharp: number; private open: number[] = []; private spare: number[] = []; private pending = 0;
  private d: Float32Array; private geo: THREE.DataTexture; private table: GpuTable | null = null;
  private color: THREE.DataArrayTexture; private small: THREE.DataArrayTexture | null; private surface: THREE.DataArrayTexture | null;
  private folders: Folders | null = null;
  private kits: boolean;

  constructor(R: Roster, budget: Budget, count: number, sharp = count) {
    this.R = R; this.budget = budget; this.depth = Math.max(2, count);
    this.sharp = budget.sharp && this.depth - Math.max(2, sharp) >= 2 ? Math.max(2, sharp) : this.depth;
    for (let i = 0; i < this.depth; i++) (i < this.sharp ? this.open : this.spare).push(i);
    this.per = budget.mass.reduce((s, m) => s + span(m[2]), 0); this.next = this.per * this.depth;
    const more = R.wardrobe.models.reduce((n, m) => n + seatsOf(m.kit) - 1, 0);
    const h = Math.min(4096, Math.ceil((this.next + more * this.per) / GEO_W + ((this.depth + more) * budget.mass[0][2] * 2.6) / GEO_W));
    this.d = new Float32Array(GEO_W * h * 4); this.geo = floatTex(this.d, GEO_W, h);
    this.color = stack(budget.color, this.sharp); this.color.colorSpace = THREE.SRGBColorSpace;
    this.small = this.sharp < this.depth ? stack(budget.color / 2, this.depth - this.sharp) : null;
    if (this.small) this.small.colorSpace = THREE.SRGBColorSpace;
    this.surface = budget.surface ? stack(budget.surface, this.depth) : null;
    this.kits = R.wardrobe.models.some((m) => m.kit);
    this.poses = new Poses(R.poses, budget.rows, this.kits ? budget.mass.length : 0);
    const t = { geo: this.geo, poses: this.poses.tex, color: this.color, small: this.small ? { tex: this.small, from: this.sharp } : undefined, surface: this.surface, lift: this.lift, kits: this.kits,
      matched: R.wardrobe.models.some((m) => m.lods.get(m.far)?.some((p) => lookOf(p.geometry))) };
    const fine = crowdMaterial(t, TINT_AT, true), coarse = crowdMaterial(t, TINT_AT, false);
    this.looks = budget.mass.map((_, i) => (i < budget.mass.length - 1 ? fine : coarse));
    this.caster = casterMaterial(t);
  }

  settle(renderer: THREE.WebGPURenderer) {
    const exact = this.kits && !!batchLook().face;
    for (const t of [this.color, this.small, this.surface]) {
      const coded = exact && (t === this.color || [...this.entries.values()].some((e) => e?.kit && e.layer >= this.sharp));
      const w = t && (t === this.surface || coded ? writer(renderer, t) : packedWriter(renderer, t, t === this.color ? 'crowd' : 'crowd.small'));
      if (w) direct.set(t, w);
    }
    const s = this.surface && direct.get(this.surface);
    if (s) direct.set(this.surface!, surfaceWriter(this.surface!, s, 'crowd.surface', [...this.entries.values()].flatMap((e) => (e ? [e.layer] : []))));
  }

  entry(m: Model) {
    const e = this.entries.get(m);
    if (e === undefined) void this.add(m);
    return e ?? null;
  }
  settleTable(renderer: THREE.WebGPURenderer) {
    this.table = GpuTable.of(renderer, this.geo);
    if (this.table) this.d = new Float32Array(0);
  }

  has(m: Model) { return !!this.entries.get(m); }
  async add(m: Model) {
    const pieces = m.lods.get(m.far), B = this.budget;
    if (!pieces || this.entries.has(m)) return;
    if (m.kit && !this.kits) { this.entries.set(m, null); return; }
    this.entries.set(m, null);
    const places = (streetside(m) || !this.spare.length) && this.open.length ? this.open : this.spare;
    if (!places.length) return;
    const job = jobFor(m, pieces, B.mass.map((s) => s[2]), places === this.open ? B.color : B.color / 2, B.surface);
    if (!job) return;
    const layer = places.shift()!;
    const f = (this.folders ??= new Folders(Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency || 4) - 1))));
    const done = () => { f.close(); if (this.folders === f) this.folders = null; }, timer = awakeTimeout(done, PATIENCE);
    this.pending++;
    const g = await f.fold(job);
    timer();
    if (--this.pending === 0) done();
    const e = g && this.store(g, layer, m);
    if (e) this.entries.set(m, e); else places.push(layer);
  }
  private store(g: Merged, layer: number, m: Model): Entry | null {
    const G = this.table, size = G ? G.length : this.d.length, to = new Int32Array(g.pos.length / 3).fill(-1);
    let at = layer * this.per;
    const start = this.next;
    const d = G ? G.room(start, Math.min(start + to.length * 2, size / 4)) : this.d, dv = G ? start * 4 : 0;
    const k = G ? G.room(at, at + this.per) : d, dk = G ? at * 4 : 0;
    for (const l of g.lods) for (const v of l) {
      if (to[v] >= 0) continue;
      if ((this.next + 2) * 4 > size) { this.next = start; G?.drop(); return null; }
      const o = (to[v] = this.next) * 4 - dv, i = v * 3, b = v * 4; this.next += 2;
      const [nx, ny] = foldNormal(g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]);
      d[o] = g.pos[i]; d[o + 1] = g.pos[i + 1]; d[o + 2] = g.pos[i + 2]; d[o + 3] = packBind(g.bind[b], g.bind[b + 1], g.bind[b + 2], g.look ? packLook(g.look[v * 2], g.look[v * 2 + 1]) : 0);
      d[o + 4] = g.uv[v * 2] + 2 * g.bind[b + 3]; d[o + 5] = g.uv[v * 2 + 1]; d[o + 6] = nx; d[o + 7] = ny;
      if (g.more) { d[o + 6] = packMore(nx, g.more[b], g.more[b + 1]); d[o + 7] = packMore(ny, g.more[b + 2], g.more[b + 3]); }
    }
    if (g.kit) {
      const kit = m.kit, spill = this.next;
      let most = 0;
      for (const ends of g.kit) ends.forEach((end, i) => { most += Math.ceil((end - (i ? ends[i - 1] : 0)) / 4); });
      const rest = G ? G.room(spill, Math.min(spill + most, size / 4)) : d, dr = G ? spill * 4 : 0;
      const starts = g.kit.map((ends, l) => {
        const list = g.lods[l];
        return ends.map((end, i) => {
          const from = i ? ends[i - 1] : 0, n = Math.ceil((end - from) / 4);
          let s = at, w = k, o = dk;
          if (at + n <= (layer + 1) * this.per) at += n; else { s = this.next; this.next += n; w = rest; o = dr; }
          if (this.next * 4 > size) return -1;
          o = s * 4 - o;
          if (n) w.fill(to[list[from]], o, o + n * 4);
          for (let c = from; c < end; c++) w[o + c - from] = to[list[c]];
          return s;
        });
      });
      if (!kit || starts.some((l) => l.includes(-1))) { this.next = start; G?.drop(); return null; }
      const batch = new KitBatch(kit, g, starts);
      this.paint(g, layer);
      return madeFrom({ layer, first: g.lods.map((_, i) => -(i + 1)), corners: batch.most, kit: batch }, m, kit.family);
    }
    const first = g.lods.map((l, i) => {
      const s = at, n = span(this.budget.mass[i][2]);
      k.fill(to[l[0]], at * 4 - dk, (at + n) * 4 - dk);
      for (let c = 0; c < l.length; c++) k[at * 4 - dk + c] = to[l[c]];
      at += n;
      return s;
    });
    this.paint(g, layer);
    return madeFrom({ layer, first, corners: g.lods.map((l) => l.length) }, m);
  }
  private paint(g: Merged, layer: number) {
    if (this.table) this.table.send(); else this.geo.needsUpdate = true;
    if (layer < this.sharp) fill(this.color, layer, g.color); else fill(this.small!, layer - this.sharp, g.color);
    if (this.surface && g.surface) fill(this.surface, layer, g.surface);
  }
}

class Pull {
  readonly attr: THREE.InstancedBufferAttribute; readonly mesh: THREE.Mesh; readonly g = new THREE.InstancedBufferGeometry(); n = 0; private most = 0;
  constructor(corners: THREE.BufferAttribute, tris: number, cap: number, mat: THREE.Material, parent: THREE.Object3D) {
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.g.setAttribute('position', corners); this.g.setAttribute('normal', corners); this.g.setAttribute('aCrowd', this.attr);
    this.g.setDrawRange(0, tris * 3); this.g.instanceCount = 0; wide(this.g);
    this.mesh = new THREE.Mesh(this.g, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    parent.add(this.mesh); this.mesh.updateMatrixWorld(true);
  }
  push(first: number, corners: number, row: number, layer: number) { if (!this.n || corners > this.most) this.most = corners; const a = this.attr.array, o = this.n++ * 4; a[o] = first; a[o + 1] = row; a[o + 2] = layer; }
  end(caster = false) {
    if (this.n) { this.attr.clearUpdateRanges(); this.attr.addUpdateRange(0, this.n * 4); this.attr.needsUpdate = true; this.g.setDrawRange(0, this.most); }
    this.g.instanceCount = caster ? 0 : this.n; this.mesh.visible = this.n > 0;
  }
}

function cornerList(n: number) {
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a[i * 3] = i;
  return new THREE.BufferAttribute(a, 3);
}

export class Flock {
  private M: Mass; private levels: Pull[]; private shade: Pull | null = null;
  private casters: Casters | null = null; private at = [0, 0, 0]; private dressed: Dressed | null = null;
  constructor(M: Mass, parent: THREE.Object3D, shadows: boolean) {
    this.M = M; const cap = M.poses.rows;
    const steps = M.budget.mass, c = cornerList(steps[0][2] * 3);
    this.levels = steps.map(([, most, tris], i) => new Pull(c, tris, Math.min(cap, most), M.looks[i], parent));
    if (shadows) {
      const s = (this.shade = new Pull(c, steps[steps.length - 1][2], cap, M.caster, parent));
      casterOnly(s.mesh, s.g, () => s.n);
      this.casters = new Casters(s.mesh, s.g, s.attr);
    }
  }
  get full() { return this.M.poses.full; }
  begin() { for (const l of this.levels) l.n = 0; if (this.shade) this.shade.n = this.casters!.n = 0; }

  pick(d: number, was = -1) {
    const s = this.M.budget.mass, most = thrift()?.mass;
    let i = 0;
    while (i < s.length - 1 && (d > s[i][0] * (was >= 0 && was <= i ? 1.08 : 1) || this.levels[i].n >= Math.min(s[i][1], most?.[i] ?? Infinity))) i++;
    return i;
  }
  pose(m: Member, x: number, y: number, z: number, q: THREE.Quaternion, d = 0, live = -1, k = 1) {
    this.at[0] = x; this.at[1] = y; this.at[2] = z;
    const P = this.M.poses, a = m.anim, row = P.put(live >= 0 ? this.M.R.livePoses : P.of(a, d < 45, d < 30), Math.max(live, 0) * NB * 8, x, y + a.pivot * (1 - a.size) * k, z, q, a.size * k);
    const kit = m.model!.kit && this.M.entry(m.model!)?.kit;
    this.dressed = kit ? kit.dress(m.kit) : null;
    if (this.dressed) KitBatch.put(P, row, this.dressed); else P.tint(row, m.model!.tint, this.M.R.data, m.slot);
    return row;
  }
  mesh(level: number) { return this.levels[level].mesh; }
  show(e: Entry, level: number, row: number) { this.levels[level].push(e.first[level], this.corners(e, level), row, e.layer); }
  corners(e: Entry, level: number) { return e.kit && this.dressed ? this.dressed.corners[level] : e.corners[level]; }
  cast(e: Entry, row: number) {
    const l = e.first.length - 1, C = this.casters;
    if (!C) return;
    C.push(this.at[0], this.at[1], this.at[2], e.first[l], this.corners(e, l), row, e.layer); this.shade!.n = C.n;
  }
  end() {
    for (const l of this.levels) l.end();
    if (this.shade) { this.shade.g.instanceCount = 0; this.shade.mesh.visible = this.shade.n > 0; }
  }
}
