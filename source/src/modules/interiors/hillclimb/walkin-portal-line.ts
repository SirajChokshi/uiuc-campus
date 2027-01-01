
import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { piece, readable, type Attr, type Corner } from './walkin-leaf-cut.ts';
import { underOf, type Under } from './walkin-dh-open-foot.ts';
import { glazedSides } from './walkin-bay.ts';
import { opened, openings } from './walkin-dh-turner.ts';
import { pave, staysInside, transom, type Finish } from './walkin-dh-polish-pave.ts';
import type { Fitted } from './walkin-portal-fit.ts';
import { worldOf, type Axes } from './walkin-portal-scan.ts';
import { Depths, INNER, Soup, gather, has, median, placed, plain, reaches, worldBox, type Region, type Src } from './walkin-sill-probe.ts';

const OUT = 0.01, PAST = 0.04;
const UNDER = 0.004;
const STEP = 0.6;

const ODD = /emissive|sign|poster|art|print|pic|letter|decal|screen|menu|neon|logo|mirror|notice|vinyl|plant|leaf|foliage|light|lamp|glow|glass|exit|mural|board/i;
const MATS = /(^|_)(door)?mat($|_)|rug|entmat|doormat|fabric|cloth|goods|food|trim/i;
export const FLOOR = /floor|tile|terrazzo|conc|stone|plank|boards|mosaic|pave|granite|marble|slate|carpet/i;
export const WALL = /wall|plaster|paint|brick|stone|conc|drywall|stucco|panel|block|tile/i;
export const ROOF = /ceil|plaster|paint|soffit|acoustic|tile|drywall/i;
const MIXED = /props|atlas|kit|misc|furn|detail|metal|steel|alu|chrome|inox|clutter|door|frame/i;

export interface Face { p: number[][]; n: number[] }

export function facesOf(F: Pick<Fitted, 'door' | 'inner' | 'way'> & Partial<Pick<Fitted, 'windows'>>, rise = 0): { floor: Face[]; walls: Face[]; roof: Face[] } {
  const D = F.door, W = F.way, a0 = D.back - PAST, a1 = D.front + PAST;
  const s0 = D.s0 - OUT, s1 = D.s1 + OUT, y1 = D.y1 + OUT;
  const most = Math.min(STEP, (D.front - D.back) * 0.35), b = W.y0 - UNDER, f = b + Math.max(-most, Math.min(most, rise)), low = Math.min(b, f, D.y0) - OUT;
  const q = (n: number[], ...p: number[][]): Face => ({ n, p });
  const floor = [q([0, 1, 0], [s0, b, a0], [s1, b, a0], [s1, f, D.front], [s0, f, D.front]), q([0, 1, 0], [s0, f, D.front], [s1, f, D.front], [s1, f, a1], [s0, f, a1])];
  if (f > low + 0.05) floor.push(q([0, 0, 1], [s0, low, a1], [s1, low, a1], [s1, f, a1], [s0, f, a1]));
  const [l, r, up] = glazedSides({ door: D, windows: F.windows ?? [] });
  const walls = [...(l ? [] : [q([1, 0, 0], [s0, low, a0], [s0, low, a1], [s0, y1, a1], [s0, y1, a0])]), ...(r ? [] : [q([-1, 0, 0], [s1, low, a0], [s1, low, a1], [s1, y1, a1], [s1, y1, a0])])];
  const roof = up ? [] : [q([0, -1, 0], [s0, y1, a0], [s1, y1, a0], [s1, y1, a1], [s0, y1, a1])];
  const a = D.back - 0.01;
  if (!l && W.s0 - s0 > 0.03) walls.push(q([0, 0, 1], [s0, low, a], [W.s0, low, a], [W.s0, y1, a], [s0, y1, a]));
  if (!r && s1 - W.s1 > 0.03) walls.push(q([0, 0, 1], [W.s1, low, a], [s1, low, a], [s1, y1, a], [W.s1, y1, a]));
  if (!up && y1 - W.y1 > 0.03) walls.push(q([0, 0, 1], [W.s0, W.y1, a], [W.s1, W.y1, a], [W.s1, y1, a], [W.s0, y1, a]));
  return { floor, walls, roof };
}

