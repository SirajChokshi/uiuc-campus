
import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../../../../core/matrices.ts';
import type { V3 } from '../../../../core/physics.ts';
import { approach, type Doorway } from '../../../../core/reach.ts';
import type { Ctx } from '../../../../core/types.ts';

const NEAR = 1.8, EARLY = 1.2;
const OPENING = 0.45, CLOSING = 0.8, LINGER = 3;

export interface SliderSpec { node: string; slide: [number, number, number] }

export function readSliders(extra: unknown): SliderSpec[] {
  const list = (extra as { sliders?: unknown } | null | undefined)?.sliders;
  if (!Array.isArray(list)) return [];
  return list.flatMap((q) => {
    const s = q?.slide;
    if (typeof q?.node !== 'string' || !q.node || !Array.isArray(s) || s.length !== 3 || !s.every((v) => Number.isFinite(v)) || !Math.hypot(s[0], s[1], s[2])) return [];
    return [{ node: q.node, slide: [s[0], s[1], s[2]] as [number, number, number] }];
  });
}

export function sliderNode(root: THREE.Object3D, name: string) {
  return root.getObjectByName(name) ?? root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
}

const V = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), F = new THREE.Matrix4();

export interface Opening { x: number; y: number; z: number; ux: number; uz: number; w: number; h: number }

export function openingOf(o: THREE.Object3D, root: THREE.Object3D, slide: readonly number[]): Opening | null {
  root.updateWorldMatrix(true, false); o.updateWorldMatrix(false, true);
  const inv = root.matrixWorld.clone().invert(), parts: [THREE.Box3, THREE.Matrix4][] = [];
  o.traverse((n) => {
    const m = n as THREE.InstancedMesh, g = m.geometry;
    if (!m.isMesh || !g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const at = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    if (!m.isInstancedMesh) { parts.push([g.boundingBox!, at]); return; }
    for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, I); parts.push([g.boundingBox!, new THREE.Matrix4().multiplyMatrices(at, I)]); }
  });
  if (!parts.length) return null;
  const measure = (ux: number, uz: number) => {
    const b = new THREE.Box3();
    F.set(ux, 0, uz, 0, 0, 1, 0, 0, -uz, 0, ux, 0, 0, 0, 0, 1);
    for (const [q, at] of parts) {
      M.multiplyMatrices(F, at);
      for (let i = 0; i < 8; i++) b.expandByPoint(V.set(i & 1 ? q.max.x : q.min.x, i & 2 ? q.max.y : q.min.y, i & 4 ? q.max.z : q.min.z).applyMatrix4(M));
    }
    return b;
  };
  const run = Math.hypot(slide[0], slide[2]);
  let ux = 1, uz = 0, b: THREE.Box3;
  if (run > 0.05) { ux = slide[0] / run; uz = slide[2] / run; b = measure(ux, uz); }
  else { b = measure(1, 0); if (b.max.z - b.min.z > b.max.x - b.min.x) { ux = 0; uz = 1; b = measure(ux, uz); } }
  const a = (b.min.x + b.max.x) / 2, c = (b.min.z + b.max.z) / 2;
  return { x: ux * a - uz * c, y: b.min.y, z: uz * a + ux * c, ux, uz, w: b.max.x - b.min.x, h: b.max.y - b.min.y };
}

function gap(w: Doorway, x: number, z: number) {
  const sx = w.bx - w.ax, sz = w.bz - w.az, t = Math.min(1, Math.max(0, ((x - w.ax) * sx + (z - w.az) * sz) / (sx * sx + sz * sz || 1)));
  return Math.hypot(x - w.ax - sx * t, z - w.az - sz * t);
}

interface Slider { o: THREE.Object3D; shut: THREE.Vector3; by: THREE.Vector3; way: Doorway; t: number; left: number; wait: number; clear: boolean }

export class Sliders {
  private ctx: Ctx;
  private specs: SliderSpec[];
  private list: Slider[] = [];
  private x = NaN; private z = NaN; private speed = 0;

  constructor(ctx: Ctx, extra: unknown) { this.ctx = ctx; this.specs = readSliders(extra); }

  load(root: THREE.Object3D) {
    this.list = [];
    for (const { node, slide } of this.specs) {
      const o = sliderNode(root, node);
      if (!o?.parent || this.list.some((s) => s.o === o)) continue;
      const q = openingOf(o, root, slide);
      if (!q) continue;
      let over: THREE.Object3D | null = null;
      for (let n: THREE.Object3D | null = o.parent; n && n !== root; n = n.parent) if (/_furniture/.test(n.name)) over = n.parent;
      if (over) over.attach(o);
      o.userData.static = false;
      o.matrixAutoUpdate = true; wakeMatrix(o);
      const W = root.matrixWorld, a = new THREE.Vector3(q.x - (q.ux * q.w) / 2, q.y, q.z - (q.uz * q.w) / 2).applyMatrix4(W), b = new THREE.Vector3(q.x + (q.ux * q.w) / 2, q.y, q.z + (q.uz * q.w) / 2).applyMatrix4(W);
      const toParent = new THREE.Matrix4().copy(o.parent!.matrixWorld).invert().multiply(W);
      const by = new THREE.Vector3(...slide).applyMatrix4(toParent).sub(new THREE.Vector3().applyMatrix4(toParent));
      this.list.push({ o, shut: o.position.clone(), by, way: { ax: a.x, az: a.z, bx: b.x, bz: b.z, y: a.y }, t: 0, left: 0, wait: 0, clear: true });
    }
  }

  free() { this.list = []; }

  update(dt: number, p: V3) {
    if (!this.list.length) return;
    const step = Math.hypot(p.x - this.x, p.z - this.z);
    this.x = p.x; this.z = p.z;
    if (dt > 0) this.speed = step < 0.5 + dt * 8 ? this.speed + (step / dt - this.speed) * Math.min(1, dt * 10) : 0;
    const reach = NEAR + Math.min(EARLY, Math.max(0, this.speed - 1.5) * 0.5);
    for (const s of this.list) {
      const d = Math.abs(p.y - s.way.y) < 1.5 ? gap(s.way, p.x, p.z) : Infinity;
      let near = d < reach;
      if (near && d > 0.5) {
        const r = this.ctx.interactions?.reach;
        if (r && ((s.wait -= dt) <= 0 || dt <= 0)) { s.wait = 0.15; s.clear = approach(r, p, s.way); }
        near = s.clear;
      }
      if (near) s.left = LINGER; else s.left = Math.max(0, s.left - dt);
      const want = s.left > 0 ? 1 : 0;
      if (s.t === want) continue;
      s.t = THREE.MathUtils.clamp(s.t + (want ? dt / OPENING : -dt / CLOSING), 0, 1);
      s.o.position.copy(s.shut).addScaledVector(s.by, THREE.MathUtils.smoothstep(s.t, 0, 1));
    }
  }
}
