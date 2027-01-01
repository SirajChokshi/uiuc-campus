import type { GlExtension } from './gl-api.ts';
import { fault } from './glplay-guard.ts';

export const ext: GlExtension = {
  name: 'glplay',
  order: 1000,
  prepare(gl) { if (fault(gl.ctx, 'glboot')) throw new Error('test fault'); },
  async ready(gl, E) { (await import('./glplay-gl.ts')).ready(gl, E); },
  async start(gl) { (await import('./glplay-gl.ts')).start(gl); },
  dispose(gl) { gl.shared.glplay?.dispose(); },
};
