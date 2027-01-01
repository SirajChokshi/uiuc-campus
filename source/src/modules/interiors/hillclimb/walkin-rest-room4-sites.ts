import type { XZ } from '../../../core/data.ts';
import type { Exit, Plan } from '../plan.ts';
import { doorNear, moveDoor, openUp, wallThrough } from './walkin-rest-room4-doors.ts';
import { ahead, corner, rect, risers, type Shape } from './walkin-rest-room4-well.ts';

export interface Site {
  at: XZ;
  exit: XZ;
  prepare?(plan: Plan, exit: Exit): boolean;
  shape(plan: Plan, exit: Exit, drop: number): { main: Shape; more?: { shape: Shape; room: number } } | null;
}
export interface Place {   floor?: number; sites?: Site[] }

const straight = (_p: Plan, x: Exit, drop: number) => ({ main: ahead(x, drop) });

export const PLACES: Record<string, Place> = {
  'osm:way/137918148': { floor: 6.1, sites: [{ at: [386, 259.8], exit: [5.5, -39.45], shape: straight }] },
  'osm:way/52158204': { floor: -0.66 },
  'osm:way/137480102': { floor: 6.8, sites: [{ at: [134.2, 637.9], exit: [-29.4, 14.3], shape: (_p, x, drop) => {
    const pad = rect(-29.4, 13.4, -28.2, 15.4);
    return { main: { pads: [pad], climb: { d: 0, at: -28.2, c0: 13.4, c1: 15.4 }, n: risers(drop), tread: 0.3, straight: true, stand: [-28.6, x.door.at[1]] } };
  } }] },
  'osm:way/618401363': { floor: 0.65 },
  'osm:way/137759342': { floor: 0.57 },
  'osm:way/856938898': { floor: 13.968 },
  'osm:way/142439009': { sites: [{ at: [416.8, -549.5], exit: [-27.9, 3.775], shape: (_p, _x, drop) => ({ main: {
    pads: [rect(-27.9, 2.72, -26.9, 6.25), rect(-26.9, 3.25, -26.4, 6.25)], climb: { d: 0, at: -26.4, c0: 4.45, c1: 6.25 }, n: risers(drop), tread: 0.3,
    stand: [-27.1, 4.2], face: [0, 1], reach: 1.05, half: 0.4,
  } }) }] },
  'osm:way/614506305': { sites: [
    { at: [-1412, -413.5], exit: [46.59, -8.73], shape: straight },
    { at: [-1470.2, -420.1], exit: [-10.06, -16.08], shape: (_p, x, drop) => { const main = corner(x, drop, 1, 0.6); return main && { main }; } },
  ] },
  'osm:way/151319699': { sites: [{ at: [1197.4, 1124.7], exit: [5.61, 6.22],
    prepare: (plan) => { const d = doorNear(plan, [4.62, 7.31]); return !!d && openUp(plan, d); },
    shape: (plan, x, drop) => {
      const r = plan.rooms[x.door.a].box, hall = plan.rooms[plan.roomAt(r.x0 - 0.5, 7.3)], end = wallThrough(plan, [x.door.at[0] - 0.5, 8.33]);
      if (!hall || !end) return null;
      const { z0, z1 } = hall.box;
      return { main: { pads: [rect(r.x0, r.z0, r.x1, end.a[1]), rect(3.6, z0, r.x0, z1)], climb: { d: 2, at: 3.6, c0: z0, c1: z1 }, n: risers(drop), tread: 0.32, stand: [4.1, 7.3],
        leg: { from: [5.3, 6.9], to: [2.7, 7.3] } } };
    } }] },
  'osm:way/137759337': { sites: [
    { at: [158.7, -30.8], exit: [-44.9, -34.04],
      prepare: (plan) => { const d = doorNear(plan, [-43.4, -33.3]); return !!d && moveDoor(plan, d, [-41.9, -31.6], 1.5, plan.roomAt(-43.4, -32)); },
      shape: (_p, x, drop) => ({ main: { pads: [rect(-44.9, -34.8, -43.9, -33.3)], climb: { d: 0, at: -43.9, c0: -34.8, c1: -33.3 }, n: risers(drop, 0.19), tread: 0.28, straight: true, stand: [-44.3, x.door.at[1]] } }) },
    { at: [197.6, -6.0], exit: [-6.2, -8.7],
      shape: (plan, x, drop) => {
        const n = risers(drop, 0.19), south = rect(-6.2, -9.6, -4.4, -7.8), north = rect(-5.7, -9.9, -4.4, -9.6), room = plan.roomAt(-5, -10.5);
        if (room < 0) return null;
        return {
          main: { pads: [south], climb: { d: 1, at: -7.8, c0: -6.2, c1: -4.4 }, n, tread: 0.28, stand: [-5.3, x.door.at[1]], reach: 0.9, half: 0.3, beside: [north] },
          more: { room, shape: { pads: [north], climb: { d: 3, at: -9.9, c0: -5.7, c1: -4.4 }, n, tread: 0.28, beside: [south] } },
        };
      } },
  ] },
};
