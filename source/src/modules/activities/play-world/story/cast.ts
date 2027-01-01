import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { onwardOf } from '../../../pedestrians/people-pop/onward.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { attempt, type Actor as Body } from '../../packs/story/hooks.ts';
import type { Crowd, Person } from '../../packs/story/person.ts';
import { awayFrom, inSight, offstage } from '../../packs/story/sight.ts';
import type { Sites } from '../../sites.ts';
import { adoptPerson, type Adopted } from '../hooks.ts';
import type { QuestWorld } from '../index.ts';
import { emptyHands } from './keepsake.ts';
import { bookOf, isStorySet, lateAt, pos, setAt, type Walker } from './sets.ts';

const where = (q: Walker): XZ => (q.out ? pos(q.out.ped) : q.p.at);
const forget = (q: Walker) => { const l = bookOf(q.set).walkers, i = l.indexOf(q); if (i >= 0) l.splice(i, 1); };

export function stroll(ctx: Ctx, w: QuestWorld, chapter: string, sites: Sites, p: Person, wait = 0, n = 0, late = false) {
  if (p.retired) return;
  if (p.seat) {
    const v = p.seat.car, a = p.walker;
    if (!a || !ctx.services.vehicles?.all.includes(v)) { p.remove(); return; }
    p.alight([a.position.x, a.position.z], a.yaw);
  }
  if (!w.seen(p.at, 1) && !inSight(ctx, p.at)) { p.remove(); return; }
  const set = (late ? lateAt : setAt)(w, chapter, p.at), book = bookOf(set);
  const q: Walker = { id: `who${++book.n}`, set, p, out: null, wait, n, going: false, back: false };
  p.watch = false; p.halt(false);
  if (p.mode !== 'stand' || wait > 0) p.stand('idle');
  set.keep<Walker>(q.id, {
    build: () => q, size: 1, at: where, after: 'stay', blocks: false,
    alive: (k) => !!k.out || (!k.p.retired && k.p.walker?.state !== 'removed'),
    idle: (k, dt) => {
      if (k.out) return;
      const m = ctx.services.player.position, me: XZ = [m.x, m.z];
      k.p.update(dt, me);
      if ((k.wait -= dt) > 0) return;
      if (!k.going) {
        k.going = true;
        let out: Adopted | null = null;
        if (k.p.handOver((a) => !!(out = attempt(() => adoptPerson(ctx, a as unknown as Actor)) ?? null))) { k.out = out; return; }
      }
      onwardOf(k.p).tick(dt, k.p.mode !== 'stand', k.p.at, (_t, i) => awayFrom(ctx, sites, k.p.at, k.n + i), (to) => k.p.walk(to, 1.7));
      if (k.wait < -4 && !w.seen(k.p.at, 1)) k.set.release(k.id, 'now');
    },
    drop: (k) => { forget(k); if (!k.out && !k.back) k.p.remove(); },
  });
  book.walkers.push(q);
  set.release(q.id);
}

export function walkers(w: QuestWorld): Walker[] {
  const out: Walker[] = [];
  for (const s of w.sets) if (isStorySet(s) && s.data.story) for (const q of bookOf(s).walkers) if (s.get(q.id) === q) out.push(q);
  return out;
}
export const walking = (w: QuestWorld, name?: string) => walkers(w).some((q) => !q.out && (!name || q.p.who.name === name));

export function recall(w: QuestWorld, crowd: Crowd, name: string): Person | null {
  const q = walkers(w).find((k) => k.p.who.name === name);
  if (!q) return null;
  const a = q.out ? (attempt(() => q.out!.release()) ?? null) as unknown as Body | null : null;
  q.back = true;
  q.set.release(q.id, 'now');
  if (q.out && !a) return null;
  emptyHands(q.p);
  q.p.recast(crowd, a);
  return q.p;
}

export function wings(ctx: Ctx, sites: Sites, at: XZ): XZ | null {
  const near = offstage(ctx, sites, at) ?? offstage(ctx, sites, at, [40, 50, 60]);
  if (near) return near;
  const cam = ctx.camera?.position;
  if (!cam) return null;
  const eye: XZ = [cam.x, cam.z];
  let best: XZ | null = null, low = Infinity;
  for (const r of [12, 18, 26, 36, 48]) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, q = sites.open([at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r], 6, 0.6);
    if (sites.blocked(q, 0.5) || sites.fenced(at, q)) continue;
    const hidden = !inSight(ctx, q, 110, 0.3) || !sites.clearLine(eye, q);
    if (hidden && r < low) { low = r; best = q; }
  }
  return best;
}
