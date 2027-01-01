
import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../../../core/matrices.ts';
import { CONTACT, contactMaterial, type Layered } from '../hero-layers.ts';
import { calibrateLit, lit, type Look } from '../hero-light.ts';
import { evenOut } from '../seamless/uniform.ts';
import type { Face, P3 } from './walkin-dh-look-shape.ts';
import { facingOf as facing, toned, toneOf, tones } from './walkin-dh-polish-shade.ts';
import { cornersOf, tinted, type Donor, type Mat } from './walkin-dh-look-survey.ts';
import { piece, type Attr, type Corner } from './walkin-leaf-cut.ts';
import { toWorld, type Frame } from './walkin-sill-probe.ts';

type Any = any;

interface V { p: P3; n: P3; k: number; e: number; slot: Face['slot'] }

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function triangles(faces: readonly Face[]): V[][] {
  const out: V[][] = [];
  for (const F of faces) {
    const many = Array.isArray(F.n[0]);
    const v = F.p.map((p, i): V => ({ p, n: (many ? F.n[i] : F.n) as P3, k: F.k?.[i] ?? 1, e: F.e?.[i] ?? 0, slot: F.slot }));
    for (let i = 1; i + 1 < v.length; i++) {
      const c = cross(sub(v[i].p, v[0].p), sub(v[i + 1].p, v[0].p));
      if (dot(c, c) < 1e-14) continue;
      const n: P3 = [v[0].n[0] + v[i].n[0] + v[i + 1].n[0], v[0].n[1] + v[i].n[1] + v[i + 1].n[1], v[0].n[2] + v[i].n[2] + v[i + 1].n[2]];
      out.push(dot(c, n) > 0 ? [v[0], v[i + 1], v[i]] : [v[0], v[i], v[i + 1]]);
    }
  }
  return out;
}

export function divide(faces: readonly Face[], a: number): { out: Face[]; in: Face[] } {
  const out: Face[] = [], inn: Face[] = [];
  for (const F of faces) {
    const lo = Math.min(...F.p.map((p) => p[2])), hi = Math.max(...F.p.map((p) => p[2]));
    if (lo >= a - 1e-4) { out.push(F); continue; }
    if (hi <= a + 1e-4) { inn.push(F); continue; }
    const many = Array.isArray(F.n[0]);
    const v = F.p.map((p, i): V => ({ p, n: (many ? F.n[i] : F.n) as P3, k: F.k?.[i] ?? 1, e: F.e?.[i] ?? 0, slot: F.slot }));
    for (const [side, into] of [[1, out], [-1, inn]] as const) {
      const r: V[] = [];
      for (let i = 0; i < v.length; i++) {
        const A = v[i], B = v[(i + 1) % v.length], da = (A.p[2] - a) * side, db = (B.p[2] - a) * side;
        if (da >= 0) r.push(A);
        if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
          const t = da / (da - db), mix = (x: P3, y: P3): P3 => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
          r.push({ p: mix(A.p, B.p), n: unit(mix(A.n, B.n)), k: A.k + (B.k - A.k) * t, e: A.e + (B.e - A.e) * t, slot: F.slot });
        }
      }
      if (r.length >= 3) into.push({ slot: F.slot, p: r.map((q) => q.p), n: many ? r.map((q) => q.n) : (F.n as P3), k: F.k && r.map((q) => q.k), e: F.e && r.map((q) => q.e) });
    }
  }
  return { out, in: inn };
}


const P = (d: Donor, t: number, c: number): P3 => { const o = t * 9 + c * 3, T = d.S.t; return [T[o], T[o + 1], T[o + 2]]; };
const verts = (d: Donor, t: number) => { const src = d.S.srcs[d.S.src[t]]; return { g: src.mesh.geometry, at: d.S.at[t], v: cornersOf(src.mesh.geometry, d.S.at[t]) }; };

