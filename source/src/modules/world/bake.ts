import * as THREE from 'three/webgpu';

export interface Inst { x: number; y: number; z: number; c: number; s: number; sx: number; sy: number;   sz?: number;   rake?: number; cross?: number; owner?: { off?: boolean };   paint?: number;   bulb?: number }

export const PAINTS: [number, number, number][] = [[1, 1, 1], [0.09, 0.09, 0.1], [0.1, 0.24, 0.15]];
export const BULBS: [number, number, number][] = [[1, 1, 1], [1, 0.42, 0.08], [0.82, 0.9, 1], [1, 0.86, 0.66]];

export interface Shape { pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array; col?: Float32Array }

export function shapeOf(g: THREE.BufferGeometry, m: THREE.Matrix4, keep?: (x: number, y: number, z: number) => boolean): Shape {
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'), n = P.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, i * 3);
    if (N) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, i * 3); else nor[i * 3 + 1] = 1;
    if (U) { uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); }
  }
  const C = g.userData.keepColor ? g.getAttribute('color') : undefined, col = C && new Float32Array(n * 3);
  if (C && col) for (let i = 0; i < n; i++) { col[i * 3] = C.getX(i); col[i * 3 + 1] = C.getY(i); col[i * 3 + 2] = C.getZ(i); }
  const tint = col ? { col } : {};
  let idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
  if (!keep) return { pos, nor, uv, idx, ...tint };
  const out: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, f = (k: number) => (pos[a + k] + pos[b + k] + pos[c + k]) / 3;
    if (keep(f(0), f(1), f(2))) out.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  idx = Uint32Array.from(out);
  return { pos, nor, uv, idx, ...tint };
}

export function join(list: Shape[]): Shape {
  if (list.length === 1) return list[0];
  let nv = 0, ni = 0;
  for (const s of list) { nv += s.pos.length / 3; ni += s.idx.length; }
  const o: Shape = { pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), idx: new Uint32Array(ni), ...(list.some((s) => s.col) && { col: new Float32Array(nv * 3).fill(1) }) };
  let v = 0, k = 0;
  for (const s of list) {
    if (s.col) o.col!.set(s.col, v * 3);
    o.pos.set(s.pos, v * 3); o.nor.set(s.nor, v * 3); o.uv.set(s.uv, v * 2);
    for (let i = 0; i < s.idx.length; i++) o.idx[k++] = s.idx[i] + v;
    v += s.pos.length / 3;
  }
  return o;
}

export function geometryOf(s: Shape) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
  if (s.col) g.setAttribute('color', new THREE.BufferAttribute(s.col, 3));
  g.setIndex(new THREE.BufferAttribute(s.idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export function putMatrix(a: Float32Array, i: number, o: Inst) {
  const k = i * 16, { c, s, sz = 1 } = o;
  a[k] = c * o.sx; a[k + 1] = o.rake ? o.rake * o.sx : 0; a[k + 2] = -s * o.sx; a[k + 3] = 0;
  a[k + 4] = 0; a[k + 5] = o.sy; a[k + 6] = 0; a[k + 7] = 0;
  a[k + 8] = s * sz; a[k + 9] = o.cross ? o.cross * sz : 0; a[k + 10] = c * sz; a[k + 11] = 0;
  a[k + 12] = o.x; a[k + 13] = o.y; a[k + 14] = o.z; a[k + 15] = 1;
}

export interface Proxy { pos: Float32Array; idx: Uint32Array }
export function simplify(s: Shape, cell: number, maxTris = 1e9): Proxy {
  for (;;) {
    const map = new Map<number, number>(), sum: number[] = [], remap = new Uint32Array(s.pos.length / 3);
    for (let i = 0; i < remap.length; i++) {
      const x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
      const key = ((Math.round(x / cell) + 2048) * 4096 + Math.round(y / cell) + 2048) * 4096 + Math.round(z / cell) + 2048;
      let r = map.get(key);
      if (r === undefined) { map.set(key, (r = sum.length / 4)); sum.push(0, 0, 0, 0); }
      sum[r * 4] += x; sum[r * 4 + 1] += y; sum[r * 4 + 2] += z; sum[r * 4 + 3]++;
      remap[i] = r;
    }
    const seen = new Set<number>(), out: number[] = [];
    for (let i = 0; i < s.idx.length; i += 3) {
      const a = remap[s.idx[i]], b = remap[s.idx[i + 1]], c = remap[s.idx[i + 2]];
      if (a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c), hi = Math.max(a, b, c), key = (lo * 16384 + (a + b + c - lo - hi)) * 16384 + hi;
      if (seen.has(key)) continue;
      seen.add(key); out.push(a, b, c);
    }
    if (out.length / 3 > maxTris && cell < 4) { cell *= 1.6; continue; }
    const pos = new Float32Array((sum.length / 4) * 3);
    for (let i = 0; i < pos.length / 3; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = sum[i * 4 + k] / sum[i * 4 + 3];
    return { pos, idx: Uint32Array.from(out) };
  }
}

export const farCascade = (c: THREE.Camera) => !!(c as THREE.OrthographicCamera).isOrthographicCamera && (c as THREE.OrthographicCamera).right > 110;

export class ShadowSoup {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private pos = new Float32Array(0); private idx = new Uint32Array(0);
  private nv = 0; private ni = 0;
  constructor(name: string, casts: (cam: THREE.Camera) => boolean) {
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), SHADOW_MAT);
    const m = this.mesh;
    m.name = name; m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
    m.onBeforeShadow = (_r, _o, cam) => { m.geometry.instanceCount = casts(cam) ? 1 : 0; };
    m.onAfterShadow = () => { m.geometry.instanceCount = 0; };
  }
  reset() { this.nv = this.ni = 0; }
  add(p: Proxy, o: Inst) {
    const n = p.pos.length / 3;
    if ((this.nv + n) * 3 > this.pos.length || this.ni + p.idx.length > this.idx.length) {
      const pos = new Float32Array(Math.max(3 * 8192, this.pos.length * 2, (this.nv + n) * 6)), idx = new Uint32Array(Math.max(32768, this.idx.length * 2, (this.ni + p.idx.length) * 2));
      pos.set(this.pos); idx.set(this.idx); this.pos = pos; this.idx = idx;
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.instanceCount = 0;
      this.mesh.geometry.dispose(); this.mesh.geometry = g;
    }
    const P = this.pos, I = this.idx, q = p.pos, { c, s, sx, sy, sz = 1, rake = 0, cross = 0 } = o, base = this.nv;
    for (let i = 0, k = base * 3; i < q.length; i += 3, k += 3) {
      const x = q[i] * sx, z = q[i + 2] * sz;
      P[k] = o.x + x * c + z * s; P[k + 1] = o.y + q[i + 1] * sy + x * rake + z * cross; P[k + 2] = o.z - x * s + z * c;
    }
    for (let i = 0; i < p.idx.length; i++) I[this.ni + i] = p.idx[i] + base;
    this.nv += n; this.ni += p.idx.length;
  }
  commit() {
    const g = this.mesh.geometry;
    this.mesh.visible = this.ni > 0;
    if (!this.ni) return;
    g.setDrawRange(0, this.ni);
    for (const [a, n] of [[g.attributes.position as THREE.BufferAttribute, this.nv * 3], [g.index!, this.ni]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; }
  }
}
const SHADOW_MAT = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });

