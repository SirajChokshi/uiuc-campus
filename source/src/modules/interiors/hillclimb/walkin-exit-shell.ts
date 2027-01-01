
import * as THREE from 'three/webgpu';
import { hushMesh, unhush } from '../../../core/popin/cost-ready.ts';
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';
import { hasValues } from '../../../core/slim/geometry.ts';
import type { Quality } from '../../../core/types.ts';
import type { Steps } from '../hero-pace.ts';
import { freeOver } from './walkin-exit-grainger-hold.ts';
import { Cuts, cutGeometry, cuttable } from './walkin-exit-shell-cut.ts';
import type { Near, Pane, Plan } from './walkin-exit-shell-plan.ts';
import { shadeMesh, type Shade } from './walkin-exit-shell-shade.ts';
import { AHEAD, BEHIND, fitting, type Asked, type Hole } from './walkin-portal-fit.ts';
import { CLEAR, PANE, SOLID, Soup, alongOf, asideOf, worldOf, type Axes, type Kind } from './walkin-portal-scan.ts';

type Any = any;

const SKIN = 0.03;
const VEIL = 0.6, NEARBY = 30;
const RIM = 0.45;
const BEHIND_GLASS = 1.2;
const PASSAGE = 4;
const LEAF = 0.45;
const SLACK = 0.4;
const BATCH = 4000;

export const MOST: Record<Quality, number> = { low: 30e3, medium: 80e3, high: 400e3, ultra: 800e3 };

const CASTER = /^(shadow|caster)|occluder/i;
const STAND = /^emissive_(?!.*(fix|lamp|sign|neon)).*(room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby|foyer|shop|hall|office|screen|atlas|floor|near|wear|display|menu|counter)|^(interior|inside|lobby)(_|$)|^(signage-room|shop-rooms)/i;
const GLASSY = /glass|glaz|window|(^|_)panes?(_|$|\d)/i;
const NOT_GLASS = /decal|grime|vinyl|poster|sticker|neon|film|print|frost|opaque|spandrel|mirror|stained|rail|canopy|skylight|frame|block|ware|bottle/i;
const HANGS = /neon|poster|decal|sticker|vinyl|sign|halo|glow|foliage|leaf|leaves|plant|flower|ivy|hedge|bush|shrub/i;
const GLOW = /halo|glow/i;

const nameOf = (m: THREE.Mesh) => (m.material as THREE.Material).name || m.name || '';
const seeThrough = (m: THREE.MeshPhysicalNodeMaterial) => m.transparent || m.transmission > 0 || !!m.transmissionNode;
const cutout = (m: THREE.Material) => m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage;
const body = (g: THREE.BufferGeometry) => g.attributes.srf?.itemSize === 4 && !!g.attributes.color;

export interface Piece { mesh: THREE.Mesh; M: THREE.Matrix4; idx?: ArrayLike<number> }

export interface Way { s0: number; s1: number; y0: number; y1: number;   a: number;   drawn?: Asked['drawn']; clear?: Box3A; swung?: boolean; led?: boolean }
export interface Box3A { s0: number; s1: number; y0: number; y1: number; a0: number; a1: number }

export interface Found { src: THREE.Mesh; M: THREE.Matrix4; idx: Uint32Array | null;   cut?: Cuts; copies: number[] | null; box: THREE.Box3; tris: number }

const L = new THREE.Matrix4();
export function placed(o: THREE.Object3D | null, out: THREE.Matrix4, home: THREE.Object3D | null = null): THREE.Matrix4 {
  if (!o) return out.identity();
  if (o.parent) placed(o.parent, out, home); else if (home) placed(home, out); else out.identity();
  return out.multiply(o.matrixAutoUpdate ? L.compose(o.position, o.quaternion, o.scale) : o.matrix);
}

