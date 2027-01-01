import { familyOf } from '../arch.ts';
import type { PRoom } from '../plan.ts';
import { hold } from './kits-held.ts';
import { presetFor, useLight } from './light-presets.ts';
import type { Floor, Laid } from './pass.ts';
import { applyFinishSet, drawFinishSets, wearFinishSet, type FinishSet } from './surfaces-sets.ts';
import { baseOf } from './tpl-f-choose.ts';
import { hash } from './tpl-f-kit.ts';
import { dress, lookOf } from './tpl-f-look.ts';
import { compose } from './tpl-f-rooms.ts';
import { pass as leisure } from './tpl-leisure.ts';
import { drawAllGear } from './wide-play-games.ts';
import { kindOf, sound, type Kind } from './wide-play-kinds.ts';
import { ensemble, lesson, studio, topUp } from './wide-play-music.ts';
import { drawProps } from './wide-play-props.ts';
import { mendRec, recOf, recSound } from './wide-play-rec.ts';
import { count, coverOf, seatsIn, Space } from './wide-play-room.ts';
import type { Lane } from './wide.ts';

interface Done { R?: Space; k: Kind; set?: FinishSet; whole: boolean }
const done = new WeakMap<PRoom, Done>();
export const laidAs = (r: PRoom) => done.get(r)?.k;

function build(R: Space, k: Kind) {
  switch (k.use) {
    case 'practice': return lesson(R, false);
    case 'tutor': return lesson(R, true);
    case 'band': return ensemble(R, false);
    case 'choir': return ensemble(R, true);
    case 'radio': return studio(R, true);
    case 'recording': return studio(R, false);
    case 'art': if (Math.min(R.W, R.D) >= 7) R.inset = 1.4; return compose(R, k.t);
    case 'yoga': return;
    default: { const never: never = k.use; return never; }
  }
}

const mendable = (k: Kind, l: Laid['items']) => (k.use === 'practice' || k.use === 'tutor') && count(l, /piano/) > 0;

function keep(f: Floor, r: PRoom, R: Space) { for (const i of R.items) if (i.model) hold(f.plan, r.i, i.model); }

export const lane: Lane = {
  whole: {
    owns: (_f, r) => !!done.get(r)?.whole,
    room(f, r, usual) {
      done.delete(r);
      const k = kindOf(f, r);
      if (!k) return undefined;
      const was = baseOf(f, r, usual).items;
      if (mendable(k, was) || sound(k, r, was)) return undefined;
      if (k.use === 'yoga') {
        const look = r.look, got = leisure.room!(f, r, usual);
        if (!got) return undefined;
        if (!sound(k, r, got.items)) { r.look = look; return undefined; }
        got.items = got.items.filter((i) => i.kind !== 'weights');
        done.set(r, { k, whole: true });
        return got;
      }
      const R = new Space(f, r);
      if (Math.min(R.W, R.D) < (k.use === 'practice' ? 1.5 : 2.2)) return undefined;
      const set = lookOf(k.t, hash(f.b.id), r.h, familyOf(f.b) === 'historic');
      if (set.wainscot) R.low = Math.max(R.low, set.wainscot.height + 0.12);
      build(R, k);
      if (!sound(k, r, R.items)) return undefined;
      if ((k.use === 'band' || k.use === 'choir') && seatsIn(was) >= 20 && seatsIn(R.items) < seatsIn(was) * 0.9) return undefined;
      if (k.use === 'art' && !/photo|ceramics|tv|editing/.test(k.t) && seatsIn(was) > 2 && seatsIn(R.items) < seatsIn(was) * 1.3 && coverOf(was, r.area) > 0.08) return undefined;
      if (k.use === 'art' && seatsIn(R.items) < seatsIn(was) * 0.8 && !/photo|tv/.test(k.t)) return undefined;
      R.npcs = r.area < 40 ? [] : R.npcs.slice(0, 3);
      keep(f, r, R);
      done.set(r, { R, k, set, whole: true });
      const p = presetFor(r.kind);
      useLight(r, p, { level: Math.max(p.level, 1.15) });
      return { items: R.items, npcs: R.npcs };
    },
    finish(_f, r, fin, finishFor) {
      const o = done.get(r);
      if (!o?.whole || !o.set || !o.R) return;
      const wear = { accent: o.set.accent ? o.R.front?.w ?? null : null };
      wearFinishSet(r, o.set, wear);
      return applyFinishSet(r, o.set, fin, finishFor, wear);
    },
    light: (f, r, tone) => (done.get(r)?.k.use === 'yoga' ? leisure.light!(f, r, tone) : undefined),
    draw(f, st) {
      let any = false;
      for (const r of f.plan.rooms) {
        const o = done.get(r);
        if (!o) continue;
        if (!o.R) { leisure.draw!(f, st); continue; }
        any ||= o.whole;
        dress(st, o.R);
      }
      drawProps(st, st.plan.items); drawAllGear(st, st.plan.items);
      if (any) drawFinishSets(st);
    },
  },
  mend(f, r, laid) {
    const rec = recOf(f, r);
    if (rec) {
      if (recSound(rec, r, laid.items)) return laid;
      const R = new Space(f, r);
      R.adopt(laid.items);
      const clear = mendRec(R, rec), items = R.all();
      if (!R.items.length || !recSound(rec, r, items)) return undefined;
      keep(f, r, R);
      return { items, npcs: laid.npcs.filter(clear) };
    }
    const k = kindOf(f, r);
    if (!k) return undefined;
    if (sound(k, r, laid.items)) return laid;
    if (mendable(k, laid.items)) {
      const R = new Space(f, r);
      R.adopt(laid.items);
      topUp(R, k.use === 'tutor');
      const items = R.all();
      if (!sound(k, r, items)) return undefined;
      keep(f, r, R);
      done.set(r, { R, k, whole: false });
      return { items, npcs: laid.npcs };
    }
    return undefined;
  },
};
