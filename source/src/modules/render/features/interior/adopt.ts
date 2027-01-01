import type { Texture } from 'three/webgpu';
import { T, Fn, float, vec3, type N } from '../../tsl.ts';

const factor = (n: N): number | null => (n?.isOperatorNode && n.op === '*' && typeof n.bNode?.value === 'number' ? n.bNode.value : null);
function reads(n: N, tex: Texture): boolean {
  let hit = false;
  n?.traverse?.((q: N) => { if (q.isTextureNode && q.value === tex) hit = true; });
  return hit;
}

function unshaped(col: N): N {
  for (;;) {
    const k = col?.isOperatorNode && col.op === '*' ? col.bNode : null;
    if (!k?.isMathNode || k.method !== 'mix') return col;
    let mapped = false;
    k.cNode?.traverse?.((q: N) => { if (q.isTextureNode) mapped = true; });
    if (!mapped) return col;
    col = col.aNode;
  }
}

const either = (plain: N, indoor: N): N => Fn((b: N) => (b.lightsNode?.enclosed === true ? indoor : plain))();

const made = new WeakMap<object, N>();
const once = (plain: N, make: () => N): N => { let n = made.get(plain); if (!n) made.set(plain, (n = make())); return n; };

export function replaceFill(m: N, map: Texture): boolean {
  const k = factor(m.colorNode), fill = factor(m.emissiveNode);
  const glow = m.emissiveNode?.isOperatorNode && m.emissiveNode.op === '*' ? m.emissiveNode.bNode : null;
  if (m.name === 'wayfinding' && k !== null && glow?.isMathNode && glow.method === 'max' && reads(glow, map) && reads(m.aoNode, map)) {
    const c = m.colorNode, f = m.emissiveNode, a = m.aoNode;
    m.colorNode = once(c, () => either(vec3(c), vec3(c.aNode).mul(0.8)));
    m.emissiveNode = once(f, () => either(vec3(f), vec3(c.aNode).mul(T.max(glow.aNode, vec3(0.15)))));
    m.aoNode = once(a, () => either(T.float(a), float(1)));
    m.needsUpdate = true;
    return true;
  }
  if (k === null || fill === null || k <= 0.2 || k >= 1 || fill > 1 || !reads(m.emissiveNode, map) || !reads(m.aoNode, map)) return false;
  const c = m.colorNode, f = m.emissiveNode, ao = m.aoNode;
  m.colorNode = once(c, () => either(vec3(c), vec3(unshaped(c.aNode))));
  m.emissiveNode = once(f, () => either(vec3(f), vec3(0)));
  m.aoNode = once(ao, () => either(T.float(ao), ao.isOperatorNode && ao.op === '*' && !reads(ao.bNode, map) ? T.float(ao.bNode) : float(1)));
  m.needsUpdate = true;
  return true;
}