export function drawable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry | undefined, mat = m.material as THREE.Material;
  return !!m.isMesh && !!g && !!mat && !Array.isArray(mat) && mat.visible && mat.colorWrite !== false
    && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as THREE.BatchedMesh).isBatchedMesh && !g.isInstancedBufferGeometry
    && !CASTER.test(mat.name) && !CASTER.test(m.name) && hasValues(g.attributes.position as Any) && (!g.index || hasValues(g.index as Any));
}

export function piecesOf(roots: readonly THREE.Object3D[], away: (o: THREE.Object3D) => boolean = () => false, home: THREE.Object3D | null = null): Piece[] {
  const out: Piece[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible && !away(o)) return;
    if (drawable(o)) out.push({ mesh: o, M: placed(o, new THREE.Matrix4(), home) });
    for (const c of o.children) walk(c);
  };
  roots.forEach(walk);
  return out;
}

function reader(g: THREE.BufferGeometry, M: THREE.Matrix4) {
  const P = g.attributes.position as THREE.BufferAttribute & { data?: THREE.InterleavedBuffer; offset?: number }, arr = P.array, e = M.elements;
  const fast = arr instanceof Float32Array && !P.normalized, st = P.data ? P.data.stride : P.itemSize, off = P.data ? P.offset! : 0;
  return (i: number, t: Float64Array, o: number) => {
    let x: number, y: number, z: number;
    if (fast) { const k = i * st + off; x = arr[k]; y = arr[k + 1]; z = arr[k + 2]; } else { x = P.getX(i); y = P.getY(i); z = P.getZ(i); }
    t[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; t[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  };
}

const spanOf = (q: Piece): [ArrayLike<number> | null, number, number] => {
  const g = q.mesh.geometry;
  if (q.idx) return [q.idx, 0, q.idx.length];
  const src = g.index?.array ?? null, n = src ? src.length : g.attributes.position.count;
  return [src, g.drawRange.start, g.drawRange.start === 0 ? n : Math.min(n, g.drawRange.start + g.drawRange.count)];
};

const B = new THREE.Box3(), V = new THREE.Vector3(), I = new THREE.Matrix4(), W = new THREE.Matrix4();
const boxOf = (g: THREE.BufferGeometry) => { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox!; };

function kindOf(m: THREE.Mesh): Kind | null {
  const mat = m.material as THREE.MeshPhysicalNodeMaterial, n = nameOf(m);
  if (body(m.geometry)) return SOLID;
  if (seeThrough(mat)) return GLASSY.test(n) && !NOT_GLASS.test(n) ? CLEAR : null;
  if (cutout(mat) || STAND.test(n) || HANGS.test(n)) return null;
  if (GLASSY.test(n) && !NOT_GLASS.test(n) && !/^emissive/i.test(n)) return PANE;
  return SOLID;
}

export function* faces(pieces: readonly Piece[], f: Axes, ways: readonly Way[]): Steps<Hole[]> {
  const out: Hole[] = [], t = new Float64Array(9), l = new Float32Array(9);
  let a0 = Infinity, a1 = -Infinity, s0 = Infinity, s1 = -Infinity, work = 0;
  for (const w of ways) {
    a0 = Math.min(a0, w.a - BEHIND - 0.5); a1 = Math.max(a1, w.a + (w.drawn ? Math.max(AHEAD, w.drawn.a + 0.5) : AHEAD) + 0.5);
    s0 = Math.min(s0, w.s0 - 2); s1 = Math.max(s1, w.s1 + 2);
    if (w.drawn) { s0 = Math.min(s0, w.drawn.s - w.drawn.width / 2 - 1); s1 = Math.max(s1, w.drawn.s + w.drawn.width / 2 + 1); }
  }
  const R = new THREE.Box3();
  for (const a of [a0, a1]) for (const s of [s0, s1]) for (const y of [-0.3, 5]) { const p = worldOf(f, a, s, y); R.expandByPoint(V.set(p.x, p.y, p.z)); }
  const soup = new Soup();
  for (const q of pieces) {
    const m = q.mesh, g = m.geometry;
    if ((m as THREE.InstancedMesh).isInstancedMesh) continue;
    const kind = kindOf(m);
    if (kind === null || !B.copy(boxOf(g)).applyMatrix4(q.M).intersectsBox(R)) continue;
    const read = reader(g, q.M), [src, from, to] = spanOf(q), side = (m.material as THREE.Material).side, flip = (q.M.determinant() < 0) !== (side === THREE.BackSide), id = soup.meshes.push(m) - 1;
    for (let i = from; i + 2 < to; i += 3) {
      if (++work > BATCH * 2) { work = 0; yield; }
      const i0 = src ? src[i] : i, i1 = src ? src[i + 1] : i + 1, i2 = src ? src[i + 2] : i + 2;
      if (i0 === i1 || i1 === i2) continue;
      read(i0, t, 0); read(i1, t, 3); read(i2, t, 6);
      if ((t[0] < R.min.x && t[3] < R.min.x && t[6] < R.min.x) || (t[0] > R.max.x && t[3] > R.max.x && t[6] > R.max.x) || (t[2] < R.min.z && t[5] < R.min.z && t[8] < R.min.z) || (t[2] > R.max.z && t[5] > R.max.z && t[8] > R.max.z)) continue;
      for (let k = 0; k < 9; k += 3) { l[k] = alongOf(f, t[k], t[k + 2]); l[k + 1] = asideOf(f, t[k], t[k + 2]); l[k + 2] = t[k + 1] - f.y; }
      if ((l[0] < a0 && l[3] < a0 && l[6] < a0) || (l[0] > a1 && l[3] > a1 && l[6] > a1) || (l[1] < s0 && l[4] < s0 && l[7] < s0) || (l[1] > s1 && l[4] > s1 && l[7] > s1) || (l[2] > 5 && l[5] > 5 && l[8] > 5)) continue;
      const turn = -((l[4] - l[1]) * (l[8] - l[2]) - (l[5] - l[2]) * (l[7] - l[1]));
      soup.add(l, kind, side === THREE.DoubleSide ? 0 : (turn > 0) !== flip ? 1 : -1, id, i);
    }
  }
  for (const w of ways) {
    const ask: Asked = { width: w.s1 - w.s0, height: w.y1 - w.y0, windows: [], drawn: w.drawn, led: w.led, swung: { s0: w.s0, s1: w.s1, y0: w.y0, y1: w.y1, a: w.a, clear: w.clear } };
    out.push((yield* fitting(ask, soup, new Soup(), null)).door);
  }
  return out;
}

export class View {
  readonly f: Axes; readonly plan: Plan;
  readonly from: number;
  readonly mid: number; readonly half: number;
  readonly clear: Box3A[];
  private ex: number; private ez: number;
  private N: Near = { d: 0, ox: 0, oz: 0 };
  private panes: Pane[];
  private pb = [Infinity, Infinity, -Infinity, -Infinity];

  constructor(f: Axes, holes: readonly Hole[], plan: Plan) {
    this.f = f; this.plan = plan;
    let s0 = Infinity, s1 = -Infinity, front = -Infinity;
    for (const h of holes) { s0 = Math.min(s0, h.s0); s1 = Math.max(s1, h.s1); front = Math.max(front, h.front); }
    this.mid = (s0 + s1) / 2; this.half = (s1 - s0) / 2;
    const inside = (a: number) => { const p = worldOf(f, a, this.mid, 1.2); return plan.holds(p.x, p.y, p.z); };
    let from = front + SKIN;
    if (inside(from + 0.25)) {
      let a = from + 0.25;
      while (a < from + PASSAGE && inside(a)) a += 0.1;
      if (a < from + PASSAGE) from = a + SKIN;
    }
    this.from = from;
    this.clear = holes.map((h) => ({ s0: h.s0 - 0.04, s1: h.s1 + 0.04, y0: Math.min(0, h.y0) + 0.12, y1: h.y1 + 0.03, a0: -Infinity, a1: Math.max(h.front + Math.max(LEAF, h.cut + 0.05), from + 0.3) }));
    const e = worldOf(f, from - 0.3, this.mid, 0);
    this.ex = e.x; this.ez = e.z;
    this.panes = plan.panes.filter((w) => {
      const dx = e.x - w.x, dz = e.z - w.z, a = dx * w.nx + dz * w.nz;
      return a < 0.5 && Math.hypot(dx, dz) < NEARBY && alongOf(f, w.x, w.z) > from - 3 && w.nx * f.nx + w.nz * f.nz > -0.2;
    });
    for (const w of this.panes) { const r = w.hw + 1, b = this.pb; b[0] = Math.min(b[0], w.x - r); b[1] = Math.min(b[1], w.z - r); b[2] = Math.max(b[2], w.x + r); b[3] = Math.max(b[3], w.z + r); }
  }

  keeps(x: number, y: number, z: number, nx: number, ny: number, nz: number, both: boolean, stand: boolean) {
    const N = this.N, P = this.plan;
    if (Math.abs(ny) > 0.8) {
      if (P.holds(x, y, z, ny < 0 && !both ? -0.2 : 0.3, ny > 0 && !both ? -0.2 : 0.25)) return false;
      return !(stand && P.near(x, y, z, N));
    }
    if (P.near(x, y, z, N, 0.2, 0.2)) {
      if (stand) return N.d > BEHIND_GLASS;
      if (N.d === 0) {
        const h = Math.hypot(nx, nz) || 1, ux = nx / h, uz = nz / h;
        const ahead = P.holds(x + ux * RIM, y, z + uz * RIM), back = P.holds(x - ux * RIM, y, z - uz * RIM);
        if (ahead === back) return false;
        const k = ahead ? -1 : 1;
        if (!both && k < 0) return false;
        if ((this.ex - x) * ux * k + (this.ez - z) * uz * k < 0.3) return false;
      }
    } else if (!this.panes.length) return true;
    return !this.veils(x, y, z, nx, nz);
  }

  veils(x: number, y: number, z: number, nx = 0, nz = 0) {
    const b = this.pb;
    if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) return false;
    const h = Math.hypot(nx, nz);
    for (const w of this.panes) {
      const dx = x - w.x, dz = z - w.z, a = dx * w.nx + dz * w.nz;
      if (a < -RIM || a > VEIL || Math.abs(y - w.y) > w.hh + 0.1) continue;
      if (h > 0.1 && Math.abs(nx * w.nx + nz * w.nz) < 0.6 * h) continue;
      if (Math.abs(dz * w.nx - dx * w.nz) < w.hw + 0.1) return true;
    }
    return false;
  }

  rear(t: Float64Array, A: Float64Array, level: boolean) {
    for (let k = 0; k < 3; k++) {
      if (A[k] >= this.from) continue;
      const x = t[k * 3], y = t[k * 3 + 1], z = t[k * 3 + 2];
      if (this.plan.near(x, y, z, this.N, level ? 0.6 : 0.3, 0.4) && this.N.d < 1) return false;
      for (let m = 0; m < 3; m++) if (A[m] >= this.from) for (let i = 1; i < 6; i++) {
        const w = i / 6;
        if (this.plan.near(x + (t[m * 3] - x) * w, y + (t[m * 3 + 1] - y) * w, z + (t[m * 3 + 2] - z) * w, this.N, 0.4, 0.4) && this.N.d < 0.8) return false;
      }
    }
    return true;
  }

  free(t: Float64Array) {
    const P = this.plan;
    if (Math.max(t[0], t[3], t[6]) < P.x0 || Math.min(t[0], t[3], t[6]) > P.x1 || Math.max(t[2], t[5], t[8]) < P.z0 || Math.min(t[2], t[5], t[8]) > P.z1) return true;
    for (let k = 0; k < 9; k += 3) {
      const m = (k + 3) % 9, dx = t[m] - t[k], dy = t[m + 1] - t[k + 1], dz = t[m + 2] - t[k + 2];
      const n = Math.min(60, Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.4)));
      for (let i = 0; i < n; i++) { const u = i / n; if (P.deep(t[k] + dx * u, t[k + 1] + dy * u, t[k + 2] + dz * u, RIM)) return false; }
    }
    const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
    const n = Math.min(16, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / 0.8));
    for (let i = 1; i < n; i++) for (let j = 1; i + j < n; j++) {
      const u = i / n, v = j / n;
      if (P.deep(t[0] + ux * u + vx * v, t[1] + uy * u + vy * v, t[2] + uz * u + vz * v, RIM)) return false;
    }
    return true;
  }
}

