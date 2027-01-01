
import type * as THREE from 'three';
import { lightCabin, type Cabin } from '../climb/research/buscabin.ts';
import { Packed, STRIDE } from '../compiled.ts';
import { L, WHITE_UV, type Rig } from '../mesh.ts';
import { measureAll, type Measured, type Spans } from './spans.ts';

export interface Piece {
  group: number; n: number;
  pos: number; nrm: number; uv: number; col: number;
  cols: number;
  idx: number; count: number; wide: boolean;
  m: number[]; nm: number[]; rig: Rig; flip: boolean;
  r: number; g: number; b: number; rough: number; metal: number; coat: number;
  ch: number; lift: number; split: number;
  lit?: [string, boolean];
}
export interface Job { data: ArrayBuffer; pieces: Piece[]; groups: [verts: number, faces: number][]; room: Cabin | null;   spans?: Spans[] }
export interface Made { buf: Float32Array; idx: Uint16Array | Uint32Array; bounds: number[] | null; cabin: boolean;   measured?: Measured }

function paint(out: Float32Array, first: number, q: Piece, f: Float32Array) {
  const { n, r, g, b, rough, metal, coat, ch, lift, split, uv, col, cols, pos } = q;
  const fixed = ch + lift, other = L.emB + lift, m = q.m;
  const m0 = m[0], m3 = m[3], m4 = m[4], m7 = m[7], m8 = m[8], m11 = m[11], m12 = m[12], m15 = m[15];
  const u0 = WHITE_UV[0], v0 = WHITE_UV[1];
  for (let i = 0, o = first; i < n; i++, o += STRIDE) {
    if (col >= 0) { const c = col + i * cols; out[o + 6] = r * f[c]; out[o + 7] = g * f[c + 1]; out[o + 8] = b * f[c + 2]; }
    else { out[o + 6] = r; out[o + 7] = g; out[o + 8] = b; }
    out[o + 9] = rough; out[o + 10] = metal; out[o + 11] = coat;
    if (ch === L.emA) {
      const k = pos + i * 3, x = f[k], y = f[k + 1], z = f[k + 2];
      out[o + 12] = (m0 * x + m4 * y + m8 * z + m12) * (1 / (m3 * x + m7 * y + m11 * z + m15)) > split ? other : fixed;
    } else out[o + 12] = fixed;
    if (uv >= 0) { out[o + 13] = f[uv + i * 2]; out[o + 14] = f[uv + i * 2 + 1]; }
    else { out[o + 13] = u0; out[o + 14] = v0; }
  }
}

export function fill({ data, pieces, groups, room, spans }: Job): Made[] {
  const f = new Float32Array(data), made = groups.map(([v, i]) => new Packed(v, i)), cabin = groups.map(() => false);
  for (const q of pieces) {
    const G = made[q.group], n = q.n, base = G.count;
    const first = G.shape(n, f.subarray(q.pos, q.pos + n * 3), q.nrm >= 0 ? f.subarray(q.nrm, q.nrm + n * 3) : null, q.m, q.nm, q.rig);
    paint(G.buf, first, q, f);
    const I = q.idx < 0 ? null : ({ count: q.count, array: q.wide ? new Uint32Array(data, q.idx * 4, q.count) : new Uint16Array(data, q.idx * 4, q.count) } as unknown as THREE.BufferAttribute);
    G.faces(I, n, base, q.flip);
    if (room && q.lit && lightCabin(room, { name: q.lit[0], transparent: q.lit[1] } as THREE.MeshStandardMaterial, G.buf, first, n, false)) cabin[q.group] = true;
  }
  const out: Made[] = made.map((G, i) => {
    const geo = G.build(), box = geo.boundingBox!, s = geo.boundingSphere!;
    const plain = G.buf.length > 0 && box.min.x <= box.max.x;
    return { buf: G.buf, idx: geo.index!.array as Uint16Array | Uint32Array, cabin: cabin[i], bounds: plain ? [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, s.center.x, s.center.y, s.center.z, s.radius] : null };
  });
  if (spans && out.length) out[0].measured = measureAll(out, spans);
  return out;
}
