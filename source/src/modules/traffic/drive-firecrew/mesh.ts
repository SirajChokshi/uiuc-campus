import * as THREE from 'three/webgpu';
import { NB } from '../../characters/rig.ts';

export type P3 = [number, number, number];
export type Bind = readonly number[];
export type Binder = Bind | ((p: P3) => Bind);

export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const one = (b: number): Bind => [b, 1, b, 0, b, 0];
export const two = (a: number, b: number, t: number): Bind => [a, 1 - t, b, t, a, 0];
export const FREE = NB;

export const FINISH = { cloth: 0, satin: 1, gloss: 2, metal: 3, tape: 4, rubber: 5, weave: 6, glow: 7 } as const;
export type Finish = keyof typeof FINISH;
const CELLS: [number, number, number][] = [[0.9, 0, 0], [0.55, 0, 0], [0.3, 0, 0], [0.38, 0.7, 0], [0.4, 0.2, 0.12], [0.6, 0, 0], [0.97, 0, 0], [0.4, 0, 0.4]];

let shared: THREE.MeshStandardNodeMaterial | null = null;
export function finish(): THREE.MeshStandardNodeMaterial {
  if (shared) return shared;
  const orm = new Uint8Array(CELLS.length * 4), lit = new Uint8Array(CELLS.length * 4);
  CELLS.forEach(([r, m, g], i) => { orm.set([255, r * 255, m * 255, 255], i * 4); lit.set([g * 255, g * 255, g * 255, 255], i * 4); });
  const tex = (d: Uint8Array) => { const t = new THREE.DataTexture(d, CELLS.length, 1); t.needsUpdate = true; return t; };
  const o = tex(orm);
  shared = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughnessMap: o, metalnessMap: o, roughness: 1, metalness: 1, emissiveMap: tex(lit), emissive: 0xfff4d8, emissiveIntensity: 0.5 });
  shared.userData.weather = 'moving';
  shared.name = 'crew-gear';
  return shared;
}

export const cell = (f: Finish): [number, number] => [(FINISH[f] + 0.5) / CELLS.length, 0.5];

export interface Paint { c: string; f?: Finish; k?: number }
type Ink = Paint | string;
const tint = new THREE.Color();

export interface Shape {
  n: number; pos: Float32Array; nrm: Float32Array; col: Float32Array; uv: Float32Array;
  bone: Uint8Array; w: Float32Array; index: Uint16Array;
  sets: { bone: Uint8Array; w: Float32Array; of: Uint16Array };
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export interface Sheet { wrap?: boolean;   inside?: P3 | ((p: P3) => P3); out?: P3; shade?: (u: number, v: number) => number }

export class Build {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; uv: number[] = []; bone: number[] = []; w: number[] = []; index: number[] = [];
  bind: Binder = one(0);
  q: number;
  constructor(q = 1) { this.q = q; }
  get n() { return this.pos.length / 3; }
  seg(n: number, least = 4) { return Math.max(least, Math.round(n * this.q)); }

  vert(p: P3, n: P3, ink: Ink, k = 1, bind: Binder = this.bind) {
    const P = typeof ink === 'string' ? { c: ink } : ink;
    tint.set(P.c).multiplyScalar((P.k ?? 1) * k);
    const b = typeof bind === 'function' ? bind(p) : bind, t = b[1] + b[3] + b[5] || 1;
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.col.push(tint.r, tint.g, tint.b);
    this.uv.push(...cell(P.f ?? 'cloth'));
    this.bone.push(b[0], b[2], b[4]); this.w.push(b[1] / t, b[3] / t, b[5] / t);
    return this.n - 1;
  }

