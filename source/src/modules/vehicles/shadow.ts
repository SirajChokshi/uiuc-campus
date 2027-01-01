import * as THREE from 'three/webgpu';
import { RIG, SECTION } from './mesh.ts';
import type { Model, Part } from './model.ts';
import { shellOf, type Hull, type Shell } from './shell.ts';
import { canWorkAway, shellsAway, wantShells } from './shell-ahead.ts';
import { canSimplify } from './simplify.ts';
import type { Car } from './vehicle.ts';
import { putMatrix } from './hillclimb/sccars-pose.ts';

const PUSH = 0.06;
const count = (q: Part) => (q.geo.index?.count ?? 0) / 3;
const trisOf = (parts: Part[]) => parts.reduce((n, q) => n + count(q), 0);
function casters(parts: Part[]) {
  const solid = parts.filter((q) => !q.skin?.alphaTest);
  return trisOf(solid) < trisOf(parts) * 0.7 ? parts : solid;
}
const STRIDE = 19, CODE = 18;

export function proxySize(m: Model) {
  const s = m.spec;
  return s.two ? 480 : m.trailer ? 1400 : s.l > 7 ? 1100 : 700;
}

function hull(parts: Part[], target: number, rear?: boolean, joint = 0, solid?: Model): Hull | null {
  const use = casters(parts), pos = new Float32Array(use.reduce((n, q) => n + q.geo.attributes.position.count * 3, 0));
  const idx = new Uint32Array(trisOf(use) * 3), wheel = new Uint8Array(solid ? pos.length / 3 : 0);
  let base = 0, n = 0;
  for (const { geo } of use) {
    const buf = geo.attributes.position.array, count = geo.attributes.position.count, I = geo.index!.array;
    for (let i = 0; i < count; i++) { pos[(base + i) * 3] = buf[i * STRIDE]; pos[(base + i) * 3 + 1] = buf[i * STRIDE + 1]; pos[(base + i) * 3 + 2] = buf[i * STRIDE + 2];
      if (solid) wheel[base + i] = buf[i * STRIDE + CODE] === RIG.roll || buf[i * STRIDE + CODE] === RIG.steerRoll ? 1 : 0; }
    for (let i = 0; i + 2 < I.length; i += 3) {
      if (rear !== undefined) {
        const o = I[i] * STRIDE, code = Math.floor((buf[o + CODE] + 0.5) / SECTION);
        const z = (buf[o + 2] + buf[I[i + 1] * STRIDE + 2] + buf[I[i + 2] * STRIDE + 2]) / 3;
        if ((code === 2 || (code === 1 && z > joint)) !== rear) continue;
      }
      idx[n++] = base + I[i]; idx[n++] = base + I[i + 1]; idx[n++] = base + I[i + 2];
    }
    base += count;
  }
  if (!n) return null;
  const h: Hull = { pos, idx: n === idx.length ? idx : idx.slice(0, n), target };
  if (solid && solid.wheels.every((w) => Math.abs(w.x) > 0.1)) h.solid = { wheel, hubs: solid.wheels.map(({ x, y, z }) => ({ x, y, z })), radius: solid.wheelR };
  return h;
}

function hulls(m: Model) {
  const [, mid, far] = m.lods, src = trisOf(mid) > 40000 && trisOf(far) > 0 ? far : mid, size = proxySize(m);
  const made = m.trailer ? [hull(src, size * 0.6, false, m.trailer.z), hull(src, size * 0.4, true, m.trailer.z)] : [hull(src, size, undefined, 0, m.spec.two || m.doorTime || trisOf(src) <= size ? undefined : m)];
  return made.filter((h): h is Hull => !!h);
}

const home = (m: Model) => m.lods[2];
const ahead = new WeakMap<Part[], Shell[]>();

async function prepareProxy(m: Model) {
  const key = home(m);
  if (canWorkAway() && !ahead.has(key)) await shellsAway(hulls(m), (s) => { if (s) ahead.set(key, s); });
}

export function proxyOf(m: Model): THREE.BufferGeometry[] {
  return (ahead.get(home(m)) ?? hulls(m).map(shellOf)).map(casterGeometry);
}

function casterGeometry(s: Shell): THREE.BufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
  g.setIndex(new THREE.BufferAttribute(s.idx, 1));
  g.instanceCount = 0;
  return g;
}

let mat: THREE.MeshBasicNodeMaterial | null = null;
const lo = new THREE.Vector3(), hi = new THREE.Vector3(), at = new THREE.Vector3();

class Caster {
  mesh!: THREE.InstancedMesh;
  readonly tris: number;
  private geo: THREE.BufferGeometry; private parent: THREE.Object3D;
  private n = 0; private cap = 0;

  constructor(geo: THREE.BufferGeometry, parent: THREE.Object3D) {
    this.geo = geo; this.parent = parent; this.tris = geo.index!.count / 3;
    geo.computeBoundingSphere();
    this.alloc(8);
  }