export function laying(d: Donor): ((p: P3, n: P3) => [number, number]) | null {
  const U = d.g.attributes.uv as Attr | undefined;
  if (!U || !d.tiled) return null;
  let t = d.t, most = 0;
  for (const q of d.near) {
    if (d.S.src[q] !== d.S.src[d.t]) continue;
    const c = cross(sub(P(d, q, 1), P(d, q, 0)), sub(P(d, q, 2), P(d, q, 0))), a = dot(c, c);
    if (a > most) { most = a; t = q; }
  }
  const { v } = verts(d, t), o = P(d, t, 0), e1 = sub(P(d, t, 1), o), e2 = sub(P(d, t, 2), o), dn = unit(cross(e1, e2));
  const [i, j] = d.ax === 1 ? [0, 2] : d.ax === 0 ? [2, 1] : [0, 1];
  const det = e1[i] * e2[j] - e2[i] * e1[j];
  if (Math.abs(det) < 1e-8) return null;
  const u0 = U.getX(v[0]), v0 = U.getY(v[0]), du1 = U.getX(v[1]) - u0, dv1 = U.getY(v[1]) - v0, du2 = U.getX(v[2]) - u0, dv2 = U.getY(v[2]) - v0;
  const at = (x: number, y: number): [number, number] => {
    const a = (e2[j] * x - e2[i] * y) / det, b = (e1[i] * y - e1[j] * x) / det;
    return [u0 + a * du1 + b * du2, v0 + a * dv1 + b * dv2];
  };
  const q = at(1, 0), r = at(0, 1), s1 = Math.hypot(q[0] - u0, q[1] - v0), s2 = Math.hypot(r[0] - u0, r[1] - v0);
  if (!(s1 > 0.02 && s1 < 50 && s2 > 0.02 && s2 < 50)) return null;
  return (p, n) => {
    const w = sub(p, o), facing = Math.abs(dot(n, dn));
    if (facing > 0.7) return at(w[i], w[j]);
    const h = w[d.ax], m = Math.hypot(n[i], n[j]) || 1, sg = d.ax === 1 ? -1 : 1;
    return at(w[i] + (sg * h * n[i]) / m, w[j] + (sg * h * n[j]) / m);
  };
}

export class Light {
  private d: Donor; private i: number; private j: number;
  private tris: number[];
  private memo = new Map<string, Corner>();
  private pull: (p: P3) => P3;
  constructor(d: Donor, pull: (p: P3) => P3 = (p) => p) {
    this.d = d; this.pull = pull;
    [this.i, this.j] = d.ax === 1 ? [0, 2] : d.ax === 0 ? [2, 1] : [0, 1];
    this.tris = d.near.filter((t) => d.S.src[t] === d.S.src[d.t]);
    if (this.tris.length > 600) { const k = Math.ceil(this.tris.length / 600); this.tris = this.tris.filter((_, n) => n % k === 0); }
  }
  at(p: P3): Corner {
    const q = this.pull(p), x = Math.round(q[this.i] * 10) / 10, y = Math.round(q[this.j] * 10) / 10, key = `${x},${y}`;
    let c = this.memo.get(key);
    if (c) return c;
    const T = this.d.S.t, i = this.i, j = this.j;
    let best = this.d.t, bd = Infinity, w: [number, number, number] = [1 / 3, 1 / 3, 1 / 3];
    for (const t of this.tris) {
      const o = t * 9, ax = T[o + i], ay = T[o + j], bx = T[o + 3 + i] - ax, by = T[o + 3 + j] - ay, cx = T[o + 6 + i] - ax, cy = T[o + 6 + j] - ay;
      const det = bx * cy - cx * by;
      if (Math.abs(det) < 1e-9) continue;
      let u = ((x - ax) * cy - cx * (y - ay)) / det, v = (bx * (y - ay) - (x - ax) * by) / det;
      if (u >= 0 && v >= 0 && u + v <= 1) { best = t; w = [1 - u - v, u, v]; bd = 0; break; }
      u = Math.max(0, u); v = Math.max(0, v);
      if (u + v > 1) { const s = u + v; u /= s; v /= s; }
      const dd = Math.hypot(ax + u * bx + v * cx - x, ay + u * by + v * cy - y);
      if (dd < bd) { bd = dd; best = t; w = [1 - u - v, u, v]; }
    }
    const k = bd > 0 ? 0.9 : 0.98;
    c = { t: this.d.S.at[best] / 3, w: [w[0] * k + (1 - k) / 3, w[1] * k + (1 - k) / 3, w[2] * k + (1 - k) / 3] };
    this.memo.set(key, c);
    return c;
  }
}

const baked = (m: Mat) => { const l = m.look?.layers; return l ? l.from !== 'around' : !!m.lightMap || !!m.look?.vertex; };
const BAKES = ['bakelight', 'skylight', 'nightlight'];