export function lends(m: THREE.Mesh) {
  const mat = m.material as THREE.MeshStandardMaterial;
  if (!mat.isMeshStandardMaterial || mat.transparent || mat.alphaTest > 0 || ODD.test(mat.name) || m.userData.glazing || m.userData.walkinSill || m.name === 'casters' || m.name === 'contact') return false;
  if (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05 && mat.emissiveIntensity > 0) return false;
  const g = m.geometry;
  return readable(g) && !!g.attributes.normal && g.attributes.position.array instanceof Float32Array && g.groups.length <= 1;
}

export function donor(S: Soup, D: Depths, like: RegExp, take: (c: number) => boolean = () => true): number {
  const by = new Map<number, number>(), each = new Map<number, number>();
  for (let c = 0; c < D.tri.length; c++) {
    const t = D.tri[c];
    if (t < 0 || !take(c)) continue;
    const n = (S.srcs[S.src[t]].mesh.material as THREE.Material).name, w = MATS.test(n) ? 0.02 : like.test(n) ? 4 : MIXED.test(n) ? 0.1 : 1;
    by.set(S.src[t], (by.get(S.src[t]) ?? 0) + w); each.set(t, (each.get(t) ?? 0) + w);
  }
  let src = -1, bw = 0, best = -1;
  for (const [s, w] of by) if (w > bw) { bw = w; src = s; }
  bw = 0;
  for (const [t, w] of each) if (S.src[t] === src && w > bw) { bw = w; best = t; }
  return best;
}

const v3 = (f: Axes, p: readonly number[]) => { const w = worldOf(f, p[2], p[0], p[1]); return new THREE.Vector3(w.x, w.y, w.z); };

