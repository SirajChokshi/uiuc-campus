import * as THREE from 'three/webgpu';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export interface Part { g: THREE.BufferGeometry; m: THREE.Matrix4; tint?: THREE.Color }

function scaleOf(a: THREE.TypedArray) {
  if (a instanceof Float32Array) return 1;
  if (a instanceof Uint8Array) return 255;
  if (a instanceof Int16Array) return 32767;
  if (a instanceof Uint16Array) return 65535;
  return a instanceof Int8Array ? 127 : 0;
}
const BYTES = Float32Array.from({ length: 256 }, (_, i) => i / 255);

function fromBytes(arr: Uint8Array, stride: number, at: number, n: number, count: number, out: Float32Array, size: number, o: number) {
  if (n === 3) for (let i = 0, j = at, k = o; i < count; i++, j += stride, k += size) { out[k] = BYTES[arr[j]]; out[k + 1] = BYTES[arr[j + 1]]; out[k + 2] = BYTES[arr[j + 2]]; }
  else for (let i = 0, j = at, k = o; i < count; i++, j += stride, k += size) for (let c = 0; c < n; c++) out[k + c] = BYTES[arr[j + c]];
}

export function writeFloats(a: Attr, size: number, out: Float32Array, o: number) {
  const count = a.count, n = Math.min(size, a.itemSize), arr = a.array, b = a as THREE.BufferAttribute;
  if (b.isBufferAttribute && arr instanceof Float32Array && a.itemSize === size) { out.set(arr.length === count * size ? arr : arr.subarray(0, count * size), o); return; }
  const il = (a as THREE.InterleavedBufferAttribute).data;
  const stride = il ? il.stride : a.itemSize, at = il ? (a as THREE.InterleavedBufferAttribute).offset : 0;
  const s = scaleOf(arr);
  if (!s) {
    for (let i = 0, k = o; i < count; i++, k += size) for (let c = 0; c < n; c++) out[k + c] = a.getComponent(i, c);
    return;
  }
  const plain = !a.normalized || s === 1;
  if (plain && n === size && stride === size) { out.set(arr.subarray(0, count * size), o); return; }
  if (plain) {
    for (let i = 0, j = at, k = o; i < count; i++, j += stride, k += size) for (let c = 0; c < n; c++) out[k + c] = arr[j + c];
    return;
  }
  if (s === 255) { fromBytes(arr as Uint8Array, stride, at, n, count, out, size, o); return; }
  for (let i = 0, j = at, k = o; i < count; i++, j += stride, k += size) for (let c = 0; c < n; c++) { const v = arr[j + c] / s; out[k + c] = v < -1 ? -1 : v; }
}

export function place(out: Float32Array, o: number, count: number, m: THREE.Matrix4) {
  const e = m.elements, e0 = e[0], e1 = e[1], e2 = e[2], e3 = e[3], e4 = e[4], e5 = e[5], e6 = e[6], e7 = e[7], e8 = e[8], e9 = e[9], e10 = e[10], e11 = e[11], e12 = e[12], e13 = e[13], e14 = e[14], e15 = e[15];
  if (e3 === 0 && e7 === 0 && e11 === 0 && e15 === 1) {
    if (e0 === 1 && e5 === 1 && e10 === 1 && e1 === 0 && e2 === 0 && e4 === 0 && e6 === 0 && e8 === 0 && e9 === 0) {
      for (let i = o, end = o + count * 3; i < end; i += 3) { out[i] = out[i] + 0 + e12 + 0; out[i + 1] = out[i + 1] + 0 + e13 + 0; out[i + 2] = out[i + 2] + 0 + e14 + 0; }
      return;
    }
    for (let i = o, end = o + count * 3; i < end; i += 3) {
      const x = out[i], y = out[i + 1], z = out[i + 2];
      out[i] = e0 * x + e4 * y + e8 * z + e12; out[i + 1] = e1 * x + e5 * y + e9 * z + e13; out[i + 2] = e2 * x + e6 * y + e10 * z + e14;
    }
    return;
  }
  for (let i = o, end = o + count * 3; i < end; i += 3) {
    const x = out[i], y = out[i + 1], z = out[i + 2], w = 1 / (e3 * x + e7 * y + e11 * z + e15);
    out[i] = (e0 * x + e4 * y + e8 * z + e12) * w;
    out[i + 1] = (e1 * x + e5 * y + e9 * z + e13) * w;
    out[i + 2] = (e2 * x + e6 * y + e10 * z + e14) * w;
  }
}

