
import * as THREE from 'three/webgpu';
import type { Piece } from './pieces.ts';

type Attr = THREE.BufferAttribute;
type Arr = THREE.TypedArray;

const KNOWN = new Set(['position', 'normal', 'tangent', 'uv', 'uv1', 'uv2', 'uv3', 'color', 'aux', 'wcol', 'ccol', 'caux', 'tcol', 'taux', 'tint']);
const MOVES = new Set(['position', 'normal', 'tangent']);

export function joinable(g: THREE.BufferGeometry, mat: THREE.Material, rel: THREE.Matrix4) {
  const n = mat as THREE.NodeMaterial;
  if (n.positionNode || n.vertexNode || mat.transparent || !(rel.determinant() > 1e-6)) return false;
  for (const k in g.attributes) {
    if (!KNOWN.has(k)) return false;
    if (!MOVES.has(k)) continue;
    const a = g.attributes[k] as Attr & { isFloat16BufferAttribute?: boolean };
    if (a.isFloat16BufferAttribute || a.gpuType === THREE.IntType || a.itemSize < 3) return false;
    if (!(a.array instanceof Float32Array) && (k === 'position' || !a.normalized)) return false;
  }
  return true;
}

interface Lane { turn?: boolean; attr: Attr; out: Arr; rest: Float32Array; n: number; k: number }
interface Slot { from: number; to: number; into: THREE.Matrix4; shown: boolean }

const one = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), N = new THREE.Matrix3(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), L = new THREE.Vector3();

function scaleOf(a: Arr) { return a instanceof Int8Array ? 127 : a instanceof Int16Array ? 32767 : a instanceof Uint8Array ? 255 : a instanceof Uint16Array ? 65535 : 1; }

export class Joined {
  readonly mesh: THREE.Mesh;
  private slots = new Map<number, Slot>();
  private inv: THREE.Matrix4;
  private pos: Lane;
  private dirs: Lane[] = [];
  private rigid: boolean;
  private per: number;
  private dirty = false;

  constructor(geo: THREE.BufferGeometry, like: THREE.Mesh, mat: THREE.Material, world: THREE.Matrix4) {
    this.inv = world.clone().invert();
    const e = world.elements, sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
    this.rigid = Math.abs(sx - sy) + Math.abs(sx - sz) < 1e-3 * sx;
    this.per = 1 / Math.max(1e-3, Math.min(sx, sy, sz));
    let pos: Lane | undefined;
    for (const name of ['position', 'normal', 'tangent']) {
      const attr = geo.attributes[name] as Attr | undefined;
      if (!attr) continue;
      const n = attr.itemSize, out = attr.array, rest = new Float32Array(attr.count * 3);
      for (let i = 0; i < attr.count; i++) { rest[i * 3] = attr.getX(i); rest[i * 3 + 1] = attr.getY(i); rest[i * 3 + 2] = attr.getZ(i); }
      attr.setUsage(THREE.DynamicDrawUsage);
      const lane: Lane = { attr, out, rest, n, k: scaleOf(out), turn: this.rigid || name === 'tangent' };
      if (name === 'position') pos = lane; else this.dirs.push(lane);
    }
    this.pos = pos!;
    geo.boundingSphere = new THREE.Sphere();
    const m = (this.mesh = new THREE.Mesh(geo, mat));
    m.matrixAutoUpdate = false; m.matrix.copy(world); m.matrixWorldNeedsUpdate = true;
    m.castShadow = like.castShadow; m.receiveShadow = like.receiveShadow; m.layers.mask = like.layers.mask;
    m.userData.noOcclude = true;
  }

  get size() { return this.pos.attr.count; }
  add(id: number, from: number, to: number, into: THREE.Matrix4) { this.slots.set(id, { from, to, into, shown: true }); }

  put(id: number, p: Pick<Piece, 'x' | 'z' | 'qx' | 'qy' | 'qz' | 'qw'>, y: number) {
    const s = this.slots.get(id);
    if (!s) return;
    s.shown = true; this.dirty = true;
    M.compose(P.set(p.x, y, p.z), Q.set(p.qx, p.qy, p.qz, p.qw), one).premultiply(this.inv).multiply(s.into);
    const e = M.elements, a0 = e[0], a1 = e[1], a2 = e[2], a4 = e[4], a5 = e[5], a6 = e[6], a8 = e[8], a9 = e[9], a10 = e[10], tx = e[12], ty = e[13], tz = e[14];
    const o = this.pos.out as Float32Array, r = this.pos.rest, n = this.pos.n;
    for (let i = s.from; i < s.to; i++) {
      const j = i * 3, w = i * n, px = r[j], py = r[j + 1], pz = r[j + 2];
      o[w] = a0 * px + a4 * py + a8 * pz + tx; o[w + 1] = a1 * px + a5 * py + a9 * pz + ty; o[w + 2] = a2 * px + a6 * py + a10 * pz + tz;
    }
    for (const d of this.dirs) {
      const turn = d.turn;
      const f: ArrayLike<number> = turn ? e : N.getNormalMatrix(M).elements, g = turn ? 4 : 3, h = g * 2;
      const b0 = f[0], b1 = f[1], b2 = f[2], b3 = f[g], b4 = f[g + 1], b5 = f[g + 2], b6 = f[h], b7 = f[h + 1], b8 = f[h + 2];
      const out = d.out, src = d.rest, len = d.n, k = d.k;
      for (let i = s.from; i < s.to; i++) {
        const j = i * 3, w = i * len, px = src[j], py = src[j + 1], pz = src[j + 2];
        let X = b0 * px + b3 * py + b6 * pz, Y = b1 * px + b4 * py + b7 * pz, Z = b2 * px + b5 * py + b8 * pz;
        const l = k / (Math.sqrt(X * X + Y * Y + Z * Z) || 1);
        X *= l; Y *= l; Z *= l;
        if (k !== 1) { X = Math.round(X); Y = Math.round(Y); Z = Math.round(Z); }
        out[w] = X; out[w + 1] = Y; out[w + 2] = Z;
      }
    }
  }

  hide(id: number) {
    const s = this.slots.get(id);
    if (!s?.shown) return;
    s.shown = false; this.dirty = true;
    const o = this.pos.out, n = this.pos.n, a = s.from * n;
    for (let i = a + n; i < s.to * n; i += n) { o[i] = o[a]; o[i + 1] = o[a + 1]; o[i + 2] = o[a + 2]; }
  }

  done(any: boolean, c: THREE.Vector3, reach: number) {
    this.mesh.visible = any;
    if (!this.dirty) return;
    this.dirty = false;
    this.pos.attr.needsUpdate = true;
    for (const d of this.dirs) d.attr.needsUpdate = true;
    const b = this.mesh.geometry.boundingSphere!;
    b.center.copy(L.copy(c).applyMatrix4(this.inv)); b.radius = reach * this.per;
  }
}
