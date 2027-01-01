// Shows a frame drawn offscreen on the canvas it was meant for.

const BLIT = `@group(0) @binding(0) var t: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(t, vec2i(p.xy), 0); }`;

/** Runs `draw` and returns { out, ctx }: the canvas context that handed out a texture meanwhile, if any. */
export function watchCanvas(canvas, draw) {
  const seen = { out: undefined, ctx: null }, undo = [];
  const hook = (o) => {
    const get = o?.getCurrentTexture;
    if (typeof get !== 'function') return;
    const own = Object.getOwnPropertyDescriptor(o, 'getCurrentTexture');
    o.getCurrentTexture = function () { const t = get.call(this); seen.ctx = this; return t; };
    undo.push(() => { if (own) Object.defineProperty(o, 'getCurrentTexture', own); else delete o.getCurrentTexture; });
  };
  let mine = null;
  try { mine = canvas?.getContext?.('webgpu') ?? null; } catch {}
  hook(globalThis.GPUCanvasContext?.prototype);
  // A harness may replace the method on the context itself.
  if (mine && Object.hasOwn(mine, 'getCurrentTexture')) hook(mine);
  try { seen.out = draw(); } finally { for (const f of undo.reverse()) f(); }
  return seen;
}

/**
 * Puts `tex` on the canvas context `ctx`. Resolves to how it got there, or why it did not.
 * Canvas textures usually cannot be copied into, so the frame is drawn onto them.
 */
export async function present(d, ctx, tex) {
  if (!ctx) return 'none';
  try {
    const cfg = ctx.getConfiguration?.();
    if (cfg?.device && cfg.device !== d) return 'other device';
    const fits = (o) => o && o.width === tex.width && o.height === tex.height && o.format === tex.format;
    const usage = cfg?.usage ?? 0x10;
    let pipe = null, group = null;
    if (!(usage & 2)) {
      const module = d.createShaderModule({ label: 'first4', code: BLIT });
      pipe = await d.createRenderPipelineAsync({ label: 'first4', layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: tex.format }] } });
      group = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView() }] });
    }
    // From here to the submit nothing may wait, or the canvas texture expires.
    const out = ctx.getCurrentTexture();
    if (!fits(out)) return 'mismatch';
    const u = out.usage ?? usage, e = d.createCommandEncoder({ label: 'first4' });
    let how;
    if (u & 2) { e.copyTextureToTexture({ texture: tex }, { texture: out }, [tex.width, tex.height]); how = 'copy'; }
    else if (pipe && u & 0x10) {
      const p = e.beginRenderPass({ colorAttachments: [{ view: out.createView(), loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(3); p.end(); how = 'draw';
    } else return 'skipped';
    d.queue.submit([e.finish()]);
    return how;
  } catch { return 'skipped'; }
}
