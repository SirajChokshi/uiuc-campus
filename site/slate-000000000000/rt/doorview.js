// Keeps the see-through glazing of a frame apart, so that it can be laid over an interior drawn in place of
// what the engine shows behind it. The blended draws of the main view run a second time into a cleared target,
// limited to the part of the view asked for. Nothing runs and nothing is allocated while no part is asked for.
//
//   app.doorview.want([x0, y0, x1, y1])   part of the view in clip space, or null
//   app.doorview.layer                    { view, width, height } of the last frame, or null
// The layer is rgba16float in the engine's units: premultiplied light and cover.

export function createGlazing(app, format) {
  let rect = null, T = null;
  const desc = { label: 'doorview-glazing', colorAttachments: [{ view: null, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: null, depthLoadOp: 'load', depthStoreOp: 'store' } };
  const api = {
    layer: null,
    frames: 0,
    get on() { return !!rect; },
    want(r) { rect = r ?? null; if (!rect) api.layer = null; },
    /** `open(enc, desc)` begins a pass bound for the main view; `fill(pass)` issues its blended draws. */
    draw(enc, f, depth, open, fill) {
      api.layer = null;
      if (!rect || !fill) return;
      const w = f.width, h = f.height;
      const x0 = Math.max(0, Math.floor((rect[0] * 0.5 + 0.5) * w) - 2), x1 = Math.min(w, Math.ceil((rect[2] * 0.5 + 0.5) * w) + 2);
      const y0 = Math.max(0, Math.floor((0.5 - rect[3] * 0.5) * h) - 2), y1 = Math.min(h, Math.ceil((0.5 - rect[1] * 0.5) * h) + 2);
      if (x1 <= x0 || y1 <= y0) return;
      if (!T || T.width !== w || T.height !== h) {
        T?.t.destroy();
        const t = app.device.createTexture({ label: 'doorview-glazing', size: [w, h], format, usage: 0x15 });
        T = { t, view: t.createView(), width: w, height: h };
      }
      desc.colorAttachments[0].view = T.view; desc.depthStencilAttachment.view = depth;
      const p = open(enc, desc);
      p.setScissorRect(x0, y0, x1 - x0, y1 - y0);
      fill(p);
      p.end();
      api.layer = T; api.frames++;
    },
    free() { rect = null; api.layer = null; T?.t.destroy(); T = null; },
  };
  return api;
}
