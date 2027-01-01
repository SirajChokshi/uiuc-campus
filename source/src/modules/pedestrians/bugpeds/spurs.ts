import type { Agent } from '../agent.ts';
import type { WalkNet, WEdge, WNode } from '../network.ts';

const LONGEST = 120;
const FEW = 0.05;

const known = new WeakMap<WalkNet, { size: number; out: Map<WEdge, number> }>();

function survey(net: WalkNet) {
  const out = new Map<WEdge, number>(), left = new Int32Array(net.nodes.length), reach = new Float32Array(net.nodes.length);
  const leaves: WNode[] = [], peeled: WEdge[] = [];
  for (const n of net.nodes) { left[n.id] = n.edges.length; if (n.edges.length === 1) leaves.push(n); }
  while (leaves.length) {
    const n = leaves.pop()!;
    for (const e of n.edges) {
      if (out.has(e)) continue;
      const m = e.a === n ? e.b : e.a;
      out.set(e, e.a === n ? 1 : -1); peeled.push(e);
      reach[m.id] = Math.max(reach[m.id], reach[n.id] + e.len);
      if (--left[m.id] === 1) leaves.push(m);
    }
  }
  const spared = new Uint8Array(net.nodes.length);
  for (const n of net.nodes) if (left[n.id] !== 1 && reach[n.id] > 0 && (left[n.id] < 2 || reach[n.id] > LONGEST)) spared[n.id] = 1;
  for (let i = peeled.length - 1; i >= 0; i--) {
    const e = peeled[i], root = out.get(e)! > 0 ? e.b : e.a;
    if (spared[root.id]) { out.delete(e); spared[(root === e.a ? e.b : e.a).id] = 1; }
  }
  return out;
}

function spurs(net: WalkNet) {
  let k = known.get(net);
  if (!k || k.size !== net.edges.length) known.set(net, (k = { size: net.edges.length, out: survey(net) }));
  return k.out;
}

export function wayOut(net: WalkNet, e: WEdge, dir: number) { return spurs(net).get(e) ?? dir; }

export function spurWeight(net: WalkNet, a: Agent, c: WEdge, n: WNode) {
  if (a.mind?.errand) return 1;
  const out = spurs(net).get(c);
  return out !== undefined && (out > 0 ? c.b : c.a) === n ? FEW : 1;
}
