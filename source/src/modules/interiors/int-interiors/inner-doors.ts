
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';

export interface InnerLeafSpec { node: string; hinge: XZ | [number, number, number] }
export interface InnerDoorSpec {
  id?: string;
  leaves: InnerLeafSpec[];
  angle?: number;
  reach?: number;
  opensToward?: XZ;
}

interface LeafPlan { node: string; hinge: XZ }
export interface DoorPlan { id: string; leaves: LeafPlan[]; angle: number; reach?: number; toward?: XZ }

const OPENS = 0.4, CLOSES = 0.9, HOLD = 0.5, SLACK = 0.5, BODY = 0.45;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);
const ease = (t: number) => t * t * (3 - 2 * t);

export function readDoors(raw: unknown, origin: readonly number[], warn: (m: string) => void = () => {}): DoorPlan[] {
  const at = (v: unknown): XZ | null => {
    if (!Array.isArray(v) || (v.length !== 2 && v.length !== 3) || !v.every(fin)) return null;
    return [v[0] + origin[0], v[v.length - 1] + origin[2]];
  };
  return list(obj(raw).innerDoors).flatMap((d, i) => {
    const id = typeof d.id === 'string' && d.id ? d.id : `door${i}`;
    const leaves = list(d.leaves).flatMap((l) => {
      const hinge = at(l.hinge);
      if (typeof l.node === 'string' && l.node && hinge) return [{ node: l.node, hinge }];
      warn(`inner door ${id}: a leaf needs "node" and "hinge"`);
      return [];
    });
    if (!leaves.length) return [];
    return [{ id, leaves, angle: (clamp(fin(d.angle) ? d.angle : 90, 30, 170) * Math.PI) / 180, ...(fin(d.reach) && { reach: clamp(d.reach, 1, 8) }), ...(at(d.opensToward) && { toward: at(d.opensToward)! }) }];
  });
}

const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const meshesOf = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; };

interface Leaf {
  pivot: THREE.Object3D;
  x: number; z: number;
  ux: number; uz: number;
  len: number; y0: number; y1: number;
  c0: number; c1: number;
}

function measure(o: THREE.Object3D, [x, z]: XZ): Omit<Leaf, 'pivot'> | null {
  const pts: number[] = [], p = new THREE.Vector3();
  let y0 = Infinity, y1 = -Infinity, mx = 0, mz = 0;
  for (const m of meshesOf(o)) {
    const P = m.geometry.attributes.position;
    if (!P || (m as THREE.InstancedMesh).isInstancedMesh) continue;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      pts.push(p.x - x, p.z - z); mx += p.x - x; mz += p.z - z;
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
  }
  const n = pts.length / 2;
  if (!n) return null;
  mx /= n; mz /= n;
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < pts.length; i += 2) { const dx = pts[i] - mx, dz = pts[i + 1] - mz; a += dx * dx; b += dx * dz; c += dz * dz; }
  const th = 0.5 * Math.atan2(2 * b, a - c);
  let ux = Math.cos(th), uz = Math.sin(th);
  if (ux * mx + uz * mz < 0) { ux = -ux; uz = -uz; }
  let s0 = Infinity, len = -Infinity, c0 = Infinity, c1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const s = pts[i] * ux + pts[i + 1] * uz, k = pts[i + 1] * ux - pts[i] * uz;
    s0 = Math.min(s0, s); len = Math.max(len, s); c0 = Math.min(c0, k); c1 = Math.max(c1, k);
  }
  if (len < 0.2 || len > 6 || s0 > 0.6 || s0 < -0.6 || Math.max(c0, -c1) > 0.6) return null;
  return { x, z, ux, uz, len, y0, y1, c0, c1 };
}

function hang(o: THREE.Object3D, x: number, y: number, z: number) {
  const parent = o.parent!, pivot = new THREE.Group();
  pivot.name = `hinge:${o.name}`;
  parent.add(pivot);
  new THREE.Matrix4().makeTranslation(x, y, z).premultiply(parent.matrixWorld.clone().invert()).decompose(pivot.position, pivot.quaternion, pivot.scale);
  pivot.updateMatrixWorld(true);
  pivot.attach(o);
  return pivot;
}

