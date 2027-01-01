
import * as THREE from 'three/webgpu';
import { follow, goneIn, piece, readable, rest, trisOf, type Attr, type Corner } from './walkin-leaf-cut.ts';
import { cuttable, emptyBox, glassy, worldOf, type Frame, type Source } from './walkin-leaf-near.ts';

export type P3 = [number, number, number];
export type Vol = [number, number, number, number, number, number];
type Poly = number[][];

function split(P: Poly, axis: number, v: number): [Poly, Poly] {
  const lo: Poly = [], hi: Poly = [];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length], da = A[axis] - v, db = B[axis] - v;
    if (da <= 0) lo.push(A);
    if (da >= 0) hi.push(A);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db), M = A.map((q, k) => q + (B[k] - q) * t); lo.push(M); hi.push(M); }
  }
  return [lo.length >= 3 ? lo : [], hi.length >= 3 ? hi : []];
}

export function outside(p: ArrayLike<number>, i: number, b: Vol): Poly[] | null {
  const o = i * 9;
  for (let k = 0; k < 3; k++) {
    const lo = Math.min(p[o + k], p[o + 3 + k], p[o + 6 + k]), hi = Math.max(p[o + k], p[o + 3 + k], p[o + 6 + k]);
    if (hi < b[k] || lo > b[k + 3]) return null;
  }
  let P: Poly = [0, 1, 2].map((c) => [p[o + c * 3], p[o + c * 3 + 1], p[o + c * 3 + 2], +(c === 0), +(c === 1), +(c === 2)]);
  return carve(P, b);
}
function carve(P: Poly, b: Vol): Poly[] {
  const out: Poly[] = [];
  for (let k = 0; k < 3 && P.length; k++) {
    const [lo, up] = split(P, k, b[k]);
    if (lo.length) out.push(lo);
    if (!up.length) { P = []; break; }
    const [mid, hi] = split(up, k, b[k + 3]);
    if (hi.length) out.push(hi);
    P = mid;
  }
  return out;
}
const emit = (P: Poly, t: number, out: Corner[]) => { const c = (q: number[]): Corner => ({ t, w: [q[3], q[4], q[5]] }); for (let i = 1; i + 1 < P.length; i++) out.push(c(P[0]), c(P[i]), c(P[i + 1])); };

const ONE = new THREE.Matrix4(), AT = new THREE.Matrix4();
type Any = THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
function single(m: Any) {
  if (m.isSkinnedMesh || m.isBatchedMesh) return false;
  if (!m.isInstancedMesh) return true;
  const I = m as unknown as THREE.InstancedMesh;
  if (I.count !== 1 || I.instanceColor) return false;
  I.getMatrixAt(0, AT);
  return AT.equals(ONE);
}

