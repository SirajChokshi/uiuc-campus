
import * as THREE from 'three/webgpu';
import type { FixAt, HeroFix } from '../fix.ts';
import { isCollider, isShadowNode } from '../shape.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export type Mat = THREE.MeshStandardMaterial;
export type V3 = [number, number, number];

export interface Face {
  mesh: THREE.Mesh;
  mat: Mat;
  p: V3[];
  c: V3;
  n: V3;
  area: number;
  col: V3;
  lo: number;
  hi: number;
}

export class Soup {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  get empty() { return !this.pos.length; }
  corner(p: ArrayLike<number>, n: ArrayLike<number>, u: number, v: number, c: ArrayLike<number>) {
    this.idx.push(this.vertex(p, n, u, v, c));
  }
  vertex(p: ArrayLike<number>, n: ArrayLike<number>, u: number, v: number, c: ArrayLike<number>) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v); this.col.push(c[0], c[1], c[2]);
    return this.pos.length / 3 - 1;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

export function meshesOf(scene: THREE.Object3D, name: RegExp) {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o !== scene && (isCollider(o.name) || isShadowNode(o.name))) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m.geometry?.attributes.position && name.test(m.material.name)) out.push(m);
    for (const c of o.children) walk(c);
  };
  scene.updateMatrixWorld(true);
  walk(scene);
  return out;
}

export function materialsOf(scene: THREE.Object3D, name: RegExp) {
  const out = new Set<Mat>();
  scene.traverse((o) => { const m = (o as THREE.Mesh).material as Mat | undefined; if (m && !Array.isArray(m) && name.test(m.name)) out.add(m); });
  return [...out];
}

export const onLevel = (level: number, edit: (scene: THREE.Object3D, at: FixAt) => void | Promise<void>): HeroFix['model'] => async (scene, at) => {
  if (at.level !== level) return;
  try { await edit(scene, at); } catch (e) { console.warn(`[heroes] ${at.id}: correction skipped`, e); }
};

const v3 = (a: Attr, i: number): V3 => [a.getX(i), a.getY(i), a.getZ(i)];

export type Take = (f: Face, nor: V3[], col: V3[]) => void;
export function take(meshes: THREE.Mesh[], pick: (f: Face) => Take | undefined | false | null) {
  const nm = new THREE.Matrix3(), t = new THREE.Vector3();
  let taken = 0;
  for (const mesh of meshes) {
    const g = mesh.geometry, P = g.attributes.position as Attr, N = g.attributes.normal as Attr | undefined, C = g.attributes.color as Attr | undefined, I = g.index;
    const count = (I ?? P).count, flip = mesh.matrixWorld.determinant() < 0, keep: number[] = [];
    nm.getNormalMatrix(mesh.matrixWorld);
    let any = false;
    for (let i = 0; i + 2 < count; i += 3) {
      const src = [0, 1, 2].map((k) => (I ? I.getX(i + k) : i + k)), id = flip ? [src[0], src[2], src[1]] : src;
      const p = id.map((k) => t.fromBufferAttribute(P, k).applyMatrix4(mesh.matrixWorld).toArray() as V3);
      const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2], bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz) || 1e-12;
      const f: Face = {
        mesh, mat: mesh.material as Mat, p, n: [nx / l, ny / l, nz / l], area: l / 2,
        c: [p[0][0] + (ax + bx) / 3, p[0][1] + (ay + by) / 3, p[0][2] + (az + bz) / 3],
        col: C ? v3(C, id[0]) : [1, 1, 1], lo: Math.min(p[0][1], p[1][1], p[2][1]), hi: Math.max(p[0][1], p[1][1], p[2][1]),
      };
      const to = pick(f);
      if (!to) { keep.push(src[0], src[1], src[2]); continue; }
      any = true; taken++;
      to(f, id.map((k) => (N ? (t.fromBufferAttribute(N, k).applyMatrix3(nm).normalize().toArray() as V3) : f.n)), id.map((k) => (C ? v3(C, k) : f.col)));
    }
    if (!any) continue;
    if (!keep.length) { mesh.removeFromParent(); continue; }
    const rest = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) rest.setAttribute(k, a);
    rest.setIndex(keep);
    mesh.geometry = rest;
  }
  return taken;
}

