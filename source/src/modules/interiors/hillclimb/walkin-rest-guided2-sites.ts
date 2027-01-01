import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import type { Rect } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';
import type { Floor } from './walkin-rest.ts';
import { addExit, gap, hand, moveCore, moveExit, moveOpening, openBetween, rect } from './walkin-rest-guided2-edit.ts';

export interface Site {
  floor?: { level: number; y: number };
  layout?(f: InteriorFloor): void;
  plan?(f: Floor): void;
  twin?: XZ;
  skip?: XZ[];
}

const frame = (ox: number, oz: number) => ({
  p: (x: number, z: number): XZ => [ox + x, oz + z],
  r: (x0: number, z0: number, x1: number, z1: number): Rect => rect(ox + x0, oz + z0, ox + x1, oz + z1),
});
const slide = (plan: Plan, from: XZ, to: XZ, width?: number) => { const x = plan.exits.find((q) => gap(plan.frame.toWorld(q.door.at[0], q.door.at[1]), from) < 1); return !!x && moveExit(plan, x, to, width); };

export const twins = new WeakMap<Plan, Exit>();

const water = frame(-1220.5, 2448.45), clay = frame(-1430.35, -648.65), ag = frame(73, 650.95), church = frame(-1633.65, -1226.15);
const bevier = frame(237.15, 300.8), carr = frame(531.4, 801.15), impact = frame(-1300.45, -279.35), lot = frame(400.85, 413.25), union = frame(-989.65, 2289.05);

export const SITES: Record<string, Site> = {

  'osm:way/137480117': {
    skip: [[438.1, 433.0]],
    layout(f) {
      const deck = f.rooms.find((r) => r.kind === 'parking_deck');
      if (!deck) return;
      for (const r of f.rooms) {
        if (r.kind !== 'stairwell') continue;
        const [x, z] = r.polygon[0][0];
        if (Math.abs(x - 434.8) < 0.3 && Math.abs(z - 385.7) < 0.3) moveCore(f, r, deck, [0, 5]);
      }
    },
    plan({ plan }) { slide(plan, lot.p(-25.15, 29.45), lot.p(-21.2, 29.45)); },
  },
  'osm:relation/18948947': {
    layout(f) { if (f.level === 0) hand(f, '0.2', '0.c', water.r(-12.1, -5.05, -9.6, -0.05)); },
  },
  'osm:way/52158246': { floor: { level: -1, y: 2.4 } },
  'osm:way/546416063': {
    layout(f) {
      if (f.level !== 0 || !hand(f, '0.5', '0.7', clay.r(-29.45, -1.55, -25.95, 0.45))) return;
      moveOpening(f, clay.p(-27.65, 0.45), clay.p(-27.4, -1.55));
    },
  },
  'osm:way/137475373': { plan({ plan }) { slide(plan, ag.p(14.9, -26.65), ag.p(14.9, -24.08)); } },
  'osm:way/613892707': {
    layout(f) { if (f.level === 0) moveOpening(f, church.p(-28.15, -8.45), church.p(-25.65, -12.45), { between: ['0.13', '0.2'], yaw: -1.57 }); },
  },
  'osm:way/563118942': {},
  'osm:way/275614096': {},
  'osm:way/560596798': {},
  'osm:way/137918159': { plan({ plan }) { openBetween(plan, '0.c', '0.11', bevier.p(12.5, -50.6), 2); } },
  'osm:way/1264844586': {},
  'osm:way/151319700': { plan({ plan }) { slide(plan, carr.p(-27.2, 1.57), carr.p(-27.2, 3.55), 1.4); } },
  'osm:way/856938917': {},
  'osm:way/234138351': { layout(f) { if (f.level === 0) hand(f, '0.12', '0.c', union.r(-15.65, -7.45, -14.15, -2.45)); } },
  'osm:way/1553404882': {},
  'osm:way/151319475': { floor: { level: 0, y: 6.32 } },
  'osm:way/615881497': {
    twin: [-1312.34, -274.71],
    plan({ plan, R }) {
      const e = R.ents[0], x = e && addExit(plan, impact.p(-11.25, 4.25), 1.9, e);
      if (x) twins.set(plan, x);
    },
  },
};
