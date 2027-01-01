import { exitwarm } from '../core/exitwarm.ts';
import { cut, type Any, type Lane } from './api.ts';
import { door } from './door.ts';
import { doorExt } from './door-ext.ts';
import { fpHooks } from './fpstall-hooks.ts';
import { overBoth } from './fpstall-side.ts';
import { FirstPersonPrep } from './fpstall.ts';


export const lane: Lane = {
  start(ctx) {
    const off = new Set((ctx.config.params.get('fpstall') ?? '').split(','));
    (globalThis as Any).__fpstallWatch?.(ctx);
    if (off.has('off') || ctx.config.capture || !cut.engine) return;
    const dev = (ctx.renderer as Any).backend?.device;
    if (!off.has('-side') && fpHooks.root && dev) cut.notes.fpstallSide = overBoth(doorExt, fpHooks.root, dev, (fn) => { door.onView(fn); });
    const F = FirstPersonPrep.of(ctx, !off.has('-hold'));
    if (!F) return;
    cut.notes.fpstall = F.report;
    const boot = !off.has('-boot'), was = exitwarm.boot;
    if (boot) F.early();
    exitwarm.boot = () => Promise.resolve(was?.()).then(() => F.boot(boot));
    F.hook();
  },
};
