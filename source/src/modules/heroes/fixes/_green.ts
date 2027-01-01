import * as THREE from 'three/webgpu';
import type { FixAt, HeroFix } from '../fix.ts';
import { readPixels } from '../pixels.ts';
import { isCollider, isNoShadow, isShadowNode } from '../shape.ts';
import { Kept, srgbClamped, type Texels } from '../int-landmarks/texels.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Std = THREE.MeshStandardMaterial;
export type RGB = [number, number, number];

export interface Face {
  p: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  t: [THREE.Vector2, THREE.Vector2, THREE.Vector2];
  mid: THREE.Vector3;
  uv: THREE.Vector2;
  n: THREE.Vector3;
  area: number;
  color: RGB;
  su: number;
  sv: number;
}

export interface Onto {
  material: Std;
  uv?: (f: Face, p: THREE.Vector3, k: number) => [number, number];
  color?: (f: Face, authored: RGB) => RGB;
  bands?: (f: Face) => number;
  lift?: number;
}

type Corner = number[];

export const GONE: Onto = { material: new THREE.MeshStandardMaterial() };

export function meshesOf(scene: THREE.Object3D, name: RegExp): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o !== scene && (isCollider(o.name) || isShadowNode(o.name))) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && name.test(m.material.name) && m.geometry.attributes.position) out.push(m);
    for (const c of o.children) walk(c);
  };
  walk(scene);
  return out;
}

export const materialsOf = (scene: THREE.Object3D, name: RegExp) => [...new Set(meshesOf(scene, name).map((m) => m.material as Std))];

export function borrowed(key: string, target: RGB, usual: RGB = [1, 1, 1], scale: number | [number, number] = 1): Onto {
  const room = 1.25, m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.color.setRGB(Math.min(0.98, target[0] * room), Math.min(0.98, target[1] * room), Math.min(0.98, target[2] * room));
  m.name = `lib_${key}__green`;
  m.userData.lib = key;
  const k: RGB = [(target[0] / m.color.r) / usual[0], (target[1] / m.color.g) / usual[1], (target[2] / m.color.b) / usual[2]];
  return { material: m, uv: flat(scale), color: scaled(k) };
}

export function flat(scale: number | [number, number] = 1) {
  const [ku, kv] = typeof scale === 'number' ? [scale, scale] : scale;
  return (f: Face, p: THREE.Vector3): [number, number] => {
    const { x, y, z } = f.n, h = Math.hypot(x, z);
    if (Math.abs(y) > 0.7 || h < 1e-6) return [p.x / ku, p.z / kv];
    return [(p.x * z - p.z * x) / h / ku, -p.y / kv];
  };
}

export const linear = (hex: THREE.ColorRepresentation): RGB => new THREE.Color(hex).toArray() as RGB;

interface Pile { pos: number[]; nrm: number[]; uv: number[]; col: number[]; idx: number[] }

