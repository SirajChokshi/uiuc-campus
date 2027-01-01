import { BufferAttribute, BufferGeometry, Matrix4, Sphere, Vector3 } from 'three';
import type { Part } from '../../model.ts';
import { fitPanes } from '../../panes.ts';
import { bufferOf, levels, type Authored, type AuthoredPart, type Level, type Piece, type PieceId, type Run } from './read.ts';

export { SURFACES } from './read.ts';
export type { Authored, AuthoredLamp, AuthoredPane, AuthoredPart, PaneId, Piece, PieceId, Span, SurfaceClass } from './read.ts';

const KEEP = 12;

function levelOf(parts: Part[]): Level | null {
  for (let i = 0; i < parts.length; i++) {
    const b = bufferOf(parts[i]), l = b && levels.get(b);
    if (l) return l;
  }
  return null;
}

export const authoredOf = (parts: Part[]): Authored | null => levelOf(parts)?.a ?? null;

export const surfaceIndex = (p: Part) => { const b = bufferOf(p); return (b && levels.get(b)?.at.get(b)) ?? -1; };

export interface Split {
  body: Part[];
  pieces: Partial<Record<PieceId, Part[]>>;
}
interface Made { parts: Part[]; own: Part[] }
interface Cache { sets: Map<string, { split: Split; body: Made; used: number }>; pieces: Map<string, Made> }
const find = (a: Authored, id: PieceId) => (a.parts as Partial<Record<PieceId, Piece>>)[id] ?? (a.panes as Partial<Record<PieceId, Piece>>)[id];
const caches = new WeakMap<Level, Map<Part[], Cache>>();
type Drop = (parts: Part[]) => void;
let drop: Drop | null = null;

export function splitAuthored(parts: Part[], chosen: Iterable<PieceId>, forget?: Drop): Split | null {
  const L = levelOf(parts);
  if (!L) return null;
  if (forget) drop = forget;
  const ids = [...new Set(chosen)].filter((id) => find(L.a, id)).sort(), key = ids.join();
  let by = caches.get(L);
  if (!by) caches.set(L, (by = new Map()));
  let C = by.get(parts);
  if (!C) by.set(parts, (C = { sets: new Map(), pieces: new Map() }));
  const had = C.sets.get(key), now = performance.now();
  if (had) { had.used = now; C.sets.delete(key); C.sets.set(key, had); return had.split; }

  const want = new Set<PieceId>(ids);
  const dest = (r: Run): PieceId | '' | null => {
    if (r.under && !r.under.some((u) => want.has(u))) return null;
    for (const id of r.chain) if (want.has(id)) return id;
    return '';
  };
  const cut = (to: PieceId | ''): Made => {
    const out: Made = { parts: [], own: [] };
    const box = to ? find(L.a, to)!.bounds : null;
    for (const p of L.unseen.length ? [...parts, ...L.unseen] : parts) {
      const b = bufferOf(p), k = b && L.at.get(b), idx = p.geo.index?.array as Uint16Array | Uint32Array | undefined;
      if (k === undefined || !idx) { if (!to) out.parts.push(p); continue; }
      const runs = L.runs[k], take = runs.map((r) => dest(r) === to), more = L.hidden[k];
      if (!take.includes(true)) continue;
      if (!to && runs.every((r, i) => take[i] !== !!r.under)) { if (idx.length) out.parts.push(p); continue; }
      if (p.glass) fitPanes(L.parts[k].geo);
      const of = new Uint8Array(b!.count);
      runs.forEach((r, i) => { if (take[i]) of.fill(1, i ? runs[i - 1].end : 0, r.end); });
      const kept = new (idx.constructor as Uint32ArrayConstructor)(idx.length + (more?.length ?? 0));
      let n = 0;
      for (let t = 0; t + 2 < idx.length; t += 3) if (of[idx[t]]) { kept[n++] = idx[t]; kept[n++] = idx[t + 1]; kept[n++] = idx[t + 2]; }
      if (more) for (let t = 0; t + 2 < more.length; t += 3) if (of[more[t]]) { kept[n++] = more[t]; kept[n++] = more[t + 1]; kept[n++] = more[t + 2]; }
      if (!n) continue;
      const g = new BufferGeometry();
      for (const name in p.geo.attributes) g.setAttribute(name, p.geo.attributes[name]);
      g.setIndex(new BufferAttribute(kept.slice(0, n), 1));
      g.boundingBox = box ? box.clone() : p.geo.boundingBox;
      g.boundingSphere = box ? box.getBoundingSphere(new Sphere()) : p.geo.boundingSphere;
      g.userData.shared = g.userData.lent = true;
      const q = { ...p, geo: g };
      out.parts.push(q); out.own.push(q);
    }
    return out;
  };

  if (drop && C.sets.size >= KEEP) {
    const [old, s] = C.sets.entries().next().value!;
    if (now - s.used > 1000) { C.sets.delete(old); free(s.body); }
  }
  const body = cut(''), split: Split = { body: body.parts, pieces: {} };
  for (const id of ids) {
    let pk = `${id}:`;
    for (const rs of L.runs) for (const r of rs) if (r.chain.includes(id)) pk += dest(r) === id ? '1' : '0';
    let m = C.pieces.get(pk);
    if (!m) C.pieces.set(pk, (m = cut(id)));
    split.pieces[id] = m.parts;
  }
  C.sets.set(key, { split, body, used: now });
  return split;
}

function free(m: Made) {
  if (!m.parts.length) return;
  drop?.(m.parts);
  for (const { geo } of m.own) {
    for (const name in geo.attributes) geo.deleteAttribute(name);
    geo.dispose();
  }
}

export function releaseAuthored(parts: Part[]) {
  const L = levelOf(parts), by = L && caches.get(L);
  if (!L || !by) return;
  for (const [src, C] of by) {
    if (src !== parts && parts !== L.parts) continue;
    for (const s of C.sets.values()) free(s.body);
    for (const m of C.pieces.values()) free(m);
    by.delete(src);
  }
}

const axis = new Vector3();
export function openMatrix(p: AuthoredPart, k: number, out = new Matrix4()) {
  if (p.slide) return out.makeTranslation(p.slide[0] * k, p.slide[1] * k, p.slide[2] * k);
  const [x, y, z] = p.pivot, e = out.makeRotationAxis(axis.fromArray(p.axis), p.open * k).elements;
  e[12] = x - (e[0] * x + e[4] * y + e[8] * z);
  e[13] = y - (e[1] * x + e[5] * y + e[9] * z);
  e[14] = z - (e[2] * x + e[6] * y + e[10] * z);
  return out;
}
