import { measureFaces, withoutSmall, type Cut } from '../../core/small-faces.ts';
import type { XZ } from '../../core/data.ts';
import { SMOOTH, grained } from './grain.ts';
import { SURFACES, type Kit, type SignQuad, isSpray } from './kit.ts';

export interface Verts { pos: Float32Array; nor: Float32Array; uv: Float32Array; col: Float32Array; srf: Float32Array; idx: Uint32Array | Uint16Array; box: number[] }

export interface Packed extends Verts {
  colPos: Float32Array; colIdx: Uint32Array;
  cast: Uint32Array | Uint16Array;
  castCoarse?: Uint32Array | Uint16Array;
  signs: SignQuad[]; lamps: Kit['lamps'];
  clear?: { pos: Float32Array; nor: Float32Array; col: Float32Array };
  strays?: XZ[];
}

const index = (a: ArrayLike<number>, verts: number) => (verts < 65536 ? new Uint16Array(a) : new Uint32Array(a));

export function bounds(p: Float32Array) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < b[k]) b[k] = p[i]; if (p[i] > b[k + 3]) b[k + 3] = p[i]; }
  return p.length ? b : [0, 0, 0, 0, 0, 0];
}

const COARSE_CAST: Cut = { thin: 0.3, long: 0.8 };

export function pack(k: Kit, scale: [number, number][], [ox, oy, oz]: [number, number, number]): Packed {
  const b = k.buf, n = b.count, uv = new Float32Array(b.uv), srf = new Float32Array(b.srf), far = k.lod === 2;
  for (let i = 0; i < n; i++) {
    const s = scale[srf[i * 4]];
    if (!s) continue;
    const f = srf[i * 4] === SURFACES.plain && s[0] !== 1 && !grained(srf[i * 4 + 1], srf[i * 4 + 2], srf[i * 4 + 3]) ? SMOOTH : 1;
    uv[i * 2] *= s[0] * f; uv[i * 2 + 1] *= s[1] * f;
  }
  const pos = new Float32Array(b.pos), colPos = new Float32Array(far ? k.col.pos : []);
  for (let i = 0; i < colPos.length; i += 3) { colPos[i] += ox; colPos[i + 1] += oy; colPos[i + 2] += oz; }
  const cast: number[] = [];
  if (k.lod === 1) for (let i = 0; i < b.idx.length; i += 3) if (srf[b.idx[i] * 4] !== SURFACES.facade && !isSpray(srf, b.idx[i])) cast.push(b.idx[i], b.idx[i + 1], b.idx[i + 2]);
  const nor = new Float32Array(b.nor), casters = index(cast, n);
  return {
    pos, nor, uv, col: new Float32Array(b.col), srf, idx: index(b.idx, n), box: bounds(pos),
    colPos, colIdx: new Uint32Array(far ? k.col.idx : []), cast: casters,
    ...(cast.length ? { castCoarse: withoutSmall(measureFaces(pos, casters, 3, nor), casters, COARSE_CAST) } : {}),
    signs: k.signs.map((s) => ({ spec: { ...s.spec }, aspect: s.aspect, p: s.p })), lamps: k.lamps,
    ...(k.clear.pos.length ? { clear: { pos: new Float32Array(k.clear.pos), nor: new Float32Array(k.clear.nor), col: new Float32Array(k.clear.col) } } : {}),
  };
}

export const buffers = (p: Packed) => [p.pos, p.nor, p.uv, p.col, p.srf, p.idx, p.colPos, p.colIdx, p.cast, ...(p.castCoarse ? [p.castCoarse] : []), ...(p.clear ? [p.clear.pos, p.clear.nor, p.clear.col] : [])].map((a) => a.buffer as ArrayBuffer);

export function merge(parts: { v: Verts; at: [number, number, number] }[]): Verts & { spans: [number, number][] } {
  let nv = 0, ni = 0;
  for (const { v } of parts) { nv += v.pos.length / 3; ni += v.idx.length; }
  if (nv < 65536 && ni % 2) ni += 3;
  const o = { pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), col: new Float32Array(nv * 3), srf: new Float32Array(nv * 4), idx: nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni) };
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], spans: [number, number][] = [];
  nv = ni = 0;
  for (const { v, at } of parts) {
    for (let i = 0; i < v.pos.length; i++) o.pos[nv * 3 + i] = v.pos[i] + at[i % 3];
    o.nor.set(v.nor, nv * 3); o.uv.set(v.uv, nv * 2); o.col.set(v.col, nv * 3); o.srf.set(v.srf, nv * 4);
    for (let i = 0; i < v.idx.length; i++) o.idx[ni + i] = v.idx[i] + nv;
    spans.push([ni, ni + v.idx.length]);
    for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], v.box[k] + at[k]); box[k + 3] = Math.max(box[k + 3], v.box[k + 3] + at[k]); }
    nv += v.pos.length / 3; ni += v.idx.length;
  }
  return { ...o, box, spans };
}
