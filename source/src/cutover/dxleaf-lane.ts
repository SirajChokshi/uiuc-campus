import { dx } from '../core/dx-sim5.ts';
import { outer } from '../core/hillclimb/walkin-leaf-outer.ts';
import type { Any, Lane } from './api.ts';
import { door } from './door.ts';
import { doorExt } from './door-ext.ts';
import { sooner } from './dxleaf-ahead.ts';
import { doorlight } from './doorlight.ts';
import { Body } from './dxleaf-body.ts';
import { Drive } from './dxleaf-drive.ts';
import { LeafMask } from './dxleaf-mask.ts';
import { walkinOff } from './walkin-base-switch.ts';

const part = dx('leaf');
const stats = { hurried: 0, late: 0, doors: 0, waited: 0, guided: 0, shaded: 0, marked: 0, leaves: 0, passes: 0, spared: 0, folded: 0, turned: 0, pushed: 0, kb: 0, mode: 'shut', unled: 0, rehung: 0, bodies: 0 };
part.stats = stats;
const on = () => part.on;
const drive = new Drive(on, stats);
let warmed = false;

export const lane: Lane = {
  open(ctx) {
    if (ctx.config.capture) return;
    if (walkinOff) return;
    outer.taken = (now, w) => drive.take(now, w);
    outer.led = (gate, view) => drive.lead(gate, view);
    outer.narrowed = (way) => drive.narrowed(way);
    outer.clear = (e, body) => drive.clear(e, body);
    outer.sooner = (speed) => (part.on ? sooner(speed) : 0);
  },
  start(ctx) {
    if (ctx.config.capture || walkinOff) return;
    drive.join((ctx.services as Any).interiors?.walkIn);
    (globalThis as Any).__dxleaf = drive;
    void door.whenUsable().then((ok) => {
      const core = doorExt.core, S = core?.views?.splitter;
      if (ok && core?.views) {
        const body = new Body(ctx, on, stats);
        body.reach = () => drive.reach; body.before = () => drive.keep();
        body.install(core.views);
        drive.body = body;
        drive.warm = () => { if (doorlight.usable && !warmed) { warmed = true; void doorlight.ready(); } };
        drive.warm();
      }
      if (!ok || !LeafMask.can(S)) return;
      const mask = new LeafMask(S, () => part.on && drive.marks, stats);
      mask.body = () => (ctx.services as Any).player?.character?.object;
      mask.install();
      const K = core!.keeper, fitted = K.fitted;
      K.fitted = (t: Any) => (part.on ? Promise.all([fitted?.(t), mask.prepare()]) : fitted?.(t));
      if (part.on) void mask.prepare();
    });
  },
};