const shared = new WeakMap<THREE.BufferGeometry, Record<string, Attr>>();
const sharedOf = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const leftovers = new WeakSet<THREE.BufferGeometry>();
function standIn(g: THREE.BufferGeometry, instanced: boolean): THREE.BufferGeometry | null {
  if (!g?.index || (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || g.drawRange.start !== 0 || g.drawRange.count < g.index.count) return null;
  const s = new THREE.BufferGeometry(), extra: Record<string, Attr> = {};
  for (const [k, a] of Object.entries(g.attributes) as [string, THREE.InstancedBufferAttribute][]) if (a.isInstancedBufferAttribute) extra[k] = a; else s.setAttribute(k, a);
  if (!instanced && !Object.keys(extra).length) return null;
  s.setIndex(g.index); s.boundingBox = g.boundingBox; s.boundingSphere = g.boundingSphere; s.name = g.name;
  if (!readable(s)) return null;
  shared.set(s, extra); sharedOf.set(s, g);
  return s;
}
export const onlyCut = (S: Source) => shared.has(S.g) || leftovers.has(S.g);
const whole = (g: THREE.BufferGeometry, of: THREE.BufferGeometry) => { for (const [k, a] of Object.entries(shared.get(of) ?? {})) g.setAttribute(k, a); return g; };
const leftover = (o: THREE.Object3D) => o.userData.cutRest === true || o.userData.stepsRest === true || o.name.startsWith('leaf-rest:') || o.name.startsWith('frame-rest:');

export function others(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>, near: (b: THREE.Box3) => boolean): Source[] {
  const out: Source[] = [];
  const walk = (o: THREE.Object3D) => {
    if (skip.has(o) || o.name.startsWith('hinge:') || o.userData.walkinLeaf || o.userData.walkinCarve || o.name === 'contact' || (o.userData.walkinRest && !leftover(o)) || o.userData.reorder || o.name === 'casters') return;
    const m = o as Any, mat = m.material as THREE.MeshStandardMaterial & { positionNode?: unknown; vertexNode?: unknown };
    if (m.isMesh && single(m) && mat && !Array.isArray(mat) && mat.visible && mat.colorWrite !== false && !mat.positionNode && !mat.vertexNode && !mat.displacementMap && m.parent && !(cuttable as (o: THREE.Object3D) => boolean)(m) && m.geometry?.attributes.position) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (near(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld))) {
        const g = standIn(m.geometry, !!m.isInstancedMesh) ?? (leftover(m) && readable(m.geometry) ? m.geometry : null);
        if (g && leftover(m)) leftovers.add(g);
        if (g) out.push({ mesh: m, g, mat, glass: glassy(m, mat), own: false, name: m.name, tri: [], p: [], box: emptyBox(), whole: Float64Array.of(-1e9, -1e9, -1e9, 1e9, 1e9, 1e9), flip: false });
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

export class Edit {
  readonly src: Source;
  readonly gone = new Set<number>();
  private left = new Map<number, Poly[]>();
  constructor(src: Source) { this.src = src; }
  get kept(): Corner[] {
    const out: Corner[] = [];
    for (const [t, polys] of this.left) for (const q of polys) emit(q, t, out);
    return out;
  }
  take(tris: Iterable<number>) { for (const t of tris) { this.gone.add(t); this.left.delete(t); } }
  hold(tris: Iterable<number>) {
    const was = [...tris].map((t) => [t, this.gone.has(t), this.left.get(t)] as const);
    this.take(was.map(([t]) => t));
    return () => { for (const [t, gone, left] of was) { if (!gone) this.gone.delete(t); if (left) this.left.set(t, left); } };
  }
  cut(i: number, vols: Vol[]) {
    const S = this.src, t = S.tri[i], p = S.p, was = this.left.get(t);
    if (!was && this.gone.has(t)) return;
    let polys: Poly[] | null = null;
    for (const b of vols) {
      if (!polys && !was) { polys = outside(p, i, b); continue; }
      const next: Poly[] = [];
      for (const q of polys ?? was!) {
        const hit = [0, 1, 2].every((k) => Math.max(...q.map((v) => v[k])) >= b[k] && Math.min(...q.map((v) => v[k])) <= b[k + 3]);
        if (hit) next.push(...carve(q, b)); else next.push(q);
      }
      polys = next;
    }
    if (!polys) return;
    this.gone.add(t);
    this.left.set(t, polys);
  }
}

export function beside(src: THREE.Mesh, g: THREE.BufferGeometry, name: string, tag: Record<string, unknown>) {
  let m: THREE.Mesh;
  if ((src as Any).isInstancedMesh) { const I = new THREE.InstancedMesh(g, src.material, 1); I.setMatrixAt(0, ONE); I.computeBoundingSphere(); m = I; }
  else m = new THREE.Mesh(g, src.material);
  m.name = name; m.userData = { ...tag, noOcclude: true };
  m.castShadow = false; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder; m.layers.mask = src.layers.mask;
  m.matrixAutoUpdate = false;
  if (src.matrixAutoUpdate) src.updateMatrix();
  m.matrix.copy(src.matrix); m.matrixWorld.copy(src.matrixWorld);
  m.raycast = () => {};
  return m;
}

export function apply(E: Edit, undo: (() => void)[]) {
  if (!E.gone.size) return;
  const { mesh, g } = E.src, kept = E.kept, all = kept.length ? whole(piece(g, [], kept), g) : null;
  const side = all && hang(mesh, beside(mesh, all, `${mesh.name}:kept`, { cutRest: true }), []);
  const show = (taken: ReadonlySet<number>) => {
    if (!side || !all) return;
    const off = new Set<number>();
    for (let i = 0; i < kept.length; i += 3) if (taken.has(kept[i].t)) off.add(i / 3);
    const now = off.size ? rest(all, off) : all;
    for (const [k, a] of Object.entries(shared.get(g) ?? {})) now.setAttribute(k, a);
    roots.set(now, all);
    side.geometry = now;
  };
  show(cutOver(mesh, g, E.gone, undo, show));
  if (side) undo.push(() => { side.removeFromParent(); all!.dispose(); if ((side as Any).isInstancedMesh) (side as THREE.InstancedMesh).dispose(); });
}

const NONE: ReadonlySet<number> = new Set();
const undone = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const back = (g: THREE.BufferGeometry) => { for (let h = undone.get(g); h; h = undone.get(g)) g = h; return g; };
const keeping = new Set<() => void>();
const roots = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function keepCuts() { for (const k of keeping) k(); }

export function cutOver(mesh: THREE.Mesh, g: THREE.BufferGeometry, gone: ReadonlySet<number>, undo: (() => void)[], show?: (taken: ReadonlySet<number>) => void): Set<number> {
  const base = sharedOf.get(g) ?? g, root = roots.get(base) ?? base;
  const under = trisOf(root, base, gone) ?? new Map([...gone].map((t) => [t, t]));
  const fromRoot = new Set(under.values());
  let was = mesh.geometry, now = was;
  const put = () => {
    was = mesh.geometry;
    const over = goneIn(root, was, fromRoot);
    if (over && was !== base) now = rest(was, over.gone);
    else now = whole(rest(g, gone), g);
    mesh.geometry = now;
    roots.set(now, root);
    const taken = new Set<number>();
    if (over?.taken.size) for (const [t, o] of under) if (over.taken.has(o)) taken.add(t);
    return taken;
  };
  const taken = put();
  const keep = () => {
    follow(now);
    if (goneIn(now, mesh.geometry, NONE)) { follow(mesh.geometry); return; }
    if (!goneIn(root, mesh.geometry, NONE)) return;
    const again = put();
    show?.(again);
  };
  keeping.add(keep);
  undo.push(() => {
    keeping.delete(keep);
    undone.set(now, was);
    if (mesh.geometry === now) mesh.geometry = back(was);
  });
  return taken;
}

export function hang(src: THREE.Object3D, m: THREE.Mesh, undo: (() => void)[]) {
  src.parent!.add(m);
  undo.push(() => { m.removeFromParent(); m.geometry.dispose(); if ((m as Any).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); });
  return m;
}

export function lift(g: THREE.BufferGeometry, mesh: THREE.Object3D, f: Frame, to: (y: number) => number) {
  const A = g.attributes.position as Attr, e = mesh.matrixWorld.elements;
  if (!(A.array instanceof Float32Array) || Math.abs(e[5] - 1) > 1e-3) return false;
  for (let i = 0; i < A.count; i++) A.setY(i, to(A.getY(i) + e[13] - f.y) + f.y - e[13]);
  A.needsUpdate = true;
  g.computeBoundingBox(); g.computeBoundingSphere();
  return true;
}

export interface Donor { src: Source; i: number }

export function donor(srcs: Source[], ok: (S: Source, c: P3, n: P3) => boolean): Donor | null {
  let best: Donor | null = null, most = 0;
  for (const S of srcs) {
    if (S.glass || shared.has(S.g) || !S.g.attributes.normal || !(S.g.attributes.position.array instanceof Float32Array)) continue;
    const p = S.p;
    for (let i = 0; i < S.tri.length; i++) {
      const k = i * 9, ux = p[k + 3] - p[k], uy = p[k + 4] - p[k + 1], uz = p[k + 5] - p[k + 2], vx = p[k + 6] - p[k], vy = p[k + 7] - p[k + 1], vz = p[k + 8] - p[k + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-4) continue;
      const c: P3 = [(p[k] + p[k + 3] + p[k + 6]) / 3, (p[k + 1] + p[k + 4] + p[k + 7]) / 3, (p[k + 2] + p[k + 5] + p[k + 8]) / 3];
      const score = l;
      if (score > most && ok(S, c, [nx / l, ny / l, nz / l])) { most = score; best = { src: S, i }; }
    }
  }
  return best;
}

export interface Face { p: [P3, P3, P3, P3]; n: P3; shade?: number }

export class Faces {
  readonly by = new Map<Donor, Face[]>();
  quad(d: Donor | null, n: P3, p: [P3, P3, P3, P3], shade = 1) {
    if (!d) return;
    let l = this.by.get(d);
    if (!l) this.by.set(d, (l = []));
    l.push({ p, n, shade });
  }
  box(d: Donor | null, [s0, y0, a0, s1, y1, a1]: Vol, skip = '', shade = 1) {
    const q = (k: string, n: P3, p: [P3, P3, P3, P3], f = 1) => { if (!skip.includes(k)) this.quad(d, n, p, shade * f); };
    q('y1', [0, 1, 0], [[s0, y1, a0], [s1, y1, a0], [s1, y1, a1], [s0, y1, a1]]);
    q('y0', [0, -1, 0], [[s0, y0, a0], [s1, y0, a0], [s1, y0, a1], [s0, y0, a1]], 0.6);
    q('s0', [-1, 0, 0], [[s0, y0, a0], [s0, y0, a1], [s0, y1, a1], [s0, y1, a0]], 0.8);
    q('s1', [1, 0, 0], [[s1, y0, a0], [s1, y0, a1], [s1, y1, a1], [s1, y1, a0]], 0.8);
    q('a0', [0, 0, -1], [[s0, y0, a0], [s1, y0, a0], [s1, y1, a0], [s0, y1, a0]], 0.75);
    q('a1', [0, 0, 1], [[s0, y0, a1], [s1, y0, a1], [s1, y1, a1], [s0, y1, a1]], 0.75);
  }
}

const W = (f: Frame, q: P3) => { const w = worldOf(f, q[0], q[1], q[2]); return new THREE.Vector3(w.x, w.y, w.z); };
const D = (f: Frame, q: P3) => new THREE.Vector3(f.nx * q[2] - f.nz * q[0], q[1], f.nz * q[2] + f.nx * q[0]).normalize();

export function build(F: Faces, f: Frame, name: string, tag: Record<string, unknown>, undo: (() => void)[]) {
  const made: THREE.Mesh[] = [];
  for (const [{ src: S, i }, faces] of F.by) {
    const g = S.g, t = S.tri[i], src = S.mesh, M = src.matrixWorld, inv = M.clone().invert(), N = new THREE.Matrix3().getNormalMatrix(inv), flip = M.determinant() < 0;
    const ids = [0, 1, 2].map((k) => (g.index ? g.index.array[t * 3 + k] : t * 3 + k));
    const T = [0, 3, 6].map((k) => W(f, [S.p[i * 9 + k], S.p[i * 9 + k + 1], S.p[i * 9 + k + 2]]));
    const e1 = T[1].clone().sub(T[0]), e2 = T[2].clone().sub(T[0]), dn = e1.clone().cross(e2).normalize();
    const U = g.attributes.uv as Attr | undefined, map = S.mat.map;
    const d11 = e1.dot(e1), d12 = e1.dot(e2), d22 = e2.dot(e2), den = d11 * d22 - d12 * d12;
    const tiled = !!U && U.array instanceof Float32Array && !!map && map.wrapS === THREE.RepeatWrapping && den > 1e-9;
    const uvAt = (q: THREE.Vector3): [number, number] => {
      const r = q.clone().sub(T[0]), a = r.dot(e1), b = r.dot(e2), u = (d22 * a - d12 * b) / den, v = (d11 * b - d12 * a) / den;
      return [0, 1].map((c) => { const w = (k: number) => U!.getComponent(ids[k], c); return w(0) + u * (w(1) - w(0)) + v * (w(2) - w(0)); }) as [number, number];
    };
    const mid = T[0].clone().add(T[1]).add(T[2]).divideScalar(3);
    const corners: Corner[] = [], pos: THREE.Vector3[] = [], nor: THREE.Vector3[] = [], tex: ([number, number] | null)[] = [], tone: number[] = [];
    for (const face of faces) {
      const n = D(f, face.n), P = face.p.map((q) => W(f, q));
      if (P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).dot(n) < 0) P.reverse();
      const ln = n.clone().applyMatrix3(N).normalize();
      const flat = Math.abs(dn.dot(n)) > 0.9;
      const fold = (q: THREE.Vector3) => {
        if (flat) return q;
        const h = q.clone().sub(T[0]).dot(dn), on = q.clone().addScaledVector(dn, -h), across = n.clone().addScaledVector(dn, -n.dot(dn)).normalize();
        return on.addScaledVector(across, -h);
      };
      for (const c of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        const r = P[c].clone().sub(mid).clampLength(0, 0.3).add(mid).sub(T[0]), a = r.dot(e1), b = r.dot(e2);
        let u = den > 1e-9 ? (d22 * a - d12 * b) / den : 1 / 3, v = den > 1e-9 ? (d11 * b - d12 * a) / den : 1 / 3;
        u = Math.min(0.9, Math.max(0.03, u)); v = Math.min(0.95 - u, Math.max(0.03, v));
        corners.push({ t, w: [1 - u - v, u, v] });
        pos.push(P[c].clone().applyMatrix4(inv)); nor.push(ln); tex.push(tiled ? uvAt(fold(P[c])) : null); tone.push(face.shade ?? 1);
      }
    }
    const geo = piece(g, [], corners), A = geo.attributes.position as Attr, B = geo.attributes.normal as Attr, V = geo.attributes.uv as Attr | undefined, C = geo.attributes.color as Attr | undefined;
    pos.forEach((p, k) => {
      A.setXYZ(k, p.x, p.y, p.z); B.setXYZ(k, nor[k].x, nor[k].y, nor[k].z);
      const q = tex[k]; if (q && V) V.setXY(k, q[0], q[1]);
      if (C && tone[k] !== 1) for (let c = 0; c < 3; c++) C.setComponent(k, c, C.getComponent(k, c) * tone[k]);
    });
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    made.push(hang(src, beside(src, geo, name, tag), undo));
  }
  return made;
}
