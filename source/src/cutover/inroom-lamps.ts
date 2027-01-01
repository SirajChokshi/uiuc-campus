import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { inroom } from './inroom.ts';




const lent = new WeakSet<object>();

export function lendOutdoors(l: THREE.Light) { lent.add(l); }

export function keepLampsOut(lighting: Any, scene: THREE.Scene) {
  const node = lighting?.getNode?.(scene), set = node?.setLights;
  if (typeof set !== 'function') return;
  node.setLights = function (lights: THREE.Light[]) {
    if (!inroom.on.lamps) return set.call(this, lights);
    let i = 0;
    while (i < lights.length && !lent.has(lights[i])) i++;
    if (i === lights.length) return set.call(this, lights);
    const rest = lights.filter((l) => !lent.has(l));
    inroom.stats.lamps = lights.length - rest.length;
    return set.call(this, rest);
  };
}
