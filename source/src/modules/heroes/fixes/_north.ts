import * as THREE from 'three/webgpu';
import { courses, sheet } from '../int-landmarks/painter.ts';

export type Std = THREE.MeshStandardMaterial;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function meshesOf(scene: THREE.Object3D, name: RegExp): THREE.Mesh<THREE.BufferGeometry, Std>[] {
  const out: THREE.Mesh<THREE.BufferGeometry, Std>[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh<THREE.BufferGeometry, Std>;
    if (m.isMesh && !Array.isArray(m.material) && m.material?.color && m.geometry?.attributes.position && name.test(m.material.name)) out.push(m);
  });
  return out;
}

export const materialsOf = (scene: THREE.Object3D, name: RegExp) => [...new Set(meshesOf(scene, name).map((m) => m.material))];

export function squeezeUVs(mesh: THREE.Mesh, box: [number, number, number, number]) {
  const src = mesh.geometry, U = src.attributes.uv as Attr | undefined;
  if (!U?.count) return;
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < U.count; i++) { const u = U.getX(i), v = U.getY(i); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const su = (box[2] - box[0]) / (u1 - u0 || 1), sv = (box[3] - box[1]) / (v1 - v0 || 1), d = new Float32Array(U.count * 2);
  for (let i = 0; i < U.count; i++) { d[i * 2] = box[0] + (U.getX(i) - u0) * su; d[i * 2 + 1] = box[1] + (U.getY(i) - v0) * sv; }
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
  g.setIndex(src.index);
  g.setAttribute('uv', new THREE.BufferAttribute(d, 2));
  mesh.geometry = g;
}

export type V3 = [number, number, number];
export interface Face { p: V3[]; c: V3; n: V3; col: V3; uv: [number, number]; area: number }

export class Faces {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = [];
  get empty() { return !this.pos.length; }
  corner(p: V3, n: V3, u: number, v: number, c: V3) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v); this.col.push(c[0], c[1], c[2]); }
  addTo(scene: THREE.Object3D, mat: THREE.Material) {
    if (this.empty) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.Mesh(g, mat); m.name = mat.name; scene.add(m);
  }
}

export const onLevel = (level: number, edit: (scene: THREE.Object3D) => void | Promise<void>) => async (scene: THREE.Object3D, at: { id: string; level: number }) => {
  if (at.level !== level) return;
  try { scene.updateMatrixWorld(true); await edit(scene); } catch (e) { console.warn(`[heroes] ${at.id}: correction skipped`, e); }
};

const v3 = (a: Attr, i: number): V3 => [a.getX(i), a.getY(i), a.getZ(i)];

export function move(meshes: THREE.Mesh[], into: Faces, size: number, pick: (f: Face) => boolean, tint: (c: V3, f: Face) => V3 = (c) => c) {
  const t = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const mesh of meshes) {
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) continue;
    const g = mesh.geometry, P = g.attributes.position as Attr, N = g.attributes.normal as Attr | undefined, C = g.attributes.color as Attr | undefined, U = g.attributes.uv as Attr | undefined, I = g.index;
    const count = (I ?? P).count, flip = mesh.matrixWorld.determinant() < 0, keep: number[] = [];
    nm.getNormalMatrix(mesh.matrixWorld);
    let any = false;
    const M = mesh.matrixWorld;
    const at = (k: number): V3 => { t.fromBufferAttribute(P, k).applyMatrix4(M); return [t.x, t.y, t.z]; };
    for (let i = 0; i + 2 < count; i += 3) {
      const s0 = I ? I.getX(i) : i, s1 = I ? I.getX(i + 1) : i + 1, s2 = I ? I.getX(i + 2) : i + 2;
      const i1 = flip ? s2 : s1, i2 = flip ? s1 : s2;
      const p0 = at(s0), p1 = at(i1), p2 = at(i2);
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, l = Math.hypot(cx, cy, cz) || 1e-12;
      const f: Face = {
        p: [p0, p1, p2], n: [cx / l, cy / l, cz / l], area: l / 2, c: [(p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3, (p0[2] + p1[2] + p2[2]) / 3], col: C ? v3(C, s0) : [1, 1, 1],
        uv: U ? [(U.getX(s0) + U.getX(i1) + U.getX(i2)) / 3, (U.getY(s0) + U.getY(i1) + U.getY(i2)) / 3] : [0, 0],
      };
      if (!pick(f)) { keep.push(s0, s1, s2); continue; }
      any = true;
      const flat = Math.abs(f.n[1]) > 0.7, h = Math.hypot(f.n[0], f.n[2]) || 1, tx = f.n[2] / h, tz = -f.n[0] / h;
      [s0, i1, i2].forEach((k, j) => {
        const q = f.p[j], [x, y, z] = q;
        into.corner(q, N ? (t.fromBufferAttribute(N, k).applyMatrix3(nm).normalize().toArray() as V3) : f.n, (flat ? x : x * tx + z * tz) / size, (flat ? z : -y) / size, tint(C ? v3(C, k) : f.col, f));
      });
    }
    if (!any) continue;
    if (!keep.length) { mesh.removeFromParent(); continue; }
    const rest = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) rest.setAttribute(k, a);
    rest.setIndex(keep);
    mesh.geometry = rest;
  }
}

