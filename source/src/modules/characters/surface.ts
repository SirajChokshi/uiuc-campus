import * as THREE from 'three/webgpu';
import { HEAD, JAW, NECK, fing, foot, hand, toe, type Rig } from './rig.ts';

export const SURF = { cloth: 0, denim: 1, knit: 2, leather: 3, nylon: 4, hard: 5, poplin: 6, skin: 7, eye: 8, hair: 9 } as const;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export const isHair = (m: THREE.Material) => /hair|brow|lash|beard|strand/i.test(m.name) && (m.alphaTest > 0 || m.transparent);
const clamp = THREE.MathUtils.clamp;

const S = 384;
let read: WeakMap<object, Uint8ClampedArray | null> | null = null;
let supplied: Map<THREE.Texture, Uint8ClampedArray | null> | null = null;
export const supplyPixels = (m: Map<THREE.Texture, Uint8ClampedArray | null> | null) => { supplied = m; if (!m) read = null; };
export function pixels(map: THREE.Texture | null | undefined) {
  if (supplied) { if (!map) return null; if (!supplied.has(map)) throw new Error('pixels not supplied'); return supplied.get(map)!; }
  const img = (map?.source?.data ?? map?.image) as (CanvasImageSource & { width: number }) | undefined;
  if (!img?.width || typeof document === 'undefined') return null;
  if (!read) { read = new WeakMap(); queueMicrotask(() => { read = null; }); }
  if (read.has(img)) return read.get(img)!;
  const c = document.createElement('canvas'); c.width = c.height = S;
  let d: Uint8ClampedArray | null = null;
  try {
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, S, S); d = g.getImageData(0, 0, S, S).data;
  } catch {   }
  read.set(img, d);
  return d;
}
const at = (u: number, v: number) => (Math.min(S - 1, Math.max(0, Math.floor(v * S))) * S + Math.min(S - 1, Math.max(0, Math.floor(u * S)))) * 4;

const triangles = (geo: THREE.BufferGeometry): ArrayLike<number> => geo.index?.array ?? Array.from({ length: geo.attributes.position.count }, (_, i) => i);

function islands(idx: ArrayLike<number>, n: number) {
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = find(idx[t]); up[find(idx[t + 1])] = a; up[find(idx[t + 2])] = a; }
  return Int32Array.from({ length: n }, (_, i) => find(i));
}

export function addSurface(geo: THREE.BufferGeometry, src: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, rig: Rig) {
  const n = geo.attributes.position.count, out = new Float32Array(n * 4), idx = triangles(geo);
  const given = src.attributes._surf?.itemSize === 4 ? src.attributes._surf as Attr : undefined, hair = isHair(mat);
  if (hair) strands(geo, idx, mat, rig, out, given);
  else if (given) {
    for (let i = 0; i < n; i++) {
      out[i * 4] = Math.round((given.getX(i) * 255) / 16);
      out[i * 4 + 1] = given.getY(i); out[i * 4 + 2] = given.getZ(i); out[i * 4 + 3] = given.getW(i);
    }
  } else guess(geo, idx, mat, rig, out);
  geo.setAttribute('aSurf', new THREE.BufferAttribute(out, 4));
  geo.userData.surf = hair ? 'hair' : 'body';
  geo.userData.surfAuthored = !!given;
  if (geo.attributes.uv) geo.userData.metresPerUv = metresPerUv(geo.attributes.position as Attr, geo.attributes.uv as Attr, idx);
}

function metresPerUv(P: Attr, U: Attr, idx: ArrayLike<number>) {
  let a3 = 0, a2 = 0;
  for (let t = 0; t + 2 < idx.length; t += 3 * Math.max(1, Math.floor(idx.length / 3000))) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    const ax = P.getX(j) - P.getX(i), ay = P.getY(j) - P.getY(i), az = P.getZ(j) - P.getZ(i), bx = P.getX(k) - P.getX(i), by = P.getY(k) - P.getY(i), bz = P.getZ(k) - P.getZ(i);
    a3 += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
    a2 += Math.abs((U.getX(j) - U.getX(i)) * (U.getY(k) - U.getY(i)) - (U.getX(k) - U.getX(i)) * (U.getY(j) - U.getY(i)));
  }
  return a2 > 1e-9 ? clamp(Math.sqrt(a3 / a2), 0.1, 8) : 1;
}

interface Isle { k: number; r: number; g: number; b: number; rough: number; warm: number; bare: number; foot: number; box: THREE.Box3 }

