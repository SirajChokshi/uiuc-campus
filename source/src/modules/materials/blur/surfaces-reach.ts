
import * as THREE from 'three/webgpu';
import { hasValues } from '../../../core/slim/geometry.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Drawn = THREE.Mesh & {
  isInstancedMesh?: boolean; isBatchedMesh?: boolean; isSkinnedMesh?: boolean; count?: number;
  instanceMatrix?: THREE.InstancedBufferAttribute; boundingSphere?: THREE.Sphere | null; computeBoundingSphere?(): void;
};

const SPAN = 1.5;
const SMALL = 3;
const MOST_TRIS = 400000, MOST_PIECES = 6000, MOST_COPIES = 2000;
const GROUP = 32;

interface Shape {
  pos: Attr; index: THREE.BufferAttribute | null; stamp: number; start: number; count: number;
  boxes: Float32Array;
  tris: Float32Array; tri: Int32Array;
  groups: Float32Array;
  whole: THREE.Box3;
}

const shapes = new WeakMap<THREE.BufferGeometry, Shape | { skip: number }>();
const inv = new THREE.Matrix4(), eye = new THREE.Vector3(), box = new THREE.Box3(), ball = new THREE.Sphere(), copy = new THREE.Matrix4();
const triangle = new THREE.Triangle(), hit = new THREE.Vector3();

const versionOf = (a: Attr) => ('isInterleavedBufferAttribute' in a && a.isInterleavedBufferAttribute ? a.data.version : (a as THREE.BufferAttribute).version);
const readable = (a: Attr | null | undefined) => !!a && a.count > 0 && hasValues(a);

function floats(a: Attr): Float32Array {
  if (!('isInterleavedBufferAttribute' in a) && !a.normalized && a.itemSize === 3 && a.array instanceof Float32Array) return a.array;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
}

const scratchBoxes = new Float32Array(MOST_PIECES * 6), scratchTri = new Int32Array(MOST_PIECES);
let scratchTris = new Float32Array(512 * 9);

function build(g: THREE.BufferGeometry, pos: Attr, stamp: number, scale: number): Shape | null {
  const index = g.index, total = index ? index.count : pos.count;
  const start = Math.max(0, g.drawRange.start), end = Math.min(total, start + g.drawRange.count), count = Math.floor((end - start) / 3);
  if (count > MOST_TRIS) return null;
  const P = floats(pos), I = index ? (index.array as ArrayLike<number>) : null;
  const boxes = scratchBoxes, tri = scratchTri;
  let span = SPAN / scale, tris = scratchTris, n = 0, nt = 0;
  let x0 = 0, y0 = 0, z0 = 0, x1 = 0, y1 = 0, z1 = 0, open = -1;
  const put = (lx: number, ly: number, lz: number, hx: number, hy: number, hz: number, t: number) => {
    const o = n * 6;
    boxes[o] = lx; boxes[o + 1] = ly; boxes[o + 2] = lz; boxes[o + 3] = hx; boxes[o + 4] = hy; boxes[o + 5] = hz; tri[n] = t;
    return n++;
  };
  for (let t = start; t + 2 < end; t += 3) {
    const a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
    let lx = ax < bx ? ax : bx, hx = ax < bx ? bx : ax, ly = ay < by ? ay : by, hy = ay < by ? by : ay, lz = az < bz ? az : bz, hz = az < bz ? bz : az;
    if (cx < lx) lx = cx; else if (cx > hx) hx = cx;
    if (cy < ly) ly = cy; else if (cy > hy) hy = cy;
    if (cz < lz) lz = cz; else if (cz > hz) hz = cz;
    if (!(hx - lx + hy - ly + hz - lz < Infinity)) continue;
    if (open >= 0) {
      const ux = lx < x0 ? lx : x0, uy = ly < y0 ? ly : y0, uz = lz < z0 ? lz : z0, vx = hx > x1 ? hx : x1, vy = hy > y1 ? hy : y1, vz = hz > z1 ? hz : z1;
      if (vx - ux <= span && vy - uy <= span && vz - uz <= span) { x0 = ux; y0 = uy; z0 = uz; x1 = vx; y1 = vy; z1 = vz; continue; }
      const o = open * 6;
      boxes[o] = x0; boxes[o + 1] = y0; boxes[o + 2] = z0; boxes[o + 3] = x1; boxes[o + 4] = y1; boxes[o + 5] = z1;
      open = -1;
    }
    if (n >= MOST_PIECES) return null;
    if (n > 0 && (n & 1023) === 0) span *= 1.6;
    if ((hx - lx > span ? 1 : 0) + (hy - ly > span ? 1 : 0) + (hz - lz > span ? 1 : 0) >= 2) {
      if (nt + 9 > tris.length) { const more = new Float32Array(tris.length * 2); more.set(tris); tris = scratchTris = more; }
      tris[nt] = ax; tris[nt + 1] = ay; tris[nt + 2] = az; tris[nt + 3] = bx; tris[nt + 4] = by; tris[nt + 5] = bz; tris[nt + 6] = cx; tris[nt + 7] = cy; tris[nt + 8] = cz;
      put(lx, ly, lz, hx, hy, hz, nt); nt += 9;
    } else { x0 = lx; y0 = ly; z0 = lz; x1 = hx; y1 = hy; z1 = hz; open = put(lx, ly, lz, hx, hy, hz, -1); }
  }
  if (open >= 0) { const o = open * 6; boxes[o] = x0; boxes[o + 1] = y0; boxes[o + 2] = z0; boxes[o + 3] = x1; boxes[o + 4] = y1; boxes[o + 5] = z1; }
  const groups = new Float32Array(Math.ceil(n / GROUP) * 6), whole = new THREE.Box3();
  for (let k = 0; k * GROUP < n; k++) {
    const o = k * 6;
    for (let j = 0; j < 6; j++) groups[o + j] = boxes[k * GROUP * 6 + j];
    for (let i = (k * GROUP + 1) * 6, e = Math.min(n, (k + 1) * GROUP) * 6; i < e; i += 6) for (let j = 0; j < 3; j++) {
      if (boxes[i + j] < groups[o + j]) groups[o + j] = boxes[i + j];
      if (boxes[i + 3 + j] > groups[o + 3 + j]) groups[o + 3 + j] = boxes[i + 3 + j];
    }
    whole.expandByPoint(hit.fromArray(groups, o)); whole.expandByPoint(hit.fromArray(groups, o + 3));
  }
  return { pos, index, stamp, start: g.drawRange.start, count: g.drawRange.count, boxes: boxes.slice(0, n * 6), tris: tris.slice(0, nt), tri: tri.slice(0, n), groups, whole };
}

