import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { readable, triCount, type Attr } from './walkin-leaf-cut.ts';

export interface Frame { x: number; y: number; z: number; nx: number; nz: number }
export const worldOf = (f: Frame, s: number, y: number, a: number) => ({ x: f.x + f.nx * a - f.nz * s, y: f.y + y, z: f.z + f.nz * a + f.nx * s });
export const localOf = (f: Frame, x: number, y: number, z: number): [number, number, number] => {
  const dx = x - f.x, dz = z - f.z;
  return [dz * f.nx - dx * f.nz, y - f.y, dx * f.nx + dz * f.nz];
};

export type Box = Float64Array;
export const emptyBox = (): Box => Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
export function grow(b: Box, s: number, y: number, a: number) {
  if (s < b[0]) b[0] = s; if (y < b[1]) b[1] = y; if (a < b[2]) b[2] = a;
  if (s > b[3]) b[3] = s; if (y > b[4]) b[4] = y; if (a > b[5]) b[5] = a;
}
export function join(b: Box, c: Box) { if (c[0] <= c[3]) { grow(b, c[0], c[1], c[2]); grow(b, c[3], c[4], c[5]); } return b; }

export interface Source {
  mesh: THREE.Mesh; g: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial;
  glass: boolean; own: boolean; name: string;
  tri: number[]; p: number[];
  box: Box;
  whole: Box;
  flip: boolean;
}
export interface Part { src: Source; t: number[]; box: Box; face: number; area: number; w: number; h: number; d: number; cs: number; cy: number; ca: number }

const DOORISH = /(^|[_\-. :])(door|doors|leaf|leaves|portal|entrydoor|frontdoor)(?![a-z])|(^|[_\-.])door[_\-\dx]/i;
const NOTDOOR = /doormat|door_?mat|indoor|outdoor|kegdoor|fridge|cooler|cabinet|cupboard|wardrobe|locker|oven|elevator|lift|cab_?door|doorstop|door_?bell|sign/i;
export const doorish = (n: string) => !!n && DOORISH.test(n) && !NOTDOOR.test(n);
const GLASSY = /glass|glaz/i, OPAQUE = /ware|dark|black|opaque|spandrel|mirror/i;

export const untrimmed = new WeakMap<THREE.Mesh, THREE.BufferGeometry>();

export function cuttable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.isBatchedMesh || !m.parent) return false;
  const mat = m.material as THREE.MeshPhysicalNodeMaterial;
  if (!mat || Array.isArray(mat) || !mat.visible || mat.colorWrite === false) return false;
  if (m.userData.walkinLeaf || m.userData.walkinRest || m.userData.walkinCarve || m.userData.reorder || m.name === 'casters' || m.name === 'contact') return false;
  if (mat.positionNode || mat.vertexNode || mat.displacementMap) return false;
  return readable(m.geometry);
}

export const glassy = (m: THREE.Mesh, mat: THREE.MeshStandardMaterial) =>
  mat.transparent || (mat as THREE.MeshPhysicalMaterial).transmission > 0 || (GLASSY.test(mat.name || m.name) && !OPAQUE.test(mat.name || m.name) && !m.userData.glazing);

const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));

function boxIn(f: Frame, b: THREE.Box3, M: THREE.Matrix4): Box {
  const out = emptyBox(), v = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(M);
    const q = localOf(f, v.x, v.y, v.z); grow(out, q[0], q[1], q[2]);
  }
  return out;
}

export interface Region { s: number; c?: number; y0: number; y1: number; a0: number; a1: number }
const meets = (b: Box, r: Region) => b[3] >= (r.c ?? 0) - r.s && b[0] <= (r.c ?? 0) + r.s && b[4] >= r.y0 && b[1] <= r.y1 && b[5] >= r.a0 && b[2] <= r.a1;

const MOST = 160000;

