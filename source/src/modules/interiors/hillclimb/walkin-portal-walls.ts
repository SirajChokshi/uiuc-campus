

import * as THREE from 'three/webgpu';
import { Enclosure } from '../../../core/enclosure.ts';
import { Enclosed } from '../../../core/enclosure-view.ts';
import { gatherFast as gather, gatherOn } from '../../../core/hillclimb/walkin-stall-gather.ts';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import type { Pacing } from '../../../core/pipelines.ts';

const SLICE = 1.5;

interface Kept { key: string; view: Enclosure }
type Host = { root: THREE.Object3D | null; key: string; job: unknown; view: Enclosure | null; kept: WeakMap<THREE.Object3D, Kept[]>; wait: number };
interface Walls { allowed: () => boolean; enclosed: Enclosed }
export interface Model { group: THREE.Object3D; nodes: Map<number, THREE.Object3D>; walls?: readonly THREE.Mesh[]; parts?: { walls: readonly THREE.Mesh[]; here: readonly THREE.Object3D[]; moved?: (() => void) | null } }

const wallsOf = (m: Model) => (m.parts ? m.parts.walls : m.walls);
const same = (a: readonly THREE.Mesh[], b: readonly THREE.Mesh[]) => a.length === b.length && a.every((m, i) => m === b[i]);

const F = new THREE.Frustum(), M = new THREE.Matrix4(), S = new THREE.Sphere();
const keyOf = (levels: readonly THREE.Object3D[]) => levels.map((l) => (l.visible ? 1 : 0)).join('');

function shown(o: THREE.Object3D, root: THREE.Object3D) {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) { if (!n.visible) return false; if (n === root) return true; }
  return false;
}

export function wallsDrawn(root: THREE.Object3D, walls: readonly THREE.Mesh[], cam: THREE.PerspectiveCamera, pace: Pick<Pacing, 'pacing' | 'drew' | 'waited'> | undefined, later?: ((o: object) => boolean) | null) {
  if (!pace?.pacing) return true;
  F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
  for (const m of walls) {
    if (pace.drew(m) || later?.(m)) continue;
    const mat = m.material as THREE.Material, g = m.geometry;
    if (!mat || Array.isArray(mat) || mat.transparent || !mat.visible || !g?.attributes.position?.count || !shown(m, root)) continue;
    if ((m as THREE.InstancedMesh).isInstancedMesh) { if (pace.waited(m)) return false; continue; }
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (F.intersectsSphere(S.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld))) return false;
  }
  return true;
}

export class DoorWalls {
  private O: Walls; private H: Host;
  private hooks = new Hooks();
  private job: { root: THREE.Object3D; key: string; steps: Generator<void, Enclosure['shell']> } | null = null;
  private held: { m: Model; key: string; of: THREE.Mesh[]; view: Enclosure | null; steps: Generator<void, Enclosure['shell']> | null; hook?: () => void } | null = null;
  private owed: Model | null = null;
  private later: ((o: object) => boolean) | null = null;

  static of(renderer: unknown): DoorWalls | null {
    const O = (renderer as { drawingPipeline?: { occlusion?: Walls } } | undefined)?.drawingPipeline?.occlusion;
    return O?.enclosed instanceof Enclosed && (O.enclosed as unknown as Host).kept instanceof WeakMap && typeof O.allowed === 'function' ? new DoorWalls(O) : null;
  }
  constructor(O: Walls) { this.O = O; this.H = O.enclosed as unknown as Host; }

  gather(m: Model, seen?: (level: number) => boolean) {
    const walls = wallsOf(m);
    if (!walls?.length) return;
    const levels = [...m.nodes.values()], was = levels.map((l) => l.visible);
    if (seen) for (const [n, l] of m.nodes) l.visible = seen(n);
    try {
      const key = keyOf(m.parts ? [...levels, ...m.parts.here] : levels);
      if ((this.job?.root === m.group && this.job.key === key) || this.H.kept.get(m.group)?.some((k) => k.key === key)) return;
      this.job = { root: m.group, key, steps: gather(m.group, walls) };
      this.step(0);
    } finally { levels.forEach((l, i) => { l.visible = was[i]; }); }
  }

  step(ms = SLICE) {
    const j = this.job;
    if (!j) return;
    const t = performance.now();
    try {
      do {
        const r = j.steps.next();
        if (r.done) { this.job = null; this.keep(j.root, j.key, new Enclosure(r.value)); return; }
      } while (performance.now() - t < ms);
    } catch (e) { this.job = null; console.warn('[walkin] portal walls', e); }
  }

  private keep(root: THREE.Object3D, key: string, view: Enclosure) {
    const H = this.H;
    H.kept.set(root, [...(H.kept.get(root) ?? []).slice(-3), { key, view }]);
    if (H.root === root && H.key === key && !H.view) { H.job = null; H.view = view; }
  }

  entered(m: Model, later: ((o: object) => boolean) | null = null) {
    const walls = wallsOf(m);
    this.owed = walls ? m : null; this.later = later;
    const j = this.job, H = this.H;
    if (j && H.root === j.root && H.key === j.key && H.job) H.job = j.steps;
    else if (walls && H.root === m.group && H.job) H.job = gather(m.group, walls);
    this.job = null;
    this.held = m.parts && walls && H.root === m.group ? { m, key: H.key, of: walls.filter((w) => shown(w, m.group)), view: H.view, steps: H.job as Generator<void, Enclosure['shell']> | null } : null;
    this.carry(true);
  }

  outside(on: boolean) {
    if (on === this.hooks.on) return;
    if (!on) { this.hooks.off(); return; }
    this.hooks.put(this.O, 'allowed', () => true);
    this.hooks.get(this.O.enclosed, 'occupied', () => () => false);
  }

  carry(inside: boolean) {
    const h = this.held, H = this.H;
    if (!h) return;
    if (!inside) { this.held = null; return; }
    if (H.root !== h.m.group) return;
    const P = h.m.parts!, was = P.moved;
    if (was && was !== h.hook) P.moved = h.hook = () => { was(); if (this.held === h) this.carry(true); };
    if (H.key === h.key) { if (H.view) { h.view = H.view; h.steps = null; } return; }
    const walls = wallsOf(h.m) ?? [], of = walls.filter((w) => shown(w, h.m.group));
    h.key = H.key;
    if (H.job && same(of, h.of) && (h.view || h.steps)) {
      if (h.view) { this.keep(h.m.group, H.key, h.view); H.wait = 0; } else H.job = h.steps;
      return;
    }
    if (H.job) H.job = gather(h.m.group, walls);
    h.of = of; h.view = H.view; h.steps = H.job as Generator<void, Enclosure['shell']> | null;
  }

  follow(cam: THREE.PerspectiveCamera, pace: Pick<Pacing, 'pacing' | 'drew' | 'waited'> | undefined) {
    const m = this.owed, H = this.H;
    if (!m || H.root !== m.group) return;
    if (H.wait <= 0) { this.owed = null; return; }
    if (H.job) gatherOn(this.O.enclosed, m.group, SLICE * 2);
    if (H.job || !H.view || !wallsDrawn(m.group, wallsOf(m)!, cam, pace, this.later)) return;
    H.wait = 0; this.owed = null;
  }

  get gathering() { return this.job?.root ?? null; }
  drop() { this.job = null; this.held = null; }
  end() { this.outside(false); this.owed = this.later = null; }
}
