// Pays the first-use cost of pipelines ahead of the frames that need them, by binding each once in a throwaway pass.

/** Returns { can(desc), bind([[pipe, desc], ...]) -> Promise, free() }. */
export function warmer(dev) {
  const d = dev.real ?? dev;
  const E = GPUCommandEncoder.prototype, begin = E.beginRenderPass, finish = E.finish;
  const R = GPURenderPassEncoder.prototype, set = R.setPipeline, end = R.end;
  const submit = GPUQueue.prototype.submit, idle = GPUQueue.prototype.onSubmittedWorkDone;
  const mkTex = GPUDevice.prototype.createTexture, mkEnc = GPUDevice.prototype.createCommandEncoder;
  const targets = new Map();
  const view = (format, samples, i) => {
    const k = `${format}/${samples}/${i}`;
    let t = targets.get(k);
    if (!t) { const tex = mkTex.call(d, { label: 'dboot', size: [1, 1], format, sampleCount: samples, usage: 0x10 }); targets.set(k, (t = { tex, view: tex.createView() })); }
    return t.view;
  };
  const passFor = (desc) => {
    const samples = desc.multisample?.count ?? 1, ds = desc.depthStencil;
    const o = { label: 'dboot', colorAttachments: Array.from(desc.fragment?.targets ?? [], (t, i) => (t ? { view: view(t.format, samples, i), loadOp: 'clear', storeOp: 'discard' } : null)) };
    if (ds) {
      const a = { view: view(ds.format, samples, 'd') };
      if (ds.format.includes('depth')) Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
      if (ds.format.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      o.depthStencilAttachment = a;
    }
    return o;
  };
  return {
    /** Compute pipelines take effect only when dispatched, so frames that first use them are cut instead. */
    can: (desc) => !desc.compute && (!!desc.depthStencil || Array.from(desc.fragment?.targets ?? []).some(Boolean)),
    async bind(list) {
      d.pushErrorScope('validation');
      try {
        const e = mkEnc.call(d);
        for (const [pipe, desc] of list) {
          const p = begin.call(e, passFor(desc)); set.call(p, pipe); end.call(p);
        }
        submit.call(d.queue, [finish.call(e)]);
      } finally { d.popErrorScope().catch(() => {}); }
      await idle.call(d.queue);
    },
    free() { for (const t of targets.values()) t.tex.destroy(); targets.clear(); },
  };
}