  sheet(nu: number, nv: number | number[], f: (u: number, v: number) => P3, ink: Ink, o: Sheet = {}) {
    const vs = typeof nv === 'number' ? Array.from({ length: nv + 1 }, (_, j) => j / nv) : nv, R = vs.length - 1;
    const pts: P3[] = [];
    for (let j = 0; j <= R; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, vs[j]));
    const at = (i: number, j: number) => pts[clamp(j, 0, R) * (nu + 1) + (o.wrap ? (i + nu) % nu : clamp(i, 0, nu))];
    const N: P3[] = [];
    let vote = 0;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= nu; i++) {
      let a = sub(at(i + 1, j), at(i - 1, j));
      if (Math.hypot(...a) < 1e-7) { const jj = j === 0 ? 1 : j === R ? R - 1 : j; a = sub(at(i + 1, jj), at(i - 1, jj)); }
      const n = unit(cross(a, sub(at(i, j + 1), at(i, j - 1)))), p = at(i, j);
      const d = o.out ?? (o.inside ? sub(p, typeof o.inside === 'function' ? o.inside(p) : o.inside) : n);
      vote += n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
      N.push(n);
    }
    const flip = vote < 0, s = this.n;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= nu; i++) {
      const k = j * (nu + 1) + i, n = N[k];
      this.vert(pts[k], flip ? [-n[0], -n[1], -n[2]] : n, ink, o.shade?.(i / nu, vs[j]) ?? 1);
    }
    for (let j = 0; j < R; j++) for (let i = 0; i < nu; i++) {
      const a = s + j * (nu + 1) + i, c = a + nu + 1;
      if (flip) this.index.push(a, c, a + 1, a + 1, c, c + 1); else this.index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }

  blob(c: P3, r: P3, ink: Ink, e = 0.5, n = 12, turn?: (p: P3) => P3) {
    const sp = (x: number) => Math.sign(x) * Math.abs(x) ** e, mid = turn ? turn([0, 0, 0]) : c;
    this.sheet(this.seg(n, 6), this.seg(n * 0.6, 4), (u, v) => {
      const a = u * TAU, t = (v - 0.5) * Math.PI, k = sp(Math.cos(t));
      const p: P3 = [r[0] * k * sp(Math.sin(a)), r[1] * sp(Math.sin(t)), r[2] * k * sp(Math.cos(a))];
      return turn ? turn(p) : add(c, p);
    }, ink, { wrap: true, inside: mid });
  }

  tube(path: P3[], rad: number | ((v: number) => number | [number, number]), ink: Ink, n = 8, up: P3 = [0, 0, 1]) {
    const L = path.length - 1;
    const frames = path.map((_, i) => {
      const t = unit(sub(path[Math.min(i + 1, L)], path[Math.max(i - 1, 0)]));
      let x = cross(t, up);
      if (Math.hypot(...x) < 1e-4) x = cross(t, [1, 0, 0]);
      x = unit(x);
      return [x, cross(x, t)];
    });
    this.sheet(this.seg(n, 4), L, (u, v) => {
      const i = Math.round(v * L), r = typeof rad === 'number' ? rad : rad(v), [rx, ry] = typeof r === 'number' ? [r, r] : r;
      return add(add(path[i], frames[i][0], Math.cos(u * TAU) * rx), frames[i][1], Math.sin(u * TAU) * ry);
    }, ink, { wrap: true, inside: (p) => { let b = path[0], d = 1e9; for (const q of path) { const e = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (e < d) { d = e; b = q; } } return b; } });
  }

  lathe(o: P3, dir: P3, prof: [number, number][], ink: Ink, n = 14, crisp = true) {
    const t = unit(dir), x = unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), y = cross(x, t), seg = this.seg(n, 6);
    const pt = (a: number, r: number, u: number) => add(add(add(o, t, a), x, Math.cos(u * TAU) * r), y, Math.sin(u * TAU) * r);
    const mid = add(o, t, (prof[0][0] + prof[prof.length - 1][0]) / 2);
    if (!crisp) { this.sheet(seg, prof.length - 1, (u, v) => { const [a, r] = prof[Math.round(v * (prof.length - 1))]; return pt(a, r, u); }, ink, { wrap: true, inside: mid }); return; }
    for (let i = 0; i + 1 < prof.length; i++) {
      const [a0, r0] = prof[i], [a1, r1] = prof[i + 1];
      const da = a1 - a0, dr = r1 - r0, s = this.n;
      for (let j = 0; j < 2; j++) for (let k = 0; k <= seg; k++) {
        const u = k / seg, c = Math.cos(u * TAU), sn = Math.sin(u * TAU), rad = add([x[0] * c, x[1] * c, x[2] * c], y, sn);
        this.vert(pt(j ? a1 : a0, j ? r1 : r0, u), unit(add([rad[0] * da, rad[1] * da, rad[2] * da], t, -dr)), ink);
      }
      const A = this.at(s), B = this.at(s + 1), C = this.at(s + seg + 1), D = this.at(s + seg + 2);
      const f = cross(sub(r0 > 1e-6 ? B : D, A), sub(r0 > 1e-6 ? C : D, r0 > 1e-6 ? A : C)), g = cross(sub(D, A), sub(C, A)), h = r0 > 1e-6 ? f : g;
      const flip = h[0] * this.nrm[s * 3] + h[1] * this.nrm[s * 3 + 1] + h[2] * this.nrm[s * 3 + 2] < 0;
      for (let k = 0; k < seg; k++) { const a = s + k, c = a + seg + 1; if (flip) this.index.push(a, c, a + 1, a + 1, c, c + 1); else this.index.push(a, a + 1, c, a + 1, c + 1, c); }
    }
  }
  private at(i: number): P3 { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }

  box(c: P3, r: P3, ink: Ink, turn?: (p: P3) => P3) {
    const put = (p: P3) => (turn ? turn(p) : add(c, p)), o = put([0, 0, 0]);
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const a = (ax + 1) % 3, b = (ax + 2) % 3, s = this.n, d: P3 = [0, 0, 0];
      d[ax] = sg;
      const n = unit(sub(put(d), o));
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p: P3 = [0, 0, 0]; p[ax] = sg * r[ax]; p[a] = i * r[a]; p[b] = j * r[b]; this.vert(put(p), n, ink); }
      if (sg > 0) this.index.push(s, s + 1, s + 2, s, s + 2, s + 3); else this.index.push(s, s + 2, s + 1, s, s + 3, s + 2);
    }
  }

  done(): Shape {
    const ids = new Map<number, number>(), sb: number[] = [], sw: number[] = [], of = new Uint16Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const l = [0, 1, 2].map((k) => [this.bone[i * 3 + k], this.w[i * 3 + k]]).filter((e) => e[1] > 0.004);
      for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) if (l[b][0] === l[a][0]) { l[a][1] += l[b][1]; l.splice(b--, 1); }
      l.sort((a, b) => a[0] - b[0]);
      const q = l.map((e) => Math.round(e[1] * 40)), t = q.reduce((a, b) => a + b, 0) || 1;
      let key = 0;
      l.forEach((e, k) => { if (q[k]) key = key * 2048 + e[0] * 64 + q[k]; });
      let id = ids.get(key);
      if (id === undefined) {
        ids.set(key, (id = ids.size));
        for (let k = 0; k < 3; k++) { sb.push(l[k]?.[0] ?? 0); sw.push((q[k] ?? 0) / t); }
      }
      of[i] = id;
    }
    return { sets: { bone: Uint8Array.from(sb), w: Float32Array.from(sw), of }, n: this.n, pos: Float32Array.from(this.pos), nrm: Float32Array.from(this.nrm), col: Float32Array.from(this.col), uv: Float32Array.from(this.uv),
      bone: Uint8Array.from(this.bone), w: Float32Array.from(this.w), index: Uint16Array.from(this.index) };
  }
}