export function wear(S: Soup, t: number, f: Axes, faces: readonly Face[], name: string): { mesh: THREE.Mesh; src: THREE.Mesh } | null {
  if (t < 0 || !faces.length) return null;
  const { mesh: src, M } = S.srcs[S.src[t]], g = src.geometry, at = S.at[t], ix = g.index?.array;
  const ids = [0, 1, 2].map((k) => (ix ? ix[at + k] : at + k));
  const D = [0, 3, 6].map((k) => v3(f, [S.t[t * 9 + k], S.t[t * 9 + k + 1], S.t[t * 9 + k + 2]]));
  const e1 = D[1].clone().sub(D[0]), e2 = D[2].clone().sub(D[0]), dn = e1.clone().cross(e2).normalize();
  const U = g.attributes.uv as Attr | undefined, map = (src.material as THREE.MeshStandardMaterial).map ?? (src.material as THREE.MeshStandardMaterial).normalMap;
  const tiled = !!U && U.array instanceof Float32Array && !!map && map.wrapS === THREE.RepeatWrapping && map.wrapT === THREE.RepeatWrapping && !map.channel;
  const axes = (n: THREE.Vector3) => {
    const up = Math.abs(n.y) > 0.7 ? new THREE.Vector3(f.nx, 0, f.nz) : new THREE.Vector3(0, 1, 0);
    const x = new THREE.Vector3().crossVectors(up, n).normalize();
    return [x, new THREE.Vector3().crossVectors(n, x).normalize()];
  };
  let lay: ((x: number, y: number) => [number, number]) | null = null;
  if (tiled) {
    const [X, Y] = axes(dn), p = e1.dot(X), q = e1.dot(Y), r = e2.dot(X), s = e2.dot(Y), det = p * s - r * q;
    if (Math.abs(det) > 1e-6) {
      const u0 = U!.getX(ids[0]), v0 = U!.getY(ids[0]), du1 = U!.getX(ids[1]) - u0, dv1 = U!.getY(ids[1]) - v0, du2 = U!.getX(ids[2]) - u0, dv2 = U!.getY(ids[2]) - v0;
      lay = (x, y) => { const a = (s * x - r * y) / det, b = (p * y - q * x) / det; return [u0 + a * du1 + b * du2, v0 + a * dv1 + b * dv2]; };
    }
  }
  const inv = M.clone().invert(), N = new THREE.Matrix3().getNormalMatrix(inv), flip = M.determinant() < 0;
  const corners: Corner[] = [], pos: THREE.Vector3[] = [], nor: THREE.Vector3[] = [], tex: [number, number][] = [];
  const o = new THREE.Vector3(f.x, f.y, f.z);
  for (const F of faces) {
    const P = F.p.map((p) => v3(f, p)), want = new THREE.Vector3(f.nx * F.n[2] - f.nz * F.n[0], F.n[1], f.nz * F.n[2] + f.nx * F.n[0]);
    const n = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0])).normalize();
    if (n.dot(want) < 0) { P.reverse(); n.negate(); }
    const [X, Y] = axes(n), ln = n.clone().applyMatrix3(N).normalize();
    for (const c of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      const b = c === 1 || c === 2 ? 0.36 : 0.3, d = c >= 2 ? 0.36 : 0.3;
      corners.push({ t: at / 3, w: [1 - b - d, b, d] });
      pos.push(P[c].clone().applyMatrix4(inv)); nor.push(ln);
      if (lay) { const r = P[c].clone().sub(o); tex.push(lay(r.dot(X), r.dot(Y))); }
    }
  }
  const geo = piece(g, [], corners), A = geo.attributes.position as Attr, B = geo.attributes.normal as Attr, V = geo.attributes.uv as Attr | undefined;
  pos.forEach((p, i) => { A.setXYZ(i, p.x, p.y, p.z); B.setXYZ(i, nor[i].x, nor[i].y, nor[i].z); });
  if (V) tex.forEach((q, i) => V.setXY(i, q[0], q[1]));
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, src.material);
  m.name = `walkin-line:${name}`;
  m.userData = { walkinSill: true, walkinRest: true, noOcclude: true };
  m.castShadow = false; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder; m.layers.mask = src.layers.mask;
  m.raycast = () => {};
  m.matrixAutoUpdate = false;
  if (src.matrixAutoUpdate) src.updateMatrix();
  m.matrix.copy(src.matrix);
  return { mesh: m, src };
}

type Part = { mesh: THREE.Mesh; src: THREE.Mesh; own?: boolean };

export class Lining {
  private parts: Part[];
  private on = false;
  readonly foot: number;
  constructor(parts: Part[], foot = 0) { this.parts = parts; this.foot = foot; }
  get meshes() { return this.parts.map((p) => p.mesh); }
  join(o: Lining) { this.parts.push(...o.parts); o.parts = []; return this; }
  get shown() { return this.on; }
  set(on: boolean) {
    if (on === this.on) return;
    this.on = on && this.parts.every((p) => !!p.src.parent);
    for (const { mesh, src, own } of this.parts) {
      if (this.on) { if (!own) mesh.material = src.material; src.parent!.add(mesh); mesh.updateMatrixWorld(true); } else mesh.removeFromParent();
    }
  }
  dispose() { this.set(false); for (const p of this.parts) p.mesh.geometry.dispose(); this.parts = []; }
}

