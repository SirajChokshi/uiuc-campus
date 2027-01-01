import * as THREE from 'three/webgpu';
import { fitShare } from '../blur/props-texels.ts';
import { remakeSmall, rememberImage } from '../../../core/kept-images.ts';
import { geometryBytes } from '../../../core/stream.ts';
import { reliefFirst } from '../blur/props-order.ts';
import { shapeOf, type Proxy, type Shape } from '../bake.ts';
import { push } from '../util.ts';
import { shareTexels } from './proprender-plan.ts';

export type Mat = THREE.MeshPhysicalMaterial;
export interface Part extends Shape { col?: Float32Array; uv1?: Float32Array; tan?: Float32Array;   bare?: boolean }

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'clearcoatMap', 'clearcoatRoughnessMap', 'clearcoatNormalMap', 'sheenColorMap', 'sheenRoughnessMap', 'specularIntensityMap', 'specularColorMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap', 'transmissionMap', 'thicknessMap', 'lightMap'] as const;
type Slot = (typeof MAPS)[number];
const slotOf = (m: Mat, k: Slot) => (m as unknown as Record<Slot, THREE.Texture | null | undefined>)[k];
export const mapsOf = (m: THREE.Material) => MAPS.filter((k) => slotOf(m as Mat, k)?.isTexture).map((k) => [k, slotOf(m as Mat, k)!] as const);

interface Img { width: number; height: number }
const imgOf = (t: THREE.Texture) => t.image as Img | undefined;

function channel(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined, n: number) {
  if (!a) return undefined;
  const out = new Float32Array(a.count * n).fill(1);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < Math.min(n, a.itemSize); k++) out[i * n + k] = a.getComponent(i, k);
  return out;
}

function insideOut({ pos: P, nor: N, idx: I }: Shape) {
  let v = 0;
  for (let i = 0; i < I.length; i += 3 * Math.max(1, Math.floor(I.length / 600))) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    v += Math.sign((uy * wz - uz * wy) * N[a] + (uz * wx - ux * wz) * N[a + 1] + (ux * wy - uy * wx) * N[a + 2]);
  }
  return v < 0;
}

function partOf(g: THREE.BufferGeometry, m: THREE.Matrix4, mat: Mat, cut: number, flat: boolean): Part {
  const p: Part = shapeOf(g, m, cut ? (_x, y) => y > cut : undefined), mirror = m.determinant() < 0, flip = mirror && insideOut(p);
  if (flip) for (let i = 0; i < p.idx.length; i += 3) { const t = p.idx[i + 1]; p.idx[i + 1] = p.idx[i + 2]; p.idx[i + 2] = t; }
  if (mat.vertexColors) p.col = channel(g.getAttribute('color'), 3);
  if (g.getAttribute('uv1')) p.uv1 = channel(g.getAttribute('uv1'), 2);
  const T = g.getAttribute('tangent');
  if (T && flat) p.bare = true;
  else if (T && T.itemSize === 4) {
    p.tan = channel(T, 4)!;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.tan.length; i += 4) { v.fromArray(p.tan, i).transformDirection(m).toArray(p.tan, i); if (flip) p.tan[i + 3] *= -1; }
  }
  return p;
}

function merge(list: Part[]): Part {
  if (list.length === 1) return list[0];
  const keys = [['pos', 3], ['nor', 3], ['uv', 2], ['col', 3], ['uv1', 2], ['tan', 4]] as const;
  const nv = list.reduce((s, p) => s + p.pos.length / 3, 0), o = { idx: new Uint32Array(list.reduce((s, p) => s + p.idx.length, 0)) } as Part;
  for (const [k, n] of keys) if (list.every((p) => p[k])) {
    const a = (o[k] = new Float32Array(nv * n));
    let v = 0;
    for (const p of list) { a.set(p[k]!, v); v += p[k]!.length; }
  }
  o.bare = list[0].bare;
  let v = 0, i = 0;
  for (const p of list) { for (let j = 0; j < p.idx.length; j++) o.idx[i++] = p.idx[j] + v; v += p.pos.length / 3; }
  return o;
}

export interface Found { parts: Map<Mat, Part>; marks: Map<string, [x: number, y: number, z: number, yaw: number]>; tris: number }

