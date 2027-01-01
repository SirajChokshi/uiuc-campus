import * as THREE from 'three/webgpu';
import { T, uv, type N } from '../../tsl.ts';

const kept = new WeakMap<object, N>();
const base = (n: N): N => n?.getBase?.() ?? n;
const origin = (n: N): N => kept.get(base(n)) ?? base(n);

class Carried extends (THREE.Node as N) {
  root: N; via: N[];
  constructor(root: N, via: N[]) { super('float'); this.root = root; this.via = via; }
  setup() { return null; }
  analyze(b: N, output: N) {
    const p = b.getNodeProperties(this);
    if (!p.outputNode) {
      const read = new Set<N>();
      for (const n of b.nodes) if (n.isRTTNode) read.add(n.getBase());
      const from = this.via.find((n) => read.has(n)) ?? this.root;
      b.flowBuildStage((p.outputNode = T.nodeObject(from.sample(uv()).a)), 'setup');
    }
    super.analyze(b, output);
  }
}

export class Carriers {
  private chain = new Map<N, N>();

  side(src: N, root: N): N {
    const o = origin(root), via: N[] = [];
    for (let n = base(src); n && n !== base(root) && this.chain.has(n); n = this.chain.get(n)) if (origin(n) === o) via.push(n);
    return via.length ? new Carried(root, via) : root.sample(uv()).a;
  }

  note(node: N, src: N, root: N) {
    kept.set(node, origin(root));
    this.chain.set(node, base(src));
  }
}
