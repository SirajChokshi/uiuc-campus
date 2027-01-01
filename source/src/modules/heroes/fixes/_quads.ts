import * as THREE from 'three/webgpu';
import { readPixels } from '../pixels.ts';
import type { FixAt, HeroFix } from '../fix.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export type Mat = THREE.MeshStandardMaterial;
export type RGB = readonly [number, number, number];

export const matOf = (m: THREE.Mesh) => m.material as Mat;

export function meshesOf(scene: THREE.Object3D, name: RegExp): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m.geometry?.attributes.position && name.test(m.material.name)) out.push(m);
  });
  return out;
}

export function guard(edit: (scene: THREE.Object3D, at: FixAt) => void | Promise<void>): NonNullable<HeroFix['model']> {
  return async (scene, at) => {
    try { await edit(scene, at); } catch (e) { console.warn(`[heroes] ${at.id} fix skipped:`, e); }
  };
}

export interface Tri { x: number; y: number; z: number; nx: number; ny: number; nz: number; r: number; g: number; b: number; u: number; v: number }

export function floats(a: Attr, pick?: ArrayLike<number>) {
  const n = a.itemSize, count = pick ? pick.length : a.count, out = new Float32Array(count * n);
  for (let i = 0; i < count; i++) { const j = pick ? pick[i] : i; for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(j, c); }
  return new THREE.BufferAttribute(out, n);
}

function subset(g: THREE.BufferGeometry, idx: number[]) {
  const out = new THREE.BufferGeometry(), seen = new Int32Array(g.attributes.position.count).fill(-1), pick: number[] = [], map = new Uint32Array(idx.length);
  idx.forEach((i, k) => { if (seen[i] < 0) { seen[i] = pick.length; pick.push(i); } map[k] = seen[i]; });
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, floats(a, pick));
  out.setIndex(new THREE.BufferAttribute(map, 1));
  return out;
}

export function withAttrs(g: THREE.BufferGeometry, over: Record<string, Attr>) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries({ ...g.attributes, ...over })) out.setAttribute(k, a);
  out.setIndex(g.index);
  out.boundingBox = g.boundingBox; out.boundingSphere = g.boundingSphere;
  out.userData = { ...g.userData };
  return out;
}

export function split(mesh: THREE.Mesh, to: THREE.Material, pick: (t: Tri) => boolean, edit?: (g: THREE.BufferGeometry) => void) {
  const g = mesh.geometry, P = g.attributes.position, C = g.attributes.color, U = g.attributes.uv, I = g.index;
  if (!mesh.parent || !P) return 0;
  const n = (I ?? P).count, at = (i: number) => (I ? I.getX(i) : i);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3();
  const t: Tri = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, r: 1, g: 1, b: 1, u: 0, v: 0 };
  const stay: number[] = [], go: number[] = [];
  for (let i = 0; i + 2 < n; i += 3) {
    const i0 = at(i), i1 = at(i + 1), i2 = at(i + 2);
    a.fromBufferAttribute(P, i0).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(P, i1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(P, i2).applyMatrix4(mesh.matrixWorld);
    t.x = (a.x + b.x + c.x) / 3; t.y = (a.y + b.y + c.y) / 3; t.z = (a.z + b.z + c.z) / 3;
    e.subVectors(c, b); b.sub(a).cross(e).normalize();
    t.nx = b.x; t.ny = b.y; t.nz = b.z;
    if (C) { t.r = C.getX(i0); t.g = C.getY(i0); t.b = C.getZ(i0); }
    if (U) { t.u = (U.getX(i0) + U.getX(i1) + U.getX(i2)) / 3; t.v = (U.getY(i0) + U.getY(i1) + U.getY(i2)) / 3; }
    (pick(t) ? go : stay).push(i0, i1, i2);
  }
  if (!go.length) return 0;
  const moved = subset(g, go);
  edit?.(moved);
  const part = new THREE.Mesh(moved, to);
  part.name = mesh.name;
  part.position.copy(mesh.position); part.quaternion.copy(mesh.quaternion); part.scale.copy(mesh.scale);
  part.updateMatrix(); part.matrixWorld.copy(mesh.matrixWorld);
  mesh.parent.add(part);
  mesh.geometry = stay.length ? subset(g, stay) : new THREE.BufferGeometry();
  return go.length / 3;
}