export function collect(src: THREE.Object3D, o: { gate?: { node: string; axis: [number, number, number]; open_angle_rad: number }; hide?: string; cut?: number; flat?: boolean } = {}): Found {
  let root = src;
  src.updateMatrixWorld(true);
  if (o.gate && src.getObjectByName(o.gate.node)) {
    root = src.clone(true);
    root.getObjectByName(o.gate.node)!.rotateOnAxis(new THREE.Vector3(...o.gate.axis), o.gate.open_angle_rad);
    root.updateMatrixWorld(true);
  }
  const dry = o.hide ? root.getObjectByName(o.hide) : undefined, groups = new Map<Mat, Part[]>(), marks: Found['marks'] = new Map();
  const visit = (n: THREE.Object3D) => {
    if (n === dry) return;
    if (n.name.startsWith('anchor_') && !marks.has(n.name)) {
      const p = n.getWorldPosition(new THREE.Vector3()), f = new THREE.Vector3(0, 0, -1).transformDirection(n.matrixWorld);
      marks.set(n.name, [p.x, p.y, p.z, Math.atan2(-f.x, -f.z)]);
    }
    const m = n as THREE.Mesh;
    if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && m.geometry.getAttribute('position')) {
      const mat = m.material as Mat;
      push(groups, mat, partOf(m.geometry, m.matrixWorld, mat, o.cut ?? 0, !!o.flat));
    }
    for (const c of n.children) visit(c);
  };
  visit(root);
  const parts = new Map<Mat, Part>();
  let tris = 0;
  for (const [mat, list] of groups) {
    const p = merge(list);
    if (p.idx.length) { parts.set(mat, p); tris += p.idx.length / 3; }
  }
  return { parts, marks, tris };
}

const tangents = (p: Part) => !!p.tan && !(p.col && p.uv1);

export function geometryFor(p: Part, mat: Mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
  if (p.col) g.setAttribute('color', new THREE.BufferAttribute(p.col, 3));
  if (p.uv1 && mapsOf(mat).some(([, t]) => t.channel === 1)) g.setAttribute('uv1', new THREE.BufferAttribute(p.uv1, 2));
  if (tangents(p) && mat.normalMap) g.setAttribute('tangent', new THREE.BufferAttribute(p.tan!, 4));
  g.setIndex(new THREE.BufferAttribute(p.pos.length / 3 < 65536 ? Uint16Array.from(p.idx) : p.idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export function swatched(p: Part, palette: (r: number, g: number, b: number) => [number, number]): Shape {
  const n = p.idx.length, o: Shape = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), idx: Uint32Array.from({ length: n }, (_, i) => i) };
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 3) {
    c.setRGB(0, 0, 0);
    for (let j = 0; j < 3; j++) {
      const v = p.idx[i + j] * 3, w = (i + j) * 3;
      for (let k = 0; k < 3; k++) { o.pos[w + k] = p.pos[v + k]; o.nor[w + k] = p.nor[v + k]; }
      c.r += p.col![v] / 3; c.g += p.col![v + 1] / 3; c.b += p.col![v + 2] / 3;
    }
    c.convertLinearToSRGB();
    const [u, v] = palette(c.r * 255, c.g * 255, c.b * 255);
    for (let j = 0; j < 3; j++) { o.uv[(i + j) * 2] = u; o.uv[(i + j) * 2 + 1] = v; }
  }
  return o;
}

export function proxyOf(parts: Shape[]): Proxy {
  let nv = 0, ni = 0;
  for (const s of parts) { nv += s.pos.length; ni += s.idx.length; }
  const pos = new Float32Array(nv), idx = new Uint32Array(ni);
  nv = ni = 0;
  for (const s of parts) { pos.set(s.pos, nv * 3); for (let i = 0; i < s.idx.length; i++) idx[ni++] = s.idx[i] + nv; nv += s.pos.length / 3; }
  return { pos, idx };
}

export function boundsOf(parts: Iterable<Shape>) {
  const b = new THREE.Box3(), v = new THREE.Vector3();
  for (const p of parts) for (let i = 0; i < p.idx.length; i++) b.expandByPoint(v.fromArray(p.pos, p.idx[i] * 3));
  return b;
}

interface Small { ready: Promise<THREE.Texture['source'] | null>; refs: number; free(): void }
const smalls = new Map<string, Small>();

function shrink(src: THREE.Texture['source'], name: string, w: number, h: number): Small {
  let c = smalls.get(name);
  if (!c) {
    let img: ImageBitmap | undefined;
    const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' };
    const again = remakeSmall(src, o);
    const made: Small = (c = {
      refs: 0,
      ready: createImageBitmap(src.data as ImageBitmap, o)
        .then((b) => { const s = new THREE.Texture((img = b)).source; if (again) rememberImage(s, again); return s; }, () => null),
      free: () => { if (--made.refs) return; smalls.delete(name); void made.ready.then((s) => { img?.close(); (s?.data as ImageBitmap | undefined)?.close?.(); }); },
    });
    smalls.set(name, made);
  }
  c.refs++;
  return c;
}