export function put(scene: THREE.Object3D, soup: Soup, mat: Mat) {
  if (soup.empty) return;
  const m = new THREE.Mesh(soup.geometry(), mat);
  m.name = mat.name;
  scene.add(m);
}

export function lay(soup: Soup, size: number, tint: (c: V3, f: Face) => V3, shift = 0): Take {
  return (f, nor, col) => {
    const flat = Math.abs(f.n[1]) > 0.7, h = Math.hypot(f.n[0], f.n[2]) || 1, tx = f.n[2] / h, tz = -f.n[0] / h;
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = f.p[k];
      soup.corner(f.p[k], nor[k], (flat ? x : x * tx + z * tz) / size, (flat ? z : shift - y) / size, tint(col[k], f));
    }
  };
}


export function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function noise(size: number, cells: number, rnd: () => number) {
  const g = Float32Array.from({ length: cells * cells }, rnd), out = new Float32Array(size * size), k = cells / size;
  for (let y = 0; y < size; y++) {
    const fy = y * k, y0 = Math.floor(fy), y1 = (y0 + 1) % cells; let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = x * k, x0 = Math.floor(fx), x1 = (x0 + 1) % cells; let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
      out[y * size + x] = a + (b - a) * tx + (c - a + (a - b + d - c) * tx) * ty;
    }
  }
  return out;
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
const encode = (v: number) => byte(v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

async function texture(px: Uint8ClampedArray<ArrayBuffer>, w: number, h: number, srgb: boolean, name: string) {
  let t: THREE.Texture;
  if (typeof createImageBitmap === 'function' && typeof ImageData === 'function') t = new THREE.Texture(await createImageBitmap(new ImageData(px, w, h), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  else t = new THREE.DataTexture(new Uint8Array(px.buffer), w, h);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.name = name;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface Painted { color: Uint8ClampedArray<ArrayBuffer>; normal: Uint8ClampedArray<ArrayBuffer>; size: number }

function pack(lum: Float32Array, warm: Float32Array | null, height: Float32Array, size: number, gain: number, depth: number): Painted {
  let mean = 0; for (const v of lum) mean += v; mean /= lum.length;
  const color = new Uint8ClampedArray(size * size * 4), normal = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = i * 4, l = (lum[i] / mean) * gain, w = warm ? warm[i] : 0;
    color[o] = encode(l * (1 + w)); color[o + 1] = encode(l); color[o + 2] = encode(l * (1 - w * 1.5)); color[o + 3] = 255;
    const dx = (height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)]) * depth;
    const dy = (height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]) * depth;
    const k = 1 / Math.hypot(dx, dy, 1);
    normal[o] = byte(0.5 - dx * k * 0.5); normal[o + 1] = byte(0.5 + dy * k * 0.5); normal[o + 2] = byte(0.5 + k * 0.5); normal[o + 3] = 255;
  }
  return { color, normal, size };
}

export const GAIN = 0.6;

export interface Courses {
    rows: number;
    per: number;
    rough: number;
    joint: number;
  seed: number;
}

