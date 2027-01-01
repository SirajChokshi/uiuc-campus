import * as THREE from 'three/webgpu';
import type { Chunk } from '../../../core/chunks.ts';
import type { Occlusion } from '../../../core/occlusion.ts';
import { GROUP, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { GroundPatch, StreetProp, Structure } from '../api.ts';
import { Arena } from '../arena.ts';
import type { Library } from '../library.ts';
import type { MeshData } from '../mesh.ts';
import type { Model } from '../model.ts';
import { cellKey, push } from '../util.ts';
import { addViews } from './entries/views/_found.ts';
import { LAYERS, planOf } from './build.ts';
import { bakedPlan } from '../hillclimb/wplan-load.ts';
import { bakedCreekView, type Baked } from '../hillclimb/wplan-restore.ts';
import { infraMaterial } from './material.ts';
import { SCALE, roofsOf, sitesOf, standIns, type InfraPlan } from './plan.ts';
import { LooseInfra } from '../nport1/loose-infra-view.ts';
import { refurnish } from '../creek/held.ts';
import { VIEWS } from './parts-view.ts';
import type { Body, InfraData, InfraInput } from './types.ts';

export interface Host {
  ctx: Ctx; M: Model; plan: InfraPlan;
  solid: THREE.MeshStandardNodeMaterial;
  night: { value: number };
  scale: number;
  shadows: number;
  scene: THREE.Group;
  material(name: string, m: THREE.Material, cast?: boolean): void;
  onChunk(f: (ch: Chunk, d: InfraData) => void): void;
  onUpdate(f: (dt: number, x: number, z: number) => void): void;
  onView(f: (eye: THREE.Vector3, view: THREE.Frustum) => void): void;
}
export type PartView = (h: Host) => void | Promise<void>;

export function geometryOf(d: MeshData) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('wcol', new THREE.BufferAttribute(d.col, 4, true));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  g.computeBoundingSphere();
  return g;
}

const NEAR = 64, CELL = 64;

interface Copies { g: THREE.BufferGeometry; reach: number; shadow: boolean; tris: number; sets: Set<Float32Array>; mesh: THREE.InstancedMesh | null }

export class Infra {
  plan: InfraPlan;
  propsNear: (x: number, z: number, r: number, into: StreetProp[]) => void;
  private ctx: Ctx;
  private group = new THREE.Group();
  private arenas: Arena[] = [];
  private solid!: Arena;
  private fine!: Arena;
  private own = new Map<string, { a: Arena; cast: boolean }>();
  private mat?: ReturnType<typeof infraMaterial>;
  private cells = new Map<object, { h: THREE.Sphere; d: MeshData; off: (() => void) | null }>();
  private copies = new Map<string, Copies>();
  private dirty = true;
  private lastEye = new THREE.Vector3(1e9, 0, 0);
  private bodies = new Map<number, Body[]>();
  private live = new Map<number, RAPIER.Collider[]>();
  private last = { x: 1e9, z: 1e9 };
  private hooks = { chunk: [] as ((c: Chunk, d: InfraData) => void)[], update: [] as ((dt: number, x: number, z: number) => void)[], view: [] as ((e: THREE.Vector3, v: THREE.Frustum) => void)[] };
  private shadows = 0;
  private loose?: LooseInfra;

  static plan(ctx: Ctx, M: Model, lib: Library): Infra | null {
    const input = Infra.input(ctx, M, lib);
    return input && Infra.adopt(ctx, planOf(M)!);
  }
  static async open(ctx: Ctx, M: Model, lib: Library, got: Promise<Baked | null>): Promise<Infra | null> {
    const input = Infra.input(ctx, M, lib);
    return input && Infra.adopt(ctx, (await bakedPlan(M, input, got)) ?? planOf(M)!);
  }
  private static input(ctx: Ctx, M: Model, lib: Library): InfraInput | null {
    const arg = ctx.config.params.get('infra');
    if (arg === '0') return null;
    const input: InfraInput = { quality: ctx.config.quality, only: arg ? arg.split(',') : undefined, buildings: sitesOf(ctx.data), drawn: lib.drawn, roofs: roofsOf(ctx.data) };
    M.input.infra = input;
    return input;
  }
  private static adopt(ctx: Ctx, plan: InfraPlan): Infra {
    const patches = ctx.services.world?.patches as GroundPatch[] | undefined;
    plan.bare.forEach((polygon, i) => patches?.push({ id: `infra:${i}`, polygon, clear: true }));
    (ctx.services.world?.structures as Structure[] | undefined)?.push(...plan.structures);
    return new Infra(ctx, plan);
  }
  private constructor(ctx: Ctx, plan: InfraPlan) { this.ctx = ctx; this.plan = plan; this.propsNear = standIns(plan); this.group.name = 'world.infra'; this.group.userData.infra = this; }

