

import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';
import { preloadOf } from '../../../core/preload-ready.ts';
import { aheadOf, type Preparation, type Preparer } from '../../../core/prepare-ahead.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import { FirstUse, noting, type Fit } from '../../characters/hillclimb/fzdrive-bind.ts';
import type { Estate } from '../estate.ts';

type Any = any;

const HELPS = new Set(['home_weston']);
export const RANGE = 260, CLOSE = 10;
const AFTER = 4, AGAIN = 1;
export const HALF = 0.85;
const MOST = 32;
const SCENERY = /^(heroes|landmarks|dressing|signage:fixtures|transit:stops|world\.(far|library|trails\.|civics|water)|home:)/;

export interface View { x: number; z: number; fx: number; fz: number }

export function viewAt(at: readonly number[], yaw: number): View {
  const [fx, fz] = yawForward(yaw);
  return { x: at[0], z: at[1], fx: -fx, fz: -fz };
}

export function offAxis(v: View, x: number, z: number, r: number) {
  const dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz);
  if (d <= r) return 0;
  const a = Math.acos(Math.max(-1, Math.min(1, (dx * v.fx + dz * v.fz) / d)));
  return Math.max(0, a - Math.asin(r / d));
}

const SLOW = 55, QUICK = 30, SPAN = 300, JOLT = 80, REST = 150;

export class Pacer {
  private last = -1; private avg = 0; private gap = 0; private next = 0;
  frame(now: number) {
    this.gap = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (this.gap > 0) this.avg = this.avg ? this.avg + (Math.min(this.gap, 200) - this.avg) * (1 - Math.exp(-this.gap / SPAN)) : this.gap;
  }
  allows(now: number, mine: number, all: number) {
    return now >= this.next && mine < (this.avg <= QUICK ? 2 : 1) && all < 3 && this.avg <= SLOW && this.gap <= JOLT;
  }
  started(now: number) { this.next = now + REST; }
}

const c = new THREE.Vector3();
function angle(v: View, m: THREE.InstancedMesh) {
  if (!m.frustumCulled) return HALF / 3;
  const g = m.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere();
  const s = (m.isInstancedMesh && m.boundingSphere) || g.boundingSphere!;
  c.copy(s.center).applyMatrix4(m.matrixWorld);
  return offAxis(v, c.x, c.z, s.radius * m.matrixWorld.getMaxScaleOnAxis());
}

const batch = (m: THREE.InstancedMesh) => !m.frustumCulled && !m.isInstancedMesh && !!m.geometry?.attributes.normal;

function drawable(m: THREE.InstancedMesh) {
  const g = m.geometry as THREE.InstancedBufferGeometry | undefined, mat = m.material as THREE.Material;
  if (!m.isMesh || (m as Any).isSkinnedMesh || (m as Any).isBatchedMesh || !g?.attributes.position || !mat || Array.isArray(mat)) return false;
  if (!mat.visible || mat.colorWrite === false) return false;
  return batch(m) || (m.visible && m.frustumCulled && g.instanceCount !== 0 && !(m.isInstancedMesh && m.count === 0));
}

export function widen(g: THREE.BufferGeometry) {
  for (const k in g.attributes) {
    const a = g.attributes[k] as THREE.BufferAttribute & { isInterleavedBufferAttribute?: boolean }, A = a.array?.constructor;
    if (a.normalized || a.isInterleavedBufferAttribute) continue;
    if (A === Uint8Array || A === Uint16Array) a.array = new Uint32Array(a.array);
    else if (A === Int8Array || A === Int16Array) a.array = new Int32Array(a.array);
  }
}

const kindOf = (m: THREE.InstancedMesh) =>
  `${(m.material as THREE.Material).id}|${Object.keys(m.geometry.attributes).sort()}|${+!!m.isInstancedMesh}${+!!m.instanceColor}${+m.receiveShadow}${+(m.matrixWorld.determinant() < 0)}`;

export function unseen(roots: readonly THREE.Object3D[], v: View, drew: (o: object) => boolean, offered: Set<string>) {
  const best = new Map<string, { m: THREE.Mesh; a: number }>();
  const walk = (o: THREE.Object3D) => {
    const m = o as THREE.InstancedMesh;
    if (!o.visible && !(m.isMesh && batch(m))) return;
    if (drawable(m) && !drew(m)) {
      const k = kindOf(m);
      if (!offered.has(k)) {
        const a = angle(v, m);
        if (a <= HALF && a < (best.get(k)?.a ?? Infinity)) best.set(k, { m, a });
      }
    }
    for (const kid of o.children) walk(kid);
  };
  for (const root of roots) walk(root);
  for (const k of best.keys()) offered.add(k);
  return [...best.values()].sort((p, q) => p.a - q.a).map((p) => p.m);
}

