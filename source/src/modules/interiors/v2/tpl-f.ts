import { familyOf } from '../arch.ts';
import type { PRoom } from '../plan.ts';
import type { FinishSet } from './surfaces-sets.ts';
import { grouped } from './adopt.ts';
import { presetFor, useLight } from './light-presets.ts';
import { hold } from './kits-held.ts';
import type { Pass } from './pass.ts';
import { applyFinishSet, drawFinishSets, wearFinishSet } from './surfaces-sets.ts';
import { baseOf, better } from './tpl-f-choose.ts';
import { templateOf, type Template } from './tpl-f-kinds.ts';
import { hash, Room } from './tpl-f-kit.ts';
import { dress, lookOf } from './tpl-f-look.ts';
import { compose } from './tpl-f-rooms.ts';
import { ENABLED, groupOf, type Group } from './tpl-f-switch.ts';

const owned = new WeakMap<PRoom, { R: Room; t: Template; set: FinishSet; by: Pass }>();
export const claimedAs = (r: PRoom) => owned.get(r)?.t;

function templates(takes: (g: Group) => boolean, always = false): Pass {
  const mine = (r: PRoom) => { const o = owned.get(r); return o?.by === self ? o : undefined; };
  const self: Pass = {
    owns: (_f, r) => !!mine(r),
    room(f, r, usual) {
      owned.delete(r);
      const t = templateOf(f, r);
      if (!t || !takes(groupOf(t)) || !f.exact('furn_com_pew', 'pew')) return undefined;
      const R = new Room(f, r);
      if (Math.min(R.W, R.D) < (t === 'practice' ? 1.5 : 1.8)) return undefined;
      const set = lookOf(t, hash(f.b.id) + (r.kind === 'gallery' ? r.i : 0), r.h, familyOf(f.b) === 'historic');
      if (set.wainscot) R.low = Math.max(R.low, set.wainscot.height + 0.12);
      compose(R, t);
      const standing = R.items.filter((i) => (i.y < 0.3 || i.solid) && i.h > 0.3).length;
      const hung = R.items.length + R.deco.filter((d) => d.t === 'pic').length;
      if (standing < 2 && !((r.kind === 'gallery' || t === 'columbarium') && hung >= 4) && !(t === 'practice' && standing)) return undefined;
      if (!always && usual && !better(t, R, baseOf(f, r, usual))) return undefined;
      R.npcs = r.area < 40 ? [] : R.npcs.slice(0, t === 'lecture' ? 5 : 3);
      for (const i of R.items) if (i.model) hold(f.plan, r.i, i.model);
      owned.set(r, { R, t, set, by: self });
      const p = presetFor(r.kind);
      useLight(r, p, { level: Math.max(p.level, r.kind === 'worship' ? 1.08 : 1.15) });
      return { items: R.items, npcs: R.npcs };
    },
    finish(_f, r, fin, finishFor) {
      const o = mine(r);
      if (!o) return;
      const { set } = o;
      const wear = { accent: set.accent ? o.R.front?.w ?? null : null };
      wearFinishSet(r, set, wear);
      return applyFinishSet(r, set, fin, finishFor, wear);
    },
    draw(f, st) {
      let any = false;
      for (const r of f.plan.rooms) {
        const o = mine(r);
        if (!o) continue;
        any = true;
        dress(st, o.R);
      }
      if (any) drawFinishSets(st);
    },
  };
  return self;
}

export const pass: Pass = templates((g) => ENABLED[g]);

export const only = (...groups: Group[]): Pass => templates((g) => groups.includes(g));

export const every: Pass = templates(() => true, true);

grouped('tpl-f', (f, r) => { const t = templateOf(f, r); return t ? groupOf(t) : undefined; });