const GAIN = 0.6;

async function texture(px: Uint8ClampedArray<ArrayBuffer>, size: number, srgb: boolean, name: string, high = size) {
  const t = typeof createImageBitmap === 'function' && typeof ImageData === 'function'
    ? new THREE.Texture(await createImageBitmap(new ImageData(px, size, high), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    : new THREE.DataTexture(new Uint8Array(px.buffer), size, high);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.name = name;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface Bond {
    rows: number; per: number;
    bond?: number;
    joint?: number;
    dark?: number;
    vary?: number; grain?: number;
  seed?: number; roughness?: number; relief?: number; px?: number;   ties?: [number, number];
}

export async function coursed(name: string, albedo: V3, { rows, per, bond = 0.5, joint = 1.5, dark = 0.55, vary = 0.12, grain = 0.1, seed = 7, roughness = 0.9, relief = 1, px = 512, ties }: Bond): Promise<Std> {
  const size = typeof createImageBitmap === 'function' ? px : 64;
  const [color, normal] = await courses({ size, rows, per, bond, joint, dark, vary, grain, seed, gain: GAIN, ties });
  const m = new THREE.MeshStandardMaterial({ name, vertexColors: true, roughness, metalness: 0 });
  m.map = await texture(color, size, true, name);
  m.normalMap = await texture(normal, size, false, `${name}_n`);
  m.normalScale.set(relief, -relief);
  m.color.setRGB(albedo[0] / GAIN, albedo[1] / GAIN, albedo[2] / GAIN);
  return m;
}

export const linear = (hex: number) => new THREE.Color(hex).toArray() as V3;

export function resurface(meshes: THREE.Mesh[], mat: THREE.Material, su: number, sv: number) {
  for (const mesh of meshes) {
    const src = mesh.geometry, U = src.attributes.uv as Attr | undefined;
    if (!U) continue;
    const g = new THREE.BufferGeometry(), d = new Float32Array(U.count * 2);
    for (let i = 0; i < U.count; i++) { d[i * 2] = U.getX(i) * su; d[i * 2 + 1] = U.getY(i) * sv; }
    for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
    g.setIndex(src.index);
    g.setAttribute('uv', new THREE.BufferAttribute(d, 2));
    if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(U.count * 3).fill(1), 3));
    mesh.geometry = g; mesh.material = mat;
  }
}

export function backed(meshes: THREE.Mesh[], p: V3, n: V3): boolean {
  const at = new THREE.Vector3(...p), tri = new THREE.Triangle(), q = new THREE.Vector3(), { a, b, c } = tri;
  for (const mesh of meshes) {
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) continue;
    const g = mesh.geometry, P = g.attributes.position as Attr, I = g.index, M = mesh.matrixWorld;
    const count = (I ?? P).count, flip = M.determinant() < 0;
    for (let i = 0; i + 2 < count; i += 3) {
      const i1 = I ? I.getX(i + 1) : i + 1, i2 = I ? I.getX(i + 2) : i + 2;
      a.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(M);
      b.fromBufferAttribute(P, flip ? i2 : i1).applyMatrix4(M);
      c.fromBufferAttribute(P, flip ? i1 : i2).applyMatrix4(M);
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
      if (Math.abs((cx - p[0]) * n[0] + (cy - p[1]) * n[1] + (cz - p[2]) * n[2]) > 0.03) continue;
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1e-12;
      if ((nx / l) * n[0] + (ny / l) * n[1] + (nz / l) * n[2] < 0.95) continue;
      if (tri.closestPointToPoint(at, q).distanceTo(at) < 0.04) return true;
    }
  }
  return false;
}