export function* find(pieces: readonly Piece[], G: View, most = Infinity): Steps<Found[]> {
  const out: Found[] = [], f = G.f, t = new Float64Array(9), A = new Float64Array(3), S = new Float64Array(3), Y = new Float64Array(3), from = G.from;
  let work = 0, total = 0;
  const reach = (b: THREE.Box3) => Math.max(alongOf(f, b.min.x, b.min.z), alongOf(f, b.max.x, b.min.z), alongOf(f, b.min.x, b.max.z), alongOf(f, b.max.x, b.max.z));
  for (const q of pieces) {
    const m = q.mesh, g = m.geometry, mat = m.material as THREE.MeshPhysicalNodeMaterial, im = m as THREE.InstancedMesh, name = nameOf(m);
    const stand = STAND.test(name) || STAND.test(m.name), leafy = !body(g) && (cutout(mat) || HANGS.test(name)), both = mat.side === THREE.DoubleSide || leafy;
    const gb = boxOf(g);
    if (im.isInstancedMesh) {
      if (!im.boundingBox) im.computeBoundingBox();
      if (reach(B.copy(im.boundingBox!).applyMatrix4(q.M)) < from) continue;
      const copies: number[] = [], box = new THREE.Box3(), c = gb.getCenter(new THREE.Vector3());
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, I); W.multiplyMatrices(q.M, I); V.copy(c).applyMatrix4(W);
        const a = alongOf(f, V.x, V.z);
        if (a < from || G.plan.holds(V.x, V.y, V.z, 0.2, 0.2)) continue;
        const s = asideOf(f, V.x, V.z), y = V.y - f.y;
        if (G.clear.some((C) => a < C.a1 && s > C.s0 && s < C.s1 && y > C.y0 && y < C.y1)) continue;
        B.copy(gb).applyMatrix4(W);
        let ok = true;
        for (let k = 0; k < 4 && ok; k++) ok = !G.plan.deep(k & 1 ? B.max.x : B.min.x, V.y, k & 2 ? B.max.z : B.min.z, RIM);
        if (!ok) continue;
        copies.push(i); box.union(B);
      }
      const tris = (copies.length * (g.index ? g.index.count : g.attributes.position.count)) / 3;
      if (copies.length) { out.push({ src: m, M: q.M, idx: null, copies, box, tris }); total += tris; }
      continue;
    }
    if (reach(B.copy(gb).applyMatrix4(q.M)) < from) continue;
    const read = reader(g, q.M), [src, i0s, i1s] = spanOf(q), turn = (q.M.determinant() < 0) !== (mat.side === THREE.BackSide) ? -1 : 1;
    let idx = new Uint32Array(1024), n = 0, can: boolean | undefined;
    const cuts = new Cuts();
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    const glow = GLOW.test(name) && seeThrough(mat);
    for (let i = i0s; i + 2 < i1s; i += 3) {
      if (++work > BATCH) { work = 0; yield; }
      const i0 = src ? src[i] : i, i1 = src ? src[i + 1] : i + 1, i2 = src ? src[i + 2] : i + 2;
      if (i0 === i1 || i1 === i2 || i0 === i2) continue;
      read(i0, t, 0); read(i1, t, 3); read(i2, t, 6);
      A[0] = (t[0] - f.x) * f.nx + (t[2] - f.z) * f.nz; A[1] = (t[3] - f.x) * f.nx + (t[5] - f.z) * f.nz; A[2] = (t[6] - f.x) * f.nx + (t[8] - f.z) * f.nz;
      const fore = Math.max(A[0], A[1], A[2]);
      if (fore < from) continue;
      const back = Math.min(A[0], A[1], A[2]);
      let ca = (A[0] + A[1] + A[2]) / 3, cut = false;
      const straddle = back < from - SLACK && fore > from + 0.1;
      if (!straddle && ca < from) continue;
      let cx = (t[0] + t[3] + t[6]) / 3, cy = (t[1] + t[4] + t[7]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
      const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-10) continue;
      nx *= turn / len; ny *= turn / len; nz *= turn / len;
      const level = Math.abs(ny) > 0.8;
      let u = t, whole = false;
      if (straddle) {
        whole = ca >= from && !stand && G.rear(t, A, level);
        if (!whole) {
          cut = fore - from > 0.5 && len > 1.5 && !stand && !leafy && (can ??= cuttable(g));
          if (!cut && ca < from) continue;
        }
      }
      if (cut) {
        u = part; cx = cy = cz = ca = 0;
        for (let k = 0; k < 3; k++) {
          D[k] = A[k] - from;
          const o = k * 3;
          if (A[k] >= from) { u[o] = t[o]; u[o + 1] = t[o + 1]; u[o + 2] = t[o + 2]; }
          else {
            const m = A[0] === fore ? 0 : A[1] === fore ? 1 : 2, w = (from - A[k]) / (fore - A[k]);
            for (let c = 0; c < 3; c++) u[o + c] = t[o + c] + (t[m * 3 + c] - t[o + c]) * w;
          }
          cx += u[o] / 3; cy += u[o + 1] / 3; cz += u[o + 2] / 3; ca += Math.max(A[k], from) / 3;
        }
      } else if (!whole && back < from - SLACK) {
        let hit = false;
        for (let k = 0; k < 3 && !hit; k++) if (A[k] < from) hit = G.plan.holds(t[k * 3], t[k * 3 + 1], t[k * 3 + 2], level ? 0.35 : 0.1, 0.2) || G.plan.holds((t[k * 3] + cx) / 2, (t[k * 3 + 1] + cy) / 2, (t[k * 3 + 2] + cz) / 2, level ? 0.35 : 0.1, 0.2);
        if (hit) continue;
      }
      if (back < from + 3.5) {
        for (let k = 0; k < 3; k++) { S[k] = (u[k * 3 + 2] - f.z) * f.nx - (u[k * 3] - f.x) * f.nz; Y[k] = u[k * 3 + 1] - f.y; }
        const cs = (S[0] + S[1] + S[2]) / 3, ch = cy - f.y, across = Math.abs(nx * f.nx + nz * f.nz) > 0.5;
        let gone = false;
        for (const C of G.clear) {
          if (back > C.a1) continue;
          const e = across ? 0 : 0.15, top = level ? 0.25 : e * 0.5;
          if (ca < C.a1 && cs > C.s0 + e && cs < C.s1 - e && ch > C.y0 && ch < C.y1 - top) { gone = true; break; }
          if (across && fore < C.a1 && crosses(S, Y, (C.s0 + C.s1) / 2, (C.y0 + C.y1) / 2)) { gone = true; break; }
        }
        if (gone) continue;
      }
      if (glow ? G.plan.holds(cx, cy, cz) : !G.keeps(cx, cy, cz, nx, ny, nz, both, stand)) continue;
      if (len > 0.5 && !glow && !G.free(u)) continue;
      if (cut) { cuts.add(i0, i1, i2, D); continue; }
      if (n + 3 > idx.length) { const more = new Uint32Array(idx.length * 2); more.set(idx); idx = more; }
      idx[n++] = i0; idx[n++] = i1; idx[n++] = i2;
      for (let k = 0; k < 9; k += 3) {
        const x = t[k], y = t[k + 1], z = t[k + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
    }
    if (n) {
      const box = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)).applyMatrix4(I.copy(q.M).invert());
      out.push({ src: m, M: q.M, idx: idx.slice(0, n), copies: null, box, tris: n / 3 });
      total += n / 3;
    }
    if (cuts.tris) { out.push({ src: m, M: q.M, idx: null, cut: cuts, copies: null, box: gb, tris: cuts.tris }); total += cuts.tris; }
  }
  return total > most ? yield* thin(out, G, most) : out;
}
const part = new Float64Array(9), D = new Float64Array(3);

