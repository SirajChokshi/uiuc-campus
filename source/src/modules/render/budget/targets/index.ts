import type { N } from '../../tsl.ts';
import { bareCanvas } from './canvas.ts';
import { Carriers } from './carry.ts';
import { Sharing } from './share.ts';
import { Store } from './store.ts';

export function targetKeeper(renderer: N, stored: boolean, made: (s: Sharing) => void) {
  if (!Store.fits(renderer)) return null;
  const c = new Carriers();
  return {
    side: (src: N, root: N) => c.side(src, root),
    note: (node: N, src: N, root: N) => c.note(node, src, root),
    attach(graph: N, r: N) {
      const s = Sharing.attach(r, graph, stored);
      if (s) { bareCanvas(r); made(s); }
      return s;
    },
  };
}
