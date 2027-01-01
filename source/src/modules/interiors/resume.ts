import type { Building, Entrance, XZ } from '../../core/data.ts';
import { shiftOf } from './ewperf/cause-seat.ts';
import { floorNear, inTime, spotOut, type IndoorHost, type Occupied } from '../../core/indoor-resume.ts';
import { levelAt } from './climb/sidegrade-well.ts';
import { need, type SavedInterior } from '../../core/indoor-save.ts';
import type { V3 } from '../../core/physics.ts';
import type { SavedPosition } from '../../core/state.ts';
import type { Ctx } from '../../core/types.ts';
import type { WalkInBuilding } from '../homes/api.ts';
import type { Spot } from './api.ts';
import { edgeDist, inPoly, inRect } from './geom.ts';

import { fittingOf } from './hero-site.ts';
import { exitFor, gap, levelOf, locate, roomIn, type HeroExit, type HeroSpec } from './hero-spec.ts';
import { stepsOf } from './hero-stacked.ts';
import { keptFloor, movedSince, resettleOnArrival } from './hillclimb/walkin-dh-deps-save.ts';
import type { Interiors } from './index.ts';
import type { Plan } from './plan.ts';
import { doorY } from './threshold.ts';
import { cameBeside } from './climb/beside-plan.ts';
import { hostBeside } from './climb/beside.ts';
import { hostFill } from './sc-fill/host.ts';
import { hostWalks } from './climb/walkstair.ts';
import { hostGenStairs } from './climb/genstair.ts';
import { resumesOn } from './sc-fill/spec.ts';

export interface Resuming { at: XZ; spot(l: { plan: Plan; y: number }): Spot }

type Open = { site: Interiors['site']; live: Interiors['live']; heroes: Interiors['heroes']; hero: Interiors['hero']; heroOf: Interiors['heroOf']; walkIns: Interiors['walkIns']; walked: Interiors['walked']; from: Interiors['from']; came: Interiors['came']; entered: Interiors['entered']; transit: Interiors['transit']; moving: Interiors['moving']; entrances: Interiors['entrances']; streetDoor: Interiors['streetDoor']; passage: Interiors['passage']; footing: Interiors['footing']; ready: Interiors['ready']; enterVia: Interiors['enterVia']; enterHero: Interiors['enterHero']; serial: Interiors['serial']; leave: Interiors['leave']; put: Interiors['put']; resuming: Interiors['resuming']; baseY: Interiors['baseY'] };

const NEAR = 1;
const v3 = (s: Spot) => ({ x: s.at[0], y: s.y, z: s.at[1], yaw: s.yaw });
const kindOf = (R: { generated: boolean }) => (R.generated ? 'generated' as const : 'plan' as const);

function standable(P: Plan, x: number, z: number) {
  const [u, v] = P.frame.toLocal(x, z), r = P.rooms[P.roomAt(u, v)];
  if (r?.kind === 'reserved') return false;
  return P.nearest(u, v, Math.max(NEAR, P.grid.cell * 2), (k) => P.free(k) && !!P.reach[k] && P.rooms[P.cellRoom[k]]?.kind !== 'reserved' && (!r || P.cellRoom[k] === r.i || r.doors.some((d) => gap(d.at, [u, v]) < Math.max(1.5, d.w)))) >= 0;
}

function inHero(s: HeroSpec, level: number, p: V3) {
  const l = levelOf(s, level);
  if (!l) return false;
  const i = s.levels.indexOf(l), top = Math.max(l.y + l.floor.height, s.levels[i + 1] ? s.levels[i + 1].y + 1 : -Infinity);
  if (p.y < l.low - 4 || p.y > top + 4) return false;
  const r = roomIn(l, p.x, p.z, p.y) ?? locate(s, p.x, p.y, p.z, l).r;
  if (r) return true;
  if (l.floor.outline && inPoly(l.floor.outline, p.x, p.z)) return true;
  if (l.rooms.some((q) => inRect(q.box, p.x, p.z, 1.5) && edgeDist(q.room.polygon, p.x, p.z) < 1.5)) return true;
  const ends = [s.spawn, ...s.exits.flatMap((e) => [e.at, e.inside]), ...s.hops.map((k) => k.at), ...(s.behind?.ways.map((w) => w.at) ?? [])];
  if (ends.some((e) => gap(e.at, [p.x, p.z]) < 3 && Math.abs(e.y - p.y) < 3)) return true;
  return [...s.stairs, ...stepsOf(s)].some(({ at, to }) => {
    const len = gap(at.at, to.at), d = gap(at.at, [p.x, p.z]) + gap(to.at, [p.x, p.z]);
    return d < len + 4 && p.y > Math.min(at.y, to.y) - 1 && p.y < Math.max(at.y, to.y) + 1;
  });
}