export const helped = <T extends { entry: { id: string } }>(homes: readonly T[]) => homes.filter((h) => HELPS.has(h.entry.id));

export class DoorView {
  readonly stats = { meshes: 0, built: 0, compiled: 0, bound: 0, ms: 0 };
  private ctx: Ctx; private ahead: Preparer; private pacing: Pacing & { stats?: { pending: number } }; private homes: Estate[];
  private offered = new Set<string>();
  private work: Preparation | null = null;
  private pacer = new Pacer();
  private home: Estate | null = null;
  private t = AFTER; private off = false;
  private use: FirstUse;

  static of(ctx: Ctx, all: Estate[]) {
    if (ctx.config.capture || ctx.config.quality === 'low') return null;
    const homes = helped(all), a = aheadOf(ctx.renderer), p = pacingOf(ctx.renderer);
    return a && p && homes.length ? new DoorView(ctx, a, p, homes) : null;
  }
  private constructor(ctx: Ctx, ahead: Preparer, pacing: Pacing, homes: Estate[]) {
    this.ctx = ctx; this.ahead = ahead; this.pacing = pacing; this.homes = homes;
    this.use = new FirstUse((ctx.renderer as Any).backend.device, () => !this.off);
  }

  update(dt: number) {
    if (this.off) return;
    try { this.step(dt); } catch (e) { console.warn('[homes] door view off', e); this.off = true; this.end(); }
  }

  private step(dt: number) {
    const now = performance.now();
    this.pacer.frame(now);
    if ((this.t -= dt) <= 0) { this.t = AGAIN; this.look(); }
    const job = this.work;
    if (!job) return;
    if (job.over || this.stats.compiled + job.stats.compiled >= MOST) { this.end(); return; }
    const P = this.ctx.services.player;
    const hold = this.away(this.home!) < CLOSE || !!this.home!.here || !!P.vehicle || covered() || !!this.ctx.state.paused;
    job.paused = hold || !this.pacer.allows(now, job.inFlight, this.pacing.stats?.pending ?? 0);
  }

  private door(h: Estate) {
    const p = this.ctx.services.player.position, gap = (e: Estate['entrances'][0]) => Math.hypot(e.at[0] - p.x, e.at[1] - p.z);
    return h.entrances.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  }
  private away(h: Estate) { const p = this.ctx.services.player.position, e = this.door(h); return Math.hypot(e.at[0] - p.x, e.at[1] - p.z); }

  private look() {
    const { ctx } = this, P = ctx.services.player;
    if (!P?.position || this.stats.compiled >= MOST) { this.end(); return; }
    let near: Estate | null = null;
    if (!P.vehicle && P.mode !== 'drive' && P.mode !== 'ride' && !ctx.services.interiors?.inside) {
      for (const h of this.homes) {
        if (h.here || !h.entrances.length || this.away(h) > RANGE) continue;
        const coming = (q: Estate) => !!preloadOf(ctx, q.entry.id)?.coming;
        if (!near || (coming(h) !== coming(near) ? coming(h) : this.away(h) < this.away(near))) near = h;
      }
    }
    if (near !== this.home) { this.end(); this.home = near; }
    if (!near || this.work || this.away(near) < CLOSE) return;
    const e = this.door(near), roots = ctx.scene.children.filter((o) => o !== near.group && SCENERY.test(o.name));
    const list = unseen(roots, viewAt(e.at, e.yaw), (o) => this.pacing.drew(o), this.offered);
    if (!list.length) return;
    this.stats.meshes += list.length;
    for (const m of list) widen(m.geometry);
    const order = new Map<THREE.Mesh, number>(list.map((m, i) => [m, i]));
    const job = this.ahead.prepare({
      roots: list, passes: ['view'], background: true, paced: true, seconds: 0, rank: (m) => order.get(m) ?? 0,
      compile: (make) => this.compile(make),
    });
    job.paused = true;
    this.work = job;
  }

  private compile(make: () => Any): Any {
    const be = (this.ctx.renderer as Any).backend;
    const [made, fit]: [{ p: Any; list: Promise<void>[] }, Fit | null] = noting(be.device, make);
    if (made.list.length) this.pacer.started(performance.now());
    if (fit && made.list.length) void this.use.add(made.list[0], () => { const q = be.get(made.p).pipeline; if (q) this.stats.bound++; return q; }, fit);
    return made;
  }

  private end() {
    const w = this.work;
    if (!w) return;
    this.work = null;
    if (!w.over) this.offered.clear();
    w.stop();
    const s = w.stats;
    this.stats.built += s.built; this.stats.compiled += s.compiled; this.stats.ms += s.ms;
  }
}