export function borrowed(from: Mat, key: string, color: RGB) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: from.vertexColors, side: from.side });
  m.name = `lib_${key}__quads`;
  m.userData = { ...from.userData, lib: key };
  m.color.setRGB(color[0], color[1], color[2]);
  if (from.aoMap && from.aoMap.channel >= 1) { m.aoMap = from.aoMap; m.aoMapIntensity = from.aoMapIntensity; }
  return m;
}

export type Rect = readonly [x0: number, y0: number, x1: number, y1: number];

export function remap(px: Uint8ClampedArray, w: number, h: number, authored: number, [x0, y0, x1, y1]: Rect, curve: (v: number) => number) {
  const s = w / authored, lut = Float32Array.from({ length: 256 }, (_, v) => curve(v));
  for (let y = Math.floor(y0 * s); y < Math.min(h, Math.ceil(y1 * s)); y++) for (let x = Math.floor(x0 * s); x < Math.min(w, Math.ceil(x1 * s)); x++) {
    const i = (y * w + x) * 4, r = px[i];
    if (!r) continue;
    const k = lut[r] / r;
    px[i] = r * k; px[i + 1] = px[i + 1] * k; px[i + 2] = px[i + 2] * k;
  }
}

export const through = (pts: readonly (readonly [number, number])[]) => (v: number) => {
  for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return p + ((q - p) * (v - a)) / (b - a); }
  return pts[pts.length - 1][1];
};

export async function repaint(mats: Iterable<Mat>, edit: (px: Uint8ClampedArray, w: number, h: number) => void) {
  const list = [...new Set(mats)], t = list[0]?.map;
  if (!t) return;
  const data = await readPixels(t, (img) => {
    const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, img.width, img.height);
  });
  if (!data) return;
  edit(data.data, data.width, data.height);
  const made = await createImageBitmap(data, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const copy = t.clone();
  copy.source = new THREE.TextureSource(made);
  copy.needsUpdate = true;
  let left = 0;
  for (const m of list) {
    if (m.map?.source !== t.source) continue;
    if (m.emissiveMap?.source === t.source) m.emissiveMap = copy;
    m.map = copy; left++;
    m.addEventListener('dispose', () => { if (--left === 0) { copy.dispose(); made.close(); } });
  }
}

export const materialsOf = (scene: THREE.Object3D, name: RegExp) => [...new Set(meshesOf(scene, name).map(matOf))];

export function tint(scene: THREE.Object3D, name: RegExp, k: RGB) {
  for (const m of materialsOf(scene, name)) m.color.setRGB(m.color.r * k[0], m.color.g * k[1], m.color.b * k[2]);
}

export function shade(g: THREE.BufferGeometry, k: RGB) {
  const c = g.attributes.color;
  if (c) for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * k[0], c.getY(i) * k[1], c.getZ(i) * k[2]);
}

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const enc = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);

export function deepen(px: Uint8ClampedArray, gain: number) {
  const n = px.length / 4, mean = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) mean[c] += LIN[px[i + c]];
  for (let c = 0; c < 3; c++) {
    const m = mean[c] / n, f = (v: number) => Math.min(1, Math.max(m * 0.15, m + (v - m) * gain));
    let after = 0;
    const hist = new Uint32Array(256);
    for (let i = c; i < px.length; i += 4) hist[px[i]]++;
    for (let v = 0; v < 256; v++) after += hist[v] * f(LIN[v]);
    const k = after > 0 ? (m * n) / after : 1, lut = Uint8ClampedArray.from(LIN, (v) => enc(f(v) * k));
    for (let i = c; i < px.length; i += 4) px[i] = lut[px[i]];
  }
}

export function shadeWhere(scene: THREE.Object3D, name: RegExp, pick: (t: Tri) => boolean, k: RGB) {
  for (const m of meshesOf(scene, name)) if (m.geometry.attributes.color) split(m, matOf(m), pick, (g) => shade(g, k));
}