function crosses(S: Float64Array, Y: Float64Array, s: number, y: number) {
  const a = (S[1] - S[0]) * (y - Y[0]) - (Y[1] - Y[0]) * (s - S[0]), b = (S[2] - S[1]) * (y - Y[1]) - (Y[2] - Y[1]) * (s - S[1]), c = (S[0] - S[2]) * (y - Y[2]) - (Y[0] - Y[2]) * (s - S[2]);
  return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
}

function* thin(all: Found[], G: View, most: number): Steps<Found[]> {
  const f = G.f, t = new Float64Array(9), BINS = 64, hist = new Float64Array(BINS), worth: Float32Array[] = [];
  const bin = (w: number) => Math.max(0, Math.min(BINS - 1, Math.floor((Math.log2(w + 1e-9) + 24) * 2)));
  for (const q of all) {
    const w = new Float32Array(q.idx ? q.tris : 0);
    worth.push(w);
    if (!q.idx) continue;
    const read = reader(q.src.geometry, q.M);
    for (let i = 0; i < q.tris; i++) {
      read(q.idx[i * 3], t, 0); read(q.idx[i * 3 + 1], t, 3); read(q.idx[i * 3 + 2], t, 6);
      const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
      const d2 = Math.max(16, (t[0] - f.x) ** 2 + (t[2] - f.z) ** 2);
      w[i] = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / d2;
      hist[bin(w[i])]++;
      if (i % BATCH === BATCH - 1) yield;
    }
  }
  let cut = BINS - 1, sum = all.reduce((n, q) => n + (q.idx ? 0 : q.tris), 0);
  while (cut > 0 && sum + hist[cut] <= most) sum += hist[cut--];
  return all.flatMap((q, k) => {
    if (!q.idx) return [q];
    const keep = q.idx.filter((_, i) => bin(worth[k][Math.floor(i / 3)]) > cut);
    return keep.length ? [{ ...q, idx: keep, tris: keep.length / 3 }] : [];
  });
}