export function readPixels(t: THREE.Texture | null | undefined, w: number, h = w): Uint8ClampedArray | null {
  const img = t?.image as { width: number; height: number; data?: ArrayLike<number> } | undefined;
  if (!img?.width || img.data) return null;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img as unknown as CanvasImageSource, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

export function arrayTexture(layers: Uint8ClampedArray[], w: number, h = w) {
  const d = new Uint8Array(w * h * 4 * layers.length);
  layers.forEach((l, i) => d.set(l, i * w * h * 4));
  const t = new THREE.DataArrayTexture(d, w, h, layers.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export interface Piece extends Shape { aux: [number, number, number, number] }

export class Soup {
  mesh: THREE.Mesh;
  aux = new Float32Array(0);
  private pos = new Float32Array(0); private nor = new Float32Array(0); private uv = new Float32Array(0); private idx = new Uint32Array(0);
  nv = 0; ni = 0;
  constructor(name: string, mat: THREE.Material) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    Object.assign(this.mesh, { name, frustumCulled: false, matrixAutoUpdate: false, visible: false, receiveShadow: true });
  }
  private attr(name: string, a: Float32Array, size: number) { this.mesh.geometry.setAttribute(name, new THREE.BufferAttribute(a, size)); }
  reset(nv: number, ni: number) {
    this.nv = this.ni = 0;
    if (nv * 3 <= this.pos.length && ni <= this.idx.length && this.pos.length) return;
    const V = Math.ceil(nv * 1.5) + 1024, I = Math.ceil(ni * 1.5) + 4096;
    this.pos = new Float32Array(V * 3); this.nor = new Float32Array(V * 3); this.uv = new Float32Array(V * 2); this.aux = new Float32Array(V * 4); this.idx = new Uint32Array(I);
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.BufferGeometry();
    this.attr('position', this.pos, 3); this.attr('normal', this.nor, 3); this.attr('uv', this.uv, 2); this.attr('aux', this.aux, 4);
    this.mesh.geometry.setIndex(new THREE.BufferAttribute(this.idx, 1));
  }
  add(p: Piece, o: Inst, indexed = true) {
    const { c, s, sx, sy, sz = 1, rake = 0, cross = 0 } = o, q = p.pos, r = p.nor, P = this.pos, N = this.nor, A = this.aux, n = q.length / 3, base = this.nv;
    const a0 = p.aux[0], a1 = p.aux[1], a2 = p.aux[2];
    const a3 = p.aux[3] === 0 && o.paint ? o.paint * 4 : p.aux[3] === 1 && o.bulb ? 1 + o.bulb * 16 : p.aux[3];
    for (let i = 0, k = base * 3, m = base * 4; i < q.length; i += 3, k += 3, m += 4) {
      const x = q[i] * sx, z = q[i + 2] * sz;
      P[k] = o.x + x * c + z * s; P[k + 1] = o.y + q[i + 1] * sy + x * rake + z * cross; P[k + 2] = o.z - x * s + z * c;
      N[k] = r[i] * c + r[i + 2] * s; N[k + 1] = r[i + 1]; N[k + 2] = r[i + 2] * c - r[i] * s;
      A[m] = a0; A[m + 1] = a1; A[m + 2] = a2; A[m + 3] = a3;
    }
    this.uv.set(p.uv, base * 2);
    if (indexed) for (let i = 0; i < p.idx.length; i++) this.idx[this.ni + i] = p.idx[i] + base;
    this.nv += n; this.ni += p.idx.length;
  }
  commit() {
    const g = this.mesh.geometry;
    this.mesh.visible = this.ni > 0;
    if (!this.ni) return;
    g.setDrawRange(0, this.ni);
    for (const k in g.attributes) this.flush(g.attributes[k] as THREE.BufferAttribute, this.nv);
    this.flush(g.index!, this.ni);
  }
  flushAux() { if (this.ni) this.flush(this.mesh.geometry.attributes.aux as THREE.BufferAttribute, this.nv); }
  private flush(a: THREE.BufferAttribute, n: number) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
}