export function dress(scene: THREE.Object3D, name: RegExp, key: string, albedo: RGB, pick: (t: Tri) => boolean, scale = 1, ref?: RGB) {
  let to: Mat | undefined, mean = ref;
  for (const m of meshesOf(scene, name)) {
    if (!m.geometry.attributes.color) continue;
    to ??= borrowed(matOf(m), key, albedo);
    const W = m.matrixWorld;
    split(m, to, pick, (g) => {
      const col = g.attributes.color;
      if (!mean) {
        const s = [0, 0, 0];
        for (let i = 0; i < col.count; i++) for (let c = 0; c < 3; c++) s[c] += col.getComponent(i, c) / col.count;
        mean = [s[0], s[1], s[2]];
      }
      shade(g, [0.8 / (mean[0] || 1), 0.8 / (mean[1] || 1), 0.8 / (mean[2] || 1)]);
      const flat = g.toNonIndexed(), P = flat.attributes.position, uv = new Float32Array(P.count * 2);
      const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e = new THREE.Vector3(), f = new THREE.Vector3();
      for (let i = 0; i + 2 < P.count; i += 3) {
        p.forEach((v, j) => v.fromBufferAttribute(P, i + j).applyMatrix4(W));
        e.subVectors(p[1], p[0]).cross(f.subVectors(p[2], p[0]));
        const x = Math.abs(e.x), y = Math.abs(e.y), z = Math.abs(e.z);
        p.forEach((v, j) => {
          const o = (i + j) * 2, level = y >= x && y >= z;
          uv[o] = (level || z >= x ? v.x : v.z) * scale;
          uv[o + 1] = (level ? v.z : -v.y) * scale;
        });
      }
      for (const [n, a] of Object.entries(flat.attributes)) g.setAttribute(n, a);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: P.count }, (_, i) => i), 1));
    });
  }
  if (to && mean) to.color.setRGB(Math.min(1, albedo[0] / 0.8), Math.min(1, albedo[1] / 0.8), Math.min(1, albedo[2] / 0.8));
}