const PATIENCE = 300;
const seen = new THREE.Frustum(), PM = new THREE.Matrix4(), SP = new THREE.Sphere();

export class Shown {
  readonly group = new THREE.Group();
  readonly of: object;
  readonly tris: number;
  private free: (() => void)[] = [];
  private twins: [THREE.Mesh, THREE.Mesh][] = [];
  private pace: Pacing | undefined;
  private cold: THREE.Mesh[] = [];
  private hushed = new Set<THREE.Mesh>();
  private since = 0;
  private on = false;
  private shade: THREE.Mesh | null = null;
  private redraw: () => void;

  constructor(of: object, found: readonly Found[], renderer?: object, shade: Shade | null = null, redraw: () => void = () => {}) {
    this.of = of; this.redraw = redraw;
    this.group.name = 'exit-shell'; this.group.userData.walkinExterior = true; this.group.matrixAutoUpdate = false; this.group.visible = false;
    const pace = (this.pace = renderer ? pacingOf(renderer) : undefined);
    let tris = 0;
    for (const q of found) {
      const s = q.src, g = s.geometry;
      let m: THREE.Mesh;
      if (q.copies) {
        const im = s as THREE.InstancedMesh, c = new THREE.InstancedMesh(g, s.material, q.copies.length), col = new THREE.Color();
        q.copies.forEach((i, k) => { im.getMatrixAt(i, I); c.setMatrixAt(k, I); if (im.instanceColor) { im.getColorAt(i, col); c.setColorAt(k, col); } });
        c.computeBoundingSphere(); c.computeBoundingBox();
        this.free.push(() => c.dispose());
        m = c;
      } else if (q.cut) {
        const b = cutGeometry(g, q.cut), mesh = (m = new THREE.Mesh(b, s.material));
        this.free.push(() => { mesh.dispose(); b.dispose(); });
      } else {
        const b = new THREE.BufferGeometry();
        for (const k of Object.keys(g.attributes)) b.setAttribute(k, g.attributes[k]);
        b.setIndex(new THREE.BufferAttribute(g.attributes.position.count > 65535 ? q.idx! : Uint16Array.from(q.idx!), 1));
        b.name = g.name; b.userData = g.userData.ranges || g.userData.saved ? { shared: true } : { ...g.userData, shared: true };
        b.boundingBox = q.box; b.boundingSphere = q.box.getBoundingSphere(new THREE.Sphere());
        m = new THREE.Mesh(b, s.material);
        this.free.push(() => freeOver(b, renderer));
      }
      m.name = s.name; m.receiveShadow = s.receiveShadow; m.castShadow = false; m.renderOrder = s.renderOrder; m.layers.mask = s.layers.mask;
      m.userData = { ...s.userData, noOcclude: true, walkinRest: true };
      m.matrixAutoUpdate = false; m.matrix.copy(q.M); m.matrixWorld.copy(q.M);
      m.raycast = () => {};
      if (pace?.pacing) {
        if (pace.drew(s)) pace.pass(m);
        else if (!q.copies) this.cold.push(m);
      }
      this.group.add(m); this.twins.push([m, s]);
      tris += q.tris;
    }
    this.tris = tris;
    if (shade) { const s = (this.shade = shadeMesh(shade)); s.visible = false; this.free.push(() => { s.removeFromParent(); s.geometry.dispose(); }); }
    if (this.cold.length) { this.since = pace!.frames; this.group.visible = true; this.lay(); }
  }