export function paintCourses({ rows, per, rough, joint, seed }: Courses, size = 512): Painted {
  const rnd = random(seed), n = size * size, lum = new Float32Array(n), warm = new Float32Array(n), height = new Float32Array(n);
  const broad = noise(size, 8, rnd), mid = noise(size, 32, rnd), fine = noise(size, 128, rnd), s = size / 512;
  const cuts = (count: number, vary: number) => {
    const w = Array.from({ length: count }, () => 1 + (rnd() - 0.5) * vary), sum = w.reduce((a, b) => a + b, 0);
    let at = 0; return w.map((v) => { const a = at; at += (v / sum) * size; return [a, at]; });
  };
  const bands = cuts(rows, rough * 0.9);
  bands.forEach(([y0, y1], r) => {
    const off = Math.floor(((r % 2) * 0.5 + (rnd() - 0.5) * rough) * (size / per) + size);
    for (const [x0, x1] of cuts(per + (rough > 0.3 ? Math.floor(rnd() * 3) - 1 : 0), 0.3 + rough)) {
      const tone = 1 + (rnd() - 0.5) * (0.16 + rough * 0.22), hue = (rnd() - 0.5) * 0.06, lift = rnd() * rough, tilt = (rnd() - 0.5) * rough;
      for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) {
        const i = y * size + ((x + off) % size);
        const e = Math.min(x - x0 + 0.5, x1 - x - 0.5, y - y0 + 0.5, y1 - y - 0.5) / s + (mid[i] - 0.5) * rough * 5;
        const bevel = 2 + rough * 7, face = Math.max(0, Math.min(1, (e - joint) / bevel));
        const grain = (broad[i] - 0.5) * 0.12 + (mid[i] - 0.5) * (0.08 + rough * 0.3) + (fine[i] - 0.5) * (0.06 + rough * 0.25);
        const fy = (y - y0) / (y1 - y0), fx = (x - x0) / (x1 - x0);
        const shade = (0.5 - fy) * (0.06 + rough * 0.3) + (0.5 - fx) * tilt * 0.3;
        const edge = 0.8 + 0.2 * face;
        lum[i] = e < joint ? 0.5 : tone * edge * (1 + grain + shade);
        warm[i] = hue;
        height[i] = face * (0.6 + lift * 0.4 + grain * 1.2);
      }
    }
  });
  return pack(lum, warm, height, size, GAIN, (1.5 + rough * 3) * s);
}

export function paintClump(seed: number, size = 256) {
  const rnd = random(seed), n = size * size, lum = new Float32Array(n).fill(0.5), warm = new Float32Array(n), alpha = new Uint8Array(n), s = size / 256;
  const spots = Array.from({ length: 14 }, (_, k) => { const a = rnd() * Math.PI * 2, d = k ? 0.1 + rnd() * 0.24 : 0; return [0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, 0.07 + rnd() * 0.07, 0.7 + rnd() * 0.6]; });
  for (let k = 0; k < 1700; k++) {
    const [sx, sy, sr, sl] = spots[Math.floor((k / 1700) * spots.length)], a0 = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * sr, up = (k % 121) / 121;
    const cx = (sx + Math.cos(a0) * d) * size, cy = (sy + Math.sin(a0) * d) * size;
    const len = (5 + rnd() * 5) * s, wid = len * 0.55, a = rnd() * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), r = Math.ceil(len);
    const tone = sl * (0.55 + up * 0.6) * (1.25 - cy / size * 0.6) * (0.7 + rnd() * 0.6), hue = (rnd() - 0.4) * 0.35;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const u = (dx * ca + dy * sa) / len, v = (-dx * sa + dy * ca) / wid, q = u * u + v * v, x = Math.floor(cx) + dx, y = Math.floor(cy) + dy;
      if (q > 1 || x < 2 || y < 2 || x >= size - 2 || y >= size - 2) continue;
      const i = y * size + x; lum[i] = tone * (1 - 0.3 * q); warm[i] = hue; alpha[i] = 255;
    }
  }
  let mean = 0, cnt = 0; for (let i = 0; i < n; i++) if (alpha[i]) { mean += lum[i]; cnt++; }
  mean /= cnt;
  const px = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const l = (lum[i] / mean) * GAIN; px[i * 4] = encode(l * (1 + warm[i])); px[i * 4 + 1] = encode(l); px[i * 4 + 2] = encode(l * (1 - warm[i])); px[i * 4 + 3] = alpha[i]; }
  return px;
}

export async function leaves(name: string, albedo: V3, seed = 5): Promise<Mat> {
  const m = new THREE.MeshStandardMaterial({ name, vertexColors: true, roughness: 0.9, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide });
  m.map = await texture(paintClump(seed), 256, 256, true, name);
  m.map.wrapS = m.map.wrapT = THREE.ClampToEdgeWrapping;
  m.userData = { foliage: true, keep_backface_normal: true };
  m.color.setRGB(albedo[0] / GAIN, albedo[1] / GAIN, albedo[2] / GAIN);
  return m;
}

