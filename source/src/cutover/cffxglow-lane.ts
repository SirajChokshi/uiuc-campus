import { glowScale } from '../modules/fx/render.ts';
import { cut, type Any, type Lane } from './api.ts';
import { EffectGlow } from './cffx-glow.ts';

let glow: EffectGlow | null = null;

export const lane: Lane = {
  open(ctx) {
    const r: Any = ctx.renderer;
    if (!r.backend?.isWebGPUBackend || !r.backend.device || !r._attributes) return;
    glow = new EffectGlow(r, () => ctx.services.env);
    glowScale.node = glow.node;
  },
  start(ctx) {
    const C: Any = (globalThis as Any).__compose, E: Any = cut.engine, ev: GPUBuffer | undefined = E?.lighting?.exposure, G = glow;
    if (!G || !C?.hdr || !ev || !(ev.usage & 4)) return;
    const hdr = C.hdr.bind(C), paint = C.movers.paint;
    C.hdr = (h: Any) => { if (C.on) G.follow(h.enc, E.lighting.exposure, C.light.gain); hdr(h); };
    C.movers.paint = function (over: boolean) {
      if ((ctx.services.env as Any).housed) { paint.call(this, over); return; }
      G.around(() => paint.call(this, over));
    };
    cut.notes.cffxGlow = true;
  },
};