export function stairs(scene: THREE.Object3D, name: RegExp, pick: (t: Tri) => boolean, rise = 0.155, riser = 0.8) {
  for (const m of meshesOf(scene, name)) {
    const g0 = m.geometry, keys = Object.keys(g0.attributes);
    if (!g0.attributes.color || keys.some((k) => !['position', 'normal', 'color'].includes(k))) continue;
    const size = g0.attributes.color.itemSize;
    const part = m.parent?.children.length ?? 0;
    if (!split(m, matOf(m), pick)) continue;
    const moved = m.parent!.children[part] as THREE.Mesh, g = moved.geometry, P = g.attributes.position, C = g.attributes.color, I = g.index!;
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(P, i), key = (v: THREE.Vector3) => `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
    const tris: number[][] = [];
    for (let i = 0; i < I.count; i += 3) tris.push([I.getX(i), I.getX(i + 1), I.getX(i + 2)]);
    const pos: number[] = [], nor: number[] = [], col: number[] = [];
    const quad = (q: THREE.Vector3[], n: THREE.Vector3, c: number[]) => {
      const flip = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0])).dot(n) < 0;
      for (const j of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { pos.push(q[j].x, q[j].y, q[j].z); nor.push(n.x, n.y, n.z); col.push(...c); }
    };
    const used = new Set<number>();
    tris.forEach((t, i) => {
      if (used.has(i)) return;
      const ks = t.map((v) => key(at(v)));
      const j = tris.findIndex((o, k) => k > i && !used.has(k) && o.filter((v) => ks.includes(key(at(v)))).length === 2);
      const c = Array.from({ length: size }, (_, k) => C.getComponent(t[0], k));
      const corners = j < 0 ? [] : [...t, ...tris[j]].map(at);
      const box = new THREE.Box3().setFromPoints(corners), s = box.getSize(new THREE.Vector3());
      const [a, b, d] = t.map(at), n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
      const alongX = Math.abs(n.x) > Math.abs(n.z);
      if (j < 0 || Math.min(Math.abs(n.x), Math.abs(n.z)) > 0.05 || s.y < rise) {
        for (const v of t) { const p = at(v); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(...c); }
        return;
      }
      used.add(j);
      const run = alongX ? s.x : s.z, dir = Math.sign(alongX ? n.x : n.z), count = Math.max(1, Math.round(s.y / rise));
      const out = alongX ? new THREE.Vector3(dir, 0, 0) : new THREE.Vector3(0, 0, dir), up = new THREE.Vector3(0, 1, 0);
      const side = alongX ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      const pt = (f: number, y: number, e: number) => {
        const lo = alongX ? box.min.x : box.min.z, r = dir < 0 ? lo + f * run : lo + (1 - f) * run;
        return alongX ? new THREE.Vector3(r, y, e ? box.max.z : box.min.z) : new THREE.Vector3(e ? box.max.x : box.min.x, y, r);
      };
      const dark = c.map((v, k) => (k < 3 ? v * riser : v));
      for (let k = 0; k < count; k++) {
        const f0 = k / count, f1 = (k + 1) / count, y0 = box.min.y + s.y * f0, y1 = box.min.y + s.y * f1;
        quad([pt(f0, y0, 0), pt(f0, y0, 1), pt(f0, y1, 1), pt(f0, y1, 0)], out, dark);
        quad([pt(f0, y1, 0), pt(f0, y1, 1), pt(f1, y1, 1), pt(f1, y1, 0)], up, c);
        for (const e of [0, 1]) {
          const q = [pt(f0, y0, e), pt(f1, y1, e), pt(f0, y1, e)], nn = side.clone().multiplyScalar(e ? 1 : -1);
          if (new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0])).dot(nn) < 0) q.reverse();
          for (const p of q) { pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); col.push(...dark); }
        }
      }
    });
    const made = new THREE.BufferGeometry();
    made.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    made.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    made.setAttribute('color', new THREE.Float32BufferAttribute(col, size));
    made.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: pos.length / 3 }, (_, i) => i), 1));
    moved.geometry = made;
  }
}

function seeded(s: number) {
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const LEAF: RGB = [0.16, 0.22, 0.08];
const LEAF_PX = 256;
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => enc(i / 4096));
const byte = (v: number) => ENC[Math.round(Math.min(1, v) * 4096)];

export function leafPixels(size = LEAF_PX) {
  const px = new Uint8Array(size * size * 4), rnd = seeded(7), cell = size / 2, mean = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) { px[i] = 90; px[i + 1] = 110; px[i + 2] = 60; }
  for (let q = 0; q < 4; q++) {
    const cx = (q % 2 + 0.5) * cell, cy = ((q >> 1) + 0.5) * cell, lobes = [rnd() * 6, rnd() * 6], count = 400;
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2, edge = 0.36 + 0.05 * Math.sin(3 * a + lobes[0]) + 0.03 * Math.sin(5 * a + lobes[1]);
      const r = Math.sqrt(rnd()) * edge * cell, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      const len = cell * (0.04 + 0.025 * rnd()), wid = len * 0.6, turn = a + (rnd() - 0.5) * 2.4, cs = Math.cos(turn), sn = Math.sin(turn);
      const lit = 0.3 + 1.2 * (k / count) * (0.55 + 0.7 * rnd()), warm = (rnd() - 0.5) * 0.3;
      const R = Math.ceil(len);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const u = (i * cs + j * sn) / len, v = (j * cs - i * sn) / wid;
        if (u * u + v * v > 1) continue;
        const o = ((Math.floor(y) + j) * size + Math.floor(x) + i) * 4, f = lit * (1 + 0.25 * u + (v > 0 ? 0.1 : -0.1));
        px[o] = byte(LEAF[0] * f * (1 + warm)); px[o + 1] = byte(LEAF[1] * f); px[o + 2] = byte(LEAF[2] * f * (1 - warm));
        px[o + 3] = 255;
      }
    }
  }
  let n = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]) { n++; for (let c = 0; c < 3; c++) mean[c] += LIN[px[i + c]]; }
  const luts = mean.map((m, c) => Uint8Array.from(LIN, (v) => enc((v * LEAF[c] * n) / m)));
  const back = LEAF.map((v) => byte(v * 0.8));
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) px[i + c] = px[i + 3] ? luts[c][px[i + c]] : back[c];
  return px;
}

let leaves: { data: Uint8Array; width: number; height: number }[] | undefined;
function leafMips() {
  if (leaves) return leaves;
  const px = leafPixels(), mips = [{ data: px, width: LEAF_PX, height: LEAF_PX }];
  let cover = 0;
  for (let i = 3; i < px.length; i += 4) cover += px[i] ? 1 : 0;
  cover /= LEAF_PX * LEAF_PX;
  let alpha = Float32Array.from({ length: LEAF_PX * LEAF_PX }, (_, i) => px[i * 4 + 3] / 255);
  for (let w = LEAF_PX / 2, up = px; w >= 1; w /= 2) {
    const d = new Uint8Array(w * w * 4), a = new Float32Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const o = y * w + x, s = y * 4 * w + x * 2, t = s + 2 * w;
      for (let c = 0; c < 3; c++) d[o * 4 + c] = ENC[Math.round((LIN[up[s * 4 + c]] + LIN[up[s * 4 + 4 + c]] + LIN[up[t * 4 + c]] + LIN[up[t * 4 + 4 + c]]) * 1024)];
      a[o] = (alpha[s] + alpha[s + 1] + alpha[t] + alpha[t + 1]) / 4;
    }
    const cut = Float32Array.from(a).sort()[Math.floor((1 - cover) * a.length)], k = cut > 0 ? 0.5 / cut : 1;
    for (let i = 0; i < a.length; i++) d[i * 4 + 3] = Math.min(255, Math.round(a[i] * k * 255));
    mips.push({ data: d, width: w, height: w });
    up = d; alpha = a;
  }
  return (leaves = mips);
}

function leafTexture() {
  const mips = leafMips(), t = new THREE.DataTexture(mips[0].data, LEAF_PX, LEAF_PX);
  t.mipmaps = mips as unknown as THREE.CompressedTextureMipmap[];
  t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.SRGBColorSpace; t.name = 'quads_leaves'; t.needsUpdate = true;
  return t;
}

export function sprout(scene: THREE.Object3D, name: RegExp, albedo: RGB, pick: (t: Tri) => boolean, size = 0.6, core = 0.75, most = 2200) {
  const V = () => new THREE.Vector3();
  const faces: { t: THREE.Vector3[]; n: THREE.Vector3[]; area: number }[] = [];
  const n = V(), p = V(), f = V(), s = V(), u = V();
  let total = 0;
  for (const m of meshesOf(scene, name)) {
    if (!m.geometry.attributes.color || !m.parent) continue;
    const parent = m.parent, at = parent.children.length;
    if (!split(m, matOf(m), pick)) continue;
    const part = parent.children[at] as THREE.Mesh, { position: P, normal: N } = part.geometry.attributes, I = part.geometry.index!;
    parent.remove(part);
    for (let i = 0; i < I.count; i += 3) {
      const j = [I.getX(i), I.getX(i + 1), I.getX(i + 2)], t = j.map((v) => V().fromBufferAttribute(P, v).applyMatrix4(m.matrixWorld));
      n.subVectors(t[1], t[0]).cross(s.subVectors(t[2], t[0]));
      const area = n.length() / 2;
      if (area <= 0) continue;
      n.normalize();
      const open = n.y < -0.5 ? 0 : area;
      total += open;
      faces.push({ t, n: j.map((v) => (N ? V().fromBufferAttribute(N, v).transformDirection(m.matrixWorld) : n.clone())), area: open });
    }
  }
  if (!faces.length) return 0;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], rnd = seeded(11);
  const put = (at: THREE.Vector3, nn: THREE.Vector3, q: number, x: number, y: number, lit: number) => {
    pos.push(at.x, at.y, at.z); nor.push(nn.x, nn.y, nn.z);
    uv.push(((q % 2) + 0.5 + x * 0.49) / 2, ((q >> 1) + 0.5 + y * 0.49) / 2);
    for (let k = 0; k < 3; k++) col.push(Math.min(1, (albedo[k] / LEAF[k]) * lit));
  };
  const each = Math.max(size * size * 0.28, total / most), wide = Math.sqrt(each / 0.28);
  let owed = 0.5, grown = 0;
  for (const { t, n: vn, area } of faces) {
    const base = pos.length / 3, w = Math.min(0.3, Math.sqrt(area) / wide);
    for (let k = 0; k < 3; k++) put(p.copy(t[k]).addScaledVector(vn[k], -0.08 * wide), vn[k], 0, k === 1 ? w : -w, k === 2 ? w : -w, core);
    idx.push(base, base + 1, base + 2);
    for (owed += area / each; owed >= 1; owed--, grown++) {
      let r1 = rnd(), r2 = rnd();
      if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
      n.copy(vn[0]).multiplyScalar(1 - r1 - r2).addScaledVector(vn[1], r1).addScaledVector(vn[2], r2).normalize();
      p.copy(t[0]).addScaledVector(s.subVectors(t[1], t[0]), r1).addScaledVector(s.subVectors(t[2], t[0]), r2).addScaledVector(n, wide * 0.04);
      f.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).add(n).normalize();
      s.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(f);
      if (s.lengthSq() < 1e-4) s.set(1, 0, 0.3).cross(f);
      s.normalize(); u.crossVectors(f, s);
      const h = wide * (0.4 + 0.2 * rnd()), q = Math.floor(rnd() * 4), lit = 0.85 + 0.3 * rnd(), b = pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(f.copy(p).addScaledVector(s, x * h).addScaledVector(u, y * h), n, q, x, y, lit);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, alphaTest: 0.5, roughness: 0.85, side: THREE.DoubleSide });
  mat.name = 'foliage_quads';
  mat.userData = { keep_backface_normal: true };
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = mat.name;
  scene.add(mesh);
  return grown;
}

export type V3 = readonly [number, number, number];
export interface Rail { from: V3; to: V3; posts: number; drop: number;   lower?: number; thick?: number }

export function rails(scene: THREE.Object3D, name: RegExp, list: readonly Rail[], color: RGB, uv1: readonly [number, number] = [0, 0]) {
  const host = meshesOf(scene, name).find((m) => m.geometry.attributes.color);
  if (!host) return;
  const pos: number[] = [], nor: number[] = [];
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const d = new THREE.Vector3().subVectors(b, a).normalize();
    const s = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const u = new THREE.Vector3().crossVectors(s, d);
    for (const [n, w] of [[s, u], [u, s.clone().negate()], [s.clone().negate(), u.clone().negate()], [u.clone().negate(), s]]) {
      const q = [[a, -1], [b, -1], [b, 1], [a, 1]].map(([e, k]) => (e as THREE.Vector3).clone().addScaledVector(n, r).addScaledVector(w, r * (k as number)));
      for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(q[j].x, q[j].y, q[j].z); nor.push(n.x, n.y, n.z); }
    }
  };
  for (const { from, to, posts, drop, lower, thick = 0.025 } of list) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    bar(a, b, thick);
    if (lower) bar(a.clone().setY(a.y - lower), b.clone().setY(b.y - lower), thick * 0.7);
    for (let i = 0; i < posts; i++) {
      const t = a.clone().lerp(b, posts > 1 ? i / (posts - 1) : 0.5);
      bar(t.clone().setY(t.y - drop), t, lower && i > 0 && i < posts - 1 ? thick * 0.6 : thick);
    }
  }
  const count = pos.length / 3, g = new THREE.BufferGeometry();
  const fill = (v: readonly number[]) => new THREE.Float32BufferAttribute(Float32Array.from({ length: count * v.length }, (_, i) => v[i % v.length]), v.length);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', fill(color));
  if (host.geometry.attributes.uv) g.setAttribute('uv', fill([0, 0]));
  if (host.geometry.attributes.uv1) g.setAttribute('uv1', fill(uv1));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: count }, (_, i) => i), 1));
  const mesh = new THREE.Mesh(g, host.material);
  mesh.name = host.name;
  scene.add(mesh);
}