export function crown(soup: Soup, c: THREE.Vector3, h: THREE.Vector3, count: number, seed: number) {
  const rnd = random(seed), o = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  const size = Math.max(h.x, h.z) * (count > 40 ? 0.36 : 0.5);
  for (let k = 0; k < count; k++) {
    const y = 1 - (2 * (k + 0.5)) / count, a = k * 2.39996 + rnd() * 0.4, r = Math.sqrt(1 - y * y), d = k % 4 === 3 ? 0.4 : 0.6 + rnd() * 0.28;
    o.set(Math.cos(a) * r, y * 0.9 + 0.05, Math.sin(a) * r);
    p.set(c.x + o.x * h.x * d, c.y + o.y * h.y * d, c.z + o.z * h.z * d);
    n.set(o.x + (rnd() - 0.5) * 1.3, o.y * 0.6 + (rnd() - 0.5) * 0.8, o.z + (rnd() - 0.5) * 1.3).normalize();
    t.set(0, 1, 0).cross(n); if (t.lengthSq() < 0.01) t.set(1, 0, 0); t.normalize(); b.crossVectors(n, t);
    const s = size * (0.8 + rnd() * 0.4), flip = rnd() < 0.5;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      q.copy(p).addScaledVector(t, i * s).addScaledVector(b, j * s);
      const w = new THREE.Vector3((q.x - c.x) / h.x, (q.y - c.y) / h.y, (q.z - c.z) / h.z);
      const lit = (0.5 + 0.6 * Math.max(0, Math.min(1, w.y * 0.6 + 0.55))) * (d < 0.5 ? 0.55 : 1);
      w.normalize();
      soup.corner([q.x, q.y, q.z], [w.x, w.y, w.z], (flip ? -i : i) * 0.5 + 0.5, 0.5 - j * 0.5, [lit, lit, lit]);
    }
  }
}

export async function painted(name: string, p: Painted, albedo: V3, relief = 1): Promise<Mat> {
  const m = new THREE.MeshStandardMaterial({ name, vertexColors: true, roughness: 0.92, metalness: 0 });
  m.map = await texture(p.color, p.size, p.size, true, name);
  m.normalMap = await texture(p.normal, p.size, p.size, false, `${name}_n`);
  m.normalScale.set(relief, -relief);
  m.color.setRGB(albedo[0] / GAIN, albedo[1] / GAIN, albedo[2] / GAIN);
  return m;
}

export const linear = (hex: number): V3 => new THREE.Color(hex).toArray() as V3;


export function quad(soup: Soup, p: V3[], c: V3, uv: number[][] = p.map(([x, y, z]) => [(x + z) / 1.2, -y / 1.2])) {
  const [a, b, d] = [p[0], p[1], p[3]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n = new THREE.Vector3(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]).normalize().toArray();
  const at = soup.pos.length / 3;
  for (let k = 0; k < 4; k++) soup.vertex(p[k], n, uv[k][0], uv[k][1], c);
  soup.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
}

export function bar(soup: Soup, a: V3, b: V3, w: number, c: V3) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize();
  const s = (Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).cross(d).normalize().multiplyScalar(w / 2);
  const t = d.clone().cross(s);
  const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => s.clone().multiplyScalar(i).addScaledVector(t, j));
  for (let k = 0; k < 4; k++) {
    const o = ring[k], q = ring[(k + 1) % 4], at = (e: THREE.Vector3, r: THREE.Vector3) => e.clone().add(r).toArray() as V3;
    quad(soup, [at(A, o), at(A, q), at(B, q), at(B, o)], c);
  }
}

export function join(scene: THREE.Object3D, soup: Soup, like: THREE.Mesh | undefined) {
  if (!like || soup.empty) return;
  const m = new THREE.Mesh(soup.geometry(), like.material);
  m.name = like.name;
  scene.add(m);
}

