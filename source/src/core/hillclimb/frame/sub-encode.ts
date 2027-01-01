import * as THREE from 'three/webgpu';
import type { Known } from '../../draw-checks.ts';

type Any = any;
const CUSTOM = THREE.CustomBlending;

export class Records {
  ctx: Any; groups: Any[]; attrs: Any[]; bufs: Any[]; index: Any; ibuf: Any;
  constructor(be: Any, ro: Any) {
    this.ctx = be.get(ro.context);
    this.groups = ro._bindings.map((g: Any) => be.get(g));
    this.attrs = ro.vertexBuffers; this.bufs = this.attrs.map((a) => be.get(a));
    this.index = ro.geometry.index; this.ibuf = this.index !== null ? be.get(this.index) : null;
  }
}

export function encoder(be: Any): ((K: Records, h: Known, ro: Any, info: Any) => void) | null {
  if (be?.isWebGPUBackend !== true || typeof be._draw !== 'function') return null;
  const draw = be.draw, inner = be._draw;
  return (K, h, ro, info) => {
    const m = ro.material, c = ro.context, cd = K.ctx, pass = cd.currentPass, S = cd.currentSets;
    if (be.draw !== draw || be._draw !== inner || !pass || S === undefined || c.occlusionQueryCount > 0 || m.blending === CUSTOM || (c.stencil === true && m.stencilWrite === true) ||
      h.gpu.error === true || ro.geometry.indirect !== null || ro.object.isBatchedMesh === true) { be.draw(ro, info); return; }
    const dp = ro.getDrawParameters();
    if (dp === null) return;
    const pipe = h.gpu.pipeline;
    if (S.pipeline !== pipe) { pass.setPipeline(pipe); S.pipeline = pipe; }
    const G = S.bindingGroups, B = K.groups;
    for (let i = 0; i < B.length; i++) { const g = B[i].group; if (G[i] !== g) { pass.setBindGroup(i, g); G[i] = g; } }
    const ix = K.index;
    if (ix !== null && S.index !== ix) { pass.setIndexBuffer(K.ibuf.buffer, ix.array instanceof Uint16Array ? 'uint16' : 'uint32'); S.index = ix; }
    const A = S.attributes, V = K.attrs;
    for (let i = 0; i < V.length; i++) { const v = V[i]; if (A[i] !== v) { pass.setVertexBuffer(i, K.bufs[i].buffer); A[i] = v; } }
    const n = dp.vertexCount, k = dp.instanceCount;
    if (ix !== null) pass.drawIndexed(n, k, dp.firstVertex, 0, 0); else pass.draw(n, k, dp.firstVertex, 0);
    info.update(ro.object, n, k);
  };
}
