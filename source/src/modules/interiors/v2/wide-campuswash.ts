import type { PRoom } from '../plan.ts';
import { mendedBy } from './claimed.ts';
import type { Lane } from './wide.ts';
import { drawFittings, drawTiling, retile, tilingOf } from './wide-campuswash-draw.ts';
import { mendRestroom } from './wide-campuswash-room.ts';
import type { Style } from './wide-campuswash-styles.ts';
import { drawGear, isGear } from './wide-wash-gear.ts';
import { reflect } from './wide-wash-mirrors.ts';
import { washed } from './wide-wash.ts';

const NAME = 'wide-campuswash';
const styles = new WeakMap<PRoom, [Style, number]>();

export const lane: Lane = {
  over: { lane: 'wash' },
  mend: (f, r, laid) => mendRestroom(f, r, laid, (s, n) => styles.set(r, [s, n])),
  after: {
    everywhere: true,
    finish(f, r, fin, finishFor) { if (mendedBy(f.plan, r.i) === NAME) { const [s, n] = styles.get(r) ?? []; return retile(r, fin, finishFor, s, n); } },
    draw(f, st) {
      const mine = new Set(f.plan.rooms.filter((r) => mendedBy(f.plan, r.i) === NAME).map((r) => r.i));
      if (!mine.size) return;
      if (!f.plan.rooms.some((r) => washed(f.plan, r.i))) for (const it of f.plan.items) if (mine.has(it.room) && isGear(it)) drawGear(st.M.place(it.x, it.y, it.z, it.yaw), it, !st.low, st.atlas);
      drawFittings(st, mine);
      for (const i of mine) {
        const r = f.plan.rooms[i], fin = st.fin?.[i], T = tilingOf(r);
        if (T) drawTiling(st, r, T);
        if (!fin) continue;
        const wall = fin.wc === 0xffffff ? 0xd8d4cc : fin.wc;
        reflect(f.plan, r, { wall: T?.high && T.top >= r.h && T.high.c !== 0xffffff ? T.high.c : wall, floor: fin.fc === 0xffffff ? 0x9a948a : fin.fc, ceil: 0xe8e6e0, trim: fin.trim || 0x6a6660, tiled: true, grid: fin.ceil === 'tile', dado: T ? { c: T.high && T.top < r.h ? T.high.c : T.low.c, top: T.high && T.top < r.h ? T.top : T.course, cap: T.cap } : /tile/.test(fin.wall) ? { c: wall, top: r.h, cap: wall } : undefined });
      }
    },
  },
};