const GLYPHS: Record<string, string> = {
  L: '01 00 a0', A: '00 51 a0|23 83', W: '01 20 51 80 a1', B: '00 01 81 a0.75 50.5 00.5|50.5 a0.25 80 00',
  U: '01 00.2 20 80 a0.2 a1', I: '51 50|21 81|20 80', D: '00 01 61 a0.7 a0.3 60 00', N: '00 01 a0 a1', G: 'a0.8 81 21 00.8 00.2 20 80 a0.2 a0.45 60.45',
  C: 'a0.8 81 21 00.8 00.2 20 80 a0.2', E: 'a1 01 00 a0|00.5 80.5', F: 'a1 01 00|00.5 80.5', H: '01 00|a1 a0|00.5 a0.5', M: '00 01 50.4 a1 a0',
  O: '20 00.2 00.8 21 81 a0.8 a0.2 80 20', R: '00 01 81 a0.8 a0.65 80.5 00.5|50.5 a0', S: 'a0.85 81 21 00.85 00.65 20.5 80.5 a0.35 a0.15 80 20 00.15',
  T: '01 a1|51 50', Y: '01 50.5 a1|50.5 50',
  J: '81 80.2 60 20 00.2', K: '01 00|a1 00.4|30.6 a0', P: '00 01 81 a0.8 a0.65 80.5 00.5', V: '01 50 a1', Z: '01 a1 00 a0',
};
const point = (s: string): [number, number] => [parseInt(s[0], 16) / 10, +s.slice(1)];

export type Plane = (u: number, v: number, out: number) => V3;
export const wall = (x: number, y: number, z: number, nx: number, nz: number): Plane => (u, v, o) => [x + nz * u + nx * o, y + v, z - nx * u + nz * o];
export function inscribe(trim: Soup, at: Plane, text: string, width: number, height: number, c: V3) {
  const pitch = width / text.length, w = pitch * 0.62, t = height * 0.09;
  [...text].forEach((ch, i) => {
    for (const line of GLYPHS[ch]?.split('|') ?? []) {
      const pts = line.split(' ').map(point).map(([x, y]) => [-width / 2 + i * pitch + (pitch - w) / 2 + x * w, y * height]);
      for (let k = 1; k < pts.length; k++) {
        const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], l = Math.hypot(x1 - x0, y1 - y0), ex = ((x0 - x1) / l) * t, ey = ((y0 - y1) / l) * t;
        quad(trim, [at(x0 + ex - ey, y0 + ey + ex, 0.012), at(x1 - ex - ey, y1 - ey + ex, 0.012), at(x1 - ex + ey, y1 - ey - ex, 0.012), at(x0 + ex + ey, y0 + ey - ex, 0.012)], c);
      }
    }
  });
}


export const byRevision = (edits: Record<string, (scene: THREE.Object3D, at: FixAt) => void | Promise<void>>): HeroFix => ({
  revisions: Object.keys(edits),
  model: onLevel(1, (scene, at) => edits[String(at.revision)]?.(scene, at)),
});

export const scale = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
export const near = (a: number, b: number, e = 0.012) => Math.abs(a - b) < e;

export function edge(f: Face): { at: Plane; len: number } | null {
  const top = f.p.filter((p) => near(p[1], f.hi)), h = Math.hypot(f.n[0], f.n[2]);
  if (top.length !== 2 || h < 0.5) return null;
  const nx = f.n[0] / h, nz = f.n[2] / h, [a, b] = (top[1][0] - top[0][0]) * nz - (top[1][2] - top[0][2]) * nx > 0 ? top : [top[1], top[0]];
  return { at: wall(a[0], f.hi, a[2], nx, nz), len: Math.hypot(b[0] - a[0], b[2] - a[2]) };
}

export const rect = (s: Soup, at: Plane, l: number, r: number, y0: number, y1: number, o: number, c: V3) => quad(s, [at(l, y0, o), at(r, y0, o), at(r, y1, o), at(l, y1, o)], c);

export function block(s: Soup, at: Plane, l: number, r: number, y0: number, y1: number, d: number, c: V3, side = scale(c, 0.8)) {
  rect(s, at, l, r, y0, y1, d, c);
  quad(s, [at(l, y0, 0), at(r, y0, 0), at(r, y0, d), at(l, y0, d)], side);
  quad(s, [at(l, y0, 0), at(l, y0, d), at(l, y1, d), at(l, y1, 0)], side);
  quad(s, [at(r, y0, d), at(r, y0, 0), at(r, y1, 0), at(r, y1, d)], side);
}
