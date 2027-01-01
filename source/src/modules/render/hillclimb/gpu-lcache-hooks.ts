import type { N } from '../tsl.ts';

const DIRECT = ['directDiffuse', 'directSpecular'];

function body(b: N, n: N, depth: number): N {
  if (!n) return n;
  if (n.type === 'ConditionalNode') { expand(b, [n], depth); return n; }
  const call = n.isShaderCallNodeInternal ? n : typeof n.jsFunc === 'function' && typeof n.call === 'function' ? n.call() : null;
  if (!call) return n;
  expand(b, call.getOutputNode(b).nodes, depth);
  return call;
}

function expand(b: N, nodes: N[], depth = 0) {
  if (depth > 8) return;
  for (const n of nodes) {
    if (n.type === 'ConditionalNode') {
      n.ifNode = body(b, n.ifNode, depth + 1);
      n.elseNode = body(b, n.elseNode, depth + 1);
    } else if (n.isShaderCallNodeInternal) body(b, n, depth + 1);
    else if (n.type === 'LoopNode' && typeof n.getProperties === 'function') body(b, n.getProperties(b).returnsNode?.node, depth + 1);
  }
}

export function touchesDirect(b: N, hook: () => void): boolean {
  const R = b.context.reflectedLight, stack = b.stack;
  if (!R || !stack?.nodes) { hook(); return false; }
  let hit = false;
  const kept = DIRECT.map((k) => R[k]);
  DIRECT.forEach((k, i) => Object.defineProperty(R, k, { configurable: true, enumerable: true, get: () => { hit = true; return kept[i]; }, set: (v) => { hit = true; kept[i] = v; } }));
  const from = stack.nodes.length;
  try {
    hook();
    if (!hit && stack.nodes.length > from) expand(b, stack.nodes.slice(from));
  } finally {
    DIRECT.forEach((k, i) => Object.defineProperty(R, k, { configurable: true, enumerable: true, writable: true, value: kept[i] }));
  }
  return hit;
}

export class Slot {
  private stack: N;
  private at: number;
  constructor(b: N) { this.stack = b.stack; this.at = b.stack.nodes.length; }
  fill(make: () => void) {
    const S = this.stack.nodes, end = S.length;
    make();
    const made = S.splice(end);
    S.splice(this.at, 0, ...made);
    this.at += made.length;
  }
}

export const canSlot = (b: N) => Array.isArray(b.stack?.nodes);
