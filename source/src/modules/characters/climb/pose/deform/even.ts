import type { BufferGeometry } from 'three/webgpu';
import { evenWeights } from '../../../animdeform/even.ts';
import type { Part } from '../../../detail/bind.ts';
import type { EvenMesh } from '../../../lanes/mix/evenaway.ts';
import type { Rig } from '../../../rig.ts';
import { marksOf } from '../authored.ts';
import type { Binding } from '../lane.ts';

const SKIN = 7;
interface Waiting { p: Part; bare: boolean; apart?: (i: number) => number }
const waiting = new WeakMap<object, Waiting>();

export function evenLater(rig: Rig, parts: Part[], skins: Binding['skins']) {
  const marks = marksOf(parts, skins);
  for (const p of parts) {
    if (p.kind !== 'body' || !p.n) continue;
    const S = p.g.attributes.aSurf;
    let skin = 0, cloth = 0;
    for (let i = 0; i < p.n; i++) { const k = S ? Math.round(S.getX(i)) : p.S[i]; if (k === SKIN) skin++; else if (k < SKIN) cloth++; }
    if (skin + cloth < p.n * 0.5) continue;
    const M = marks?.get(p), bare = skin > cloth;
    if (bare) {
      let low = 0;
      for (let i = 0; i < p.n; i++) if (p.P[i * 3 + 1] < rig.rest[2].y) low++;
      if (low > p.n * 0.5) continue;
    }
    waiting.set(p.W, { p, bare, apart: M && ((i) => (M[i] > 0.75 ? 1 : 0)) });
  }
}

export function evenNow(geos: BufferGeometry[], rig: Rig) {
  for (const g of geos) {
    const W = g.attributes.aWeights?.array, w = W && waiting.get(W);
    if (!w) continue;
    waiting.delete(W);
    evenWeights(w.p.g, rig, w.bare, w.apart);
  }
}

export function evenCopies(geos: BufferGeometry[]) {
  const list: { mesh: EvenMesh; p: Part }[] = [];
  for (const g of geos) {
    const W = g.attributes.aWeights?.array, w = W && waiting.get(W);
    if (!w) continue;
    waiting.delete(W);
    const { p, bare, apart } = w, A = p.g.attributes;
    if (!p.g.index || !(A.position.array instanceof Float32Array) || !(A.aWeights.array instanceof Float32Array)) continue;
    list.push({ p, mesh: { pos: A.position.array.slice(), bones: (A.aBones.array as Float32Array).slice(), wts: A.aWeights.array.slice(), index: Uint32Array.from(p.g.index.array), skin: bare, apart: apart && Uint8Array.from({ length: p.n }, (_, i) => apart(i)) } });
  }
  return list;
}