  get draws() { return this.twins.length; }
  get warming() { return this.cold.length > 0; }

  tend(cam?: THREE.Camera, now = false) {
    if (!this.cold.length) return;
    const p = this.pace!, over = now || p.frames - this.since > PATIENCE;
    if (now) for (const m of this.cold) p.pass(m);
    this.cold = this.cold.filter((m) => !over && !p.drew(m));
    if (cam && this.on && this.cold.length) seen.setFromProjectionMatrix(PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, (cam as Any).reversedDepth);
    for (const m of this.hushed) if (!this.cold.includes(m)) { unhush(m); this.hushed.delete(m); }
    for (const m of this.cold) {
      const hide = !this.on || (!!cam && !seen.intersectsSphere(SP.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrix)));
      if (hide === this.hushed.has(m)) continue;
      if (hide) { hushMesh(m); this.hushed.add(m); } else { unhush(m); this.hushed.delete(m); }
    }
    this.lay();
  }

  private lay() {
    this.group.visible = this.on || this.hushed.size > 0 || (!this.on && this.cold.length > 0);
    if (!this.on && !this.hushed.size) for (const m of this.cold) { hushMesh(m); this.hushed.add(m); }
    for (const [m] of this.twins) m.visible = this.on || this.hushed.has(m);
  }

  show(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (on) { for (const m of this.hushed) unhush(m); this.hushed.clear(); for (const [m, s] of this.twins) m.material = s.material; }
    this.lay();
    if (this.shade) { if (on && !this.shade.parent) this.group.parent?.add(this.shade); this.shade.visible = on; this.redraw(); }
  }

  dispose() {
    if (this.shade && this.on) this.redraw();
    this.group.removeFromParent();
    for (const f of this.free) f();
    this.free = []; this.twins = []; this.cold = []; this.hushed.clear(); this.group.clear();
  }
}
