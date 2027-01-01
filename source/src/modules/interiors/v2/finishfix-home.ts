
import type { Trim } from '../arch.ts';
import type { Stair } from '../furnish.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { rgb, shade, type Mesher } from '../mesher.ts';
import type { Plan, PRoom } from '../plan.ts';
import { moveTris, type Move } from './finishfix-mesh.ts';
import { pass as lights } from './fixtures.ts';
import { authorship, settingOf } from './fixtures-place.ts';
import type { Floor } from './pass.ts';

const GRID = /^ceiling_tile$|acoustic_(tegular|charcoal)|vinyl_ceiling_tile/;
const BLOCK = /painted_block|ribbed_block|^concrete$/;
const HARD = /vinyl_tile|vct_soft_checker|concrete|epoxy|quarry_tile|rubber/;
const PAVED = /^floor_tile$|terrazzo|octagon_dot_mosaic|checker_tile/;
const DWELLING = /^(living|bedroom|apartment|dining_room|bathroom)$/;
const WET = /^(bathroom|restroom|kitchen|laundry)$/;
const HOUSE = /^(stairs|hall|corridor|lobby|lounge|living|bedroom|apartment|dorm|dining_room|meeting|office|library|music|game_room|storage|bathroom|restroom|kitchen|laundry)$/;
const RAW = /porch|patio|terrace|balcon|courtyard|garage|attic|vacant|outdoor|basement|cellar|boiler|crawl|shelter|workshop|shed|loggia|tower|bell/i;

const OAK = 0xa07a56, PLASTER = 0xe4e2dc, PAINT = 0xe2dccf, SKIRTING = 0xe8e4dc, TILE = 0xc8bfae, WOOL = 0x9a9084;