export type Pen = OffscreenCanvasRenderingContext2D;
export type Cell = [number, number, number, number];

export function letter(g: Pen, text: string, [x, y, w, h]: Cell, weight = 600) {
  g.save();
  g.font = `${weight} 100px "Times New Roman", "Liberation Serif", Georgia, serif`;
  const m = g.measureText(text), wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, tall = m.actualBoundingBoxAscent;
  g.translate(x, y + h);
  g.scale(w / (wide || 1), h / (tall || 1));
  g.fillText(text, m.actualBoundingBoxLeft, 0);
  g.restore();
}

export class Decals {
  private faces = new Faces();
  private w: number; private h: number;
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  put([x, y, w, h]: Cell, c: V3, n: V3, wide: number, high: number, ink: V3) {
    const at = (i: number, j: number) => {
      const a = (i - 0.5) * wide, p: V3 = [c[0] + n[2] * a + n[0] * 0.015, c[1] + (0.5 - j) * high, c[2] - n[0] * a + n[2] * 0.015];
      this.faces.corner(p, n, (x + i * w) / this.w, (y + j * h) / this.h, ink);
    };
    at(0, 1); at(1, 1); at(1, 0); at(0, 1); at(1, 0); at(0, 0);
  }
  async addTo(scene: THREE.Object3D, name: string, draw: (g: Pen) => void) {
    if (this.faces.empty) return;
    const drawn = typeof OffscreenCanvas === 'function' ? await sheet(this.w, this.h, draw) : null;
    const [w, h] = drawn ? [this.w, this.h] : [4, 4], px = drawn ?? new Uint8ClampedArray(w * h * 4).fill(255);
    const map = await texture(px, w, true, name, h);
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    this.faces.addTo(scene, new THREE.MeshStandardMaterial({ name, map, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.9, metalness: 0 }));
  }
}

export function panels(meshes: THREE.Mesh[], pick: (w: number, h: number, f: Face) => boolean) {
  const seen = new Map<string, { c: V3; n: V3; w: number; h: number; col: V3 }>();
  move(meshes, new Faces(), 1, (f) => {
    if (Math.abs(f.n[1]) > 0.05) return false;
    const s = f.p.map((p) => p[0] * f.n[2] - p[2] * f.n[0]), y = f.p.map((p) => p[1]);
    const s0 = Math.min(...s), s1 = Math.max(...s), y0 = Math.min(...y), y1 = Math.max(...y), w = s1 - s0, h = y1 - y0;
    if (Math.abs(f.area * 2 - w * h) > 0.02 * w * h || !pick(w, h, f)) return false;
    const d = (s0 + s1) / 2 - s[0], c: V3 = [f.p[0][0] + f.n[2] * d, (y0 + y1) / 2, f.p[0][2] - f.n[0] * d];
    seen.set([...c, f.n[0], f.n[2]].map((v) => Math.round(v * 20)).join(), { c, n: f.n, w, h, col: f.col });
    return false;
  });
  return [...seen.values()];
}

export function strip(into: Faces, c: V3, n: V3, w: number, h: number, col: V3) {
  const at = (i: number, j: number) => {
    const p: V3 = [c[0] + n[2] * i * w + n[0] * 0.01, c[1] + j * h, c[2] - n[0] * i * w + n[2] * 0.01];
    into.corner(p, n, (p[0] * n[2] - p[2] * n[0]) / 2, -p[1] / 2, col);
  };
  at(-0.5, -0.5); at(0.5, -0.5); at(0.5, 0.5); at(-0.5, -0.5); at(0.5, 0.5); at(-0.5, 0.5);
}
