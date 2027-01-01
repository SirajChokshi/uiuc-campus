import type { GlExtension } from './gl-api.ts';

export const ext: GlExtension = {
  name: 'glshade',
  config(cfg, ctx) { if (new URLSearchParams(ctx.config.params.get('eng') ?? '').get('glshade.orm') === '1') cfg.slots[2] = true; },
  shade: async (gl) => (gl.query.get('glshade') === '0' ? (await import('./gl-shade.ts')).plainShade(gl) : (await import('./glshade.ts')).make(gl)),
  frame(gl) { gl.shared.glshade?.follow(); },
  dispose(gl) { gl.shared.glshade?.dispose(); },
};