export function move(scene: THREE.Object3D, name: RegExp, pick: (f: Face, m: Std) => Onto | null | undefined): number {
  scene.updateMatrixWorld(true);
  const toScene = scene.matrixWorld.clone().invert();
  const piles = new Map<Onto, Map<boolean, Pile>>();
  const f: Face = { p: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], t: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()], mid: new THREE.Vector3(), uv: new THREE.Vector2(), n: new THREE.Vector3(), area: 0, color: [1, 1, 1], su: 0, sv: 0 };
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), v = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3();
  let moved = 0;
  for (const mesh of meshesOf(scene, name)) {
    const g = mesh.geometry, mat = mesh.material as Std, P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv, C = mat.vertexColors ? g.attributes.color : undefined, I = g.index;
    M.multiplyMatrices(toScene, mesh.matrixWorld); N.getNormalMatrix(M);
    const flip = M.determinant() < 0, count = I ? I.count : P.count, rest: number[] = [];
    let quiet = false;
    for (let o: THREE.Object3D | null = mesh; o && o !== scene; o = o.parent) quiet ||= isNoShadow(o.name);
    const tint = mat.color ?? new THREE.Color(1, 1, 1), seen = new Map<Pile, Map<number, number>>(), k3 = [0, 0, 0];
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) k3[k] = I ? I.getX(i + k) : i + k;
      for (let k = 0; k < 3; k++) {
        const j = k3[flip && k ? 3 - k : k];
        f.p[k].fromBufferAttribute(P, j).applyMatrix4(M);
        if (U) f.t[k].set(U.getX(j), U.getY(j)); else f.t[k].set(0, 0);
      }
      e1.subVectors(f.p[1], f.p[0]); e2.subVectors(f.p[2], f.p[0]);
      f.n.crossVectors(e1, e2);
      const len = f.n.length();
      f.area = len / 2;
      if (len > 0) f.n.divideScalar(len);
      f.mid.copy(f.p[0]).add(f.p[1]).add(f.p[2]).divideScalar(3);
      f.uv.copy(f.t[0]).add(f.t[1]).add(f.t[2]).divideScalar(3);
      const a = f.t[1].x - f.t[0].x, b = f.t[1].y - f.t[0].y, c = f.t[2].x - f.t[0].x, d = f.t[2].y - f.t[0].y, det = a * d - c * b;
      f.su = f.sv = 0;
      if (Math.abs(det) > 1e-12) {
        f.su = v.copy(e1).multiplyScalar(d).addScaledVector(e2, -b).length() / Math.abs(det);
        f.sv = v.copy(e2).multiplyScalar(a).addScaledVector(e1, -c).length() / Math.abs(det);
      }
      const j0 = k3[0];
      f.color[0] = (C ? C.getX(j0) : 1) * tint.r; f.color[1] = (C ? C.getY(j0) : 1) * tint.g; f.color[2] = (C ? C.getZ(j0) : 1) * tint.b;
      const to = f.area > 0 ? pick(f, mat) : null;
      if (!to) { rest.push(k3[0], k3[1], k3[2]); continue; }
      moved++;
      if (to === GONE) continue;
      let by = piles.get(to);
      if (!by) piles.set(to, (by = new Map()));
      let pile = by.get(quiet);
      if (!pile) by.set(quiet, (pile = { pos: [], nrm: [], uv: [], col: [], idx: [] }));
      let ids = seen.get(pile);
      if (!ids) seen.set(pile, (ids = new Map()));
      const bands = to.bands?.(f) ?? 1, cut: Corner[] = [];
      for (let k = 0; k < 3; k++) {
        const j = k3[flip && k ? 3 - k : k], p = f.p[k];
        const [s, t] = to.uv ? to.uv(f, p, k) : [f.t[k].x, f.t[k].y];
        let col: RGB = C ? [C.getX(j), C.getY(j), C.getZ(j)] : [1, 1, 1];
        if (to.color) col = to.color(f, col);
        if (Nn) v.fromBufferAttribute(Nn, j).applyMatrix3(N).normalize(); else v.copy(f.n);
        const lift = to.lift ?? 0, x = p.x + f.n.x * lift, y = p.y + f.n.y * lift, z = p.z + f.n.z * lift;
        if (bands > 1) { cut.push([x, y, z, v.x, v.y, v.z, s, t, col[0], col[1], col[2]]); continue; }
        const was = ids.get(j);
        if (was !== undefined && (!lift || Math.abs(pile.pos[was * 3] - x) + Math.abs(pile.pos[was * 3 + 2] - z) < 1e-4) && Math.abs(pile.uv[was * 2] - s) < 1e-4 && Math.abs(pile.uv[was * 2 + 1] - t) < 1e-4 && pile.col[was * 3] === col[0] && pile.col[was * 3 + 1] === col[1] && pile.col[was * 3 + 2] === col[2]) { pile.idx.push(was); continue; }
        const at = pile.pos.length / 3;
        ids.set(j, at); pile.idx.push(at);
        pile.pos.push(x, y, z);
        pile.nrm.push(v.x, v.y, v.z); pile.uv.push(s, t); pile.col.push(col[0], col[1], col[2]);
      }
      if (bands > 1) slice(pile, cut, bands);
    }
    if (rest.length === count - (count % 3)) continue;
    mesh.geometry = subset(g, rest);
  }
  for (const [to, by] of piles) for (const [quiet, pile] of by) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pile.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pile.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(pile.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(pile.col, 3));
    g.setIndex(pile.idx);
    const m = new THREE.Mesh(g, to.material);
    m.name = quiet ? 'noshadow_fixed' : 'fixed';
    scene.add(m);
  }
  return moved;
}

