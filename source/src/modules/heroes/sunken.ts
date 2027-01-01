import { yawForward } from '../../core/geo.ts';
import type { InteriorsEntrance } from '../interiors/api.ts';
import type { GroundCuts } from '../world/api.ts';
import type { HeroDoor } from './api.ts';

export function seatSunken(cuts: GroundCuts | undefined, id: string, [ox, oy, oz]: number[], given: readonly HeroDoor[], doors: Map<string, InteriorsEntrance[]>) {
  if (!cuts?.list.some((c) => c.owner === id)) return;
  for (const { at, level } of given) {
    if (at.length < 3) continue;
    const x = ox + at[0], y = oy + at[1], z = oz + (at as number[])[2];
    for (const list of doors.values()) {
      const i = list.findIndex((e) => e.at[0] === x && e.at[1] === z && Number.isFinite(e.yaw));
      if (i < 0) continue;
      const [fx, fz] = yawForward(list[i].yaw);
      if ([1, 0.5, 1.5, 2].some((d) => Math.abs((cuts.at(x + fx * d, z + fz * d)?.y ?? Infinity) - y) <= 1.5)) list[i] = { ...list[i], doorY: Math.round(y * 100) / 100, ...(Number.isFinite(level) && { level }) };
    }
  }
}
