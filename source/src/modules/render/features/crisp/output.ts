import * as THREE from 'three/webgpu';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import type { N } from '../../tsl.ts';
import { Look, finish } from './filter.ts';
import { sharpeningAt } from './tuning.ts';

export function output(ldr: N, strength = 1): N {
  const s: N = smaa(ldr), quad = new THREE.QuadMesh(new THREE.NodeMaterial()), size = new THREE.Vector2(), css = new THREE.Vector2(), look = new Look();
  let state: N = {};
  const edges: THREE.RenderTarget = s._renderTargetEdges, weights: THREE.RenderTarget = s._renderTargetWeights;
  edges.texture.type = weights.texture.type = THREE.UnsignedByteType;
  edges.texture.format = THREE.RGFormat;
  const node = finish(s.textureNode, s._weightsTextureUniform, s._invSize, look);
  s.updateBefore = (f: N) => {
    f.updateBeforeNode(ldr.getBase?.() ?? ldr);
    const r: THREE.WebGPURenderer = f.renderer, R: N = THREE.RendererUtils, { x, y } = r.getDrawingBufferSize(size);
    const shown = x / Math.max(1, r.getSize(css).x * (devicePixelRatio || 1));
    look.set(x, y, sharpeningAt(shown, strength));
    s._invSize.value.set(1 / x, 1 / y);
    state = R.resetRendererState(r, state);
    const pass = (t: THREE.RenderTarget, m: THREE.Material) => { t.setSize(x, y); r.setRenderTarget(t); quad.material = m; quad.render(r); };
    pass(edges, s._materialEdges);
    pass(weights, s._materialWeights);
    R.restoreRendererState(r, state);
  };
  const setup = s.setup.bind(s);
  s.setup = (b: N) => { setup(b); return node; };
  return s;
}
