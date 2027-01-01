import { BufferAttribute, BufferGeometry, type InterleavedBuffer, type InterleavedBufferAttribute } from 'three';
import type { P3 } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import type { PartName } from '../api.ts';
import { authoredOf, splitAuthored, type Authored, type AuthoredPart, type PieceId, type Split } from '../authored/index.ts';
import type { Wreck } from '../state.ts';
import { bufOf, idxOf, S, type Cut } from './cut.ts';
import { TEARABLE } from './wear.ts';

type Drop = (parts: Part[]) => void;
let drop: Drop | undefined;
export const dropWith = (d: Drop | undefined) => { drop = d; };

const masks = new WeakMap<Authored, number>();
export function realMask(parts: Part[] | undefined): number {
  const a = parts && authoredOf(parts);
  if (!a) return 0;
  let m = masks.get(a);
  if (m === undefined) {
    m = 0;
    TEARABLE.forEach((n, i) => { if (a.parts[n]?.separable) m! |= 1 << i; });
    masks.set(a, m);
  }
  return m;
}

export function realOf(m: Model | undefined): Authored | null {
  const L = m?.lods;
  return L ? (L[0] && authoredOf(L[0])) || (L[1] && authoredOf(L[1])) || null : null;
}

export function realLevel(m: Model, l: number, n: PartName, pick: (m: Model, l: number) => number): number {
  if (!realOf(m)) return -1;
  if (authoredOf(m.lods[l])?.parts[n]) return l;
  const o = 1 - l;
  return o >= 0 && m.lods[o] && authoredOf(m.lods[o])?.parts[n] && pick(m, o) === o ? o : -1;
}

export const realPart = (parts: Part[], n: PartName): AuthoredPart | null => {
  const p = authoredOf(parts)?.parts[n];
  return p?.separable ? p : null;
};

const names = (bits: number) => TEARABLE.filter((_, i) => bits & (1 << i));

const recent = new WeakMap<Part[], Map<number, { s: Split; at: number }>>();
export function splitOff(parts: Part[], bits: number): Split {
  let by = recent.get(parts);
  if (!by) recent.set(parts, (by = new Map()));
  const had = by.get(bits), now = performance.now();
  if (had && now - had.at < 250) return had.s;
  const s = splitAuthored(parts, names(bits), drop)!;
  by.set(bits, { s, at: now });
  return s;
}

export function splitLost(w: Wreck, parts: Part[], also?: Iterable<PieceId>): Split | null {
  if (!authoredOf(parts)) return null;
  const bits = lostReal(w, parts);
  if (!also) return splitOff(parts, bits);
  return splitAuthored(parts, [...names(bits), ...also], drop);
}

export function bodyWithout(w: Wreck, parts: Part[]): Part[] {
  const bits = lostReal(w, parts);
  return bits ? splitOff(parts, bits).body : parts;
}

function lostReal(w: Wreck, parts: Part[]) {
  const mask = realMask(parts);
  let bits = 0;
  for (let i = 0; mask >> i; i++) if (mask & (1 << i) && w.parts[TEARABLE[i]] === 'gone') bits |= 1 << i;
  return bits;
}

const DIRS: number[] = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) DIRS.push(x, y, z);
const N = DIRS.length / 3;

const measured = new WeakMap<Part[], Cut>();
export function measureSplit(parts: Part[], from: Part[]): Cut | null {
  const had = measured.get(parts);
  if (had) return had;
  const solid = parts.filter((p) => !p.glass), use = solid.length ? solid : parts;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, total = 0;
  for (const p of use) {
    const b = bufOf(p.geo), I = idxOf(p.geo);
    total += I.length;
    for (let t = 0; t < I.length; t++) {
      const o = I[t] * S, x = b[o], y = b[o + 1], z = b[o + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  }
  if (!(x1 >= x0)) return null;
  const mid: P3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], size: P3 = [x1 - x0, y1 - y0, z1 - z0];
  const kx = 1 / Math.max(size[0] / 2, 0.02), ky = 1 / Math.max(size[1] / 2, 0.02), kz = 1 / Math.max(size[2] / 2, 0.02);
  const best = new Float32Array(N).fill(-Infinity), hull = new Float32Array(N * 3), stride = Math.max(1, Math.floor(total / 600));
  for (const p of use) {
    const b = bufOf(p.geo), I = idxOf(p.geo);
    for (let t = 0; t < I.length; t += stride) {
      const o = I[t] * S, x = b[o] - mid[0], y = b[o + 1] - mid[1], z = b[o + 2] - mid[2], u = x * kx, v = y * ky, w = z * kz;
      for (let i = 0, j = 0; i < N; i++, j += 3) {
        const s = u * DIRS[j] + v * DIRS[j + 1] + w * DIRS[j + 2];
        if (s > best[i]) { best[i] = s; hull[j] = x; hull[j + 1] = y; hull[j + 2] = z; }
      }
    }
  }
  const cut = { parts, from, mid, size, hull };
  measured.set(parts, cut);
  return cut;
}

const bufferOf = (p: Part): InterleavedBuffer | undefined => (p.geo.attributes.position as InterleavedBufferAttribute | undefined)?.data;

const joined = new Map<Part[], Map<number, { parts: Part[]; own: Part[] }>>();

export function carveAndSplit(from: Part[], carved: Part[], bits: number): Part[] {
  let by = joined.get(carved);
  if (!by) joined.set(carved, (by = new Map()));
  const had = by.get(bits);
  if (had) return had.parts;
  const kept = new Map<InterleavedBuffer, Uint8Array>();
  for (const p of from) { const b = bufferOf(p); if (b) kept.set(b, new Uint8Array(b.count)); }
  for (const p of splitOff(from, bits).body) {
    const k = kept.get(bufferOf(p)!), I = idxOf(p.geo);
    if (k) for (let t = 0; t < I.length; t++) k[I[t]] = 1;
  }
  const out = { parts: [] as Part[], own: [] as Part[] };
  for (const p of carved) {
    const k = kept.get(bufferOf(p)!);
    if (!k) { out.parts.push(p); continue; }
    const I = idxOf(p.geo), idx = new (I.constructor as Uint32ArrayConstructor)(I.length);
    let n = 0;
    for (let t = 0; t < I.length; t += 3) if (k[I[t]]) { idx[n++] = I[t]; idx[n++] = I[t + 1]; idx[n++] = I[t + 2]; }
    if (!n) continue;
    const g = new BufferGeometry();
    for (const name in p.geo.attributes) g.setAttribute(name, p.geo.attributes[name]);
    g.setIndex(new BufferAttribute(idx.slice(0, n), 1));
    g.boundingBox = p.geo.boundingBox; g.boundingSphere = p.geo.boundingSphere;
    g.userData.shared = g.userData.lent = true;
    const q = { ...p, geo: g };
    out.parts.push(q); out.own.push(q);
  }
  by.set(bits, out);
  return out.parts;
}

export function unjoin(carved: Part[]) {
  const by = joined.get(carved);
  if (!by) return;
  joined.delete(carved);
  for (const { parts, own } of by.values()) {
    drop?.(parts);
    for (const { geo } of own) {
      for (const name in geo.attributes) geo.deleteAttribute(name);
      geo.dispose();
    }
  }
}

export function forgetSplits(parts: Part[]) { recent.delete(parts); }