  async clear(lib: Library, off: number[]) {
    const { M, took, models } = this.plan;
    off.push(...refurnish(M, lib));
    this.plan.input.lost = off.filter((i) => i < M.F.items.length && took.cleared.has(M.F.items[i]));
    if (this.plan.input.lost.length) this.propsNear = standIns(this.plan);
    if (took.cleared.size) {
      off.push(...M.F.clear((it) => took.cleared.has(it)));
      for (const i of M.F.clearBarriers((b) => took.cleared.has(b))) off.push(M.F.items.length + i);
    }
    await Promise.all([...models].map(([id, at]) => lib.scatter(id, at)));
  }

  async start(shadows: number) {
    const ctx = this.ctx, p = this.plan, q = p.quality;
    this.shadows = shadows;
    for (const l of p.lights) ctx.services.env?.addLamp({ x: l.x, y: l.y, z: l.z }, l.color ?? 0xffdca8, l.power ?? 3, l.range ?? 18, l.down);
    const lost = new Set((p.input.lost ?? []).map((i) => `${p.M.F.items[i].x},${p.M.F.items[i].z}`));
    for (const b of p.bodies) if (b.type !== 'post' || !lost.has(`${b.x},${b.z}`)) push(this.bodies, cellKey(Math.floor(b.x / CELL), Math.floor(b.z / CELL)), b);
    if (!p.jobs.size) return;
    const mat = (this.mat = infraMaterial(LAYERS, ctx.services.materials, ctx.assets, q, Math.min(q === 'low' ? 2 : 8, ctx.renderer.getMaxAnisotropy?.() ?? 4)));
    const arena = (name: string, m: THREE.Material, reach: number) => { const a = new Arena(name, m, reach); this.group.add(a.mesh); this.arenas.push(a); return a; };
    this.solid = arena('world.infra', mat.solid, this.shadows);
    this.fine = arena('world.infra.fine', mat.solid, 0);
    this.loose = new LooseInfra({ t: p.M.t, quality: q, solid: this.solid, fine: this.fine, root: this.group, shadows: this.shadows > 0, set: () => ctx.services.world?.breakables });
    const H = this.hooks;
    const host: Host = {
      ctx, M: p.M, plan: p, solid: mat.solid, night: mat.night, scale: SCALE[p.quality] ?? 1, shadows: this.shadows, scene: this.group,
      material: (name, m, cast = false) => { this.own.set(name, { a: arena(`world.infra.${name}`, m, cast ? this.shadows : 0), cast }); },
      onChunk: (f) => H.chunk.push(f), onUpdate: (f) => H.update.push(f), onView: (f) => H.view.push(f),
    };
    const creek = bakedCreekView(p);
    await Promise.all(Object.entries(creek ? { ...addViews(VIEWS), creek } : addViews(VIEWS)).filter(([k]) => !p.input.only || p.input.only.includes(k)).map(async ([k, v]) => { try { await v(host); } catch (e) { console.error(`[infra] ${k} view`, e); } }));
    ctx.scene.add(this.group);
  }

  fill(ch: Chunk, d: InfraData | undefined) {
    if (!d || !this.mat) return;
    void this.mat.refine();
    if (d.solid) ch.onDispose(this.solid.add(d.solid.data, d.solid.cast));
    for (const s of d.apart ?? []) ch.onDispose(this.solid.add(s.data, s.cast));
    for (const f of d.fine) {
      const box = new THREE.Box3().setFromArray(f.pos), c = { h: box.getBoundingSphere(new THREE.Sphere()), d: f, off: null as (() => void) | null };
      this.cells.set(c, c);
      ch.onDispose(() => { c.off?.(); this.cells.delete(c); });
    }
    for (const [k, m] of Object.entries(d.own)) { const o = this.own.get(k); if (o) ch.onDispose(o.a.add(m, o.cast ? [0, m.idx.length] : undefined)); }
    for (const [k, m] of Object.entries(d.protos)) if (!this.copies.has(k)) {
      const g = geometryOf(m); g.userData.shared = true;
      this.copies.set(k, { g, ...d.protosInfo[k], tris: m.idx.length / 3, sets: new Set(), mesh: null });
    }
    for (const [k, c] of Object.entries(d.copies)) {
      const s = this.copies.get(k);
      if (s) { s.sets.add(c); ch.onDispose(() => { s.sets.delete(c); this.dirty = true; }); }
    }
    for (const f of this.hooks.chunk) f(ch, d);
    this.loose?.filled();
    this.dirty = true;
  }

