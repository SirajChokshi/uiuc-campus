import * as THREE from 'three/webgpu';
import type { P3 } from './rig.ts';

export interface Leaf { ax: number; az: number; bx: number; bz: number; lo: number; hi: number; on: boolean; gate?: boolean }

const PAD = 0.2;
const BRUSH = 0.5, CLEAR = 0.7;
const SILL = 0.45, SILL_CLEAR = 0.85;

export function gapTo(l: Leaf, x: number, z: number) {
  const sx = l.bx - l.ax, sz = l.bz - l.az, L = sx * sx + sz * sz || 1;
  const t = Math.min(1, Math.max(0, ((x - l.ax) * sx + (z - l.az) * sz) / L));
  return Math.hypot(x - l.ax - sx * t, z - l.az - sz * t);
}

export function leafHit(l: Leaf, o: P3, d: P3, max: number, pad = PAD) {
  const sx = l.bx - l.ax, sz = l.bz - l.az, L = Math.hypot(sx, sz);
  if (L < 1e-3) return max;
  const ux = sx / L, uz = sz / L, ox = o.x - l.ax, oz = o.z - l.az;
  let t0 = 0, t1 = max;
  for (let i = 0; i < 3; i++) {
    const p = i === 0 ? ox * ux + oz * uz - L / 2 : i === 1 ? oz * ux - ox * uz : o.y - (l.lo + l.hi) / 2;
    const v = i === 0 ? d.x * ux + d.z * uz : i === 1 ? d.z * ux - d.x * uz : d.y;
    const h = (i === 0 ? L / 2 : i === 1 ? 0 : (l.hi - l.lo) / 2) + pad;
    if (Math.abs(v) < 1e-8) { if (Math.abs(p) > h) return max; continue; }
    const a = (-h - p) / v, b = (h - p) / v;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    if (t0 > t1) return max;
  }
  return t0;
}

interface Swing { node: THREE.Object3D; rest: THREE.Matrix4; x0: number; x1: number; top: number; hinge: THREE.Vector3; leaf: Leaf; gate?: Leaf }
interface Hinged { node?: string; closedYaw?: number; exterior?: boolean }
const M = new THREE.Matrix4(), V = new THREE.Vector3();

function extent(node: THREE.Object3D) {
  let x0 = Infinity, x1 = -Infinity, top = 0;
  const inv = M.copy(node.matrixWorld).invert().clone();
  node.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (!g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox!;
    M.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < 8; i++) {
      V.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(M);
      x0 = Math.min(x0, V.x); x1 = Math.max(x1, V.x); top = Math.max(top, V.y);
    }
  });
  return x1 - x0 > 0.3 && top > 1 ? { x0, x1, top } : null;
}

export class Leaves {
  moved = 0;
  private swings: Swing[] = [];
  private near: Leaf[] = [];
  private root: THREE.Object3D | null = null;
  private fixed: Leaf[] = [];

  seal(gates: Leaf[]) { this.fixed = gates; }

  hinge(root: THREE.Object3D | null, doors: unknown = []) {
    if (root === this.root) return;
    this.root = root; this.swings = [];
    if (!root || !Array.isArray(doors)) return;
    root.updateMatrixWorld(true);
    const nodes = new Map<string, THREE.Object3D>();
    root.traverse((o) => { if (o.name && !nodes.has(o.name)) nodes.set(o.name, o); });
    for (const d of doors as Hinged[]) {
      const node = d?.node ? nodes.get(d.node) : undefined, ext = node && extent(node);
      if (!node || !ext || !node.parent) continue;
      const o = node.getWorldPosition(new THREE.Vector3());
      const leaf: Leaf = { ax: o.x, az: o.z, bx: o.x, bz: o.z, lo: o.y, hi: o.y + ext.top, on: true };
      const rest = node.parent.matrixWorld, shut = V.set((ext.x0 < -ext.x1 ? ext.x0 : ext.x1), 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, d.closedYaw ?? 0).add(node.position).applyMatrix4(rest);
      const gate = d.exterior ? { ...leaf, bx: shut.x, bz: shut.z, on: false, gate: true } : undefined;
      this.swings.push({ node, rest, ...ext, hinge: o, leaf, gate });
    }
  }

  update(at: P3) {
    this.near.length = 0;
    const close = (x: number, y: number, z: number) => Math.abs(x - at.x) < 6 && Math.abs(z - at.z) < 6 && Math.abs(y - at.y) < 1.5;
    const take = (l: Leaf) => {
      const g = gapTo(l, at.x, at.z), on = g > (l.gate ? (l.on ? SILL : SILL_CLEAR) : l.on ? BRUSH : CLEAR);
      if (on !== l.on) { l.on = on; this.moved++; }
      if (on) this.near.push(l);
    };
    for (const s of this.swings) {
      const l = s.leaf, { x, y, z } = s.hinge;
      if (!close(x, y, z)) continue;
      const e = s.rest.elements, yaw = s.node.rotation.y, c = Math.cos(yaw), n = Math.sin(yaw);
      const ux = c * e[0] - n * e[8], uz = c * e[2] - n * e[10];
      const bx = x + ux * s.x1, bz = z + uz * s.x1;
      if (Math.abs(bx - l.bx) + Math.abs(bz - l.bz) > 0.002) this.moved++;
      l.ax = x + ux * s.x0; l.az = z + uz * s.x0; l.bx = bx; l.bz = bz;
      take(l);
      if (s.gate) take(s.gate);
    }
    for (const l of this.fixed) if (close(l.ax, l.lo, l.az)) take(l);
  }

  cast(o: P3, d: P3, max: number, pad = PAD) {
    for (const l of this.near) max = leafHit(l, o, d, max, l.gate ? PAD : pad);
    return max;
  }
}
