import { floorNear, inTime, spotOut, type IndoorHost, type Occupied } from '../../core/indoor-resume.ts';
import { need, r2, type SavedInterior } from '../../core/indoor-save.ts';
import type { V3 } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { Estate } from './estate.ts';
import { inside, toLocal2 } from './fit.ts';
import type { Homes } from './index.ts';
import { arrivalIn } from './int-homes/arrive/first-person.ts';

type Site = Homes['sites'][number];
type Unit = NonNullable<Homes['unit']>;

const at = (p: V3, yaw: number) => ({ x: p.x, y: p.y, z: p.z, yaw });
const outside = (s: Site, floor: (x: number, y: number, z: number) => number | undefined = (_x, y) => y) => {
  if (s.estate) { const o = s.estate.walkIn().outside; return spotOut(o.at[0], o.at[1], o.yaw, o.y); }
  const raised = (s.door as { doorY?: number }).doorY, [x, z] = s.outside;
  return spotOut(x, z, s.door.yaw, raised === undefined ? undefined : floor(x, raised, z));
};
function find(e: Estate, p: V3) {
  return [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].map(([a, c]) => ({ x: p.x + a, y: p.y, z: p.z + c }))
    .map((q) => ({ q, hit: e['locate'](q) })).find((f) => f.hit) ?? null;
}
function standable(u: Unit, p: V3) {
  if (!inside(u.f, p.x, p.z) || Math.abs(p.y - u.y) > 0.6) return false;
  const [x, z] = toLocal2(u.f, p.x, p.z);
  return !u.nav.ok || u.nav.reach(x, z) || u.nav.nearest(x, z)[2] < 0.7;
}

export function homesHost(ctx: Ctx, homes: Homes): IndoorHost {
  const H = homes, S = ctx.services;
  const siteOf = (a: SavedInterior) => (a.kind === 'home' ? H.site(a.id) : H.sites.find((s) => s.estate && s.b.id === a.building));
  const inEstate = () => H.sites.find((s) => s.estate?.here);

  async function toEstate(s: Site, e: Estate, a: SavedInterior, late: AbortSignal) {
    need(e.entry.id === a.id, 'the building was replaced');
    need(e.spec.floors.some((f) => f.level === a.level), 'that floor is gone');
    const f = find(e, a);
    need(f?.hit, 'the saved spot is outside the rooms');
    need(await e.prepare(), 'the building failed to load');
    inTime(late);
    need(floorNear(ctx, f.q.x, a.y, f.q.z) !== undefined, 'no floor there');
    const pl = S.player;
    H.busy = true;
    try {
      if (f.q.x !== a.x || f.q.z !== a.z) {
        await e.put({ p: e.L(f.q), yaw: a.yaw - e.spec.yaw });
        H['follow'](pl.position, 0, true);
        inTime(late);
      }
      await e.put({ p: e.L(a), yaw: a.yaw - e.spec.yaw });
      H['follow'](pl.position, 0, true);
      inTime(late);
      need(e.here, 'did not arrive inside');
      need(!a.atHome === !e.atHome, 'the home moved');
      H['occupy'](s, e);
    } finally { H.busy = false; }
  }

  async function toUnit(s: Site, a: SavedInterior, late: AbortSignal) {
    need(!s.estate && s.b.id === a.building, 'the home was rebuilt');
    await H.load(s);
    if (S.interiors?.canEnter(s.b.id)) await S.interiors.layout(s.b.id).catch(() => {});
    inTime(late);
    await H.goHome(s.home.id);
    inTime(late);
    const u = H.unit;
    need(u && u.site === s && H.current === s, 'the home failed to load');
    need(u.standalone === !!a.alone, 'the building around the home failed to load or was added');
    need(u.level === a.level && standable(u, a), 'the saved spot is not in the home');
    await S.player.teleport(a.x, a.z, a.yaw, u.y);
    need(inside(u.f, S.player.position.x, S.player.position.z, 0.2), 'pushed out of the home');
    if (!u.back && a.back && S.interiors?.inside && Math.abs(a.back.y - u.y) < 1 && !inside(u.f, a.back.x, a.back.z)) u.back = { ...a.back };
  }

  return {
    moving: () => H.busy && !H.dead,
    owns: (a) => a.kind === 'home' || (a.kind === 'walkin' && !!siteOf(a)),
    outside: (a) => { const s = siteOf(a); return s ? outside(s, (x, y, z) => floorNear(ctx, x, y, z)) : null; },

    async leave() {
      const s = inEstate();
      if (H.unit && (H.current || s || H.unit.standalone)) await H.exitAll();
      else if (s?.estate) { await s.estate.goOut(); H['follow'](S.player.position, 0, true); }
    },

    async restore(a, late) {
      const s = siteOf(a);
      need(s, 'the home is gone');
      return s.estate && a.kind === 'walkin' ? toEstate(s, s.estate, a, late) : toUnit(s, a, late);
    },

    here(): Occupied | null {
      if (H.dead) return null;
      const pl = S.player, s = inEstate(), e = s?.estate;
      if (s && e?.here) {
        const home = e.atHome, storey = e.here.s;
        const fits = (q: V3) => { const f = find(e, q); return !!f?.hit && !!f.hit.room?.home === home; };
        const settle = (q: V3) => {
          if (!fits(q)) return null;
          const patio = find(e, q)!.hit!.patio;
          return patio ? e.freeSpot(e.W([patio.within[0], storey.y, patio.within[1]]), 0) : q;
        };
        const entry = () => {
          const to = home ? e.at(arrivalIn(ctx, e, true)) : e.walkIn().inside, spot = { x: to.at[0], y: to.y, z: to.at[1], yaw: to.yaw };
          return fits(spot) && find(e, spot)!.hit!.s === storey ? spot : at(pl.position, pl.yaw);
        };
        return { where: { kind: 'walkin', building: e.b.id, id: e.entry.id, level: storey.level, ...(home && { atHome: true }) }, outside: () => outside(s), entry, settle };
      }
      const u = H.unit;
      if (!u || u.estate || !H.current) return null;
      const b = !u.held && u.back;
      return {
        where: { kind: 'home', building: u.site.b.id, id: u.site.home.id, level: u.level, ...(u.standalone && { alone: true }), ...(b && { back: { x: r2(b.x), y: r2(b.y), z: r2(b.z), yaw: r2(b.yaw) } }) },
        outside: () => outside(u.site), entry: () => at(H.W(u, u.spawn[0], 0, u.spawn[1]), u.f.yaw + u.spawnYaw),
        settle: (q) => (standable(u, q) ? { x: q.x, y: u.y, z: q.z } : null),
      };
    },
  };
}
