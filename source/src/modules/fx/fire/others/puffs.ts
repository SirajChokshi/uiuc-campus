import type { FxEmitterOpts, FxOpts } from '../../api.ts';

export const crashSmoke = (count: number, scale = 1): FxOpts => ({ count, scale, radius: 0.7 * scale, fire: { fuel: 'vehicle', soot: 0.6, steam: 0.2, linger: 0.7 } });
export const impactSmoke = (scale: number): FxOpts => ({ scale, radius: 1.1 * scale, fire: { fuel: 'trash', soot: 0.35, smoke: 0.8, linger: 0.5 } });
export const hoodSmoke = (): FxEmitterOpts => ({ scale: 0.6, radius: 0.3, fire: { fuel: 'vehicle', soot: 0.7, clear: 0.3, light: 0, embers: 0 } });
