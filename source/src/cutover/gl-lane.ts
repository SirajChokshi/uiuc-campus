import type { Ctx } from '../core/types.ts';
import type { Any, Engine, Lane } from './api.ts';
import { extend, extensions, glState, type GlExtension } from './gl-api.ts';

for (const e of Object.values(import.meta.glob<GlExtension>('./gl*-ext.ts', { eager: true, import: 'ext' }))) if (e) extend(e);

export async function openGlEngine(ctx: Ctx, at: { x: number; z: number }, fail: (e: unknown) => void): Promise<Engine | null> {
  const be = (ctx.renderer as Any).backend;
  let want = !!be?.isWebGLBackend && !!be.gl && ctx.config.params.get('gl') !== '0';
  for (const e of extensions) if (e.choose) want = e.choose(ctx, want);
  if (!want) return null;
  try {
    const { openGl } = await import('./gl-engine.ts');
    return await openGl(ctx, at);
  } catch (e) {
    fail(e);
    let up = false;
    for (const x of extensions) if (x.failed?.(ctx, e, 'boot')) up = true;
    if (up) throw e;
    return null;
  }
}

export const lane: Lane = {
  async start(ctx) {
    const E = glState.engine;
    if (!E) return;
    const before = ctx.render;
    ctx.render = () => { E.draw(null as Any); before(); };
    for (const e of extensions) await e.start?.(E.gl);
  },
};
