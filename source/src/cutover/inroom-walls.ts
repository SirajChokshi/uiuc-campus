import * as THREE from 'three/webgpu';
import { idle, inSight, testable, type Batch } from '../core/batches.ts';
import type { Enclosure } from '../core/enclosure.ts';
import { Enclosed, enclosureOf, hostEnclosure } from '../core/enclosure-view.ts';
import type { Occlusion } from '../core/occlusion.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { crossing, inroom } from './inroom.ts';
import { watchCells } from './inroom-cells.ts';



const sph = new THREE.Sphere(), box = new THREE.Box3(), vp = new THREE.Matrix4();

export class RoomWalls {
  enclosed = new Enclosed();
  readonly stats = { tris: 0, culled: 0, copies: 0 };
  active = false;
  revision = 0;
  private room: Enclosure | null = null;
  private from: Enclosed | null = null;
  private frustum = new THREE.Frustum();
  private planes = new Float64Array(24);
  private eye = new THREE.Vector3();
  private last = new THREE.Matrix4();

  off() {
    if (!this.active) return;
    this.active = false; this.room = this.from = null; this.revision++; this.stats.tris = 0;
  }

  update(cam: THREE.Camera) {
    const walls = this.enclosed;
    if (!walls?.occupied || !this.enclosed.enabled) { this.off(); return; }
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.room && walls === this.from && vp.equals(this.last) && walls.steady(this.room)) return;
    const F = this.frustum.setFromProjectionMatrix(vp, cam.coordinateSystem, cam.reversedDepth);
    const room = walls.at(this.eye.setFromMatrixPosition(cam.matrixWorld), F);
    if (!room) { this.off(); return; }
    const P = this.planes;
    for (let i = 0; i < 6; i++) { const p = F.planes[i]; P[i * 4] = p.normal.x; P[i * 4 + 1] = p.normal.y; P[i * 4 + 2] = p.normal.z; P[i * 4 + 3] = p.constant; }
    this.room = room; this.from = walls; this.active = true; this.last.copy(vp); this.revision++;
    this.stats.tris = room.shell.tris;
  }

  hidesBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { return !!this.room && this.room.hides(x0, y0, z0, x1, y1, z1); }

  outside(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const P = this.planes;
    for (let i = 0; i < 24; i += 4) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x * (x > 0 ? x1 : x0) + y * (y > 0 ? y1 : y0) + z * (z > 0 ? z1 : z0) + P[i + 3] < 0) return true;
    }
    return false;
  }

  hides(o: Any, cam: THREE.Camera): boolean {
    const g = o.geometry, m = o.material;
    if (!g || !m || o.userData.noOcclude || m.userData?.noOcclude) return false;
    if (testable(o as Batch)) return inSight(o as Batch, this as unknown as Occlusion, cam) === 0;
    if (!o.frustumCulled || g.isInstancedBufferGeometry || o.type !== 'Mesh') return false;
    let s: THREE.Sphere;
    if (o.boundingSphere !== undefined) { if (o.boundingSphere === null) o.computeBoundingSphere(); s = o.boundingSphere; }
    else { if (g.boundingSphere === null) g.computeBoundingSphere(); s = g.boundingSphere; }
    sph.copy(s).applyMatrix4(o.matrixWorld);
    if (sph.radius > 2500) return false;
    if (!g.boundingBox && g.attributes.position) g.computeBoundingBox();
    const B: THREE.Box3 | null = g.boundingBox;
    if (!B || o.boundingSphere !== undefined || m.positionNode || g.morphAttributes.position || B.min.distanceTo(B.max) / 2 < g.boundingSphere.radius - 0.05) {
      const c = sph.center, r = sph.radius + 0.3;
      return this.hidesBox(c.x - r, c.y - r, c.z - r, c.x + r, c.y + r, c.z + r);
    }
    box.copy(B).applyMatrix4(o.matrixWorld);
    const a = box.min, b = box.max, k = 0.2;
    return this.hidesBox(a.x - k, a.y - k, a.z - k, b.x + k, b.y + k, b.z + k);
  }
}

function sift(L: Any[], W: RoomWalls, cam: THREE.Camera, trimmed: Set<Batch>) {
  let w = 0;
  for (let i = 0; i < L.length; i++) {
    const it = L[i], o = it.object;
    const hid = W.hides(o, cam);
    if (o._batch?.moved) trimmed.add(o);
    if (hid) W.stats.culled++; else L[w++] = it;
  }
  L.length = w;
}

export function cullBehindWalls(ctx: Ctx): RoomWalls | null {
  const r: Any = ctx.renderer, pipe = r.drawingPipeline, { scene, camera } = ctx;
  if (!pipe || typeof pipe.project !== 'function' || (pipe.occlusion && pipe.indoor)) return null;
  const W = new RoomWalls(), S = inroom.stats;
  const share = () => { const had = enclosureOf(scene); if (had) W.enclosed = had; else hostEnclosure(scene, W.enclosed); };
  share();

  if (!pipe.occlusion || pipe.occlusion.portsight) pipe.occlusion = W;
  const project = pipe.project;
  const trimmed = new Set<Batch>(), release = () => { if (trimmed.size) { for (const b of trimmed) idle(b); trimmed.clear(); } };
  for (const e of ['interior:exit', 'interior:unload'] as const) ctx.events?.on(e, () => { W.off(); release(); });
  let theirs: Any = null;
  const other = () => {
    const w = (globalThis as Any).__inlight?.sight?.walls;
    if (w && w !== theirs && typeof w.rest === 'function') {
      const rest = w.rest;
      w.rest = function (o: Any) { if (!W.active) rest.call(w, o); };
      theirs = w;
    }
    return w;
  };
  pipe.project = function (o: Any, cam: Any, order: Any, L: Any, clip: Any) {
    project.call(this, o, cam, order, L, clip);
    if (o !== scene || cam !== camera || clip?.shadowPass || r._precompilationState != null) return;
    if (pipe.cellCulling && (globalThis as Any).__inmask?.cover) watchCells(pipe);
    const env: Any = ctx.services.env;
    if (!inroom.on.walls || !env?.housed || r.getRenderTarget() !== env.post?.graph?.pass?.renderTarget || crossing()) { W.off(); release(); return; }
    if (other()?.occ?.active) { W.off(); trimmed.clear(); return; }
    const t = performance.now();
    W.stats.culled = W.stats.copies = 0;
    share();
    W.update(cam);
    if (W.active) { sift(L.opaque, W, cam, trimmed); sift(L.transparent, W, cam, trimmed); sift(L.transparentDoublePass, W, cam, trimmed); S.frames++; }
    else release();
    S.culled = W.stats.culled; S.copies = W.stats.copies; S.walls = W.stats.tris;
    S.cullMs += performance.now() - t;
  };
  return W;
}
