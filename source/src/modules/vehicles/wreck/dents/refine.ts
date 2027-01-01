
import { BufferAttribute, BufferGeometry, type InterleavedBufferAttribute } from 'three';
import { boxesFrom, pick, sift, Splitter, without } from '../../drive-hitches/split.ts';
import { vehicleGeometry } from '../../mesh.ts';
import type { Part } from '../../model.ts';
import { restoreAhead } from '../../packed.ts';
import { fitPanes, keepPanes } from '../../panes.ts';

const S = 19;

export interface Refined {
  parts: Part[];
  own: BufferGeometry[]; lent: BufferGeometry[];
  added: number;
}

export function refine(parts: Part[], boxes: ArrayLike<number>, grain: number, budget: number): Refined | null {
  const it = refining(parts, boxes, grain, budget);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

export function* refining(parts: Part[], boxes: ArrayLike<number>, grain: number, budget: number, out: Refined = { parts: [], own: [], lent: [], added: 0 }): Generator<void, Refined | null> {
  const { B, all } = boxesFrom(boxes);
  for (const p of parts) {
    const buf = (p.geo.attributes.position as InterleavedBufferAttribute | undefined)?.data, index = p.geo.index, I = index?.array as Uint16Array | Uint32Array | undefined;
    if (!buf || buf.stride !== S || !I || out.added >= budget) { out.parts.push(p); continue; }
    if (p.glass) fitPanes(p.geo);
    const coarse = yield* sift(buf, index!, I, grain, 5000);
    const picked = pick(coarse, B, all);
    if (!picked.length) { out.parts.push(p); continue; }

    yield;
    yield* restoreAhead(buf);
    const whole = buf.count < 24000;
    const W = new Splitter(buf.array as Float32Array, buf.count, whole, picked.length, B, grain);
    for (let q = 0; q < picked.length;) { if (q) yield; q = W.run(buf.array as Float32Array, I, picked, q, 1500); }
    yield;
    const { rest, r } = without(I, picked), { V, n, m } = W, idx = W.idx.subarray(0, m);
    out.added += W.made;
    yield;
    if (whole) {
      const all = new (n > 65535 ? Uint32Array : Uint16Array)(r + m);
      all.set(rest); all.set(idx, r);
      const g = vehicleGeometry(V.slice(0, n * S), all);
      if (p.glass) keepPanes(g);
      out.own.push(g); out.parts.push({ ...p, geo: g });
      yield;
      continue;
    }
    if (r) {
      const g = new BufferGeometry();
      for (const name in p.geo.attributes) g.setAttribute(name, p.geo.attributes[name]);
      g.setIndex(new BufferAttribute(rest, 1));
      g.boundingBox = p.geo.boundingBox; g.boundingSphere = p.geo.boundingSphere;
      g.userData.shared = g.userData.lent = true;
      out.lent.push(g); out.parts.push({ ...p, geo: g });
    }
    const g = vehicleGeometry(V.slice(0, n * S), n > 65535 ? idx.slice() : new Uint16Array(idx));
    if (p.glass) keepPanes(g);
    out.own.push(g); out.parts.push({ ...p, geo: g });
    yield;
  }
  return out.added ? out : null;
}

export function unrefine(R: Refined) {
  for (const g of R.lent) { for (const name in g.attributes) g.deleteAttribute(name); g.dispose(); }
  for (const g of R.own) g.dispose();
}