function slice(pile: Pile, tri: Corner[], n: number) {
  const ys = tri.map((c) => c[1]), lo = Math.min(...ys), step = (Math.max(...ys) - lo) / n;
  const low = tri[ys.indexOf(lo)], high = tri[ys.indexOf(Math.max(...ys))];
  const clip = (poly: Corner[], y: number, sign: number) => {
    const out: Corner[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], da = (a[1] - y) * sign, db = (b[1] - y) * sign;
      if (da >= 0) out.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const k = da / (da - db); out.push(a.map((x, c) => x + (b[c] - x) * k)); }
    });
    return out;
  };
  for (let i = 0; i < n; i++) {
    const y0 = lo + i * step;
    let poly = tri;
    if (i > 0) poly = clip(poly, y0, 1);
    if (i < n - 1) poly = clip(poly, y0 + step, -1);
    if (poly.length < 3) continue;
    const at = pile.pos.length / 3;
    for (const c of poly) {
      pile.pos.push(c[0], c[1], c[2]); pile.nrm.push(c[3], c[4], c[5]);
      pile.uv.push(c[6], low[7] + ((c[1] - y0) / step) * (high[7] - low[7]));
      pile.col.push(c[8], c[9], c[10]);
    }
    for (let k = 2; k < poly.length; k++) pile.idx.push(at, at + k - 1, at + k);
  }
}

function subset(g: THREE.BufferGeometry, idx: number[]) {
  const out = new THREE.BufferGeometry(), map = new Int32Array(g.attributes.position.count).fill(-1), from: number[] = [];
  const next = idx.map((j) => { if (map[j] < 0) { map[j] = from.length; from.push(j); } return map[j]; });
  for (const [k, a] of Object.entries(g.attributes) as [string, Attr][]) {
    const n = a.itemSize, data = new Float32Array(from.length * n);
    for (let i = 0; i < from.length; i++) for (let c = 0; c < n; c++) data[i * n + c] = a.getComponent(from[i], c);
    out.setAttribute(k, new THREE.BufferAttribute(data, n));
  }
  if (next.length) out.setIndex(next);
  return out;
}

export const within = (uv: THREE.Vector2, r: readonly [number, number, number, number]) => uv.x >= r[0] && uv.y >= r[1] && uv.x < r[2] && uv.y < r[3];

export const scaled = (m: RGB, k = 1) => (_: Face, c: RGB): RGB => [Math.min(1, c[0] * m[0] * k), Math.min(1, c[1] * m[1] * k), Math.min(1, c[2] * m[2] * k)];

export function noise(x: number, y: number, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const lattices = new Map<number, Float64Array>();
function lattice(n: number, s: number) {
  const key = n * 65536 + s;
  let l = lattices.get(key);
  if (!l) {
    l = new Float64Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) l[j * n + i] = noise(i, j, s);
    lattices.set(key, l);
  }
  return l;
}

export function cloud(x: number, y: number, n: number, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, l = lattice(n, s);
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const i0 = i >= 0 && i < n ? i : ((i % n) + n) % n, j0 = j >= 0 && j < n ? j : ((j % n) + n) % n;
  const i1 = i0 + 1 < n ? i0 + 1 : 0, r0 = j0 * n, r1 = (j0 + 1 < n ? j0 + 1 : 0) * n;
  return (l[r0 + i0] * (1 - a) + l[r0 + i1] * a) * (1 - b) + (l[r1 + i0] * (1 - a) + l[r1 + i1] * a) * b;
}

function field(size: number, n: number, s: number) {
  const l = lattice(n, s), out = new Float64Array(size * size), at = new Int32Array(size), to = new Int32Array(size), w = new Float64Array(size);
  for (let x = 0; x < size; x++) { const p = (x / size) * n, i = Math.floor(p), u = p - i; at[x] = i; to[x] = (i + 1) % n; w[x] = u * u * (3 - 2 * u); }
  for (let y = 0; y < size; y++) {
    const r0 = at[y] * n, r1 = to[y] * n, b = w[y];
    for (let x = 0; x < size; x++) { const a = w[x], i0 = at[x], i1 = to[x]; out[y * size + x] = (l[r0 + i0] * (1 - a) + l[r0 + i1] * a) * (1 - b) + (l[r1 + i0] * (1 - a) + l[r1 + i1] * a) * b; }
  }
  return out;
}