export function interiorsHost(ctx: Ctx, svc: Interiors): IndoorHost {
  const I = svc as unknown as Open, S = ctx.services;

  const out = (b: Building, e: Entrance, probe = false): SavedPosition => {
    const d = I.streetDoor(b, e), { at, y } = I.site.out(d, (x, z, y) => (probe ? I.footing(x, z, y) : y));
    return spotOut(at[0], at[1], d.yaw, y);
  };
  const doors = (b: Building) => I.entrances(b).slice().sort((m, n) => +!!n.main - +!!m.main);
  const doorAt = (es: Entrance[], at?: XZ) => (at ? es.find((e) => gap(e.at, at) < 1) : undefined);
  hostFill(ctx, svc, hostBeside);
  hostWalks(ctx, svc);
  hostGenStairs(ctx, svc);
  const main = (b: Building) => { const es = doors(b); return es.find((e) => !I.passage(b, e)) ?? es[0]; };

  const heroDoor = (s: HeroSpec, p: V3, by: Open['entered']) => {
    const cost = (q: HeroExit) => gap(q.at.at, [p.x, p.z]) + Math.abs(q.at.y - p.y) * 4;
    const front = s.behind?.host?.exits[0];
    if (front) return front.door;
    const e = s.exits.slice().sort((m, n) => cost(m) - cost(n))[0];
    return (e && by?.exit === e ? by.door : e?.door) ?? main(s.b);
  };
  const floorOut = (l: NonNullable<Open['live']>, p: V3) => {
    const came = I.came, from = I.from;
    return () => {
      const P = l.plan, q = P.frame.toLocal(p.x, p.z), cost = (n: Plan['exits'][number]) => gap(n.door.at, q) + (I.passage(l.R.b, n.out) ? 1000 : 0);
      const e = P.exits.slice().sort((m, n) => cost(m) - cost(n))[0];
      const back = e && cameBeside(P, [p.x, p.z], from, cost(e));
      if (back && !I.passage(l.R.b, back)) return out(l.R.b, back);
      return out(l.R.b, (came && e && came.floor === P.floor && gap(came.at, P.frame.toWorld(...e.door.at)) < 0.5 ? came.door : e?.out) ?? from ?? main(l.R.b));
    };
  };
  const walkOut = (w: WalkInBuilding) => spotOut(w.outside.at[0], w.outside.at[1], w.outside.yaw, w.outside.y);

  const doorBehind = (b: Building, o: SavedPosition) => (o.y === undefined ? undefined : I.entrances(b).find((e) => {
    if (doorY(e) === undefined) return false;
    const { at: [x, z] } = I.site.out(e, (_x, _z, y) => y);
    return Math.hypot(x - o.x, z - o.z) < 0.1;
  }));

  async function toHero(saved: SavedInterior, late: AbortSignal) {
    const h = I.heroes.saved(saved.building, saved.id);
    need(h && !h.broken && h.spec.id === saved.id, 'the authored interior is gone');
    need(!I.heroes.before(h)?.broken, 'the interior it lies behind is broken');
    const at = { ...saved, y: saved.y + movedSince(h.spec, saved, ctx.assets?.get?.(h.spec.id)?.extra?.interior) };
    need(inHero(h.spec, at.level, at), 'the saved spot is outside the interior');
    await h.load();
    await I.serial(async () => {
      inTime(late);
      const place = { at: [at.x, at.z] as XZ, y: at.y, yaw: at.yaw, level: at.level };
      resettleOnArrival(place, (q) => { at.y = q.y; });
      need(await I.enterHero(h, {}, place), 'the authored interior failed to load');
      need(h['floorAt'](place.at[0], at.y, place.at[1]) !== undefined, 'no floor there');
      const front = h.spec.behind?.host ?? h.spec, door = doorAt([...I.entrances(h.spec.b), ...front.exits.map((e) => e.door)], at.door), x = door && exitFor(front, door);
      I.entered = door && x ? { exit: x, door } : null;
    });
    return at.y === saved.y ? undefined : { y: at.y };
  }

  async function toFloor(at: SavedInterior, late: AbortSignal) {
    need(!I.walkIns.has(at.building), 'the interior was replaced');
    const h = I.heroes.of(at.building).find((q) => !q.broken && !fittingOf(q.spec)?.only);
    need(!h || h.spec.partial || resumesOn(h.spec, at.level), 'an authored interior replaced this one');
    const R = await I.ready(at.building);
    need(kindOf(R) === at.kind && String(R.L.id) === at.id, 'the layout changed or failed to load');
    const f = R.L.floors.find((q) => q.level === at.level);
    need(f, 'that floor is gone');
    inTime(late);
    const xz: XZ = [at.x, at.z];

    const show = () => { if (!svc.inside) S.buildings?.setHidden(at.building, false); };
    late.addEventListener('abort', show);
    I.resuming = {
      at: xz,
      spot: (l) => { inTime(late); const on = l.y + levelAt(l.plan, ...l.plan.frame.toLocal(at.x, at.z)); need((Math.abs(l.y - at.y) < 0.75 || Math.abs(on - at.y) < 0.75 || Math.abs(l.y - shiftOf(f) - at.y) < 0.75) && standable(l.plan, at.x, at.z), 'the saved spot is not on open floor'); return { at: xz, y: on, yaw: at.yaw }; },
    };
    try { await I.enterVia(at.building, { level: at.level, at: xz, yaw: at.yaw }, doorAt(R.ents, at.door)); }
    finally { I.resuming = null; late.removeEventListener('abort', show); }
  }

  async function toWalkIn(at: SavedInterior, late: AbortSignal) {
    const w0 = I.walkIns.get(at.building);
    need(w0 && String(w0.interior.id) === at.id, 'the walk-in building is gone');
    await w0.prepare?.();
    const w = I.walkIns.get(at.building) ?? w0, fs = w.interior.floors ?? [], f = fs.find((q) => q?.level === at.level);
    need(f || !fs.length, 'that floor is gone');
    const y = f ? I.baseY(ctx.geo.buildings.get(at.building)!) + f.y : w.inside.y, height = f && f.height > 0 ? f.height : 2.7;
    const rooms = (f?.rooms ?? []).filter((r) => r?.polygon?.[0]?.length), room = rooms.find((r) => inPoly(r.polygon, at.x, at.z));
    need(!rooms.length || room || (f!.outline && inPoly(f!.outline, at.x, at.z)), 'the saved spot is outside the rooms');
    need(at.y > y - 1 && at.y < y + height, 'the saved spot is off that floor');
    need(floorNear(ctx, at.x, at.y, at.z) !== undefined, 'no floor there');
    await I.serial(async () => {
      inTime(late);
      await I.put([at.x, at.z], at.yaw, at.y);
      inTime(late);
      svc.setWalkIn({ buildingId: at.building, level: f?.level ?? 0, roomId: room?.id ?? null, floorY: y, height });
    });
  }

  return {
    moving: () => I.transit > 0 || I.moving,
    owns: (at) => at.kind !== 'home',
    leave: () => (svc.inside ? I.serial(() => I.leave()) : Promise.resolve()),

    here(): Occupied | null {
      const st = svc.inside;
      if (!st) return null;
      const building = st.building.id, level = st.level, p = S.player.position, h = I.hero, l = I.live, w = I.walked;
      const q0: V3 = { x: p.x, y: p.y, z: p.z };
      const by = I.entered, safe = h?.['safe'];
      if (h && safe) return {
        where: { kind: 'hero', building, id: h.spec.id, level, ...keptFloor(h.spec, level), ...(by && { door: by.door.at }) },
        outside: () => out(h.spec.b, heroDoor(h.spec, q0, by)), entry: () => v3(safe),
        settle: (q) => (inHero(h.spec, level, q) ? q : null),
      };
      if (w) return { where: { kind: 'walkin', building, id: String(w.interior.id), level }, outside: () => walkOut(w), entry: () => { const s = svc.freeSpot(); return Math.abs(p.y - w.inside.y) < 1.5 || !s ? v3(w.inside) : v3(s); }, settle: (q) => q };
      if (!l) return null;
      const P = l.plan;
      return {
        where: { kind: kindOf(l.R), building, id: String(l.R.L.id), level, ...(I.from && { door: I.from.at }) },
        outside: floorOut(l, q0), entry: () => v3(svc.freeSpot() ?? { at: P.frame.toWorld(...P.pt(Math.max(0, P.root))), y: l.y, yaw: S.player.yaw }),
        settle: (q) => (q.y - l.y < 0.3 && standable(P, q.x, q.z) ? { x: q.x, y: l.y + levelAt(P, ...P.frame.toLocal(q.x, q.z)), z: q.z } : null),
      };
    },

    async restore(at, late) {
      need(ctx.geo.buildings.has(at.building), 'the building is gone');
      need(svc.canEnter(at.building), 'the building is closed');
      switch (at.kind) {
        case 'hero': return toHero(at, late);
        case 'generated': case 'plan': return toFloor(at, late);
        case 'walkin': return toWalkIn(at, late);
        case 'home': return false;
        default: { const never: never = at.kind; return never; }
      }
    },

    outside(at) {
      const b = ctx.geo.buildings.get(at.building);
      if (!b) return null;
      const w = I.walkIns.get(at.building);
      if (w) return walkOut(w);
      const h = I.heroes.saved(at.building, at.id), stored = ctx.state.position;
      if (at.kind === 'hero' && h?.spec.id === at.id) {
        const front = h.spec.behind?.host ?? h.spec, by = doorAt([...I.entrances(b), ...front.exits.map((e) => e.door)], at.door), x = by && exitFor(front, by);
        return out(b, heroDoor(h.spec, at, by && x ? { exit: x, door: by } : null), true);
      }
      const door = doorAt(I.entrances(b), at.door), raised = stored && doorBehind(b, stored);
      if (raised) return out(b, raised, true);
      if (door && I.passage(b, door)) return out(b, door, true);
      return stored ? null : out(b, door ?? main(b), true);
    },
  };
}