const turnBy = new THREE.Matrix3();
function turn(out: Float32Array, o: number, count: number, m: THREE.Matrix4) {
  const t = turnBy.getNormalMatrix(m).elements, a = t[0], b = t[1], c = t[2], d = t[3], e = t[4], f = t[5], g = t[6], h = t[7], k = t[8];
  for (let i = o, end = o + count * 3; i < end; i += 3) {
    const x = out[i], y = out[i + 1], z = out[i + 2];
    const u = a * x + d * y + g * z, v = b * x + e * y + h * z, w = c * x + f * y + k * z, s = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
    out[i] = u * s; out[i + 1] = v * s; out[i + 2] = w * s;
  }
}

function shift16(s: Uint16Array, d: Uint16Array, w: number, n: number, v: number) { for (let i = 0; i < n; i++) d[w + i] = s[i] + v; }
function shift32(s: Uint16Array, d: Uint32Array, w: number, n: number, v: number) { for (let i = 0; i < n; i++) d[w + i] = s[i] + v; }

const lengthOf = (g: THREE.BufferGeometry) => (g.index ?? g.attributes.position).count;

export function bakeMerged(parts: Part[], keep: [string, number][], flipV: boolean): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.g.attributes.position.count; ni += lengthOf(p.g); }
  const normals = !keep.some(([k]) => k === 'normal');
  const layout: [string, number][] = normals ? [...keep, ['normal', 3]] : keep;
  const outs = layout.map(([, size]) => new Float32Array(nv * size));
  const pos = outs[layout.findIndex(([k]) => k === 'position')], nor = outs[layout.findIndex(([k]) => k === 'normal')];
  const idx = parts.length > 1 && nv <= 65535 ? new Uint16Array(ni) : new Uint32Array(ni);
  let v = 0, w = 0;
  for (const { g, m, tint } of parts) {
    const count = g.attributes.position.count;
    for (let l = 0; l < keep.length; l++) {
      const [k, size] = keep[l], a = g.attributes[k] as Attr | undefined, out = outs[l], o = v * size;
      if (!a) {
        if (k !== 'color') continue;
        out.fill(1, o, o + count * size);
      } else {
        if (size === 4 && Math.min(size, a.itemSize) === 3) out.fill(1, o, o + count * 4);
        writeFloats(a, size, out, o);
      }
      if (k === 'position') place(out, o, count, m);
      else if (k === 'normal') turn(out, o, count, m);
      else if (k === 'uv' && flipV) for (let i = o + 1, end = o + count * 2; i < end; i += 2) out[i] = -out[i];
      else if (k === 'color' && tint) for (let i = o, end = o + count * size; i < end; i += size) { out[i] *= tint.r; out[i + 1] *= tint.g; out[i + 2] *= tint.b; }
    }
    const src = g.index?.array, n = lengthOf(g);
    if (src instanceof Uint16Array && idx instanceof Uint16Array) shift16(src, idx, w, n, v);
    else if (src instanceof Uint16Array) shift32(src, idx as Uint32Array, w, n, v);
    else if (src) for (let i = 0; i < n; i++) idx[w + i] = src[i] + v;
    else for (let i = 0; i < n; i++) idx[w + i] = i + v;
    if (m.determinant() < 0) for (let i = w; i + 2 < w + n; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    if (normals) {
      const own = new THREE.BufferGeometry(), sub = pos.slice(v * 3, (v + count) * 3);
      own.setAttribute('position', new THREE.BufferAttribute(sub, 3));
      own.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx.subarray(w, w + n), (i) => i - v), 1));
      own.computeVertexNormals();
      nor.set(own.attributes.normal.array as Float32Array, v * 3);
    }
    v += count; w += n;
  }
  const out = new THREE.BufferGeometry();
  layout.forEach(([k, size], l) => out.setAttribute(k, new THREE.BufferAttribute(outs[l], size)));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
