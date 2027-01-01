import type { GlExtension } from './gl-api.ts';
import type { SceneryLight } from './gllight.ts';

let light: SceneryLight | null = null;

export const ext: GlExtension = {
  name: 'gllight',
  order: 10,
  async prepare(gl) {
    const q = gl.ctx.config.params.get('gllight') ?? gl.query.get('gllight');
    if (q === '0' || q === 'off') return;
    try {
      const { SceneryLight } = await import('./gllight.ts');
      light = await SceneryLight.open(gl);
    } catch (e) { console.warn('[gllight] off:', e); light = null; }
  },
  light: () => light?.hooks ?? {},
  ready(_gl, engine) { light?.watch(engine.hiding); },
  start() { light?.bind(); },
  dispose() { light?.dispose(); light = null; },
};