export class InnerDoor {
  readonly id: string;
  open = 0;
  side = 0;
  private leaves: Leaf[];
  private rest: THREE.Quaternion[];
  private angle: number;
  private reach: number;
  private only: number;
  readonly x: number; readonly z: number; readonly ux: number; readonly uz: number; readonly len: number;
  readonly floor: number; readonly top: number;
  private wide: number;
  private want = false; private held = 0; private wait = 0; private clear = true; private fresh = true;

  constructor(plan: DoorPlan, leaves: Leaf[]) {
    this.id = plan.id; this.leaves = leaves; this.angle = plan.angle;
    this.rest = leaves.map((l) => l.pivot.quaternion.clone());
    const f = leaves[0];
    this.ux = f.ux; this.uz = f.uz;
    let s0 = Infinity, s1 = -Infinity;
    for (const l of leaves) for (const k of [0, l.len]) { const s = (l.x + l.ux * k - f.x) * f.ux + (l.z + l.uz * k - f.z) * f.uz; s0 = Math.min(s0, s); s1 = Math.max(s1, s); }
    this.x = f.x + f.ux * s0; this.z = f.z + f.uz * s0; this.len = s1 - s0;
    this.floor = Math.min(...leaves.map((l) => l.y0)); this.top = Math.max(...leaves.map((l) => l.y1));
    this.wide = Math.max(...leaves.map((l) => l.len));
    this.reach = Math.max(plan.reach ?? Math.max(2.2, this.wide + 1.2), this.wide + BODY);
    this.only = plan.toward ? Math.sign(this.across(...plan.toward)) : 0;
  }

  private across(x: number, z: number) { return (z - this.z) * this.ux - (x - this.x) * this.uz; }

  edges(): XZ[] {
    return this.leaves.map((l) => {
      const a = this.turn(l), c = Math.cos(a), s = Math.sin(a);
      return [l.x + (l.ux * c + l.uz * s) * l.len, l.z + (l.uz * c - l.ux * s) * l.len];
    });
  }
  private turn(l: Leaf) { return -(l.ux * this.ux + l.uz * this.uz >= 0 ? 1 : -1) * this.side * this.angle * ease(this.open); }

  private pose() {
    this.leaves.forEach((l, i) => { l.pivot.quaternion.copy(this.rest[i]).multiply(Q.setFromAxisAngle(UP, this.turn(l))); });
  }

  shut() { this.open = 0; this.side = 0; this.want = false; this.held = 0; this.wait = 0; this.fresh = true; this.pose(); }

  update(dt: number, p: V3, sees?: (x: number, y: number, z: number) => boolean) {
    const dx = p.x - this.x, dz = p.z - this.z, s = dx * this.ux + dz * this.uz, k = dz * this.ux - dx * this.uz;
    const d = Math.hypot(s - clamp(s, 0, this.len), k), level = p.y > this.floor - 1.2 && p.y < Math.min(this.top, this.floor + 1.8);
    const limit = this.want ? this.reach + SLACK : this.reach;
    let near = level && d < limit;
    if (near && sees && d > 0.8) {
      if ((this.wait -= dt) <= 0) {
        this.wait = 0.15;
        const t = clamp(s, this.len * 0.25, this.len * 0.75), off = k < 0 ? -0.3 : 0.3;
        this.clear = sees(this.x + this.ux * t - this.uz * off, this.floor + 1.2, this.z + this.uz * t + this.ux * off);
      }
      near = this.clear;
    } else this.wait = 0;
    if (near) {
      if (!this.side) this.side = this.only || (k > 0 ? -1 : 1);
      this.want = true; this.held = HOLD;
    } else if (this.want && (this.held -= dt) <= 0) this.want = false;
    const was = this.open;
    if (this.fresh) { this.fresh = false; this.open = this.want ? 1 : 0; }
    else if (this.want) {
      const least = this.only && this.only * k > 0 ? 0 : clamp((this.wide + 0.9 - d) / (this.wide + 0.5), 0, 1);
      this.open = Math.min(1, Math.max(this.open + dt / OPENS, least));
    } else this.open = Math.max(0, this.open - dt / CLOSES);
    if (this.open !== was) this.pose();
    if (!this.open && !this.want) this.side = 0;
  }

