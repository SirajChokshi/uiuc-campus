import { cut, type Any, type Lane } from './api.ts';
import { startOf } from './boot-view.ts';
import { staging } from './envlink.ts';
import { BootLight, holdBootLight } from './steady-nlook-boot.ts';
import { engineOpened } from './strip-stream.ts';

const search = globalThis.location?.search ?? '';

export const lane: Lane = {
  open(ctx) {
    const how = staging(search);
    if (ctx.config.capture || how.off || how.held || ctx.state.interior) return;
    void engineOpened().then((E: Any) => {
      if (!E || E.gl || E.app?.bootLight?.stats.primed) return;
      const { x, z } = startOf(ctx);
      try { E.app?.bootLight?.ahead?.(x, z); } catch (e) { console.warn('[steady-nlook] light not read ahead', e); }
    }, () => {});
  },
  start(ctx) {
    const E: Any = cut.engine, env: Any = ctx.services.env;
    if (ctx.config.capture || !E || E.gl) return;
    const b = BootLight.of(E);
    holdBootLight(b);
    if (!b) return;
    cut.notes.bootLight = b.stats;
    if (env?.indoors || env?.housed || ctx.state.interior) return;
    const { x, z } = startOf(ctx);
    b.prime(x, z);
  },
};
