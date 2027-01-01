
import { codeLater, forget, type Holder } from '../../../core/slim/geometry.ts';
import { weave } from '../fartrim.ts';
import type { Verts } from '../pack.ts';

export interface Member { x: number; z: number; covered: boolean }
export interface Piece<L> { l: L; p: Verts }

const FIELDS = [['pos', 3], ['nor', 3], ['uv', 2], ['col', 3], ['srf', 4]] as const;

interface Kept { v0: number; nv: number; i0: number; ni: number; box: number[]; region: string }

export class Spare<L extends Member> {
  private kept = new Map<L, Kept>();
  private fields: Holder[] = [];
  private idx: Uint32Array = new Uint32Array(0);
  private batch: (parts: Piece<L>[]) => void = () => {};

  hold(regions: Map<string, Piece<L>[]>, away: (l: L) => boolean, batch: (parts: Piece<L>[]) => void) {
    this.kept.clear(); this.fields.forEach(forget); this.fields = []; this.batch = batch;
    const all = [...regions.values()].flat(), out = all.filter((q) => away(q.l));
    if (out.length && out.length === all.length) out.splice(out.indexOf(out.reduce((a, b) => (b.p.idx.length < a.p.idx.length ? b : a))), 1);
    if (!out.length) return;
    let nv = 0, ni = 0;
    for (const { p } of out) { nv += p.pos.length / 3; ni += p.idx.length; }
    const store = FIELDS.map(([, k]) => new Float32Array(nv * k)), gone = new Set(out.map((q) => q.l));
    this.idx = new Uint32Array(ni);
    nv = ni = 0;
    for (const [region, parts] of regions) {
      for (const { l, p } of parts) {
        if (!gone.has(l)) continue;
        const n = p.pos.length / 3;
        FIELDS.forEach(([f, k], j) => store[j].set(p[f], nv * k));
        this.idx.set(p.idx, ni);
        this.kept.set(l, { v0: nv, nv: n, i0: ni, ni: p.idx.length, box: p.box, region });
        nv += n; ni += p.idx.length;
      }
      const left = parts.filter((q) => !gone.has(q.l));
      if (left.length) regions.set(region, left); else regions.delete(region);
    }
    this.fields = store.map((array, j) => { const h: Holder = { array }; codeLater(h, FIELDS[j][1] * 4); return h; });
  }

  release(l: L) {
    const first = this.kept.get(l);
    if (!first) return;
    const parts: Piece<L>[] = [], src = this.fields.map((h) => h.array as Float32Array);
    for (const [m, k] of this.kept) {
      if (m !== l && (m.covered || k.region !== first.region)) continue;
      const [pos, nor, uv, col, srf] = FIELDS.map(([, w], j) => src[j].slice(k.v0 * w, (k.v0 + k.nv) * w));
      parts.push({ l: m, p: { pos, nor, uv, col, srf, idx: this.idx.slice(k.i0, k.i0 + k.ni), box: k.box } });
    }
    this.batch(parts.sort((a, b) => weave(a.l) - weave(b.l)));
    for (const q of parts) this.kept.delete(q.l);
    if (!this.kept.size) { this.fields.forEach(forget); this.fields = []; this.idx = new Uint32Array(0); }
  }
}