function dress(m: THREE.Mesh, name: string) {
  m.name = `walkin-steps:${name}`;
  m.userData = { walkinSteps: true, walkinSill: true, walkinRest: true, walkinLook: true, noOcclude: true };
  m.raycast = () => {};
  return m;
}

const world = (f: Frame, p: P3, out = new THREE.Vector3()) => { const w = toWorld(f, p[0], p[1], p[2]); return out.set(w.x, w.y, w.z); };
const turn = (f: Frame, n: P3, out = new THREE.Vector3()) => out.set(f.nx * n[2] - f.nz * n[0], n[1], f.nz * n[2] + f.nx * n[0]);

export interface Made { mesh: THREE.Mesh;   src?: THREE.Mesh; own?: THREE.Material; outdoors?: boolean }

export function wear(d: Donor, f: Frame, faces: readonly Face[], light: Light, name: string, carry = false): Made & { bare: readonly Face[] } {
  const tris = triangles(faces), g = d.g, mat = d.mat;
  const lay = laying(d), own = baked(mat);
  const inv = d.M.clone().invert(), N = new THREE.Matrix3().getNormalMatrix(inv), flip = d.M.determinant() < 0;
  const C = g.attributes.color as Attr | undefined, tints = !!C && tinted(mat);
  const bakes = BAKES.filter((k) => g.attributes[k] && g.attributes[k].array instanceof Float32Array);
  const { v: home } = verts(d, d.t);
  const corners: Corner[] = [], list: V[] = [];
  for (const t of tris) for (const q of flip ? [t[0], t[2], t[1]] : t) { corners.push(light.at(q.p)); list.push(q); }
  const geo = piece(g, [], corners);
  const A = geo.attributes.position as Attr, B = geo.attributes.normal as Attr, U = geo.attributes.uv as Attr | undefined, K = geo.attributes.color as Attr | undefined;
  const wide = !!U && U.array instanceof Float32Array;
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const tone = C ? [0, 1, 2].map((c) => (C.getComponent(home[0], c) + C.getComponent(home[1], c) + C.getComponent(home[2], c)) / 3) : [1, 1, 1];
  const T = geo.attributes.tangent as Attr | undefined;
  const bare = own && !tints && !bakes.length, copy = carry && bare && !C ? toned(d.mesh.material as THREE.Material) : null;
  if (copy) tones(geo, list.map((q) => toneOf(q.slot, q.n, q.k, d.ax)));
  list.forEach((q, i) => {
    world(f, q.p, p).applyMatrix4(inv); A.setXYZ(i, p.x, p.y, p.z);
    turn(f, q.n, n).applyMatrix3(N).normalize(); B.setXYZ(i, n.x, n.y, n.z);
    if (T) { const t = new THREE.Vector3().crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), n).normalize(); T.setXYZ(i, t.x, t.y, t.z); }
    if (U && lay && wide) { const [u, v] = lay(q.p, q.n); U.setXY(i, u, v); }
    const k = !own ? 0.4 + 0.6 * q.k : carry ? toneOf(q.slot, q.n, q.k, d.ax) : Math.min(1.2, q.k * facing(q.n, d.ax));
    if (tints && K) for (let c = 0; c < 3; c++) K.setComponent(i, c, Math.min(K.normalized ? 1 : 4, tone[c] * k));
    else for (const b of bakes) { const L = geo.attributes[b] as Attr; for (let c = 0; c < 3; c++) L.setComponent(i, c, L.getComponent(i, c) * k); }
  });
  if (U && lay && !wide) {
    const uv = new Float32Array(list.length * 2);
    list.forEach((q, i) => uv.set(lay(q.p, q.n), i * 2));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const src = d.mesh, m = dress(new THREE.Mesh(geo, copy ?? src.material), name);
  m.receiveShadow = src.receiveShadow; m.castShadow = false; m.renderOrder = src.renderOrder; m.layers.mask = src.layers.mask;
  m.matrixAutoUpdate = false;
  if (src.matrixAutoUpdate) src.updateMatrix();
  m.matrix.copy(src.matrix);
  return copy ? { mesh: m, src, own: copy, bare: [] } : { mesh: m, src, bare: bare ? faces : [] };
}


export interface Stuff {
  color: THREE.Color; rough: number; metal: number;
  map?: THREE.Texture | null; normal?: THREE.Texture | null; orm?: THREE.Texture | null;
  scale?: [number, number];
}