function guess(geo: THREE.BufferGeometry, idx: ArrayLike<number>, mat: THREE.MeshStandardMaterial, rig: Rig, out: Float32Array) {
  const P = geo.attributes.position as Attr, U = geo.attributes.uv as Attr | undefined, B = geo.attributes.aBones as Attr;
  const n = P.count, head = rig.rest[HEAD], v = new THREE.Vector3();
  const named = /^skin|skin_|_skin|face|flesh/i.test(mat.name) ? SURF.skin : /(^|[_ .])(eyes?|eyeball|cornea|iris)([_ .\d]|$)/i.test(mat.name) ? SURF.eye : -1;
  for (let i = 0; i < n; i++) { out[i * 4] = Math.max(named, 0); out[i * 4 + 2] = 1; }
  const col = U && named < 0 && /^(body|character|human|$)/i.test(mat.name) ? pixels(mat.map) : null;
  if (col && U) {
    const orm = pixels(mat.roughnessMap), of = islands(idx, n), isles = new Map<number, Isle>();
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const i = idx[t], j = idx[t + 1], k = idx[t + 2];
      let s = isles.get(of[i]);
      if (!s) isles.set(of[i], (s = { k: 0, r: 0, g: 0, b: 0, rough: 0, warm: 0, bare: 0, foot: 0, box: new THREE.Box3() }));
      const o = at((U.getX(i) + U.getX(j) + U.getX(k)) / 3, (U.getY(i) + U.getY(j) + U.getY(k)) / 3), r = col[o] + 4, g = col[o + 1] + 4, b = col[o + 2] + 4;
      s.k++; s.r += r; s.g += g; s.b += b; s.rough += orm ? (orm[o + 1] / 255) * mat.roughness : mat.roughness;
      v.fromBufferAttribute(P, i); s.box.expandByPoint(v);
      const bone = B.getX(i);
      if (r > g * 1.05 && r < g * 2 && g > b * 0.97 && r > b * 1.12) s.warm++;
      if (bone === hand(0) || bone === hand(1) || bone === fing(0) || bone === fing(1)) s.bare++;
      else if ((bone === HEAD || bone === JAW || bone === NECK) && v.z < head.z - 0.05 && v.y < head.y + 0.1) s.bare++;
      else if (bone === foot(0) || bone === foot(1) || bone === toe(0) || bone === toe(1)) s.foot++;
    }
    const ref = [0, 0, 0];
    for (const s of isles.values()) if (s.bare > s.k * 0.4 && s.warm > s.k * 0.6) { ref[0] += s.r / s.k; ref[1] += s.g / s.k; ref[2] += s.b / s.k; }
    const rs = ref[0] + ref[1] + ref[2], kind = new Map<number, number>(), size = new THREE.Vector3();
    for (const [id, s] of isles) {
      const rough = s.rough / s.k, sum = s.r + s.g + s.b;
      s.box.getSize(size); s.box.getCenter(v);
      if (rough < 0.35 && Math.abs(v.x) < 0.075 && v.y > head.y - 0.02 && v.y < head.y + 0.12 && v.z < head.z - 0.03 && Math.max(size.x, size.y, size.z) < 0.05) { kind.set(id, SURF.eye); continue; }
      const near = rs > 0 ? Math.hypot(s.r / sum - ref[0] / rs, s.g / sum - ref[1] / rs) : 1;
      const skin = s.warm > s.k * 0.5 && (near < 0.04 || (s.bare > s.k * 0.3 && near < 0.07));
      if (orm ? skin && rough > 0.44 && rough < 0.7 : skin && s.bare > s.k * 0.2) kind.set(id, SURF.skin);
      else if (s.foot > s.k * 0.6) kind.set(id, SURF.leather);
      else if (rough < 0.4) kind.set(id, SURF.hard);
      else if (rough < 0.72) kind.set(id, SURF.nylon);
      else if (s.b > s.r * 1.15 && v.y < rig.rest[0].y) kind.set(id, SURF.denim);
    }
    for (let i = 0; i < n; i++) out[i * 4] = kind.get(of[i]) ?? SURF.cloth;
  }
  const eyes = [new THREE.Box3(), new THREE.Box3()];
  for (let i = 0; i < n; i++) if (out[i * 4] === SURF.eye) eyes[P.getX(i) > 0 ? 1 : 0].expandByPoint(v.fromBufferAttribute(P, i));
  const ec = eyes.map((b) => b.getCenter(new THREE.Vector3()));
  for (let i = 0; i < n; i++) {
    const k = out[i * 4], x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (k === SURF.eye) {
      const e = ec[x > 0 ? 1 : 0], up = (y - e.y) / 0.012, side = Math.abs(x - e.x) / 0.013;
      out[i * 4 + 2] = clamp(0.95 - Math.max(0, up + 0.05) * 1.6 - Math.max(0, side - 0.55) * 0.9, 0.3, 1);
    } else if (k === SURF.skin) {
      const b = B.getX(i), ax = Math.abs(x), dz = z - head.z, dy = y - head.y;
      out[i * 4 + 1] = b === fing(0) || b === fing(1) ? 0.5 : (b === HEAD || b === JAW) && ax > 0.064 && dz > -0.06 && dz < 0.01 && dy > -0.035 && dy < 0.07 ? 1
        : (b === HEAD || b === JAW) && ax < 0.025 && dz < -0.118 && dy > -0.02 ? 0.5 : 0.1;
    }
  }
}