export class Holding {
  geos: THREE.BufferGeometry[] = [];
  mats: THREE.Material[] = [];
  images = new Map<string, THREE.Texture>();
  private own: THREE.Texture[] = [];
  private smalls: Small[] = [];
  get geometry() { return this.geos.reduce((s, g) => s + geometryBytes(g), 0); }

  async dress(list: Mat[], kept: (m: Mat) => Part, o: { cap: number; limit: number; anisotropy: number }) {
    const seen = new Map<THREE.Texture['source'], { img: Img; minor: boolean; relief: boolean; small?: THREE.Texture['source']; name?: string }>();
    for (const m of list) for (const [k, t] of mapsOf(m)) {
      if (k === 'transmissionMap' || k === 'thicknessMap') continue;
      const img = imgOf(t);
      if (!img) continue;
      const minor = k !== 'map' && k !== 'normalMap' && k !== 'alphaMap', s = seen.get(t.source);
      const relief = k === 'normalMap';
      if (s) { s.minor &&= minor; s.relief &&= relief; } else seen.set(t.source, { img, minor, relief });
    }
    const all = [...seen.values()], packed = new Set<THREE.Texture['source']>();
    for (const m of list) for (const [, t] of mapsOf(m)) if ((t as THREE.CompressedTexture).isCompressedTexture || (imgOf(t) as { data?: unknown })?.data) packed.add(t.source);
    const sizes = reliefFirst(all.map((s) => ({ w: s.img.width || 1, h: s.img.height || 1, minor: s.minor, relief: s.relief })), (l) => shareTexels(l, o.cap, o.limit)), keys = [...seen.keys()];
    await Promise.all(all.map(async (s, i) => {
      const { width: w, height: h } = s.img;
      if (!w) return;
      const [fw, fh] = fitShare(w, h, sizes[i], o.cap);
      if (fw >= w || packed.has(keys[i]) || typeof createImageBitmap !== 'function') return;
      const name = `${keys[i].uuid}@${fw}x${fh}`, c = shrink(keys[i], name, fw, fh);
      this.smalls.push(c);
      const small = await c.ready;
      if (small) { s.small = small; s.name = name; }
    }));
    const swapped = new Map<THREE.Texture, THREE.Texture>();
    const swap = (t: THREE.Texture) => {
      const s = seen.get(t.source)!;
      if (!s.small) { if (!this.images.has(t.source.uuid)) this.images.set(t.source.uuid, t); if (t.anisotropy < o.anisotropy) t.anisotropy = o.anisotropy; return t; }
      let c = swapped.get(t);
      if (!c) {
        c = t.clone(); c.source = s.small; c.anisotropy = o.anisotropy; c.needsUpdate = true;
        swapped.set(t, c); this.own.push(c);
        if (!this.images.has(s.name!)) this.images.set(s.name!, c);
      }
      return c;
    };
    return list.map((src) => {
      const p = kept(src);
      let m: Mat = src.clone();
      if (m.isMeshPhysicalMaterial && m.transmission > 0) {
        const s = new THREE.MeshStandardMaterial();
        THREE.MeshStandardMaterial.prototype.copy.call(s, m);
        m = s as Mat;
      }
      if (src.transmission > 0) {
        m.transparent = true; m.depthWrite = false; m.opacity = Math.min(src.opacity, 1 - 0.65 * src.transmission);
      }
      const rec = m as unknown as Record<Slot, THREE.Texture | null>;
      for (const [k, t] of mapsOf(m)) rec[k] = t.channel > 1 || (t.channel === 1 && !p.uv1) || !seen.has(t.source) ? null : swap(t);
      if (m.transparent) { m.forceSinglePass = true; m.depthWrite = false; }
      if (m.vertexColors && !p.col) m.vertexColors = false;
      if (m.normalScale && (p.bare || (p.tan && !tangents(p)))) {
        m.normalScale.y *= -1;
        if (m.clearcoatNormalScale) m.clearcoatNormalScale.y *= -1;
      }
      this.mats.push(m);
      return m;
    });
  }

  dispose() {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.own) t.dispose();
    for (const c of this.smalls) c.free();
    this.geos = []; this.mats = []; this.own = []; this.smalls = []; this.images.clear();
  }
}