export function* lining(inner: readonly THREE.Mesh[], f: Axes, F: Fitted, ground: number, skip: (m: THREE.Mesh) => boolean = () => false, under?: Under, finish?: Finish): Steps<Lining | null> {
  const D = F.door, W = F.way, mid = (W.s0 + W.s1) / 2, a = F.inner;
  const R: Region = [mid - 5, W.y0 - 0.5, a - 6, mid + 5, W.y1 + 3, a + 0.2], box = worldBox(f, R), list: Src[] = [];
  for (const m of inner) {
    if (skip(m) || !plain(m) || !lends(m)) continue;
    const M = placed(m);
    if (reaches(m, M, box)) list.push({ mesh: m, kind: INNER, M });
  }
  const S = new Soup();
  yield* gather(S, list, f, R);
  if (!S.n) return null;
  const fl = new Depths(1, 0, 2, mid - 2, mid + 2, a - 5, a - 0.3, 0.2).paint(S, 1, W.y0 - 0.3, W.y0 + 0.25, undefined, 0.8);
  const floor = donor(S, fl, FLOOR);
  yield;
  const left = new Depths(0, 2, 1, a - 5, a - 0.2, W.y0 + 0.4, W.y1 - 0.2, 0.2).paint(S, 1, mid - 5, W.s0 + 0.1, undefined, 0.8);
  const right = new Depths(0, 2, 1, a - 5, a - 0.2, W.y0 + 0.4, W.y1 - 0.2, 0.2).paint(S, -1, W.s1 - 0.1, mid + 5, undefined, 0.8);
  const both = new Depths(0, 2, 1, 0, left.tri.length * 2, 0, 1, 1);
  both.tri.set(left.tri); both.tri.set(right.tri, left.tri.length);
  let wall = donor(S, both, WALL);
  if (wall < 0) wall = donor(S, new Depths(2, 0, 1, mid - 4, mid + 4, W.y0 + 0.4, W.y1 + 1, 0.2).paint(S, 1, a - 6, a + 0.2, undefined, 0.8), WALL);
  yield;
  const over = finish && F.leaved && !F.framed ? transom(W, a, F.head) : [];
  const panel = () => (over.length ? pave(f, over, finish!.frame(), S.srcs[S.src[wall >= 0 ? wall : floor >= 0 ? floor : 0]].mesh, 'over', 0.8) : null);
  if (under?.flush) {
    const p = under.built ? null : wear(S, floor >= 0 ? floor : wall, f, underOf(D, W.y0, under, { floor: [], walls: [], roof: [] }).floor, 'under');
    const got: (Part | null)[] = [p, panel()].filter((q) => !!q);
    return got.length ? new Lining(got as Part[], under.foot) : null;
  }
  const up = new Depths(1, 0, 2, mid - 1.5, mid + 1.5, a - 3, a - 0.3, 0.2).paint(S, -1, W.y1 - 0.1, W.y1 + 3, undefined, 0.8);
  const roof = donor(S, up, ROOF);
  const any = wall >= 0 ? wall : floor >= 0 ? floor : roof;
  if (any < 0) return null;
  const near = median(Array.from(fl.d));
  const rise = Number.isFinite(ground) ? ground - W.y0 : 0;
  const y0 = has(near) && Math.abs(near - W.y0) < 0.1 ? near : W.y0, G = facesOf({ ...F, way: { ...W, y0 } }, Math.abs(rise) < 0.04 || under?.level ? 0 : rise);
  const Q = under ? underOf(D, y0, under, G) : G;
  if (F.framed) { Q.walls = []; Q.roof = []; }
  if (Q.walls.some((q) => q.n[2] > 0.5) && (F.head ?? 0) <= W.y1 + 0.01) try { Q.walls = opened(Q.walls, yield* openings(inner, f, D, W, a), D.back - 0.01); } catch (e) { console.warn('[walkin] portal glazing', e); }
  const from = S.srcs[S.src[floor >= 0 ? floor : any]].mesh, fm = from.material as THREE.MeshStandardMaterial;
  const paved = finish && Q.floor.length && (floor < 0 || staysInside(`${fm.name} ${fm.map?.name.split('/').pop() ?? ''}`)) ? pave(f, Q.floor, finish.paving(), from, 'floor') : null;
  const parts: (Part | null)[] = [...(Q.floor.length ? [paved ?? wear(S, floor >= 0 ? floor : any, f, Q.floor, 'floor')] : []), ...(Q.walls.length ? [wear(S, any, f, Q.walls, 'walls')] : []), ...(Q.roof.length ? [wear(S, roof >= 0 ? roof : any, f, Q.roof, 'roof')] : []), ...(over.length ? [panel()] : [])];
  if (parts.some((p) => !p)) { for (const p of parts) p?.mesh.geometry.dispose(); return null; }
  return new Lining(parts as Part[], under ? under.foot : Q.floor[0].p[2][1]);
}
