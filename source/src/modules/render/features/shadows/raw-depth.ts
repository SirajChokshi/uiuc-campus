import type * as THREE from 'three/webgpu';
import { T, max, min, vec2, type N } from '../../tsl.ts';

export function rawDepth(renderer: THREE.WebGPURenderer, map: THREE.DepthTexture, size: number, shared: N): ((st: N, layer: N) => N) | null {
  const be = (renderer as N).backend;
  if (be.isWebGPUBackend) {
    if (be.compatibilityMode) return null;
    return (st, layer) => shared.load(T.ivec2(min(max(st.mul(size), vec2(0)), vec2(size - 1)))).depth(layer);
  }
  const gl: WebGL2RenderingContext | undefined = be.gl;
  if (!gl || typeof be._bindUniforms !== 'function') return null;
  const view = T.texture(map);
  view.mergeable = false;

  const s = gl.createSampler();
  gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const memo = new WeakMap<object, number[]>();
  const unitsOf = (groups: N[]) => {
    let u = memo.get(groups);
    if (u) return u;
    u = [];
    let k = 0;
    for (const g of groups) for (const b of g.bindings) if (b.isSampledTexture) { if (b.textureNode && b.texture === map && b.textureNode.getBase() === view) u.push(k); k++; }
    memo.set(groups, u);
    return u;
  };
  let held: number[] = [];
  const bind = be._bindUniforms;
  be._bindUniforms = function (groups: N[]) {
    bind.call(this, groups);
    const u = unitsOf(groups);
    if (u === held || (!u.length && !held.length)) return;
    for (const k of held) gl.bindSampler(k, null);
    for (const k of u) gl.bindSampler(k, s);
    held = u;
  };
  return (st, layer) => view.sample(st).depth(layer).level(T.float(0));
}
