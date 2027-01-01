import type { Any } from './api.ts';
import type { GlSignals } from './signals-gl.ts';

let S: GlSignals | null = null;

export const ext = {
  name: 'signals',
  order: -10,
  async prepare(gl: Any) {
    S = null;
    if (gl.query.get('signals') === '0') return;
    try { S = await (await import('./signals-gl.ts')).open(gl); } catch (e) { console.warn('[signals] off on WebGL2:', e); }
  },
  dispose() { S?.dispose(); S = null; },
};