function shapeOf(g: THREE.BufferGeometry, scale: number): Shape | null {
  const pos = g.attributes.position as Attr | undefined;
  if (!pos || !readable(pos) || (g.index && !readable(g.index))) return null;
  const stamp = versionOf(pos) * 65536 + (g.index?.version ?? 0), s = shapes.get(g);
  if (s && 'skip' in s) { if (s.skip === stamp) return null; }
  else if (s && s.pos === pos && s.index === g.index && s.stamp === stamp && s.start === g.drawRange.start && s.count === g.drawRange.count) return s;
  const made = build(g, pos, stamp, scale);
  shapes.set(g, made ?? { skip: stamp });
  return made;
}

function gap2(B: Float32Array, o: number, x: number, y: number, z: number) {
  const dx = x < B[o] ? B[o] - x : x > B[o + 3] ? x - B[o + 3] : 0;
  const dy = y < B[o + 1] ? B[o + 1] - y : y > B[o + 4] ? y - B[o + 4] : 0;
  const dz = z < B[o + 2] ? B[o + 2] - z : z > B[o + 5] ? z - B[o + 5] : 0;
  return dx * dx + dy * dy + dz * dz;
}

function nearest(s: Shape, p: THREE.Vector3) {
  const { boxes, groups, tris, tri } = s, { x, y, z } = p;
  let best = Infinity;
  for (let k = 0; k * 6 < groups.length; k++) {
    if (gap2(groups, k * 6, x, y, z) >= best) continue;
    for (let i = k * GROUP, end = Math.min(tri.length, i + GROUP); i < end; i++) {
      let d = gap2(boxes, i * 6, x, y, z);
      if (d >= best) continue;
      const t = tri[i];
      if (t >= 0) {
        triangle.a.fromArray(tris, t); triangle.b.fromArray(tris, t + 3); triangle.c.fromArray(tris, t + 6);
        d = triangle.closestPointToPoint(p, hit).distanceToSquared(p);
      }
      if (d < best) { best = d; if (d === 0) return 0; }
    }
  }
  return Math.sqrt(best);
}

export function reachTo(o: Drawn, from: THREE.Vector3, far = Infinity, material: THREE.Material | THREE.Material[] = o.material): number {
  const g = o.geometry as THREE.BufferGeometry & { isInstancedBufferGeometry?: boolean };
  if (!g) return Infinity;
  const scale = o.matrixWorld.getMaxScaleOnAxis();
  const m = (Array.isArray(material) ? material[0] : material) as THREE.MeshStandardNodeMaterial | undefined;
  const plain = o.isMesh && !o.isSkinnedMesh && !g.isInstancedBufferGeometry && !m?.positionNode && !m?.vertexNode && !(m && Object.hasOwn(m, 'setupPosition')) && !g.morphAttributes.position && scale > 0;
  if (o.isInstancedMesh || o.isBatchedMesh) {
    if (!o.boundingSphere) o.computeBoundingSphere?.();
    const outer = o.boundingSphere ? Math.max(0, ball.copy(o.boundingSphere).applyMatrix4(o.matrixWorld).distanceToPoint(from)) : 0;
    const A = o.instanceMatrix, n = o.count ?? 0;
    if (!plain || !o.isInstancedMesh || outer > far || !A || n > MOST_COPIES || A.array.length < n * 16) return outer;
    if (!g.boundingBox) g.computeBoundingBox();
    let best = Infinity;
    for (let i = 0; i < n && best > 0; i++) {
      copy.fromArray(A.array, i * 16).premultiply(o.matrixWorld);
      const k = copy.getMaxScaleOnAxis();
      if (!(k > 0)) continue;
      eye.copy(from).applyMatrix4(inv.copy(copy).invert());
      best = Math.min(best, box.copy(g.boundingBox!).distanceToPoint(eye) * k);
    }
    return best;
  }
  if (!g.boundingBox) g.computeBoundingBox();
  const B = g.boundingBox!;
  eye.copy(from).applyMatrix4(inv.copy(o.matrixWorld).invert());
  const outer = B.distanceToPoint(eye) * scale;
  if (!plain) return outer;
  const pos = g.attributes.position as Attr | undefined;
  const refilled = !!pos && (versionOf(pos) > 0 || (g.index?.version ?? 0) > 0 || g.drawRange.count < Infinity);
  const size = Math.max(B.max.x - B.min.x, B.max.y - B.min.y, B.max.z - B.min.z) * scale;
  if (!refilled && (outer > far || size < SMALL)) return outer;
  const s = shapeOf(g, scale);
  if (!s) return outer;
  if (!s.tri.length) return Infinity;
  const inner = s.whole.distanceToPoint(eye) * scale;
  return inner > far ? inner : nearest(s, eye) * scale;
}