  private alloc(cap: number) {
    const old = this.mesh, g = this.geo as THREE.InstancedBufferGeometry;
    mat ??= new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
    const m = (this.mesh = new THREE.InstancedMesh(g, mat, cap));
    m.name = 'vehicle shadow';
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = true; m.receiveShadow = false; m.matrixAutoUpdate = false; m.count = 0; m.visible = false;
    m.boundingSphere = new THREE.Sphere();
    m.raycast = () => {};
    m.onBeforeShadow = () => { g.instanceCount = 1; };
    m.onBeforeRender = (_r, _s, light) => {
      if (!g.instanceCount) return;
      const e = light.matrixWorld.elements;
      m.matrixWorld.makeTranslation(-e[8] * PUSH, -e[9] * PUSH, -e[10] * PUSH);
    };
    m.onAfterShadow = () => { g.instanceCount = 0; m.matrixWorld.identity(); };
    if (old) { m.instanceMatrix.array.set(old.instanceMatrix.array); old.removeFromParent(); old.dispose(); }
    this.cap = cap;
    this.parent.add(m);
  }

  add(m: THREE.Matrix4) {
    if (this.n === this.cap) this.alloc(this.cap * 2);
    putMatrix(m, this.mesh.instanceMatrix.array, this.n++ * 16);
  }

  flush() {
    const m = this.mesh, a = m.instanceMatrix;
    m.count = this.n; m.visible = this.n > 0;
    if (this.n) {
      lo.setScalar(Infinity); hi.setScalar(-Infinity);
      for (let i = 0; i < this.n; i++) { at.fromArray(a.array, i * 16 + 12); lo.min(at); hi.max(at); }
      const s = this.geo.boundingSphere!, b = m.boundingSphere!;
      b.center.addVectors(lo, hi).multiplyScalar(0.5);
      b.radius = lo.distanceTo(hi) / 2 + s.radius + s.center.length() + 1;
      a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 16); a.needsUpdate = true;
    }
    this.n = 0;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); this.geo.dispose(); }
}

interface Want { casters: Caster[]; d: number; tris: number; car: Car }
const body = new THREE.Matrix4(), lean = new THREE.Matrix4(), rear = new THREE.Matrix4(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), slot = new THREE.Matrix4();

export class VehicleShadows {
  private sets = new Map<Model, Caster[]>();
  private owner = new Map<Part[], Model>();
  private wants: Want[] = [];
  private count = 0;
  private spent = 0;
  private parent: THREE.Object3D;
  private reach: number;
  private budget: number;
  private pivot: number;
  private live: boolean;

  private coming = new Map<Model, object | null>();

  constructor(parent: THREE.Object3D, reach: number, budget: number, pivot: number, live = false) {
    this.parent = parent; this.reach = reach; this.budget = budget; this.pivot = pivot;
    this.live = live;
    wantShells(live ? prepareProxy : null);
  }

  casts(v: Car, d: number) {
    const s = v.spec, k = s.two ? 0.3 : Math.min(1.4, Math.max(0.6, Math.hypot(s.l, s.h) / 5));
    return d < this.reach * k;
  }

  add(v: Car, d: number) {
    const m = v.model;
    let set = this.sets.get(m);
    if (!set) {
      if (!canSimplify()) return;
      const key = home(m);
      if (this.live && !ahead.has(key) && canWorkAway()) {
        const c = this.coming.get(m);
        if (c) return;
        if (c === undefined) {
          const ticket = {};
          this.coming.set(m, ticket); this.owner.set(key, m);
          void shellsAway(hulls(m), (s) => {
            if (this.coming.get(m) !== ticket) return;
            if (s) { ahead.set(key, s); this.coming.delete(m); } else this.coming.set(m, null);
          });
          if (this.coming.get(m)) return;
        }
      }
      this.coming.delete(m);
      this.sets.set(m, (set = proxyOf(m).map((g) => new Caster(g, this.parent))));
      this.owner.set(key, m);
    }
    const w = (this.wants[this.count] ??= { casters: set, d, tris: 0, car: v });
    this.count++;
    w.casters = set; w.d = d; w.car = v; w.tris = 0;
    for (const c of set) w.tris += c.tris;
    this.spent += w.tris;
  }

  flush() {
    if (this.spent > this.budget) {
      this.wants.length = this.count;
      this.wants.sort((a, b) => a.d / a.car.spec.l - b.d / b.car.spec.l);
    }
    let left = this.budget;
    for (let i = 0; i < this.count; i++) {
      const w = this.wants[i], v = w.car, o = v.object;
      if (w.tris > left && w.d >= 0) continue;
      left -= w.tris;
      lean.makeRotationFromEuler(turn.set(v.pitch, 0, v.roll));
      if (!v.spec.two) lean.elements[13] = v.heave + this.pivot * (1 - lean.elements[5]);
      body.multiplyMatrices(o.matrix, lean);
      w.casters[0]?.add(body);
      if (w.casters[1] && v.trailer) w.casters[1].add(rear.multiplyMatrices(o.matrix, v.trailer.matrix(slot)));
    }
    for (let i = 0; i < this.count; i++) this.wants[i].car = null!;
    this.count = this.spent = 0;
    for (const set of this.sets.values()) for (const c of set) c.flush();
  }

  release(parts: Part[]) {
    const m = this.owner.get(parts);
    if (!m) return;
    for (const c of this.sets.get(m) ?? []) c.dispose();
    this.sets.delete(m); this.coming.delete(m); this.owner.delete(parts); ahead.delete(parts);
  }
}