  view(v: THREE.Frustum, key: THREE.Matrix4, eye: THREE.Vector3, walls: Occlusion | null = null) {
    if (!this.solid) return;
    if (this.dirty || eye.distanceToSquared(this.lastEye) > 16) {
      this.dirty = false; this.lastEye.copy(eye);
      const R = NEAR * this.plan.scale;
      for (const c of this.cells.values()) {
        const d = c.h.center.distanceTo(eye) - c.h.radius;
        if (!c.off && d < R) { c.off = this.fine.add(c.d); this.loose?.filled(); }
        else if (c.off && d > R + 10) { c.off(); c.off = null; }
      }
      for (const [k, s] of this.copies) this.gather(k, s, eye);
    }
    for (const a of this.arenas) a.update(v, key, eye, walls);
    for (const f of this.hooks.view) f(eye, v);
  }

  private gather(k: string, s: Copies, eye: THREE.Vector3) {
    const R = (s.reach + 4) ** 2, pick: [Float32Array, number][] = [];
    for (const c of s.sets) for (let i = 0; i < c.length; i += 6) { const dx = c[i] - eye.x, dy = c[i + 1] - eye.y, dz = c[i + 2] - eye.z; if (dx * dx + dy * dy + dz * dz < R) pick.push([c, i]); }
    if (!pick.length) { if (s.mesh) s.mesh.visible = false; return; }
    if (!s.mesh || s.mesh.instanceMatrix.count < pick.length) {
      if (s.mesh) { s.mesh.removeFromParent(); s.mesh.dispose(); }
      const cap = Math.ceil(pick.length * 1.5) + 16, m = (s.mesh = new THREE.InstancedMesh(s.g, this.mat!.solid, cap));
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      Object.assign(m, { name: `world.infra.${k}`, castShadow: s.shadow && this.shadows > 0, receiveShadow: true, matrixAutoUpdate: false });
      this.group.add(m);
    }
    const m = s.mesh, A = m.instanceMatrix.array as Float32Array, C = m.instanceColor!.array as Float32Array;
    pick.forEach(([c, i], j) => {
      const cs = Math.cos(c[i + 3]) * c[i + 4], sn = Math.sin(c[i + 3]) * c[i + 4], o = j * 16;
      A.fill(0, o, o + 16);
      A[o] = cs; A[o + 2] = -sn; A[o + 5] = c[i + 4]; A[o + 8] = sn; A[o + 10] = cs; A[o + 12] = c[i]; A[o + 13] = c[i + 1]; A[o + 14] = c[i + 2]; A[o + 15] = 1;
      C[j * 3] = C[j * 3 + 1] = C[j * 3 + 2] = c[i + 5];
    });
    m.count = pick.length; m.visible = true; m.userData.tris = pick.length * s.tris;
    m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
    m.computeBoundingSphere();
  }

  update(dt: number, x: number, z: number) {
    this.collide(x, z);
    for (const f of this.hooks.update) f(dt, x, z);
  }
  setNight(n: number) { if (this.mat) this.mat.night.value = n; }
  ready() { return this.mat?.refine(); }

  collide(x: number, z: number, all = false) {
    if (!all && Math.hypot(x - this.last.x, z - this.last.z) < 8) return;
    const ph = this.ctx.physics, ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), R = 2;
    const keep = new Set<number>();
    let budget = all ? Infinity : 2, more = false;
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const k = cellKey(i, j), list = this.bodies.get(k);
      keep.add(k);
      if (!list || this.live.has(k)) continue;
      if (budget-- <= 0) { more = true; continue; }
      const out: RAPIER.Collider[] = [];
      for (const b of list) {
        const tag = { kind: b.kind };
        switch (b.type) {
          case 'box': out.push(ph.addBox({ x: b.x, y: b.y + b.h / 2, z: b.z }, { x: b.w, y: b.h, z: b.d }, b.yaw, tag)); this.loose?.hold(b, out[out.length - 1]); break;
          case 'post': out.push(ph.addStatic(RAPIER.ColliderDesc.cylinder(b.h / 2, b.r).setTranslation(b.x, b.y + b.h / 2, b.z), tag)); break;
          case 'mesh': {
            const g = b.make();
            if (g.idx.length) out.push(ph.addTrimesh(new Float32Array(g.pos), new Uint32Array(g.idx), tag, b.walk ? GROUP.ground : GROUP.static));
            break;
          }
          default: { const never: never = b; throw never; }
        }
      }
      this.live.set(k, out);
    }
    for (const [k, out] of this.live) if (!keep.has(k)) { out.forEach((c) => ph.remove(c)); this.live.delete(k); }
    this.last = more ? { x: 1e9, z: 0 } : { x, z };
  }
}