export function sourcesNear(root: THREE.Object3D, f: Frame, r: Region, node: string, skip: ReadonlySet<THREE.Object3D>): Source[] {
  const named = node ? find(root, node) : undefined, stem = node.toLowerCase();
  const out: Source[] = [];
  const walk = (o: THREE.Object3D, own: boolean, up: string) => {
    if (skip.has(o) || o.name.startsWith('hinge:') || o.userData.walkinLeaf || o.userData.walkinRest) return;
    const n = o.name.toLowerCase();
    const mine = own || o === named || (!!stem && n.includes(stem)) || (doorish(o.name) && o !== root);
    if (cuttable(o)) {
      const g = untrimmed.get(o) ?? o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const whole = boxIn(f, g.boundingBox!, o.matrixWorld);
      if (meets(whole, r)) {
        const mat = o.material as THREE.MeshStandardMaterial;
        const small = whole[3] - whole[0] < 16 && whole[5] - whole[2] < 3 && whole[4] - whole[1] < 7;
        out.push({ mesh: o, g, mat, glass: glassy(o, mat), own: mine && small, name: `${up}/${o.name}|${mat.name}`, tri: [], p: [], box: emptyBox(), whole, flip: (o.matrixWorld.determinant() < 0) !== (mat.side === THREE.BackSide) });
      }
    }
    for (const c of o.children) walk(c, mine, o.name || up);
  };
  walk(root, false, '');
  return out;
}

interface Scan { S: Source; raw: Float32Array | null; P: Attr; ix: ArrayLike<number> | null; D: Float32Array; m: Float64Array; r: Region; lo: number; hi: number }

function depths(K: Scan, from: number, to: number) {
  const { raw, P, D, m } = K, a = m[0], b = m[1], c = m[2], d = m[3];
  if (raw) for (let i = from, k = from * 3; i < to; i++, k += 3) D[i] = a * raw[k] + b * raw[k + 1] + c * raw[k + 2] + d;
  else for (let i = from; i < to; i++) D[i] = a * P.getX(i) + b * P.getY(i) + c * P.getZ(i) + d;
}

const Q = new Float64Array(9);
function scan(K: Scan, from: number, to: number, room: number) {
  const { S, raw, P, ix, D, m, r, lo, hi } = K, near = r.a0, far = r.a1;
  let got = 0;
  for (let t = from; t < to; t++) {
    const i = ix ? ix[t * 3] : t * 3, j = ix ? ix[t * 3 + 1] : t * 3 + 1, k = ix ? ix[t * 3 + 2] : t * 3 + 2;
    const c0 = D[i], c1 = D[j], c2 = D[k];
    if ((c0 < near && c1 < near && c2 < near) || (c0 > far && c1 > far && c2 > far)) continue;
    for (let c = 0; c < 3; c++) {
      const v = c === 0 ? i : c === 1 ? j : k, x = raw ? raw[v * 3] : P.getX(v), y = raw ? raw[v * 3 + 1] : P.getY(v), z = raw ? raw[v * 3 + 2] : P.getZ(v);
      Q[c * 3] = m[4] * x + m[5] * y + m[6] * z + m[7]; Q[c * 3 + 1] = m[8] * x + m[9] * y + m[10] * z + m[11]; Q[c * 3 + 2] = D[v];
    }
    if ((Q[0] < lo && Q[3] < lo && Q[6] < lo) || (Q[0] > hi && Q[3] > hi && Q[6] > hi)) continue;
    if ((Q[1] < r.y0 && Q[4] < r.y0 && Q[7] < r.y0) || (Q[1] > r.y1 && Q[4] > r.y1 && Q[7] > r.y1)) continue;
    if (++got > room) break;
    S.tri.push(t);
    for (let c = 0; c < 9; c += 3) { S.p.push(Q[c], Q[c + 1], Q[c + 2]); grow(S.box, Q[c], Q[c + 1], Q[c + 2]); }
  }
  return got;
}

