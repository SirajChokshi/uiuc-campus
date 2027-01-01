import { KeptMerge } from '../../core/kept-merge.ts';
import type { Inst, Piece, Soup } from './bake.ts';

export class KeptSoup {
  private kept: KeptMerge<Piece[], Inst>;
  constructor(soup: Soup) {
    this.kept = new KeptMerge<Piece[], Inst>({
      mesh: soup.mesh,
      room: (nv, ni) => soup.reset(nv, ni),
      parts: (p) => p,
      put: (pieces, o, at) => { soup.nv = at; soup.ni = 0; for (const p of pieces) soup.add(p, o, false); },
    });
  }
  fill(list: readonly { pieces: Piece[]; list: readonly Inst[] }[]) {
    const K = this.kept;
    K.begin();
    for (const b of list) for (let i = 0; i < b.list.length; i++) K.add(b.pieces, b.list[i]);
    K.commit();
  }
}
