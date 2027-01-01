
import type { Finish, Stage } from '../looks/stage.ts';
import { rgb, type Mat, type Mesher } from '../mesher.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf, type Sport } from '../sport.ts';
import { moveTris } from './finishfix-mesh.ts';
import { pass as lights } from './fixtures.ts';
import type { Floor } from './pass.ts';

export const GROUND: [RegExp, Mat, number][] = [
  [/^(dirt|earth|soil|packed_earth|clay)$/, 'lib:dirt:tint', 0x8a745c],
  [/^(gravel|crushed_stone)$/, 'lib:gravel:tint', 0x9c958a],
  [/^sand$/, 'lib:sand:tint', 0xb6a385],
];
export const SHEETING: Mat = 'lib:metal_corrugated:tint';
const WORKS = /^(workshop|storage|mechanical|garage|gym|concourse)$/;
const OFFICE = /vinyl_tile|vct_soft_checker|^floor_tile$|carpet|checker_tile/;
const SPORT: Partial<Record<Sport, string>> = { dance: 'maple_sport_floor', yoga: 'maple_sport_floor', strength: 'rubber_floor', cardio: 'rubber_floor', cycle: 'rubber_floor', therapy: 'rubber_floor' };

export function recorded(f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  const s = r.src;
  if (typeof fin.floor !== 'string' || typeof fin.wall !== 'string' || s.home || r.kind === 'reserved' || (s.space && !s.space.derived)) return undefined;
  if (/lib:own:/.test(`${fin.floor} ${fin.wall} ${fin.roof ?? ''}`)) return undefined;
  const rec = (s.finish && f.L.finishes?.[s.finish]) || {};
  const fl = (s.floorMaterial || rec.floor || '').toLowerCase(), wl = (s.wallMaterial || rec.wall || '').toLowerCase(), cl = (s.ceilingMaterial || rec.ceiling || '').toLowerCase();
  const out = { ...fin };
  let changed = false;

  const g = GROUND.find(([re]) => re.test(fl));
  if (g) {
    out.floor = g[1]; out.fc = g[2]; out.turned = false; changed = true;
    let laid = earthed.get(f.plan);
    if (!laid) earthed.set(f.plan, (laid = new Map()));
    laid.set(r.i, [g[1], g[2]]);
  }
  else if (OFFICE.test(fin.floor) && !r.look) {
    const sport = sportOf(s, r.kind), want = sport && SPORT[sport];
    const to = want && finishFor(r, { floor: want, fc: 0x808080 });
    if (to && to.floor.startsWith('lib:') && !OFFICE.test(to.floor)) { out.floor = to.floor.replace(/:tint$/, '') as Mat; out.fc = 0xffffff; out.turned = false; changed = true; }
  }
  if (/^(metal_panel|steel|corrugated(_metal)?)$/.test(wl) && WORKS.test(r.kind) && fin.wall === 'wall_paint' && fin.ceil !== 'sky' && !r.look) {
    out.wall = SHEETING; out.wainscot = undefined; changed = true;
  }
  if (/^(tin_ceiling|pressed_tin|limestone|stone)$/.test(cl) && fin.ceil === 'tile' && (!fin.roof || /ceiling_tile|acoustic_/.test(fin.roof))) {
    Object.assign(out, { ceil: 'plain', roof: undefined, rc: 0xe4e2dc, deep: false });
    if (fin.lamp === 'troffer') out.lamp = undefined;
    lights.finish?.(f, r, out, finishFor);
    changed = true;
  }
  return changed ? out : undefined;
}

const earthed = new WeakMap<Plan, Map<number, [Mat, number]>>();

export function earthFooting(F: Mesher, plan: Plan) {
  const laid = earthed.get(plan), rings = laid && plan.items.filter((it) => it.kind === 'ring_floor' && laid.has(it.room));
  if (!rings?.length) return 0;
  return moveTris(F, 'paint', (t) => {
    if (t.ny < 0.99 || Math.abs(t.y - 0.015) > 0.002) return undefined;
    const it = rings.find((q) => {
      const c = Math.cos(q.yaw), s = Math.sin(q.yaw), dx = t.x - q.x, dz = t.z - q.z;
      return Math.abs(dx * c - dz * s) <= q.w / 2 && Math.abs(dx * s + dz * c) <= q.d / 2;
    });
    if (!it) return undefined;
    const [to, hex] = laid!.get(it.room)!, a = rgb(hex);
    return { to, tint: [0, 1, 2].map((i) => a[i] / Math.max(t.col[i], 0.01)), uv: (x, _y, z) => [x, -z] };
  });
}
