import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Casters } from './inlook-cast.ts';
import { Clearing } from './inlook-clear.ts';
import { HomeMetering, Metering, fair } from './inlook-metered.ts';
import { HostShade } from './inlook-shade.ts';
import { Side } from './inlook-side.ts';
import { streetTone } from './inlook-tone.ts';



let open = false, home = false, env: Any = null, homes: HomeMetering | null = null;
let side: Side | null = null, clearing: Clearing | null = null, shade: HostShade | null = null, casters: Casters | null = null, metering: Metering | null = null;
const wants = (ctx: Ctx) => {
  const q = ctx.config.params, off = (q.get('inlook') ?? '').split(',');
  const none = off.includes('off') || off.includes('0') || q.get('inlight') === 'off' || q.get('inside') === 'off';
  return (part: string) => !none && !off.includes(`-${part}`);
};

export const lane: Lane = {
  open(ctx) {
    const on = wants(ctx);
    streetTone.on = on('tone'); streetTone.app = () => cut.engine?.app;
  },
  start(ctx) {
    const on = wants(ctx); env = ctx.services.env;
    if (!cut.engine || !env?.movers) return;
    const stats: Any = (cut.notes.inlook = {});
    side = new Side(ctx);
    open = on('open');
    if (on('tone')) { metering = new Metering(ctx); home = on('home'); homes = new HomeMetering(env); }
    if (on('clear')) stats.clear = (clearing = new Clearing(ctx)).stats;
    if (on('shade')) { stats.shade = (shade = new HostShade(ctx)).stats; shade.open = open; }
    if (on('cast')) { stats.cast = (casters = new Casters(ctx)).stats; const s = side; casters.ahead = () => s.lit(); }
    if (on('fill') && (ctx.config.quality === 'high' || ctx.config.quality === 'ultra')) env.host.shared.inlookFill = true;
    (globalThis as Any).__inlook = { tone: () => streetTone.now, clearing, shade, casters, metering, open(on: boolean) { open = on; if (shade) shade.open = on; }, home(on: boolean) { home = on; } };
  },
  lateUpdate(dt) {
    casters?.tick(dt);
    if (!side) return;
    const st = side.follow(), tone = streetTone.now;
    if (tone && metering) { tone.metered = metering.follow(side.lit()); tone.open = open && metering.open ? fair(env) : 0; tone.home = home && homes ? homes.follow(tone.metered || metering.open, dt) : 0; }
    tone?.follow();
    clearing?.tick(dt, st);
    shade?.tick(st, side.lit());
  },
};
