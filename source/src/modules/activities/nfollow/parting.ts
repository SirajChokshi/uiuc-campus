import type { Person } from '../packs/story/person.ts';
import { anim } from '../packs/story/hooks.ts';
import type { Stage } from '../packs/story/stage.ts';

const parting = new Set<Person>();

export function endParting() {
  for (const p of parting) p.remove();
  parting.clear();
}

export function partWays(st: Stage) {
  endParting();
  const { set, ctx } = st, mine = st.P.vehicle;
  if (st.P.dead || ctx.state.health <= 0) return;
  let n = 0;
  for (const p of [...set.people.values(), ...set.leaving]) {
    if (p.retired) { parting.add(p); continue; }
    if (p.seat && p.seat.car !== mine) continue;
    if (!p.seat) {
      p.stand('idle', st.here);
      if (st.d(p.at) < 30) p.gesture(anim(ctx, n++ % 2 ? 'shrug' : 'shake_head', 'idle'), 1.5);
    }
    if (p.dismiss()) parting.add(p);
  }
  for (const [k, p] of set.people) if (parting.has(p)) set.people.delete(k);
  for (const p of parting) set.leaving.delete(p);
}

export function stillParting() {
  for (const p of parting) if (p.away) parting.delete(p);
  return parting.size > 0;
}
