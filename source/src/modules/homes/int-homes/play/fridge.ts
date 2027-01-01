


import * as THREE from 'three/webgpu';
import { yawForward } from '../../../../core/geo.ts';
import type { Estate } from '../../estate.ts';
import { obj, point, type P3 } from '../../meta.ts';

const SWING = 1.75, OPEN = 0.4, SHUT = 0.35, MOST = 2.6;

interface Leaf { node: string; swing: number | null }
interface Door { o: THREE.Object3D; rest: THREE.Quaternion; axis: THREE.Vector3; swing: number; t: number; open: boolean; kept?: boolean;   arm: [number, number]; top: number }

export function leavesOf(i: unknown): Leaf[] {
  const e = obj(i), d = e.door;
  if (e.act !== 'fridge' || d === undefined || d === null) return [];
  return (Array.isArray(d) ? d : [d]).flatMap((v): Leaf[] => {
    const q = typeof v === 'string' ? { node: v } as Record<string, unknown> : obj(v), s = q.swing;
    if (typeof q.node !== 'string' || !q.node) return [];
    return [{ node: q.node, swing: typeof s === 'number' && Number.isFinite(s) && s !== 0 ? Math.max(-MOST, Math.min(MOST, s)) : null }];
  });
}

export function doorNode(root: THREE.Object3D, name: string) {
  const o = root.getObjectByName(name) ?? root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  if (o) return o;
  let hit: THREE.Object3D | undefined;
  root.traverse((n) => { if (!hit && n.userData.name === name) hit = n; });
  return hit ?? null;
}

const UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion();
const doors = new WeakMap<THREE.Object3D, Door>();
let moving: Door[] = [];

function entry(e: Estate, at: { x: number; y: number; z: number }) {
  const t = e.L(at), list = e.entry.extra?.interactions;
  return (Array.isArray(list) ? list : []).find((i) => {
    const q = obj(i); if (q.act !== 'fridge') return false;
    const w = point(q.position), p: P3 | null = point(q.local) ?? (w && e.L({ x: w[0], y: w[1], z: w[2] }));
    return !!p && Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]) < 0.05;
  });
}

function armOf(o: THREE.Object3D, hinge: THREE.Vector3, yaw: number) {
  const box = new THREE.Box3(), part = new THREE.Box3(), M = new THREE.Matrix4(), inv = new THREE.Matrix4().makeRotationY(-yaw).multiply(new THREE.Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z));
  o.traverse((n) => {
    const g = (n as THREE.Mesh).geometry;
    if (!(n as THREE.Mesh).isMesh || !g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    box.union(part.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(inv, n.matrixWorld)));
  });
  if (box.isEmpty()) return { arm: [0, 0] as [number, number], top: hinge.y };
  const c = box.getCenter(new THREE.Vector3()), wide = box.max.x - box.min.x >= box.max.z - box.min.z;
  const tip = new THREE.Vector3(wide ? (c.x > 0 ? box.max.x : box.min.x) : 0, 0, wide ? 0 : (c.z > 0 ? box.max.z : box.min.z)).applyAxisAngle(UP, yaw);
  return { arm: [tip.x, tip.z] as [number, number], top: hinge.y + box.max.y };
}

function doorOf(o: THREE.Object3D, leaf: Leaf, toward: THREE.Vector3, yaw: number): Door {
  const had = doors.get(o);
  if (had) return had;
  o.updateWorldMatrix(true, true);
  const hinge = o.getWorldPosition(new THREE.Vector3()), mid = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  let swing = leaf.swing;
  if (swing === null) {
    const arm = mid.sub(hinge).setY(0), to = toward.clone().sub(hinge).setY(0);
    swing = arm.x * -to.z + arm.z * to.x >= 0 ? SWING : -SWING;
  }
  const axis = UP.clone();
  if (o.parent) axis.applyQuaternion(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
  const d: Door = { o, rest: o.quaternion.clone(), axis, swing, t: 0, open: false, ...armOf(o, hinge, yaw) };
  doors.set(o, d);
  return d;
}

function place(d: Door) {
  const k = d.t * d.t * (3 - 2 * d.t);
  d.o.quaternion.copy(d.rest).premultiply(Q.setFromAxisAngle(d.axis, d.swing * k));
  if (!d.o.matrixAutoUpdate) d.o.updateMatrix();
}

export function openFridge(u: { estate?: Estate }, sp: { at: { x: number; y: number; z: number } }) {
  const e = u.estate;
  if (!e) return;
  const raw = entry(e, sp.at), leaves = leavesOf(raw);
  if (!leaves.length) return;
  const root = e.group.children.find((c) => c.visible && !(c as THREE.Mesh).isMesh);
  if (!root) return;
  const target = point(obj(raw).target), face = obj(raw).seatYaw;
  for (const l of leaves) {
    const o = doorNode(root, l.node);
    if (!o) continue;
    let toward = new THREE.Vector3(sp.at.x, sp.at.y, sp.at.z);
    if (target && typeof face === 'number' && Number.isFinite(face)) { const [fx, fz] = yawForward(face); toward = new THREE.Vector3(target[0] + fx * 2, target[1], target[2] + fz * 2); }
    const d = doorOf(o, l, toward, e.f.yaw);
    d.open = true;
    if (!moving.includes(d)) moving.push(d);
  }
}

export function swingFridges(dt: number, held: boolean) {
  if (!moving.length) return;
  for (const d of moving) {
    if (!held && !d.kept) d.open = false;
    d.t = Math.max(0, Math.min(1, d.t + (d.open ? dt / OPEN : -dt / SHUT)));
    place(d);
  }
  moving = moving.filter((d) => d.open || d.t > 0);
}

export function backToShut(o: THREE.Object3D): THREE.Matrix4 | null {
  const d = doors.get(o);
  if (!d || !d.t || !o.parent) return null;
  const shut = new THREE.Matrix4().compose(o.position, d.rest, o.scale).premultiply(o.parent.matrixWorld);
  return shut.multiply(o.matrixWorld.clone().invert());
}

export function fridgeLeaves() {
  return moving.map((d) => { const h = d.o.getWorldPosition(new THREE.Vector3()); return { hinge: { x: h.x, y: h.y, z: h.z }, edge: { x: h.x + d.arm[0], y: h.y, z: h.z + d.arm[1] }, swing: d.swing, top: d.top }; });
}

export const fridgeNodes = () => moving.map((d) => d.o);

export function keepFridgesOpen() {
  const kept = [...moving];
  for (const d of kept) { d.open = d.kept = true; d.t = 1; place(d); }
  return () => { for (const d of kept) d.kept = d.open = false; };
}

export function shutFridges() {
  for (const d of moving) { d.open = false; d.kept = false; d.t = 0; place(d); }
  moving = [];
}
