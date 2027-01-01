import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { wornFinishSet } from './surfaces-sets.ts';
import type { Lane } from './wide.ts';
import { drawAllGear } from './wide-wash-gear.ts';
import { laundryRoom } from './wide-wash-laundry.ts';
import { lockerRoom } from './wide-wash-locker.ts';
import { reflect } from './wide-wash-mirrors.ts';
import { restroom } from './wide-wash-restroom.ts';
import { keepPeople, Room } from './wide-wash-room.ts';

export type Work = 'single' | 'shared' | 'repaired' | 'locker' | 'laundry' | 'relaid';
const SHIPPED = new Set<Work>(['single', 'repaired', 'locker', 'laundry', 'relaid']);
const how = new WeakMap<Plan, Map<number, Work>>();
export const washed = (plan: Plan, i: number) => how.get(plan)?.get(i);

function mend(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  const s = r.src, b = branded(r), st = f.L.provenance?.status;
  if (!f.opts.modelOf || r.area < 2.5 || r.area > 800 || r.faces || Array.isArray(s.furniture) || s.furnishingSet || r.look?.set || r.look?.classic) return undefined;
  if ((b && b.role !== 'keep') || curated(f.plan, r) || (s as { verified?: unknown }).verified || st === 'verified' || st === 'fixture') return undefined;
  if (/storage|parcel|package|evidence|bike|sauna|steam room|dry.?clean/.test(String(s.name ?? '').toLowerCase())) return undefined;
  const sp = s.space && !s.space.derived ? s.space : undefined;
  if (sp?.features?.length || laid.items.some((i) => (i as { fix?: string }).fix || (i.kind === 'custom' && !i.model && i.src !== 'urinal_screen'))) return undefined;

  const R = new Room(f, r);
  if (!R.usable || R.purpose.vague === 'closed') return undefined;
  const got = r.kind === 'locker' ? lockerRoom(R, laid.items) : r.kind === 'laundry' ? laundryRoom(R, laid.items) : restroom(R, laid.items);
  if (!got || !SHIPPED.has(got)) return undefined;
  let m = how.get(f.plan);
  if (!m) how.set(f.plan, (m = new Map()));
  m.set(r.i, got);
  return { items: R.done(laid.items), npcs: got === 'relaid' || got === 'locker' || got === 'repaired' ? keepPeople(R, laid.npcs) : laid.npcs };
}

export const lane: Lane = {
  mend,
  after: {
    draw(f, st) {
      const m = how.get(f.plan);
      if (!m) return;
      drawAllGear(st);
      const glazed = new Set(f.plan.items.filter((i) => m.has(i.room) && i.model && /mirror/.test(i.model)).map((i) => i.room));
      for (const i of glazed) {
        const r = f.plan.rooms[i], fin = st.fin?.[i], ws = wornFinishSet(r)?.wainscot;
        if (!fin) continue;
        const tiled = /tile|block/.test(fin.wall);
        reflect(f.plan, r, {
          wall: fin.wc === 0xffffff ? 0xd8d4cc : fin.wc, floor: fin.fc === 0xffffff ? 0x9a948a : fin.fc, ceil: 0xe8e6e0, trim: fin.trim || 0x6a6660, tiled: true, grid: fin.ceil === 'tile',
          dado: ws && ws.kind === 'band' ? { c: ws.colour ?? 0xd8d6d0, top: Math.min(ws.height, 1.02), cap: ws.cap } : tiled ? { c: fin.wc === 0xffffff ? 0xd8d6d0 : fin.wc, top: r.h, cap: fin.wc } : undefined,
        });
      }
    },
  },
};
