
import type * as THREE from 'three/webgpu';

export const VERSION = 1;
const MAGIC = 0x4c485346;

export interface ShellEntry {
  hero: string;
  revision: string | number;
  level: number;
  file: string;
  bytes: number;
  print: Print;
  license: { license: string; source: string };
}

export interface Print { tris: number; box: number[]; area: number }

export interface ShellHead {
  v: number;
  hero: string;
  revision: string | number;
  verts: number;
  tris: number;
  lo: number[];
  size: number[];
  parts: [number, number, number];
  rough: number;
  twoSided: boolean;
  glow: number[];
}



type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function printOf(root: THREE.Object3D): Print {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], p = new Float64Array(9);
  let tris = 0, area = 0;
  for (const o of root.children as THREE.Mesh[]) {
    const g = o.geometry, a = g?.attributes.position as Attr | undefined;
    if (!o.isMesh || !a) continue;
    const idx = g.index?.array, n = Math.floor((idx ? idx.length : a.count) / 3) * 3, e = o.matrix.elements;
    tris += (n / 3) * ((o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1);
    for (let i = 0; i < n; i++) {
      const k = idx ? idx[i] : i, x = a.getX(k), y = a.getY(k), z = a.getZ(k), j = (i % 3) * 3;
      p[j] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      for (let c = 0; c < 3; c++) { const v = p[j + c]; if (v < box[c]) box[c] = v; if (v > box[c + 3]) box[c + 3] = v; }
      if (j === 6) {
        const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
        area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      }
    }
  }
  return { tris, box: box.map((v) => Math.round(v * 100) / 100), area: Math.round(area * 10) / 10 };
}

export const samePrint = (a: Print, b: Print) =>
  Math.abs(a.tris - b.tris) <= Math.max(4, a.tris * 0.02) && Math.abs(a.area - b.area) <= Math.max(1, a.area * 0.01)
  && a.box.length === 6 && a.box.every((v, i) => Math.abs(v - b.box[i]) <= 0.15);

export function revKey(revision: string | number) {
  return String(revision).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'none';
}

export interface Geometry { pos: Float32Array; nrm: Float32Array; uv: Float32Array; idx: Uint32Array }


const wide = (verts: number) => verts > 65535;

export function encodeGeometry(g: Geometry, lo: number[], size: number[]): Uint8Array {
  const n = g.pos.length / 3, m = g.idx.length, ib = wide(n) ? 4 : 2;
  const out = new Uint8Array(n * 12 + m * ib), d = new DataView(out.buffer);
  const q = (v: number) => Math.max(0, Math.min(65535, Math.round(v * 65535)));
  let o = 0;
  const plane = (count: number, stride: number, get: (i: number) => number) => {
    let prev = 0;
    for (let i = 0; i < count; i++, o += stride) {
      const v = get(i), w = (v - prev) >>> 0; prev = v;
      if (stride === 2) d.setUint16(o, w & 0xffff, true); else d.setUint32(o, w, true);
    }
  };
  for (let c = 0; c < 3; c++) plane(n, 2, (i) => q((g.pos[i * 3 + c] - lo[c]) / size[c]));
  for (let i = 0; i < n; i++) {
    let x = g.nrm[i * 3], y = g.nrm[i * 3 + 1]; const z = g.nrm[i * 3 + 2], s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    x /= s; y /= s;
    if (z < 0) { const ox = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), oy = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = ox; y = oy; }
    d.setInt8(o + i, Math.round(x * 127)); d.setInt8(o + n + i, Math.round(y * 127));
  }
  o += n * 2;
  for (let c = 0; c < 2; c++) plane(n, 2, (i) => q(g.uv[i * 2 + c]));
  plane(m, ib, (i) => g.idx[i]);
  return out;
}

export function decodeGeometry(b: Uint8Array, h: ShellHead): Geometry {
  const n = h.verts, m = h.tris * 3, ib = wide(n) ? 4 : 2;
  if (b.byteLength !== n * 12 + m * ib) throw new Error('geometry has the wrong size');
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(m);
  let o = 0;
  for (let c = 0; c < 3; c++) for (let i = 0, v = 0; i < n; i++, o += 2) { v = (v + d.getUint16(o, true)) & 0xffff; pos[i * 3 + c] = h.lo[c] + (v / 65535) * h.size[c]; }
  for (let i = 0; i < n; i++) {
    let x = d.getInt8(o + i) / 127, y = d.getInt8(o + n + i) / 127;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const ox = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), oy = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = ox; y = oy; }
    const l = Math.hypot(x, y, z) || 1;
    nrm[i * 3] = x / l; nrm[i * 3 + 1] = y / l; nrm[i * 3 + 2] = z / l;
  }
  o += n * 2;
  for (let c = 0; c < 2; c++) for (let i = 0, v = 0; i < n; i++, o += 2) { v = (v + d.getUint16(o, true)) & 0xffff; uv[i * 2 + c] = v / 65535; }
  for (let i = 0, v = 0; i < m; i++, o += ib) {
    v = ib === 2 ? (v + d.getUint16(o, true)) & 0xffff : (v + d.getUint32(o, true)) >>> 0;
    if (v >= n) throw new Error('index out of range');
    idx[i] = v;
  }
  return { pos, nrm, uv, idx };
}

export function packShell(h: ShellHead, parts: Uint8Array[]): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(h)), out = new Uint8Array(8 + json.length + parts.reduce((s, p) => s + p.length, 0)), d = new DataView(out.buffer);
  d.setUint32(0, MAGIC, true); d.setUint32(4, json.length, true);
  out.set(json, 8);
  let o = 8 + json.length;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function unpackShell(buf: ArrayBuffer) {
  const d = new DataView(buf);
  if (buf.byteLength < 8 || d.getUint32(0, true) !== MAGIC) throw new Error('not a far shell');
  const len = d.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as ShellHead;
  if (head.v !== VERSION) throw new Error(`far shell version ${head.v}`);
  let o = 8 + len;
  const parts = head.parts.map((n) => { const p = new Uint8Array(buf, o, n); o += n; return p; });
  if (o !== buf.byteLength) throw new Error('far shell is cut short');
  return { head, parts };
}
