import * as THREE from 'three/webgpu';
import type { Piece } from '../authored.ts';
import { skinValues } from '../lanes/draw/skinread.ts';
import { kitLevel, type Assembly, type KitLevel } from './assemble.ts';
import { SLOTS, partKey, type Parts } from './format.ts';

const compact = new WeakMap<Assembly, Piece[]>();

export function alone(a: Assembly): Piece[] {
  let out = compact.get(a);
  if (out) return out;
  out = a.pieces.map((p) => {
    const g = p.geometry, A = g.attributes, I = g.index!.array;
    const to = new Int32Array(A.position.count).fill(-1), ids: number[] = [], idx = new Uint32Array(I.length);
    for (let t = 0; t < I.length; t++) {
      const v = I[t];
      if (to[v] < 0) { to[v] = ids.length; ids.push(v); }
      idx[t] = to[v];
    }
    const P = A.position.array as Float32Array, B = skinValues(A.aBones), W = skinValues(A.aWeights);
    const pos = new Float32Array(ids.length * 3), bones = new Float32Array(ids.length * 4), wts = new Float32Array(ids.length * 4);
    ids.forEach((v, k) => {
      for (let c = 0; c < 3; c++) pos[k * 3 + c] = P[v * 3 + c];
      for (let c = 0; c < 4; c++) { bones[k * 4 + c] = B[v * 4 + c]; wts[k * 4 + c] = W[v * 4 + c]; }
    });
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    c.setAttribute('aBones', new THREE.BufferAttribute(bones, 4));
    c.setAttribute('aWeights', new THREE.BufferAttribute(wts, 4));
    c.setIndex(new THREE.BufferAttribute(idx, 1));
    c.userData = g.userData;
    return { geometry: c, material: p.material };
  });
  compact.set(a, out);
  return out;
}

const heavy = new WeakMap<KitLevel, Assembly>();

export function heaviest(L: KitLevel): Assembly {
  const had = heavy.get(L);
  if (had) return had;
  const boxes = new Map<string, THREE.Box3>(), v = new THREE.Vector3();
  for (const s of L.shared) {
    const P = s.piece.geometry.attributes.position.array as Float32Array;
    for (const r of s.layout.ranges) {
      const k = partKey(r.slot, r.name);
      let b = boxes.get(k);
      if (!b) boxes.set(k, (b = new THREE.Box3()));
      for (let i = r.v; i < r.v + r.vn; i++) b.expandByPoint(v.fromArray(P, i * 3));
    }
  }
  const bulk = (k: string) => { const b = boxes.get(k); if (!b) return -1; b.getSize(v); return (v.x + 0.01) * (v.y + 0.01) * (v.z + 0.01); };
  const parts: Parts = {};
  for (const slot of SLOTS) {
    let best = -1;
    for (const p of L.kit.parts) {
      if (p.slot !== slot) continue;
      const n = bulk(partKey(slot, p.name));
      if (n > best) { best = n; parts[slot] = p.name; }
    }
  }
  for (const p of L.kit.parts) {
    if (!p.covers.length || parts[p.slot] !== p.name) continue;
    const other = L.kit.parts.filter((q) => q.slot === p.slot && !q.covers.length).sort((a, b) => bulk(partKey(b.slot, b.name)) - bulk(partKey(a.slot, a.name)))[0];
    if (!other) continue;
    const rest = p.covers.reduce((s, c) => s + (parts[c] ? Math.max(0, bulk(partKey(c, parts[c]!))) : 0), 0);
    if (bulk(partKey(other.slot, other.name)) + rest > bulk(partKey(p.slot, p.name))) parts[p.slot] = other.name;
  }
  const a = L.whole(parts);
  heavy.set(L, a);
  return a;
}

export function cabinPieces(pieces: Piece[]): Piece[] {
  const L = kitLevel(pieces);
  return L ? alone(heaviest(L)) : pieces;
}
