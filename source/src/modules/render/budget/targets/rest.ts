import type { N } from '../../tsl.ts';

export interface Rest {
  lead: N;
  nodes: N[];
  live?: () => boolean;
  wake(): () => void;
}

const rests = new WeakMap<object, Rest[]>();

export function mayRest(graph: object, lead: N, nodes: N[], wake?: () => () => void, live?: () => boolean) {
  let list = rests.get(graph);
  if (!list) rests.set(graph, (list = []));
  list.push({ lead, nodes, live, wake: wake ?? (() => {
    const was = nodes.map((n) => n.autoUpdate);
    for (const n of nodes) n.autoUpdate = true;
    return () => nodes.forEach((n, i) => { n.autoUpdate = was[i]; });
  }) });
}

export const restsOf = (graph: object): Rest[] => rests.get(graph) ?? [];

export interface Late {
  due(): boolean;
  early(): void;
}
const lates = new WeakMap<object, Late[]>();

export function readsLate(graph: object, late: Late) {
  let list = lates.get(graph);
  if (!list) lates.set(graph, (list = []));
  list.push(late);
}
export const latesOf = (graph: object): Late[] => lates.get(graph) ?? [];
