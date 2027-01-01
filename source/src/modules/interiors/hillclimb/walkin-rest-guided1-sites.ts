import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { moveFloors, seatedOf, sillOf, type Seated } from '../ewperf/cause-seat.ts';
import { frontsOf } from '../gameplay/front-doors.ts';
import { clamp } from '../geom.ts';
import { groundFloor } from '../plan.ts';
import type { Choice, Layout, Staging } from './walkin-rest.ts';
import type { Way } from './walkin-rest-guided1-doors.ts';

export interface Site {
  seat?(c: Choice): number | undefined;
  layout?(l: Layout): void;
  ready?(l: Layout): void;
  ground?(w: Way, s: Staging): number | undefined;
  shared?: boolean;
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const room = (f: InteriorFloor, id: string) => f.rooms.find((r) => r.id === id);
const exitNear = (f: InteriorFloor, p: XZ, m = 1) => f.openings.find((o) => o.kind === 'exit' && gap(o.at, p) < m);
const between = (f: InteriorFloor, a: string, b: string) => f.openings.find((o) => o.between?.includes(a) && o.between.includes(b));
const box = (x0: number, z0: number, x1: number, z1: number): XZ[][] => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]];

export function within(want: number, ys: readonly number[], most = 0.08) {
  if (!ys.length) return want;
  const lo = Math.max(...ys) - most, hi = Math.min(...ys) + most;
  return lo <= hi ? clamp(want, lo, hi) : (lo + hi) / 2;
}
const shared = (c: Choice) => within(c.want, c.doors.map((d) => d.y));
const sillAt = (c: Choice, p: XZ) => { const e = c.ents.find((q) => gap(q.at, p) < 0.5); return e && (c.doors.find((d) => d.e === e) ?? sillOf(c.ctx, c.b, e)).y; };
const meet = (p: XZ, over = 0) => (c: Choice) => { const y = sillAt(c, p); return y === undefined ? undefined : clamp(y + over, c.lo, Math.max(c.want, c.was)); };

function lowerBasements(l: Layout, to: number) {
  for (const f of l.L.floors as (InteriorFloor & { seated?: Seated })[]) {
    const S = seatedOf(f);
    if (!f.basement || !S) continue;
    const by = to - (l.base + f.y);
    if (by >= 0) continue;
    f.y += by;
    f.seated = { by: S.by + by, top: S.top, low: true };
  }
}

