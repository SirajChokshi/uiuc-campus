
import { yawForward } from '../../../../core/geo.ts';
import { floorNear } from '../../../../core/indoor-resume.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import { bounded } from '../../../../core/preload-pace.ts';
import type { Ctx } from '../../../../core/types.ts';
import { covered, prepareCovered } from '../../../../core/warmup.ts';
import type { MenuItem } from '../../../hud/api.ts';
import { across, depth, floorMenu, MENU, rideTime, spot, TAKE, type StopFrame } from '../../../interiors/int-interiors/elevator-links.ts';
import type { Estate } from '../../estate.ts';
import { unrest } from '../play/rest.ts';
import { Cabs } from './cab.ts';
import { homeStops, inHomeCab, stopsFrom, type HomeStop } from './stops.ts';

const CALL = 1.8, SIDE = 0.5;
const DRAW_MS = 3000;
const BLOCKS = GROUP.static | GROUP.prop | GROUP.ped | GROUP.vehicle;

export interface RideHost {
  ctx: Ctx;
  idle(): boolean;
  menu(title: string, items: MenuItem[]): void;
  fade(move: () => Promise<void>, hold: number): Promise<void>;
  arrived(): void;
  wait(seconds: number): Promise<void>;
  sfx(name: string, volume?: number): void;
  toast(text: string): void;
  hold(on: boolean): void;
}

interface Call { s: HomeStop; frame: StopFrame; at: V3; name: string }

function fits(ctx: Ctx, p: V3) {
  const y = floorNear(ctx, p.x, p.y, p.z, 0.4);
  if (y === undefined || Math.abs(y - p.y) > 0.25) return false;
  for (const up of [0.6, 1.3]) for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    if (ctx.physics.raycast({ x: p.x, y: y + up, z: p.z }, { x: Math.cos(a), y: 0, z: Math.sin(a) }, 0.35, BLOCKS)) return false;
  }
  return true;
}

export function offerElevator(h: RideHost, e: Estate): ((dt: number, p: V3) => void) | null {
  const stops = homeStops(e.entry.extra);
  if (!stops.length) return null;
  const cabs = stops.every((s) => s.cab) ? new Cabs(h, e, stops) : null;
  const { ctx } = h, pl = () => ctx.services.player;
  const calls = stops.map((s): Call => {
    const w = e.W([s.at[0], s.y, s.at[1]]), [ox, oz] = yawForward(s.yaw + e.spec.yaw);
    return { s, frame: { x: w.x, z: w.z, ox, oz, rx: -oz, rz: ox }, at: e.W([s.land[0], s.y, s.land[1]]), name: e.spec.floors.find((f) => f.level === s.level)?.name || `Floor ${s.level + 1}` };
  });
  let riding = false;

  const offers = ({ s, frame }: Call) => {
    if (riding || cabs?.live || e.here?.s.level !== s.level || !h.idle()) return false;
    const p = pl().position, out = -depth(frame, p.x, p.z);
    if (s.cab && out <= 0) { const l = e.L(p); return inHomeCab(s, l[0], l[2]); }
    return out > 0 && out < CALL && Math.abs(across(frame, p.x, p.z)) < s.width / 2 + SIDE;
  };
  const landing = ({ s, frame, at }: Call) => {
    const a = across(frame, at.x, at.z), d = depth(frame, at.x, at.z);
    for (const [u, v] of [[0, 0], [0, -0.3], [0.3, -0.15], [-0.3, -0.15], [0, -0.6]]) {
      const [x, z] = spot(frame, a + u, d + v), p = { x, y: at.y, z };
      if (fits(ctx, p) && e.holds(p)) return { p: e.L(p), yaw: s.yaw };
    }
    return null;
  };
  const ride = async (from: Call, to: Call) => {
    if (!offers(from)) return;
    riding = true;
    h.sfx('elevator_door', 0.7);
    let landed = false;
    try {
      await h.fade(async () => {
        if (!(await e.prepare())) return;
        const place = landing(to);
        if (!place || pl().dead) return;
        const before = { p: e.L(pl().position), yaw: pl().yaw - e.spec.yaw };
        await e.put(place);
        h.arrived();
        if (e.here?.s.level !== to.s.level) { await e.put(before); h.arrived(); return; }
        landed = true;
        await h.wait(0.1);
        if (covered()) await bounded(prepareCovered(), DRAW_MS);
        h.sfx('elevator_ding');
      }, rideTime(from.s.level, to.s.level) * 0.5);
    } finally { riding = false; }
    if (landed) h.toast(to.name); else h.toast("The elevator isn't moving.");
  };
  const ask = (from: Call) => {
    if (!offers(from)) return;
    const why = unrest(ctx), to = stopsFrom(stops, from.s);
    const others = calls.filter((c) => c.s.shaft === from.s.shaft && to.includes(c.s.level)).map((c) => ({
      level: c.s.level,
      item: { label: c.name, ...(why ? { detail: why, disabled: true } : (c.s.level === e.storey.level ? { detail: 'My room' } : {})), run: () => void ride(from, c) },
    }));
    h.menu(MENU, floorMenu(from.s.level, from.name, others));
  };
  for (const c of calls) ctx.interactions.add({ label: TAKE, at: c.at, radius: c.s.cab ? CALL + c.s.cab.depth : CALL, ...(c.s.cab && { reach: false as const }), priority: 2, enabled: () => offers(c), run: () => ask(c) });
  if (!cabs) return null;
  Object.assign(e.group.userData, { cabs });
  return (dt, p) => cabs.update(dt, p);
}
