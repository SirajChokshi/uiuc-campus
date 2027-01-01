
import { scenery, street, treeShare } from '../../../core/hillclimb/walkin-street.ts';
import { outlook } from '../../../core/outlook.ts';
import { reach, type Ranked } from '../budget.ts';
import { TREES } from '../outlook.ts';
import { thinTrees } from '../storefronts/venue-trees.ts';

const M = 5, CLOSE = 0.4;

interface Ranges { close: number; near: number; mid: number; budget: [number, number, number] }
type Cost = (id: number) => number;

interface Trees {
  q: Ranges;
  last: { y: number };
  vis: Ranked;
  cost: Cost[];
  stepped: boolean;
  models: { stepTris: number }[];
  modelOf: ArrayLike<number>;
  planting?: { easing: { to(l: number, want: number, snap: boolean): number } };
  fill(from: unknown, snap: boolean): unknown;
  fillPlants(view: unknown): void;
}

function whole<T>(f: () => T): T {
  outlook.thin = false;
  try { return f(); } finally { outlook.thin = true; }
}

export function partRanges<R extends Ranges>(out: R, q: R, n: Pick<Trees, 'vis' | 'cost' | 'stepped' | 'models' | 'modelOf'>) {
  const { vis, cost: [cost0, , , costStep] } = n;
  const close = n.stepped ? reach(vis, 0, q.close + M, q.budget[0] * CLOSE, cost0) * street.trees : 0;
  let left = q.budget[0];
  for (let j = 0; j < vis.n && vis.dist[j] < close; j++) if (n.models[n.modelOf[vis.id[j]]].stepTris) left -= cost0(vis.id[j]);
  out.close = close - M;
  out.near = treeShare(0, Math.max(0, reach(vis, 0, q.near + M, left, costStep) - M));
  out.mid = treeShare(Math.min(q.mid, TREES.mid), q.mid);
  out.budget[1] = treeShare(Math.min(q.budget[1], TREES.tris), q.budget[1]);
  return out;
}

export function walkedTrees(nature: object, again: () => void): () => void {
  const n = nature as Trees, fill = n.fill.bind(n), fillPlants = n.fillPlants.bind(n);

  n.fill = (from, snap) => {
    snap ||= street.glide;
    if (street.trees <= 0 || !thinTrees()) return fill(from, snap);
    if (street.trees >= 1) return whole(() => fill(from, snap));
    const q = n.q, vis = n.vis, part = { ...q, budget: [...q.budget] as Ranges['budget'] };
    vis.sort = () => { delete (vis as { sort?: unknown }).sort; vis.sort(); partRanges(part, q, n); };
    n.q = part;
    try { return whole(() => fill(from, snap)); } finally { n.q = q; delete (vis as { sort?: unknown }).sort; }
  };

  n.fillPlants = (view) => {
    const easing = street.glide ? n.planting?.easing : undefined;
    if (easing) { const to = easing.to.bind(easing); easing.to = (l, want) => to(l, want, true); }
    try {
      if (outlook.thin && street.trees >= 0.5) whole(() => fillPlants(view)); else fillPlants(view);
    } finally { if (easing) delete (easing as { to?: unknown }).to; }
  };

  return scenery('trees', () => { if (street.kept) n.last.y += 4; else again(); });
}