const uvOf = (p: P3, n: P3, s: [number, number]): [number, number] => {
  const ax = Math.abs(n[1]) > 0.7 ? 1 : Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2;
  return ax === 1 ? [p[0] * s[0], p[2] * s[1]] : ax === 0 ? [p[2] * s[0], p[1] * s[1]] : [p[0] * s[0], p[1] * s[1]];
};

export function litLike(base: THREE.MeshStandardMaterial, like: Mat | null, look: Look | null): THREE.Material {
  const L = like?.look ?? look;
  if (!L) { const m = new THREE.MeshStandardNodeMaterial(); (m as THREE.Material).copy(base); m.userData.weather = false; return m; }
  const layers = L.layers as Layered | undefined;
  const m = lit(base, { fill: L.fill, shade: L.shade, vertex: L.vertex, layers: layers && { ...layers } }) as unknown as Mat;
  if (like) {
    if (like.heroFill !== undefined) m.heroFill = like.heroFill;
    if (like.heroGain) calibrateLit(m, like.heroGain.x, like.heroGain.y, like.heroSky ?? null);
    if (like.heroTint && m.heroTint) m.heroTint.set(0, like.heroTint.y);
    if ((like as Any).heroNight) (m as Any).heroNight = (like as Any).heroNight;
    m.lightMap = like.lightMap; m.lightMapIntensity = like.lightMapIntensity;
  }
  return m;
}

function join(g: THREE.BufferGeometry, mat: THREE.Material) {
  const probe = new THREE.Mesh(g, mat);
  evenOut([probe]);
  if (probe.geometry !== g) for (const [k, a] of Object.entries(probe.geometry.attributes)) g.setAttribute(k, a);
}

export function own(f: Frame, parts: { faces: readonly Face[]; stuff: Stuff }[], d: Donor | null, light: Light | null, look: Look | null, name: string, even = false): Made | null {
  const first = parts.find((q) => q.faces.length)?.stuff;
  if (!first) return null;
  const like = d?.mat ?? null, l = like?.look?.layers as Layered | undefined, has = baked(like ?? ({} as Mat));
  const ch = l ? (l.from === 'map' ? l.channel : -1) : like?.lightMap ? like.lightMap.channel : -1;
  const base = new THREE.MeshStandardMaterial({ name: `walkin-steps-${name}`, color: 0xffffff, roughness: first.rough, metalness: first.metal, vertexColors: true });
  if (ch !== 0) {
    base.map = first.map ?? null; base.normalMap = first.normal ?? null;
    if (first.orm) { base.roughnessMap = base.metalnessMap = first.orm; base.roughness = 1; base.metalness = 1; }
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], cs: Corner[] = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), s = first.scale ?? [1, 1];
  for (const { faces, stuff } of parts) for (const t of triangles(faces)) for (const q of t) {
    world(f, q.p, p); turn(f, q.n, n);
    pos.push(p.x - f.x, p.y - f.y, p.z - f.z); nor.push(n.x, n.y, n.z);
    uv.push(...uvOf(q.p, q.n, s));
    const k = has ? toneOf(q.slot, q.n, q.k, d!.ax) : q.k;
    col.push(Math.min(1, stuff.color.r * k), Math.min(1, stuff.color.g * k), Math.min(1, stuff.color.b * k));
    if (light) cs.push(light.at(q.p));
  }
  const g = new THREE.BufferGeometry(), count = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (d && light) {
    const read = (name: string, size: number) => {
      const A = d.g.attributes[name] as Attr | undefined;
      if (!A) return null;
      const out = new Float32Array(count * size);
      cs.forEach((c, i) => { const v = cornersOf(d.g, c.t * 3); for (let k = 0; k < size; k++) { const kk = Math.min(k, A.itemSize - 1); out[i * size + k] = A.getComponent(v[0], kk) * c.w[0] + A.getComponent(v[1], kk) * c.w[1] + A.getComponent(v[2], kk) * c.w[2]; } });
      return new THREE.BufferAttribute(out, size);
    };
    if (ch >= 0) { const key = ch ? `uv${ch}` : 'uv', a = read(key, 2); if (a) g.setAttribute(key, a); }
    for (const b of BAKES) { const a = read(b, 3); if (a) g.setAttribute(b, a); }
  }
  g.computeBoundingBox(); g.computeBoundingSphere();
  const mat = litLike(base, like, look) as Mat;
  if (l?.even) {
    mat.look = { ...mat.look!, layers: { ...l, even: false } };
    join(g, mat);
  } else if (even && l) join(g, mat);
  if (!mat.vertexColors && !mat.look?.layers?.even) { mat.color.copy(first.color); }
  const m = dress(new THREE.Mesh(g, mat), name);
  m.castShadow = false; m.receiveShadow = d ? d.mesh.receiveShadow : !!look?.layers?.sun || !look?.shade;
  if (d) { m.layers.mask = d.mesh.layers.mask; m.renderOrder = d.mesh.renderOrder; }
  return { mesh: m, own: mat };
}

