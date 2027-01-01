import type { Finish } from '../looks/stage.ts';
import type { Plan, PRoom } from '../plan.ts';
import { shared } from './adopt-on.ts';
import { claimedBy } from './claimed.ts';
import type { Floor, Laid } from './pass.ts';
import { applyFinishSet, finishSet, styleOf, type FinishSet } from './surfaces-sets.ts';
import { hash } from './surfaces-tone.ts';
import type { Lane } from './wide.ts';
import { useFor, type Use } from './wide-store-kinds.ts';
import { layStores, sensible } from './wide-store-layout.ts';

const fitted = new WeakMap<Plan, Map<number, Use>>();
const effort = new WeakMap<Plan, number>();
export const storesIn = (plan: Plan, room: number): Use | undefined => fitted.get(plan)?.get(room);

const PLAIN = /^(shelf|crates|rack|cabinet|machine|server_rack|mailboxes|lockers|trash|workbench|custom|table|fridge|cooler|sink)$/;

function mend(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  if (!f.opts.modelOf || r.kind === 'garage') return undefined;
  const by = claimedBy(f.plan, r.i);
  if (by && by !== 'work') return undefined;
  const u = useFor(f, f.plan, r);
  if (!u) return undefined;
  if (by === 'work' && laid.items.some((i) => /^(rack|hay_stack)$/.test(i.kind) || /^(load|sacks|drums|stock|tires)$/.test(i.src ?? ''))) return sensible(r, u, laid.items) ? laid : undefined;
  if (laid.items.some((i) => i.kind !== 'mat' && !PLAIN.test(i.kind))) return undefined;
  const spent = effort.get(f.plan) ?? 0;
  if (spent > 1600) return undefined;
  effort.set(f.plan, spent + (u.sort === 'units' ? 15 : Math.min(r.area, 300) + 10));
  const got = layStores(f, r, u, laid.items.filter((i) => i.kind === 'mat'));
  if (!got) return undefined;
  let m = fitted.get(f.plan);
  if (!m) fitted.set(f.plan, (m = new Map()));
  m.set(r.i, u);
  return got;
}

function finishFor(f: Floor, u: Use): FinishSet | undefined {
  const n = hash(f.b.id), style = styleOf(f);
  if (u.sort === 'mail') {
    const base = finishSet(u.homes ? 'lobby' : 'office', style, n);
    return { ...base, id: 'wide-store/mail', floor: { mat: u.homes ? 'luxury_vinyl_plank' : 'vinyl_tile' }, inlay: undefined };
  }
  const base = finishSet('storage', style, n);
  if (u.sort === 'store' && u.holds === 'farm') return { ...base, id: 'wide-store/farm', floor: { mat: 'sealed_concrete', colour: 0x7a746a }, walls: { mat: 'painted_block', colour: 0xc4bca8 }, ceiling: { shape: 'open', mat: 'exposed_structure' } };
  if (u.sort === 'servers') return { ...base, id: 'wide-store/servers', floor: { mat: 'vinyl_tile', colour: 0xb8bcc0 }, walls: { mat: 'painted_drywall', colour: 0xc8ccd0 }, ceiling: { shape: 'grid', mat: 'acoustic_tile', colour: 0xe2ded6 } };
  if (u.sort === 'store' && (u.holds === 'care' || u.holds === 'lab')) return { ...base, id: 'wide-store/clean', floor: { mat: 'vinyl_tile' }, walls: { mat: 'painted_drywall', colour: 0xd6d8d2 }, ceiling: { shape: 'grid', mat: 'acoustic_tile', colour: 0xe2ded6 } };
  if (u.sort === 'store' && (u.holds === 'office' || u.holds === 'salon' || u.holds === 'linen')) return { ...base, id: 'wide-store/office', floor: { mat: 'vinyl_tile' }, walls: { mat: 'painted_drywall', colour: base.palette.wall }, ceiling: { shape: 'grid', mat: 'acoustic_tile', colour: 0xe2ded6 } };
  return undefined;
}

export const lane: Lane = {
  mend,
  after: {
    finish(f, r, fin, make) {
      const u = storesIn(f.plan, r.i);
      if (!u || !shared('cut4-surfaces') || typeof fin?.wall !== 'string' || fin.ceil === 'sky' || fin.ceil === 'dome' || fin.look?.classic) return undefined;
      if (fin.floor.startsWith('lib:own:') || fin.wall.startsWith('lib:own:')) return undefined;
      const set = finishFor(f, u);
      return set ? (applyFinishSet(r, { ...set, keeps: true }, fin, make, {}) as Finish) : undefined;
    },
  },
};
