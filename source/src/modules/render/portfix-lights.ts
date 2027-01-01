
import * as THREE from 'three/webgpu';
import DynamicLightsNode from 'three/addons/tsl/lighting/DynamicLightsNode.js';
import { lit } from './local-lights.ts';
import { T, type N } from './tsl.ts';

export function packLights(node: DynamicLightsNode): (lights: THREE.Light[]) => void {
  const give = (lights: THREE.Light[]) => DynamicLightsNode.prototype.setLights.call(node, lights);
  const live: Map<string, N> = (node as N)._dataNodes, rows: N[] = [];
  give([new THREE.SpotLight(), new THREE.PointLight(), new THREE.DirectionalLight(), new THREE.HemisphereLight()]);
  give([]);
  const batches = new Map(live), shared = T.uniformArray(rows, 'vec4').setGroup(T.renderGroup), spare: THREE.Light[] = [];
  shared.onUpdate((frame: N) => {
    for (const b of live.values()) {
      const all = b._lights;
      b.setLights(lit(all, spare)); b.update(frame); b.setLights(all);
    }
  }, THREE.NodeUpdateType.RENDER);
  for (const [kind, b] of batches) {
    b.updateType = THREE.NodeUpdateType.NONE;
    for (const [k, a] of Object.entries<N>(b)) {
      if (!a?.isArrayBufferNode) continue;
      const base = T.int(rows.length);
      for (const v of a.array) rows.push(v.isColor ? { get x() { return v.r; }, get y() { return v.g; }, get z() { return v.b; } } : v);
      b[k] = { element: (i: N) => { const e = shared.element(i.add(base)); return a.elementType === 'vec4' ? e : e.xyz; } };
    }
    if (kind !== 'SpotLight' && kind !== 'PointLight') live.delete(kind);
  }
  return (lights) => {
    give(lights);
    for (const [kind, b] of live) {
      const mine = batches.get(kind);
      if (mine && mine !== b) live.set(kind, mine.setLights(b._lights));
    }
  };
}
