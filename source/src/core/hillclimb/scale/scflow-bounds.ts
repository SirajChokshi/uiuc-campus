import * as THREE from 'three/webgpu';



type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const P = THREE.BufferAttribute.prototype, I = THREE.InterleavedBufferAttribute.prototype;
const plainGet = [P.getX, P.getY, P.getZ], mixedGet = [I.getX, I.getY, I.getZ];
const G = THREE.BufferGeometry.prototype, B = THREE.Box3.prototype;
const box0 = G.computeBoundingBox, sphere0 = G.computeBoundingSphere, from0 = B.setFromBufferAttribute;

let stride = 3, off = 0;
const ext = new Float64Array(6);

function floats(a: Attr | undefined | null): Float32Array | null {
  if (!a || a.normalized) return null;
  let arr: ArrayLike<number>, s: number, o: number;
  if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute === true) {
    if (a.getX !== mixedGet[0] || a.getY !== mixedGet[1] || a.getZ !== mixedGet[2]) return null;
    const m = a as THREE.InterleavedBufferAttribute;
    arr = m.data.array; s = m.data.stride; o = m.offset;
  } else {
    if (a.getX !== plainGet[0] || a.getY !== plainGet[1] || a.getZ !== plainGet[2]) return null;
    arr = (a as THREE.BufferAttribute).array; s = a.itemSize; o = 0;
  }
  const n = a.count;
  if (!(arr instanceof Float32Array) || !(n > 0) || !Number.isInteger(s) || !Number.isInteger(o) || s < 0 || o < 0 || o + (n - 1) * s + 3 > arr.length) return null;
  stride = s; off = o;
  return arr;
}

function extent(A: Float32Array, n: number, s: number, o: number) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0, k = o; i < n; i++, k += s) {
    const x = A[k], y = A[k + 1], z = A[k + 2];
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
  }
  if (x0 !== x0 || y0 !== y0 || z0 !== z0) return false;
  ext[0] = x0; ext[1] = y0; ext[2] = z0; ext[3] = x1; ext[4] = y1; ext[5] = z1;
  return true;
}

function put(b: THREE.Box3) { b.min.set(ext[0], ext[1], ext[2]); b.max.set(ext[3], ext[4], ext[5]); }

function setFromBufferAttribute(this: THREE.Box3, a: Attr) {
  const A = floats(a);
  if (!A || !extent(A, a.count, stride, off)) return from0.call(this, a as THREE.BufferAttribute);
  put(this);
  return this;
}

function computeBoundingBox(this: THREE.BufferGeometry) {
  const a = this.attributes.position, A = this.morphAttributes.position ? null : floats(a);
  if (!A || !extent(A, a.count, stride, off)) { box0.call(this); return; }
  put(this.boundingBox ??= new THREE.Box3());
}

function computeBoundingSphere(this: THREE.BufferGeometry) {
  const a = this.attributes.position, A = this.morphAttributes.position ? null : floats(a);
  if (!A) { sphere0.call(this); return; }
  const n = a.count, s = stride, o = off;
  if (!extent(A, n, s, o)) { sphere0.call(this); return; }
  const empty = ext[3] < ext[0] || ext[4] < ext[1] || ext[5] < ext[2];
  const cx = empty ? 0 : (ext[0] + ext[3]) * 0.5, cy = empty ? 0 : (ext[1] + ext[4]) * 0.5, cz = empty ? 0 : (ext[2] + ext[5]) * 0.5;
  let r = 0;
  for (let i = 0, k = o; i < n; i++, k += s) {
    const dx = cx - A[k], dy = cy - A[k + 1], dz = cz - A[k + 2];
    r = Math.max(r, dx * dx + dy * dy + dz * dz);
  }
  if (r !== r) { sphere0.call(this); return; }
  const S = (this.boundingSphere ??= new THREE.Sphere());
  S.center.set(cx, cy, cz); S.radius = Math.sqrt(r);
}

export function quickBounds() {
  B.setFromBufferAttribute = setFromBufferAttribute;
  G.computeBoundingBox = computeBoundingBox;
  G.computeBoundingSphere = computeBoundingSphere;
  return () => { B.setFromBufferAttribute = from0; G.computeBoundingBox = box0; G.computeBoundingSphere = sphere0; };
}
