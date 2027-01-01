import type { Any } from './api.ts';
import type { GlExtension } from './gl-api.ts';

let mod: typeof import('./glcull.ts') | null = null;

export const ext: GlExtension & { packs: boolean } = {
  name: 'glcull',
  packs: true,
  async prepare(gl) {
    if (gl.query.get('glcull') === '0') return;
    const [m, tiers] = await Promise.all([import('./glcull.ts'), import('./glcull-tiers.ts')]);
    mod = m;
    const S = (gl.shared.glcullCfg = m.cullSettings(gl)), cfg = gl.config;
    if (gl.query.has('gl.lod') && cfg.lod > 0) for (const c of tiers.CLASSES) S[c] = { ...S[c], lod: cfg.lod, ease: 0 };
    cfg.lod = tiers.baseScale(S);
    cfg.minPx = gl.query.has('gl.minPx') ? cfg.minPx : 0;
    cfg.more.packing ??= 1.25 * S.room;
    if (gl.query.get('glcull.shed') !== '0' && gl.query.get('gl.thin') !== '0') {
      gl.shared.glcullShed = tiers.shed(S, gl.layers);
      if (cfg.more.thin) cfg.more.thin = { ...cfg.more.thin, facades: false };
    }
    for (const L of gl.layers) for (const c of (L.cells ?? []) as Any[]) {
      const r = c.reach ?? 400, want = tiers.reachOf(S, L.name, c);
      if (want < r && want < r / cfg.lod) c.reach = want;
    }
  },
  cull: (gl, fallback) => (mod && gl.query.get('glcull') !== '0' ? mod.makeSubmit(gl) : fallback()),
  ready: (gl) => { gl.shared.glcull?.join(); },
};
