
import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../core/matrices.ts';
import { cornerOf, piece, readable, triCount, type Corner } from '../modules/interiors/hillclimb/walkin-leaf-cut.ts';
import type { Any } from './api.ts';
import type { Frame, Plan } from './dxleaf-swing.ts';

export const FOLD = (86 * Math.PI) / 180;
export const foldAt = (k: number) => Math.acos(1 - k * (1 - Math.cos(FOLD)));
const M = new THREE.Matrix4(), T = new THREE.Matrix4(), R = new THREE.Matrix4(), V = new THREE.Vector3();

type W = [number, number, number];

export function halves(g: THREE.BufferGeometry, world: THREE.Matrix4, f: Frame, s: number, cap = false): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const P = g.attributes.position, d = new Float64Array(P.count);
  for (let i = 0; i < P.count; i++) { V.fromBufferAttribute(P, i).applyMatrix4(world); d[i] = (V.z - f.z) * f.nx - (V.x - f.x) * f.nz - s; }
  const tris: [number[], number[]] = [[], []], cuts: [Corner[], Corner[]] = [[], []];
  for (let t = 0, n = triCount(g); t < n; t++) {
    const q = [0, 1, 2].map((k) => d[cornerOf(g, t * 3 + k)]);
    if (q.every((v) => v <= 1e-5)) { tris[0].push(t); continue; }
    if (q.every((v) => v >= -1e-5)) { tris[1].push(t); continue; }
    const poly: [W[], W[]] = [[], []];
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3, a: W = [0, 0, 0];
      a[k] = 1;
      if (q[k] <= 0) poly[0].push(a);
      if (q[k] >= 0) poly[1].push(a);
      if (q[k] * q[j] < 0) {
        const u = q[k] / (q[k] - q[j]), m: W = [0, 0, 0];
        m[k] = 1 - u; m[j] = u;
        poly[0].push(m); poly[1].push(m);
      }
    }
    for (let h = 0; h < 2; h++) for (let k = 1; k + 1 < poly[h].length; k++) cuts[h].push({ t, w: poly[h][0] }, { t, w: poly[h][k] }, { t, w: poly[h][k + 1] });
  }
  const half = (h: number) => (cap && cuts[h].length ? capped(g, tris[h], cuts[h], world, f, s, h ? -1 : 1) : piece(g, tris[h], cuts[h]));
  return [half(0), half(1)];
}

function capped(g: THREE.BufferGeometry, tris: number[], cuts: Corner[], world: THREE.Matrix4, f: Frame, s: number, dir: number) {
  const P = g.attributes.position, runs: { y0: number; y1: number; a0: number; a1: number; t: number }[] = [];
  for (let i = 0; i + 2 < cuts.length; i += 3) {
    const r = { y0: Infinity, y1: -Infinity, a0: Infinity, a1: -Infinity, t: cuts[i].t };
    for (let j = 0; j < 3; j++) {
      const c = cuts[i + j];
      let y = 0, a = 0, q = 0;
      for (let k = 0; k < 3; k++) {
        V.fromBufferAttribute(P, cornerOf(g, c.t * 3 + k)).applyMatrix4(world);
        y += V.y * c.w[k]; a += ((V.x - f.x) * f.nx + (V.z - f.z) * f.nz) * c.w[k]; q += ((V.z - f.z) * f.nx - (V.x - f.x) * f.nz - s) * c.w[k];
      }
      if (Math.abs(q) > 1e-3) continue;
      r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y); r.a0 = Math.min(r.a0, a); r.a1 = Math.max(r.a1, a);
    }
    if (r.y1 >= r.y0) runs.push(r);
  }
  runs.sort((p, q) => p.y0 - q.y0);
  const all: typeof runs = [];
  for (const r of runs) {
    const l = all[all.length - 1];
    if (l && r.y0 <= l.y1 + 0.01) { l.y1 = Math.max(l.y1, r.y1); l.a0 = Math.min(l.a0, r.a0); l.a1 = Math.max(l.a1, r.a1); } else all.push({ ...r });
  }
  const caps = all.filter((r) => r.y1 - r.y0 > 0.01 && r.a1 - r.a0 > 0.008);
  const more = caps.flatMap((r) => { const one: Corner = { t: r.t, w: [1, 0, 0] }; return [one, one, one, one, one, one]; });
  const out = piece(g, tris, [...cuts, ...more]);
  if (!caps.length) return out;
  const Q = out.attributes.position, N = out.attributes.normal, inv = world.clone().invert();
  const at = (a: number, y: number) => new THREE.Vector3(f.x + f.nx * a - f.nz * s, y, f.z + f.nz * a + f.nx * s).applyMatrix4(inv);
  const want = new THREE.Vector3(-f.nz * dir, 0, f.nx * dir).transformDirection(inv);
  let n = Q.count - more.length;
  for (const r of caps) {
    const mid = (r.a0 + r.a1) / 2, half = Math.min(0.04, (r.a1 - r.a0) / 2);
    const q = [at(mid - half, r.y0), at(mid + half, r.y0), at(mid + half, r.y1), at(mid - half, r.y1)];
    const flip = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0])).dot(want) < 0;
    for (const k of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      Q.setXYZ(n, q[k].x, q[k].y, q[k].z);
      N?.setXYZ(n, want.x, want.y, want.z);
      n++;
    }
  }
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