async function repeating(px: Uint8ClampedArray<ArrayBuffer>, size: number, srgb: boolean): Promise<THREE.Texture> {
  let t: THREE.Texture;
  if (typeof ImageData !== 'undefined' && typeof createImageBitmap !== 'undefined') t = new THREE.Texture(await createImageBitmap(new ImageData(px, size, size)));
  else t = new THREE.DataTexture(new Uint8Array(px.buffer), size, size);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function normals(high: Float32Array, size: number): Texels {
  const nrm = new Uint8ClampedArray(size * size * 4), last = size - 1;
  for (let y = 0; y < size; y++) {
    const row = y * size, up = (y ? y - 1 : last) * size, down = (y < last ? y + 1 : 0) * size;
    for (let x = 0; x < size; x++) {
      const i = (row + x) * 4, dx = (high[row + (x ? x - 1 : last)] - high[row + (x < last ? x + 1 : 0)]) / 2, dy = (high[down + x] - high[up + x]) / 2, k = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
      nrm[i] = 127.5 + dx * k; nrm[i + 1] = 127.5 + dy * k; nrm[i + 2] = 127.5 + k; nrm[i + 3] = 255;
    }
  }
  return nrm;
}

const reliefs = new Kept<Texels>((t) => t.byteLength, 8 << 20);

export async function emboss(m: Std, depth: number, size = 512) {
  if (m.normalMap) return;
  const px = await readPixels(m.map, (img) => {
    const g = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, size, size);
    return g.getImageData(0, 0, size, size).data;
  });
  if (!px) return;
  const words = new Uint32Array(px.buffer, px.byteOffset, size * size);
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < words.length; i++) { h1 = Math.imul(h1 ^ words[i], 16777619); h2 = Math.imul(h2 + words[i], 0x85ebca6b) ^ (h2 >>> 13); }
  const made = reliefs.get(`${m.name}|${depth}|${size}|${h1}|${h2}`, () => relief(px, depth, size));
  m.normalMap = await repeating(made, size, false);
  m.normalScale.set(1, -1);
  m.needsUpdate = true;
}

function relief(px: Uint8ClampedArray, depth: number, size: number) {
  const lum = new Float32Array(size * size);
  for (let i = 0; i < lum.length; i++) lum[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.6 + px[i * 4 + 2] * 0.1) / 255;
  const r = 8, span = 2 * r + 1, across = new Float32Array(lum.length), wide = new Float32Array(lum.length);
  for (let l = 0; l < size; l++) {
    const row = l * size;
    let s = 0;
    for (let k = -r; k <= r; k++) s += lum[row + ((k + size) % size)];
    for (let k = 0; k < size; k++) {
      across[row + k] = s / span;
      s += lum[row + (k + r + 1 < size ? k + r + 1 : k + r + 1 - size)] - lum[row + (k >= r ? k - r : k - r + size)];
    }
  }
  const sums = new Float64Array(size);
  for (let k = -r; k <= r; k++) { const row = ((k + size) % size) * size; for (let x = 0; x < size; x++) sums[x] += across[row + x]; }
  for (let k = 0; k < size; k++) {
    const row = k * size, add = ((k + r + 1) % size) * size, sub = ((k - r + size) % size) * size;
    for (let x = 0; x < size; x++) { wide[row + x] = sums[x] / span; sums[x] += across[add + x] - across[sub + x]; }
  }
  for (let i = 0; i < lum.length; i++) lum[i] = Math.max(-0.2, Math.min(0.1, lum[i] - wide[i])) * depth;
  return normals(lum, size);
}