export const bones = () => new Float32Array((NB + 1) * 12);

export function matrices(row: ArrayLike<number>, o: number, M: Float32Array, k: number, yaw: number, lift: number) {
  const cs = Math.cos(yaw) * k, sn = Math.sin(yaw) * k;
  for (let b = 0; b < NB; b++, o += 8) {
    const x = row[o], y = row[o + 1], z = row[o + 2], w = row[o + 3], m = b * 12;
    const a0 = 1 - 2 * (y * y + z * z), a1 = 2 * (x * y - z * w), a2 = 2 * (x * z + y * w), a3 = row[o + 4];
    const c0 = 2 * (x * z - y * w), c1 = 2 * (y * z + x * w), c2 = 1 - 2 * (x * x + y * y), c3 = row[o + 6];
    M[m] = cs * a0 + sn * c0; M[m + 1] = cs * a1 + sn * c1; M[m + 2] = cs * a2 + sn * c2; M[m + 3] = cs * a3 + sn * c3;
    M[m + 4] = 2 * (x * y + z * w) * k; M[m + 5] = (1 - 2 * (x * x + z * z)) * k; M[m + 6] = 2 * (y * z - x * w) * k; M[m + 7] = row[o + 5] * k + lift;
    M[m + 8] = cs * c0 - sn * a0; M[m + 9] = cs * c1 - sn * a1; M[m + 10] = cs * c2 - sn * a2; M[m + 11] = cs * c3 - sn * a3;
  }
  return M;
}