export function folded(L: Plan, half: number, side: number, th: number, out: number[] = []) {
  const h = L.side < 0 ? L.s0 : L.s1, dir = -L.side, w = (L.s1 - L.s0) / 2, c = Math.cos(th), n = Math.sin(th);
  out[0] = h + dir * half * n; out[1] = side * half * (1 - c);
  out[2] = h + dir * (w * c + half * 2 * n); out[3] = side * (w * n + half * (1 - 2 * c));
  out[4] = h + dir * (2 * w * c + half * 3 * n); out[5] = side * half * (1 - c);
  return out;
}

interface Half { t: Any; was: THREE.BufferGeometry; near: THREE.BufferGeometry; far: THREE.BufferGeometry; m: THREE.Mesh }

function cut(t: Any, world: THREE.Matrix4, f: Frame, L: Plan): Half {
  const g: THREE.BufferGeometry = t.m.geometry, mat = t.m.material;
  const [lo, hi] = halves(g, world, f, (L.s0 + L.s1) / 2, !mat.transparent && !Array.isArray(mat)), [near, far] = L.side < 0 ? [lo, hi] : [hi, lo];
  const m = new THREE.Mesh(far, mat);
  m.name = `${t.m.name}:fold`; m.userData = { ...t.m.userData, walkinLeaf: true, noOcclude: true };
  m.matrixAutoUpdate = false; m.raycast = () => {}; m.frustumCulled = false;
  m.customDepthMaterial = t.m.customDepthMaterial; m.customDistanceMaterial = t.m.customDistanceMaterial;
  return { t, was: g, near, far, m };
}

function turn(f: Frame, L: Plan, s: number, a: number, th: number, out: THREE.Matrix4) {
  const x = f.x + f.nx * a - f.nz * s, z = f.z + f.nz * a + f.nx * s;
  const ux = f.nz * L.side, uz = -f.nx * L.side, dir = Math.sign(uz * f.nx - ux * f.nz);
  return out.makeTranslation(x, 0, z).multiply(T.makeRotationY(dir * th)).multiply(T.makeTranslation(-x, 0, -z));
}

function dress(h: Half, on: boolean) {
  const { t, m } = h;
  t.m.geometry = on ? h.near : h.was;
  if (on) t.m.frustumCulled = false;
  if (on && triCount(h.far)) t.m.parent?.add(m); else m.removeFromParent();
}

function follow(h: Half) {
  const { t, m } = h;
  m.matrixWorldNeedsUpdate = true; wakeMatrix(m);
  m.material = t.m.material; m.layers.mask = t.m.layers.mask; m.renderOrder = t.m.renderOrder;
  m.castShadow = t.m.castShadow; m.receiveShadow = t.m.receiveShadow; m.visible = t.m.visible;
}

const bytesOf = (h: Half) => {
  const seen = new Set<ArrayBufferLike>();
  let n = 0;
  for (const g of [h.near, h.far]) for (const a of [...Object.values(g.attributes), g.index]) {
    const b = (a as Any)?.array?.buffer;
    if (b && !seen.has(b)) { seen.add(b); n += b.byteLength; }
  }
  return n;
};

export class Fold {
  private list: Half[] = [];
  private skins: Half[] = [];
  private skin: Any = null;
  private skinPose: Any = null;
  private sync: Any;
  private mine: { move: Any; pose: Any; drop: Any; sync: Any };
  private dead = false;
  private rig: Any;
  private on = false;
  was: { move: Any; pose: Any; drop: Any; sync: Any };
  private culls = new Map<Any, boolean>();
  bytes = 0;
  inn = false; out = false;

  constructor(rig: Any) {
    this.rig = rig;
    const F = rig.F;
    for (const t of rig.twins as Any[]) {
      if (t.leaf < 0) continue;
      if (!readable(t.m.geometry)) { this.free(); throw new Error('leaf cannot be folded'); }
      t.src.updateWorldMatrix(true, false);
      const h = cut(t, t.src.matrixWorld, F.f, F.leaves[t.leaf]);
      this.bytes += bytesOf(h);
      this.culls.set(t.m, t.m.frustumCulled);
      this.list.push(h);
    }
    this.was = { move: rig.move, pose: rig.pose, drop: rig.drop, sync: rig.sync };
    rig.move = (l: number, k: number, out: THREE.Matrix4) => (this.folds && !this.dead ? this.hinged(l, k, out) : this.was.move.call(rig, l, k, out));
    rig.pose = (k: number) => {
      if (this.dead) { this.was.pose.call(rig, k); return; }
      this.wear();
      this.show(this.folds && k > 0 && rig.hung);
      this.was.pose.call(rig, k);
      if (this.on) this.place();
    };
    rig.sync = this.sync = () => { this.was.sync.call(rig); if (this.on) this.place(); };
    rig.drop = () => { this.show(false); this.was.drop.call(rig); };
    this.mine = { move: rig.move, pose: rig.pose, drop: rig.drop, sync: rig.sync };
    for (const h of this.list) h.m.onBeforeRender = () => { if (this.on) { this.place(h); h.m.updateMatrixWorld(true); } };
  }

