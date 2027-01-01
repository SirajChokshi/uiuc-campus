import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../audio/api.ts';
import '../../buildings/api.ts';
import '../../interiors/api.ts';
import '../../signage/api.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';
import type { View } from '../view.ts';
import { DoorVeils } from '../popin/crowddoor.ts';
import { Fader } from './fade.ts';
import type { Leaves } from './through.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const gap = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);

export function installDoorways(ctx: Ctx, sim: Sim, view: View) {
  const s = ctx.services, T = sim.classChange.doors.through;
  if (ctx.config.quality === 'low') T.most = 2;
  const fader = new Fader(ctx), rng = ctx.rng('doorways'), veils = new DoorVeils(ctx, view);
  const drawn = (a: Agent) => { const h = a.view as { full?: unknown; crowd?: number | null } | null; return !!h && (!!h.full || (h.crowd ?? null) !== null); };

  const leaves = (b: Building, e: Entrance, from: XZ): Leaves | null | undefined => {
    const B = s.buildings;
    if (B?.isHidden?.(b.id)) return null;
    const made = B?.drawnLeaves?.(b.id, e.at, from);
    if (made) return made.leaf === 'overhead' ? null : made;
    if (made === null) {
      for (const f of s.signage?.near?.(e.at[0], e.at[1], 8) ?? []) if (f.buildingId === b.id && f.mode === 'full' && gap(f.door, e.at) < 2.5) return undefined;
      return null;
    }
    const ways = s.interiors?.waysIn?.(b.id, true);
    return ways && !ways.some((w) => w?.at && gap(w.at, e.at) < 3) ? null : undefined;
  };

  T.stage = {
    fade(a, alpha, dt) {
      if (!fader.bodyOf(a) && veils.takes(a)) return veils.fade(a, alpha);
      const r = fader.show(a, alpha, dt);
      if (r && a.view) view.release(a);
      return r;
    },
    unfade: (a, hold) => (veils.has(a) ? veils.end(a) : fader.end(a, hold)),
    reach: (a) => { (veils.body(a) ?? fader.bodyOf(a))?.oneShot?.('interact', { seconds: 0.7, upper: true }); },
    sound: (name, at) => s.audio?.play(name, { at, volume: 0.35 + rng() * 0.15, pitch: 0.93 + rng() * 0.14 }),
    stoop: (x, y, z) => {
      const hit = ctx.physics.raycast({ x, y: y + 1.5, z }, DOWN, 1.8, GROUP.static | GROUP.ground);
      return hit && hit.normal.y > 0.5 ? hit.point.y : undefined;
    },
    wall: (x, y, z, dx, dz, reach) => ctx.physics.raycast({ x, y, z }, { x: dx, y: 0, z: dz }, reach, GROUP.static)?.dist ?? Infinity,
    drawn: leaves,
  };
  const v = view as unknown as { shown(a: Agent, sim: Sim): boolean }, shown = v.shown.bind(view);
  v.shown = (a, who) => (!a.passage?.veiled || veils.has(a)) && shown(a, who);
  const update = view.update.bind(view), active = (a: Agent) => !!a.passage;
  view.update = (who, dt) => { update(who, dt); fader.update(dt, drawn, active); veils.update(dt); };
}
