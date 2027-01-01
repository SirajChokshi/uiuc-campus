
import type { Look } from '../character.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Mat } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import { domesticate } from './finishfix-home.ts';
import { recorded } from './finishfix-recorded.ts';
import type { Pass } from './pass.ts';

type Role = 'floor' | 'wall' | 'ceiling';
interface Misfit { mat: RegExp; role: Role; where: RegExp; instead: Look }

const HOMELY = /^(living|apartment|bedroom|dorm|dining_room|kitchen)$/;
const DESKS = /^(office|open_office|meeting|classroom|computer_lab|lecture|lab|clinic|library)$/;
const WAYS = /^(stairs|elevator|corridor|hall|mailroom)$/;
const any = (...l: RegExp[]) => new RegExp(l.map((r) => r.source).join('|'));

export const MISFITS: Misfit[] = [
  { role: 'ceiling', mat: /acoustic_charcoal_tile/, where: any(DESKS, HOMELY, WAYS, /^(storage|restroom|bathroom)$/), instead: { ceiling: 'acoustic_tile', cc: 0xe2ded6 } },
  { role: 'floor', mat: /carpet_diamond_checker/, where: any(DESKS, HOMELY, /^(gallery|worship)$/), instead: { floor: 'carpet' } },
  { role: 'floor', mat: /carpet_plank_striped/, where: any(HOMELY, /^(worship|ballroom)$/), instead: { floor: 'carpet' } },
  { role: 'wall', mat: /ribbed_block/, where: any(DESKS, HOMELY, /^(corridor|hall|lobby|lounge)$/), instead: { wall: 'painted_block' } },
  { role: 'floor', mat: /vct_soft_checker/, where: /^(stairs|elevator|apartment|bedroom|dorm|living|music)$/, instead: { floor: 'vinyl_tile' } },
  { role: 'floor', mat: /carpet/, where: /^(restroom|bathroom|kitchen_pro|laundry)$/, instead: { floor: 'vinyl_tile' } },
  { role: 'floor', mat: /wood|plank|parquet/, where: /^(kitchen_pro)$/, instead: { floor: 'quarry_tile' } },
  { role: 'floor', mat: /octagon_dot_mosaic/, where: /^(fitness|gym|workshop|storage|lab)$/, instead: { floor: 'vinyl_tile' } },
  { role: 'floor', mat: /herringbone_parquet/, where: /^(gym|fitness)$/, instead: { floor: 'wood_plank' } },
];

const of = (f: Finish, role: Role): Mat | undefined => (role === 'floor' ? f.floor : role === 'wall' ? f.wall : f.roof);

export const misfits = (kind: string, fin: Finish) => MISFITS.filter((m) => m.where.test(kind) && m.mat.test(of(fin, m.role) ?? ''));

export function mend(r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  if (r.src.home || r.kind === 'reserved' || (r.src.space && !r.src.space.derived)) return undefined;
  const list = misfits(r.kind, fin);
  if (!list.length) return undefined;
  const out = { ...fin };
  for (const m of list) {
    if (m.role === 'floor') {
      const tinted = fin.floor.endsWith(':tint') && m.instead.floor === 'carpet', g = finishFor(r, { ...m.instead, fc: tinted ? fin.fc : 0x808080 });
      if (m.mat.test(g.floor) || !g.floor.startsWith('lib:')) continue;
      out.floor = tinted ? g.floor : (g.floor.replace(/:tint$/, '') as Mat); out.fc = tinted ? fin.fc : 0xffffff; out.turned = false;
    } else if (m.role === 'wall') {
      const g = finishFor(r, { ...m.instead, wc: fin.wc });
      if (!m.mat.test(g.wall)) out.wall = g.wall;
    } else {
      const g = finishFor(r, m.instead);
      if (!g.roof || !m.mat.test(g.roof)) { out.roof = g.roof; out.rc = g.rc; }
    }
  }
  return out;
}

export const pass: Pass = {
  everywhere: true,
  finish: (f, r, fin, finishFor) => {
    const m = mend(r, fin, finishFor), d = domesticate(f, r, m ?? fin, finishFor) ?? m;
    return recorded(f, r, d ?? fin, finishFor) ?? d;
  },
};