export function shared(f: Frame, faces: readonly Face[], mat: THREE.Material, name: string, tint?: THREE.Color): Made {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], p = new THREE.Vector3(), n = new THREE.Vector3();
  const c = tint ?? new THREE.Color(1, 1, 1);
  for (const t of triangles(faces)) for (const q of t) {
    world(f, q.p, p); turn(f, q.n, n);
    pos.push(p.x - f.x, p.y - f.y, p.z - f.z); nor.push(n.x, n.y, n.z); uv.push(...uvOf(q.p, q.n, [1, 1]));
    const k = 1 - (1 - q.k) * 0.6;
    col.push(c.r * k, c.g * k, c.b * k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const m = dress(new THREE.Mesh(g, mat), name);
  m.castShadow = true; m.receiveShadow = true;
  return { mesh: m };
}

let shadeMat: THREE.Material | null = null;
const fade = (k: number) => { const t = 0.5 - Math.sin(Math.asin(1 - 2 * Math.sqrt(Math.max(0, Math.min(1, k)))) / 3); return -0.15 + (CONTACT + 0.15) * t; };

export function shading(f: Frame, shades: readonly Face[], bare: readonly Face[], ax = 1): Made | null {
  const pos: number[] = [], uv: number[] = [], edge: number[] = [], p = new THREE.Vector3();
  const put = (q: V, dist: number, strength: number, off: number) => {
    world(f, [q.p[0] + q.n[0] * off, q.p[1] + q.n[1] * off, q.p[2] + q.n[2] * off], p);
    pos.push(p.x - f.x, p.y - f.y, p.z - f.z); uv.push(dist, 0); edge.push(0, 100, strength);
  };
  for (const t of triangles(shades)) for (const q of t) put(q, -0.05 + q.e * (CONTACT + 0.05), q.k, 0);
  for (const F of bare) {
    const n = (Array.isArray(F.n[0]) ? F.n[0] : F.n) as P3, dir = facing(n, ax);
    if (!F.k && dir > 0.97) continue;
    for (const t of triangles([F])) for (const q of t) put(q, fade(Math.max(0, 1 - q.k * dir) / 0.6), 0.6, 0.002);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const m = dress(new THREE.Mesh(g, (shadeMat ??= contactMaterial())), 'shade');
  m.renderOrder = -1; m.castShadow = m.receiveShadow = false;
  return { mesh: m };
}

export function settle(m: Made, f: Frame, src?: THREE.Mesh) {
  const g = m.mesh.geometry, M = new THREE.Matrix4().makeTranslation(f.x, f.y, f.z);
  m.mesh.matrix.identity(); m.mesh.matrixAutoUpdate = true; wakeMatrix(m.mesh); m.mesh.position.set(0, 0, 0);
  if (!src) { g.translate(f.x, f.y, f.z); g.computeBoundingBox(); g.computeBoundingSphere(); return m; }
  if (src.matrixAutoUpdate) src.updateMatrix();
  const W = new THREE.Matrix4();
  for (let o: THREE.Object3D | null = src; o; o = o.parent) W.premultiply(o.matrixAutoUpdate ? new THREE.Matrix4().compose(o.position, o.quaternion, o.scale) : o.matrix);
  const flip = W.determinant() < 0;
  g.applyMatrix4(M.premultiply(W.invert()));
  if (flip) for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) for (let i = 0; i + 2 < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) {
    const v = a.getComponent(i + 1, c); a.setComponent(i + 1, c, a.getComponent(i + 2, c)); a.setComponent(i + 2, c, v);
  }
  g.computeBoundingBox(); g.computeBoundingSphere();
  m.mesh.matrixAutoUpdate = false; m.mesh.matrix.copy(src.matrix);
  m.src = src;
  return m;
}