  holds(x: number, y: number, z: number) {
    for (const l of this.leaves) {
      if (y < l.y0 - 0.05 || y > l.y1 + 0.05) continue;
      const dx = x - l.x, dz = z - l.z, s = dx * l.ux + dz * l.uz, k = dz * l.ux - dx * l.uz;
      if (s > -0.05 && s < l.len + 0.05 && k > Math.min(l.c0, -0.1) - 0.05 && k < Math.max(l.c1, 0.1) + 0.05) return true;
    }
    return false;
  }
}

const Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const loaded = new WeakMap<object, Set<InnerDoor[]>>();

function unblock(doors: InnerDoor[], v: Float32Array, idx: Uint32Array) {
  const out = new Uint32Array(idx.length);
  let n = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, hi = Math.max(v[a + 1], v[b + 1], v[c + 1]);
    let drop = false;
    for (const d of doors) {
      if (hi < d.floor + 0.3 || Math.abs(v[a] - d.x) > 14 || Math.abs(v[a + 2] - d.z) > 14) continue;
      if (d.holds(v[a], v[a + 1], v[a + 2]) && d.holds(v[b], v[b + 1], v[b + 2]) && d.holds(v[c], v[c + 1], v[c + 2])) { drop = true; break; }
    }
    if (!drop) { out[n++] = idx[t]; out[n++] = idx[t + 1]; out[n++] = idx[t + 2]; }
  }
  return n === idx.length ? idx : out.slice(0, n);
}

export function hangDoors(e: { id: string; extra?: Record<string, unknown> }, spec: Pick<HeroSpec, 'origin' | 'levels'>, group: THREE.Object3D,
  mesh: { v: Float32Array; i: Uint32Array }, all: THREE.Mesh[], made: { dispose(): void }[], part = false) {
  const warn = (m: string) => console.warn(`[interiors] ${e.id}: ${m}`);
  const plans = readDoors(e.extra?.interior, spec.origin, warn);
  if (!plans.length) return { i: mesh.i, walls: all };
  group.updateMatrixWorld(true);
  const doors: InnerDoor[] = [], moving = new Set<THREE.Mesh>();
  for (const plan of plans) {
    const leaves: Leaf[] = [];
    for (const { node, hinge } of plan.leaves) {
      const o = find(group, node);
      if (!o) { if (!part) warn(`inner door ${plan.id}: no node ${node}`); continue; }
      const m = o.parent && o !== group ? measure(o, hinge) : null;
      if (!m) { warn(`inner door ${plan.id}: ${node} is not a leaf on its hinge`); continue; }
      for (const q of meshesOf(o)) { moving.add(q); q.castShadow = false; }
      leaves.push({ ...m, pivot: hang(o, m.x, m.y0, m.z) });
    }
    if (leaves.length) doors.push(new InnerDoor(plan, leaves));
  }
  if (!doors.length) return { i: mesh.i, walls: all };
  group.updateMatrixWorld(true);
  let sets = loaded.get(spec.levels);
  if (!sets) loaded.set(spec.levels, (sets = new Set()));
  const mine = sets;
  mine.add(doors); made.push({ dispose: () => { mine.delete(doors); } });
  return { i: unblock(doors, mesh.v, mesh.i), walls: all.filter((m) => !moving.has(m)) };
}

export const doorsOf = (spec: Pick<HeroSpec, 'levels'>): InnerDoor[] => [...(loaded.get(spec?.levels) ?? [])].flat();

export function swingDoors(ctx: Ctx, spec: Pick<HeroSpec, 'levels'>, dt: number, p: V3) {
  const sets = loaded.get(spec?.levels);
  if (!sets?.size) return;
  const sees = (x: number, y: number, z: number) => {
    const from = { x: p.x, y: p.y + 1.2, z: p.z }, dx = x - from.x, dy = y - from.y, dz = z - from.z, d = Math.hypot(dx, dy, dz);
    return d < 0.05 || !ctx.physics?.raycast(from, { x: dx / d, y: dy / d, z: dz / d }, d, GROUP.static);
  };
  for (const doors of sets) for (const d of doors) d.update(dt, p, sees);
}

export function shutDoors(spec: Pick<HeroSpec, 'levels'>) { for (const d of doorsOf(spec)) d.shut(); }