export function domestic(f: Floor, r: PRoom) {
  if (r.src.tenant || f.plan.floor?.level < 0 || RAW.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`)) return false;
  const s = settingOf(f);
  if (s.place === 'house') return HOUSE.test(r.kind);
  if (s.place !== 'flats' && s.place !== 'hotel') return false;
  return DWELLING.test(r.kind) || (HOUSE.test(r.kind) && s.home(r));
}

const timbered = new WeakMap<Plan, Set<number>>();
export const isTimbered = (plan: Plan, i: number) => !!timbered.get(plan)?.has(i);

export function domesticate(f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  if (typeof fin.floor !== 'string' || typeof fin.wall !== 'string') return undefined;
  if (r.src.home || r.kind === 'reserved' || r.src.space || r.look || f.L.provenance?.status === 'verified' || /lib:own:/.test(`${fin.floor} ${fin.wall} ${fin.roof ?? ''}`)) return undefined;
  const home = domestic(f, r), chapel = r.kind === 'worship';
  if ((!home && !chapel) || authorship(f, r) !== 'free') return undefined;
  const out = { ...fin }, house = settingOf(f).place === 'house', wet = WET.test(r.kind);
  let changed = false;

  if (fin.ceil === 'tile' && GRID.test(fin.roof ?? 'ceiling_tile')) {
    const beams = chapel && r.h >= 3.2;
    Object.assign(out, { ceil: beams ? 'beam' : 'plain', roof: undefined, rc: PLASTER, deep: false });
    if (fin.lamp === 'troffer' || fin.lamp === 'strip' || fin.lamp === 'linear') out.lamp = undefined;
    changed = true;
  }
  if (home) {
    if (/frp_panel/.test(fin.wall) || BLOCK.test(fin.wall)) {
      out.wall = 'wall_paint'; out.wc = fin.wall.endsWith(':tint') ? fin.wc : PAINT; changed = true;
    }
    if (HARD.test(fin.floor) || (!wet && PAVED.test(fin.floor) && (house ? r.kind !== 'lobby' : r.kind === 'bedroom'))) {
      if (wet) { out.floor = 'floor_tile'; out.fc = TILE; }
      else if (r.kind === 'bedroom' && !house) {
        const g = finishFor(r, { floor: 'carpet', fc: WOOL });
        out.floor = g.floor; out.fc = g.fc;
      } else if (house) { out.floor = 'floor_wood'; out.fc = OAK; }
      else { const g = finishFor(r, { floor: 'luxury_vinyl_plank' }); out.floor = g.floor; out.fc = g.fc; }
      out.turned = false; changed = true;
    }
    if (changed && fin.trim === 0x5a5048 && out.wall === 'wall_paint') out.trim = SKIRTING;
    if (house && r.kind === 'stairs' && out.floor === 'floor_wood') {
      let set = timbered.get(f.plan);
      if (!set) timbered.set(f.plan, (set = new Set()));
      set.add(r.i);
    }
  }
  if (!changed) return undefined;
  if (out.ceil !== fin.ceil) lights.finish?.(f, r, out, finishFor);
  return out;
}

const gain = (to: number, from: number) => { const a = rgb(to), b = rgb(from); return [a[0] / b[0], a[1] / b[1], a[2] / b[2]]; };
const BODY = 0x9c9a94, NOSING = 0x4a4a4a, TREAD = 0x8a6444, RAIL = 0x6a4a30;
const near = (col: readonly number[], hex: number) => rgb(hex).every((v, i) => Math.abs(v - col[i]) < 0.004);

function step(M: Mesher, x: number, y: number, z: number, w: number, d: number) {
  M.box('wood', TREAD, x, y - 0.035, z + 0.012, w + 0.02, 0.035, d + 0.024, 'b');
}

export function timberStairs(M: Mesher, plan: Plan, stairs: readonly Stair[] | undefined, trim?: Trim) {
  const set = timbered.get(plan);
  if (!set || !stairs?.length) return 0;
  const whole = new Set<number>();
  for (const [key, list] of trim?.placed ?? []) {
    const flight = /arch_(historic|modern)_stair_flight\|/.test(key);
    if (!flight && !/arch_(historic|modern)_stair_tread\|/.test(key)) continue;
    const rest = list.filter((it) => !set.has(it.room));
    for (const it of list) {
      if (!set.has(it.room)) continue;
      if (flight) whole.add(it.room);
      else { M.place(it.x, it.y, it.z, it.yaw); M.box('wall_paint', SKIRTING, 0, 0, 0, it.w - 0.02, it.h - 0.035, it.d, 'tb'); step(M, 0, it.h, 0, it.w - 0.02, it.d); }
    }
    if (rest.length) trim!.placed.set(key, rest); else trim!.placed.delete(key);
  }
  let n = 0;
  const sides: [number, Move][] = [BODY, shade(BODY, 0.8), shade(BODY, 0.92), shade(BODY, 0.94), shade(BODY, 0.85)].map((hex) => [hex, { to: 'wall_paint', tint: gain(SKIRTING, hex) }]);
  for (const s of stairs) {
    if (!set.has(s.link.room)) continue;
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw), H = plan.height ?? plan.rooms[s.link.room].h;
    const local = (x: number, z: number): [number, number] => { const dx = x - s.o[0], dz = z - s.o[1]; return [dx * c - dz * sn, dx * sn + dz * c]; };
    const within = (x: number, z: number, e = 0.01) => { const [a, d] = local(x, z); return a > -s.w / 2 - e && a < s.w / 2 + s.back + e && d < e && d > -(s.run + s.half) - e; };
    const uv = (x: number, _y: number, z: number): [number, number] => { const [a, d] = local(x, z); return [d, a]; };
    const tread: Move = { to: 'wood', tint: gain(TREAD, BODY), uv }, nose: Move = { to: 'wood', tint: gain(RAIL, NOSING), uv };
    let moved = moveTris(M, 'paint', (t) => {
      if (!within(t.x, t.z)) return undefined;
      if (t.ny > 0.9 && near(t.col, NOSING)) return nose;
      if (t.ny > 0.9 && near(t.col, BODY)) return tread;
      return sides.find(([hex]) => near(t.col, hex))?.[1];
    });
    if (whole.has(s.link.room)) {
      const k = Math.max(4, Math.round(s.rise / 0.17)), run = s.run / k, rise = s.rise / k;
      M.place(s.o[0], 0, s.o[1], s.yaw);
      for (let i = 0; i < k; i++) {
        const y = (i + 1) * rise, z = -(i + 0.5) * run;
        M.box('wall_paint', SKIRTING, 0, 0, z, s.w - 0.02, y - 0.035, run, 'tb');
        step(M, 0, y, z, s.w - 0.02, run);
      }
      moved++;
    }
    if (!moved) continue;
    n++;
    const rail: Move = { to: 'wood', tint: gain(RAIL, 0xb0b0b0) }, post: Move = { to: 'wood', tint: gain(RAIL, 0x8a8a8a) };
    moveTris(M, 'metal', (t) => (t.y > H + 0.01 || !within(t.x, t.z, 0.08) ? undefined : near(t.col, 0xb0b0b0) ? rail : near(t.col, 0x8a8a8a) ? post : undefined));
  }
  M.place();
  return n;
}