export function put(M: Float32Array, b: number, T: THREE.Matrix4) {
  const e = T.elements, m = b * 12;
  M[m] = e[0]; M[m + 1] = e[4]; M[m + 2] = e[8]; M[m + 3] = e[12];
  M[m + 4] = e[1]; M[m + 5] = e[5]; M[m + 6] = e[9]; M[m + 7] = e[13];
  M[m + 8] = e[2]; M[m + 9] = e[6]; M[m + 10] = e[10]; M[m + 11] = e[14];
}

export class Skinned {
  readonly mesh: THREE.Mesh;
  readonly shape: Shape;
  private P: Float32Array; private N: Float32Array; private S: Float32Array;
  constructor(shape: Shape, name: string) {
    this.shape = shape;
    const g = new THREE.BufferGeometry();
    this.P = shape.pos.slice(); this.N = shape.nrm.slice(); this.S = new Float32Array((shape.sets.bone.length / 3) * 12);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(shape.col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(shape.uv, 2));
    g.setIndex(new THREE.BufferAttribute(shape.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1.6, -0.4, -1.6), new THREE.Vector3(1.6, 2.4, 1.6));
    this.mesh = new THREE.Mesh(g, finish());
    this.mesh.name = name; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false;
  }
  pose(M: Float32Array) {
    const { n, pos, nrm, sets: { bone, w, of } } = this.shape, P = this.P, N = this.N, S = this.S;
    for (let k = 0, o = 0; k < bone.length; k += 3, o += 12) {
      const a = bone[k] * 12, b = bone[k + 1] * 12, c = bone[k + 2] * 12, x = w[k], y = w[k + 1], z = w[k + 2];
      for (let i = 0; i < 12; i++) S[o + i] = M[a + i] * x + M[b + i] * y + M[c + i] * z;
    }
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const m = of[i] * 12, x = pos[j], y = pos[j + 1], z = pos[j + 2], a = nrm[j], b = nrm[j + 1], c = nrm[j + 2];
      P[j] = S[m] * x + S[m + 1] * y + S[m + 2] * z + S[m + 3];
      P[j + 1] = S[m + 4] * x + S[m + 5] * y + S[m + 6] * z + S[m + 7];
      P[j + 2] = S[m + 8] * x + S[m + 9] * y + S[m + 10] * z + S[m + 11];
      N[j] = S[m] * a + S[m + 1] * b + S[m + 2] * c;
      N[j + 1] = S[m + 4] * a + S[m + 5] * b + S[m + 6] * c;
      N[j + 2] = S[m + 8] * a + S[m + 9] * b + S[m + 10] * c;
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}
