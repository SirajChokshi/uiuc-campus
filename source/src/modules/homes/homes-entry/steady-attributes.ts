
import * as THREE from 'three/webgpu';

type Any = any;

let done = false;

export function steadyAttributes() {
  const P: Any = (THREE as Any).AttributeNode?.prototype, generate = P?.generate;
  if (done || typeof generate !== 'function') return;
  done = true;
  P.generate = function (this: Any, b: Any) {
    const name: string = this._attributeName, type: string | null = this.nodeType;
    if (!type || typeof name !== 'string' || !name.startsWith('uber_') || !b.hasGeometryAttribute?.(name)) return generate.call(this, b);
    const own = Object.hasOwn(b, 'getTypeFromAttribute'), was = b.getTypeFromAttribute;
    b.getTypeFromAttribute = () => type;
    try { return generate.call(this, b); } finally { if (own) b.getTypeFromAttribute = was; else delete b.getTypeFromAttribute; }
  };
}