export const SITES: Record<string, Site> = {
  'osm:way/137480084': {
    layout(l) {
      const g = groundFloor(l.L), low = l.L.floors[l.L.floors.indexOf(g) - 1];
      if (l.generated || !low?.basement) return;
      const doors = l.ents.filter((e) => !e.main && e.at[1] > 700);
      if (!doors.length) return;
      const ys = doors.map((e) => sillOf(l.ctx, l.b, e).y).sort((a, b) => a - b);
      lowerBasements(l, ys[ys.length >> 1]);
      const aside: [XZ, XZ][] = [[[428.4, 709.9], [427.9, 707.6]], [[428.4, 715.1], [426.9, 716.6]]];
      const add: InteriorOpening[] = [];
      for (const e of doors) {
        if (e.at[1] < 706) continue;
        const [nx, nz] = yawForward(e.yaw), at: XZ = aside.find(([p]) => gap(p, e.at) < 0.5)?.[1] ?? [e.at[0] - nx * 0.5, e.at[1] - nz * 0.5];
        add.push({ at, yaw: e.yaw, width: 1.4, kind: 'exit' });
      }
      low.openings = [...low.openings.filter((o) => o.kind !== 'exit' || !add.some((a) => gap(a.at, o.at) < 3)), ...add];
    },
  },
  'osm:way/524440299': {
    layout(l) {
      if (!l.generated || seatedOf(l.L.floors[0])) return;
      const g = groundFloor(l.L), top = Math.max(...l.ents.map((e) => sillOf(l.ctx, l.b, e).y)), by = top + 0.2 - (l.base + g.y);
      if (by < 0) moveFloors(l.ctx, l.b, l.L, l.generated, by);
    },
    ground(w, s) {
      const q = sillOf(s.ctx, s.R.b, w.door, w.e), g = s.O.ground(q.x + q.nx * 0.3, q.z + q.nz * 0.3);
      return w.outY - g > 0.1 && w.outY - g < 0.3 ? g : undefined;
    },
  },
  'osm:way/138520004': { seat: (c) => { const y = meet([-16.5, -617.6], 0.43)(c); return y === undefined ? undefined : Math.min(c.want, y); } },
  'osm:way/473648024': { seat: meet([-1218, -259.6]) },
  'osm:way/406516977': { seat: meet([1518.65, 231.9]) },
  'osm:way/220347992': {},
  'osm:way/560846344': {
    layout(l) {
      const f = groundFloor(l.L), wc = room(f, '0.6'), lounge = room(f, '0.2'), foyer = room(f, '0.4'), door = between(f, '0.4', '0.6'), out = exitNear(f, [-936.5, 321.3]);
      if (l.generated || !wc || !lounge || !foyer || !door || !out) return;
      const z = 317.4;
      wc.polygon = box(-942, 315.4, -936.5, z);
      lounge.polygon = [[[-944.29, 322.9], [-941.5, 322.9], [-941.5, 322.4], [-941, 322.4], [-941, 321.9], [-937, 321.9], [-937, 322.9], [-939.5, 322.9], [-939.5, 328.52], [-944.29, 328.52]]];
      const hall: InteriorRoom = { id: '0.hall', kind: 'corridor', name: 'Side hall', polygon: box(-942, z, -936.5, 318.9), finish: foyer.finish };
      f.rooms = [...f.rooms, hall];
      f.openings = [...f.openings.filter((o) => o !== door && o !== out),
        { at: [-936.5, (z + 318.9) / 2], yaw: out.yaw, width: 1.2, kind: 'exit' },
        { at: [-942, (z + 318.9) / 2], yaw: door.yaw, width: 1.3, kind: 'open', between: ['0.4', '0.hall'] },
        { at: [-942, 316.6], yaw: door.yaw, width: 1, kind: 'door', between: ['0.4', '0.6'] }];
    },
  },
  'osm:way/175621705': {},
  'osm:way/284332673': {
    layout(l) {
      const f = groundFloor(l.L), out = exitNear(f, [-1622, -995.8]);
      const lounge = room(f, '0.14'), store = room(f, '0.18');
      if (l.generated || !out || !lounge || !store) return;
      lounge.polygon = box(-1625.5, -1008.8, -1621.5, -998.4);
      store.polygon = [[[-1622.8, -998.4], [-1621.5, -998.4], [-1621.5, -1000.3], [-1614, -1000.3], [-1614, -995.8], [-1622.8, -995.8]]];
      f.openings = f.openings.map((o) => (o === out ? { ...o, at: [-1624.15, -998.4] as XZ } : o));
    },
  },
  'osm:way/622152788': {},
  'osm:way/138520030': {},
  'osm:way/243732569': {
    ready(l) {
      const f = groundFloor(l.L), hall = room(f, '0.c'), store = room(f, '0.21'), door = between(f, '0.c', '0.21');
      const corner = (r: InteriorRoom | undefined, p: XZ) => !!r?.polygon[0].some((q) => gap(q, p) < 0.1);
      if (l.generated || !hall || !store || !door || !corner(hall, [311, -620.3]) || !corner(store, [311, -620.3]) || !corner(store, [308.5, -620.3])) return;
      const z = -618.8, back = (p: XZ): XZ => (Math.abs(p[1] + 620.3) < 0.05 && p[0] > 308 ? [p[0], z] : p);
      hall.polygon = [hall.polygon[0].map(back)];
      store.polygon = [store.polygon[0].flatMap((p, i, all): XZ[] => {
        if (gap(p, [308.5, -620.3]) > 0.05) return [back(p)];
        const prev = all[(i + all.length - 1) % all.length];
        return Math.abs(prev[0] - 308.5) < 0.05 ? [[308.5, z], p] : [p, [308.5, z]];
      })];
      f.openings = f.openings.map((o) => (o === door ? { ...o, at: [311, -617.6] as XZ } : o));
    },
  },
  'osm:way/1136362539': {},
  'osm:way/137475368': {
    layout(l) {
      const f = groundFloor(l.L), e = l.ents.find((q) => gap(q.at, [-116.1, 702.9]) < 0.5);
      if (l.generated || !e || !room(f, '0.59') || exitNear(f, e.at, 4)) return;
      f.openings = [...f.openings, { at: [-112.6, 702.4], yaw: e.yaw, width: 1.3, kind: 'exit' }];
    },
  },
  'osm:way/332091185': { seat: shared },
  'osm:way/616176647': {
    shared: true,
    seat(c) {
      const k = frontsOf(c.ctx, c.host, c.b)?.find((q) => gap(q.e.at, c.lead.e.at) < 0.05);
      return k && c.doors.length === 1 ? clamp(sillOf(c.ctx, c.b, c.lead.e, k.to).y, c.lo, c.hi) : undefined;
    },
  },
  'osm:way/332097475': { seat: shared },
};