function alongV(P: Attr, U: Attr, idx: ArrayLike<number>) {
  const acc = new Float32Array(P.count * 3);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    const du1 = U.getX(j) - U.getX(i), dv1 = U.getY(j) - U.getY(i), du2 = U.getX(k) - U.getX(i), dv2 = U.getY(k) - U.getY(i), det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-10) continue;
    const s = Math.sign(det);
    for (let c = 0; c < 3; c++) {
      const g = ((P.getComponent(k, c) - P.getComponent(i, c)) * du1 - (P.getComponent(j, c) - P.getComponent(i, c)) * du2) * s;
      acc[i * 3 + c] += g; acc[j * 3 + c] += g; acc[k * 3 + c] += g;
    }
  }
  return acc;
}

function strands(geo: THREE.BufferGeometry, idx: ArrayLike<number>, mat: THREE.MeshStandardMaterial, rig: Rig, out: Float32Array, given?: Attr) {
  const P = geo.attributes.position as Attr, N = geo.attributes.normal as Attr, U = geo.attributes.uv as Attr | undefined, n = P.count;
  const head = rig.rest[HEAD], c = new THREE.Vector3(0, head.y + 0.045, head.z - 0.02), crown = new THREE.Vector3(0, head.y + 0.15, head.z + 0.01);
  const d = new THREE.Vector3(), p = new THREE.Vector3(), nr = new THREE.Vector3(), along = given && U ? alongV(P, U, idx) : null;
  let brow: (i: number) => boolean = (i) => given!.getX(i) < 0.5;
  let open: (i: number, rel: THREE.Vector3) => number = (i) => given!.getZ(i);
  if (!given) {
    const of = islands(idx, n), box = new Map<number, THREE.Box3>(), small = new Set<number>(), size = new THREE.Vector3();
    for (let i = 0; i < n; i++) { let b = box.get(of[i]); if (!b) box.set(of[i], (b = new THREE.Box3())); b.expandByPoint(p.fromBufferAttribute(P, i)); }
    for (const [id, b] of box) {
      b.getCenter(p); b.getSize(size);
      if (/^(eye)?(brow|lash)/i.test(mat.name) || (p.z < head.z - 0.07 && b.max.y < head.y + 0.09 && b.min.y > head.y + 0.02 && size.z < 0.045 && size.y < 0.03)) small.add(id);
    }
    brow = (i) => small.has(of[i]);
    const reach = new Map<number, number>();
    const cell = (q: THREE.Vector3) => (Math.floor(((Math.atan2(q.z, q.x) + Math.PI) / (2 * Math.PI)) * 12) % 12) * 256 + Math.floor((q.y + 1) * 30);
    const rad = (q: THREE.Vector3) => Math.hypot(q.x, Math.max(q.y, 0), q.z);
    for (let i = 0; i < n; i++) { p.fromBufferAttribute(P, i).sub(c); const k = cell(p); reach.set(k, Math.max(reach.get(k) ?? 0, rad(p))); }
    open = (_, q) => clamp(1 - (reach.get(cell(q))! - rad(q)) * 16, 0.55, 1);
  }
  for (let i = 0; i < n; i++) {
    out[i * 4 + 3] = 1;
    if (brow(i)) continue;
    p.fromBufferAttribute(P, i); nr.fromBufferAttribute(N, i).normalize();
    if (along && given!.getY(i) > 0.5) d.fromArray(along, i * 3);
    else { d.copy(p).sub(crown); d.y -= 0.08 + Math.max(0, c.y - p.y) * 3; }
    d.addScaledVector(nr, -d.dot(nr));
    if (d.lengthSq() < 1e-16) d.set(0, -1, 0).addScaledVector(nr, nr.y + 1e-3);
    d.normalize().toArray(out, i * 4);
    out[i * 4 + 3] = open(i, p.sub(c));
  }
}