export function overlay(scene: THREE.Object3D, to: Onto, o: [number, number, number], right: [number, number, number], up: [number, number, number], color: RGB, span: [number, number] = [1, 1]) {
  const O = new THREE.Vector3(...o), R = new THREE.Vector3(...right), U = new THREE.Vector3(...up), n = new THREE.Vector3().crossVectors(R, U).normalize();
  const g = new THREE.BufferGeometry(), c = [[0, 0], [1, 0], [1, 1], [0, 1]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(c.flatMap(([a, b]) => O.clone().addScaledVector(R, a).addScaledVector(U, b).toArray()), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(c.flatMap(() => n.toArray()), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(c.flatMap(([a, b]) => [a * span[0], (1 - b) * span[1]]), 2));
  const k = to.color ? to.color(null as unknown as Face, color) : color;
  g.setAttribute('color', new THREE.Float32BufferAttribute(c.flatMap(() => k), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.Mesh(g, to.material);
  m.name = 'noshadow_fixed';
  scene.add(m);
}

export type Texel = (x: number, y: number, out: [number, number]) => void;

interface Painting { col: Texels; nrm: Texels; mean: number }
const paintings = new Kept<Painting>((p) => p.col.byteLength + p.nrm.byteLength);

function probe(size: number, texel: Texel) {
  const o: [number, number] = [1, 0];
  let h = 0;
  for (let k = 0; k < 64; k++) { texel((k * 97) % size, (k * 61 + (k >> 3)) % size, o); h = Math.imul(h ^ Math.round(o[0] * 65536), 16777619) ^ Math.round(o[1] * 4096); }
  return h;
}

function paint(size: number, texel: Texel): Painting {
  const col = new Uint8ClampedArray(size * size * 4), high = new Float32Array(size * size), o: [number, number] = [1, 0], enc = srgbClamped();
  let sum = 0;
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k++) {
    texel(x, y, o);
    const v = Math.min(1, Math.max(0, o[0])), i = k * 4;
    high[k] = o[1]; sum += v;
    col[i] = col[i + 1] = col[i + 2] = enc(Math.fround(v));
    col[i + 3] = 255;
  }
  return { col, nrm: normals(high, size), mean: sum / (size * size) };
}

export async function drawn(name: string, size: number, metres: number | [number, number], roughness: number, target: RGB, usual: RGB, texel: Texel): Promise<Onto> {
  const { col, nrm, mean } = paintings.get(`${name}|${size}|${probe(size, texel)}`, () => paint(size, texel));
  const [map, normalMap] = await Promise.all([repeating(col, size, true), repeating(nrm, size, false)]);
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughness, metalness: 0, vertexColors: true });
  material.name = name; material.normalScale.set(1, -1);
  return { material, uv: flat(metres), color: scaled([(target[0] / mean) / usual[0], (target[1] / mean) / usual[1], (target[2] / mean) / usual[2]]) };
}

export interface Courses {
  cols: number; rows: number;
  bond?: number;
  joint?: number; dark?: number;
  vary?: number;
  relief?: number;
}

export function courses(size: number, { cols, rows, bond = 0.5, joint = 1.5, dark = 0.45, vary = 0.1, relief = 1 }: Courses): Texel {
  const w = size / cols, h = size / rows, soft = joint * 1.5 + 1;
  const tone = new Float64Array(rows * cols);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) tone[r * cols + c] = 1 + vary * (noise(c, r, 7) * 2 - 1);
  const layouts = new Map<number, { col: Int32Array; edge: Float64Array }>();
  const byRow = Array.from({ length: rows }, (_, r) => {
    const shift = (r * bond % 1) * w;
    let l = layouts.get(shift);
    if (!l) {
      l = { col: new Int32Array(size), edge: new Float64Array(size) };
      for (let x = 0; x < size; x++) { const sx = (x + shift) % size, c = Math.floor(sx / w), i = sx - c * w; l.col[x] = c; l.edge[x] = Math.min(i, w - 1 - i); }
      layouts.set(shift, l);
    }
    return l;
  });
  let grainAt: Float64Array | undefined, asked = 0;
  return (x, y, o) => {
    const r = Math.floor(y / h), j = y - r * h, { col, edge: side } = byRow[r], edge = Math.min(side[x], j, h - 1 - j);
    const face = Math.min(1, Math.max(0, (edge - joint + 1) / soft));
    if (!grainAt && ++asked > 64) grainAt = field(size, 16, 3);
    const grain = (grainAt ? grainAt[y * size + x] : cloud((x / size) * 16, (y / size) * 16, 16, 3)) - 0.5, fine = noise(x, y, 5) - 0.5;
    o[0] = 0.8 * (tone[r * cols + col[x]] + 0.12 * grain + 0.06 * fine) * (1 - dark * (1 - face));
    o[1] = (face * joint * 2 + grain * 1.5 + fine * 0.4) * relief;
  };
}

export const onLevel = (level: number, edit: (scene: THREE.Object3D, at: FixAt) => void | Promise<void>): HeroFix['model'] => async (scene, at) => {
  if (at.level !== level) return;
  try { await edit(scene, at); } catch (e) { console.warn(`[heroes] ${at.id}: correction failed`, e); }
};