export function* gather(srcs: Source[], f: Frame, r: Region): Steps<Source[]> {
  let total = 0, work = 0, D = new Float32Array(0);
  const lo = (r.c ?? 0) - r.s, hi = (r.c ?? 0) + r.s, STEP = 20000;
  for (const S of [...srcs].sort((m, n) => +n.own - +m.own)) {
    if (!meets(S.whole, r)) continue;
    const g = S.g, P = g.attributes.position as Attr, e = S.mesh.matrixWorld.elements, n = P.count;
    const ox = e[12] - f.x, oy = e[13] - f.y, oz = e[14] - f.z;
    const row = (ux: number, uz: number) => [e[0] * ux + e[2] * uz, e[4] * ux + e[6] * uz, e[8] * ux + e[10] * uz, ox * ux + oz * uz];
    const raw = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && P.array instanceof Float32Array ? P.array : null;
    if (D.length < n) D = new Float32Array(Math.ceil(n * 1.5));
    const K: Scan = { S, raw, P, ix: g.index?.array ?? null, D, m: Float64Array.from([...row(f.nx, f.nz), ...row(-f.nz, f.nx), e[1], e[5], e[9], oy]), r, lo, hi };
    for (let i = 0; i < n; i += STEP) { depths(K, i, Math.min(n, i + STEP)); if ((work += Math.min(STEP, n - i) / 2) > STEP) { work = 0; yield; } }
    const T = triCount(g), cap = S.own ? MOST : MOST * 0.75;
    for (let t = 0; t < T && total <= cap; t += STEP) {
      total += scan(K, t, Math.min(T, t + STEP), cap - total);
      if ((work += Math.min(STEP, T - t)) > STEP) { work = 0; yield; }
    }
  }
  return srcs.filter((S) => S.tri.length);
}

export function reframe(srcs: Source[], from: Frame, to: Frame) {
  for (const S of srcs) {
    S.box = emptyBox();
    for (let i = 0; i < S.p.length; i += 3) {
      const w = worldOf(from, S.p[i], S.p[i + 1], S.p[i + 2]), q = localOf(to, w.x, w.y, w.z);
      S.p[i] = q[0]; S.p[i + 1] = q[1]; S.p[i + 2] = q[2]; grow(S.box, q[0], q[1], q[2]);
    }
  }
}

export function normalOf(p: ArrayLike<number>, i: number, out: number[]) {
  const k = i * 9, ux = p[k + 3] - p[k], uy = p[k + 4] - p[k + 1], uz = p[k + 5] - p[k + 2], vx = p[k + 6] - p[k], vy = p[k + 7] - p[k + 1], vz = p[k + 8] - p[k + 2];
  out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
  return out;
}
export function triBox(p: ArrayLike<number>, i: number, b: Box = emptyBox()) {
  const k = i * 9;
  for (let c = 0; c < 3; c++) { b[c] = Math.min(p[k + c], p[k + 3 + c], p[k + 6 + c]); b[c + 3] = Math.max(p[k + c], p[k + 3 + c], p[k + 6 + c]); }
  return b;
}

export function partOf(src: Source, t: number[]): Part {
  const box = emptyBox(), n = [0, 0, 0];
  let face = 0, area = 0;
  for (const i of t) {
    const k = i * 9;
    grow(box, src.p[k], src.p[k + 1], src.p[k + 2]); grow(box, src.p[k + 3], src.p[k + 4], src.p[k + 5]); grow(box, src.p[k + 6], src.p[k + 7], src.p[k + 8]);
    normalOf(src.p, i, n);
    area += Math.hypot(n[0], n[1], n[2]) / 2; face += Math.abs(n[2]) / 2;
  }
  return { src, t, box, face, area, w: box[3] - box[0], h: box[4] - box[1], d: box[5] - box[2], cs: (box[0] + box[3]) / 2, cy: (box[1] + box[4]) / 2, ca: (box[2] + box[5]) / 2 };
}

export function partsOf(src: Source, only?: (i: number) => boolean): Part[] {
  const n = src.tri.length, p = src.p, up = new Int32Array(n), seen = new Map<number, number>();
  const root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let i = 0; i < n; i++) {
    up[i] = i;
    if (only && !only(i)) { up[i] = -1; continue; }
    for (let c = 0; c < 9; c += 3) {
      const k = i * 9 + c;
      const key = ((Math.round(p[k] * 400) + 65536) & 131071) * 68719476736 + ((Math.round(p[k + 1] * 400) + 65536) & 131071) * 524288 + ((Math.round(p[k + 2] * 400) + 65536) & 131071);
      const o = seen.get(key);
      if (o === undefined) seen.set(key, i); else { const a = root(o), b = root(i); if (a !== b) up[b] = a; }
    }
  }
  const by = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    if (up[i] < 0) continue;
    const r = root(i), l = by.get(r);
    if (l) l.push(i); else by.set(r, [i]);
  }
  return [...by.values()].map((t) => partOf(src, t));
}