  adopt(sync: Any, drop: Any) { this.was.sync = sync; this.was.drop = drop; this.rig.sync = this.sync; this.rig.drop = this.mine.drop; }
  get fars() { return this.list.map((h) => ({ m: h.m, src: h.t.src })); }

  get folds() { return this.rig.side < 0 ? this.inn : this.out; }

  get twins() {
    return this.list.flatMap((h) => [{ ...h.t, m: { geometry: h.near }, own: true, fold: 1 }, { ...h.t, m: { geometry: h.far }, own: true, fold: -1 }]);
  }

  farOf(l: number) { return this.on ? this.list.find((h) => h.t.leaf === l)?.m ?? null : null; }

  private hinged(l: number, k: number, out: THREE.Matrix4) {
    const F = this.rig.F, L: Plan = F.leaves[l], side: number = this.rig.side, fit = this.rig.fit;
    const h = (L.side < 0 ? L.s0 : L.s1) + (fit?.shift[l] ?? 0);
    return turn(F.f, L, h, F.a + side * F.half, side * foldAt(k), out);
  }

  private place(only?: Half) {
    const rig = this.rig, F = rig.F, side: number = rig.side, fit = rig.fit, r = fit?.k ?? 1;
    for (const h of this.list) {
      if (only && h !== only) continue;
      const { t, m } = h, l: number = t.leaf, L: Plan = F.leaves[l];
      const hinge = (L.side < 0 ? L.s0 : L.s1) + (fit?.shift[l] ?? 0), elbow = hinge - (L.side * (L.s1 - L.s0) * r) / 2;
      this.hinged(l, rig.k, R);
      turn(F.f, L, elbow, F.a - side * F.half, -side * 2 * foldAt(rig.k), M);
      R.multiply(M).multiply(this.hinged(l, rig.k, M).invert());
      m.matrix.multiplyMatrices(t.src.parent.matrixWorld, t.m.matrix).premultiply(R).premultiply(t.back);
      follow(h);
    }
  }

  private wear() {
    const K = this.rig.skin;
    if (K === this.skin) return;
    this.bare();
    if (!K?.parts || !K.C) return;
    const F = this.rig.F, C = K.C;
    if (!K.parts.every((p: Any) => readable(p.m.geometry))) return;
    for (const p of K.parts) {
      p.src.updateWorldMatrix(true, false);
      const h = cut(p, p.src.matrixWorld, F.f, C.leaves[p.leaf]);
      this.bytes += bytesOf(h);
      this.skins.push(h);
    }
    this.skin = K;
    const pose = (this.skinPose = K.pose);
    K.pose = (side: number, turns: readonly number[], k: number, m: THREE.Matrix4) => {
      const on = this.on && K.on;
      for (const h of this.skins) dress(h, on);
      if (on) pose.call(K, side, turns, foldAt(k) / FOLD, m); else pose.call(K, side, turns, k, m);
      if (!on) return;
      const near = side > 0 ? C.face : C.back - 0.04, far = side > 0 ? C.back - 0.04 : C.face;
      for (const h of this.skins) {
        const L: Plan = C.leaves[h.t.leaf], hinge = L.side < 0 ? L.s0 : L.s1, elbow = hinge - (L.side * (L.s1 - L.s0)) / 2;
        turn(F.f, L, hinge, near, side * foldAt(k), R);
        h.m.matrix.multiplyMatrices(R, turn(F.f, L, elbow, far, -side * 2 * foldAt(k), M)).multiply(h.t.rest);
        follow(h);
      }
    };
  }

  private bare() {
    if (!this.skin) return;
    this.skin.pose = this.skinPose;
    for (const h of this.skins) { dress(h, false); this.bytes -= bytesOf(h); h.near.dispose(); h.far.dispose(); }
    this.skins = []; this.skin = this.skinPose = null;
  }

  private show(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    for (const h of this.list) { dress(h, on); if (!on) h.t.m.frustumCulled = this.culls.get(h.t.m); }
    if (!on) for (const h of this.skins) dress(h, false);
  }

  private free() {
    for (const h of this.list) { h.near.dispose(); h.far.dispose(); }
    this.list = [];
  }

  dispose() {
    this.show(false);
    this.bare();
    this.dead = true;
    for (const k of ['move', 'pose', 'drop', 'sync'] as const) if (this.rig[k] === this.mine[k]) this.rig[k] = this.was[k];
    this.free();
    if (this.rig.hung) this.rig.pose(this.rig.k);
  }
}
