
import type { RAPIER, Tag } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { RACKS } from './carry-rules.ts';
import { drawnHull } from './ground-breakables.ts';
import { hider, propKey } from './hide.ts';
import { adopt, type Adopted, type Give } from './play-links.ts';

export interface Prop {
  from: 'rack' | 'sited' | 'bench'; id: string; key: string; kind: string; x: number; y: number; z: number; yaw: number;
  give: Give; model?: string; src?: { kind?: string; tags?: Record<string, string> }; box?: number[];
  tag: string; tid: string; at: number[];
}
interface Held { p: Prop; a?: Adopted | null }

const SLOP = 0.3;

export function enlist(ctx: Ctx, list: readonly Prop[]) {
  const W = (ctx.services as Any).world, T = W?.breakables, ph = ctx.physics;
  const stats = { pieces: list.length, held: 0, knocked: 0 };
  if (!T || !list.length) return stats;
  const by = new Map<string, Held[]>(), down = new Set<string>();
  for (const p of list) {
    const k = `${p.tag}|${p.tid}`, l = by.get(k);
    if (l) l.push({ p }); else by.set(k, [{ p }]);
  }
  const open = (p: Prop) => {
    const give = p.from === 'rack' && RACKS ? { ...p.give, mass: RACKS.RACK_MASS, speed: RACKS.RACK_SPEED } : p.give;
    return adopt(T, {
      id: p.id, kind: p.kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw, give, model: p.model,
      take: () => {
        stats.knocked++;
        const f = hider()?.carry(propKey(p), p) ?? null, hull = p.box ? drawnHull({ id: p.id, post: give.post, box: p.box }) : f?.hull;
        if (p.from === 'sited') down.add(p.id);
        return { view: f?.view, hull, hidden: !!f, restore: () => { down.delete(p.id); f?.restore(); } };
      },
    });
  };
  const bind = (c: RAPIER.Collider, t: Tag | undefined) => {
    const l = t?.id === undefined ? undefined : by.get(`${t.kind}|${t.id}`);
    if (!l || T.of(c)) return;
    const at = c.translation();
    for (const h of l) {
      const A = h.p.at;
      for (let i = 0; i < A.length; i += 3) {
        if (Math.hypot(A[i] - at.x, A[i + 1] - at.y, A[i + 2] - at.z) > SLOP) continue;
        if (h.a === undefined) h.a = open(h.p);
        if (!h.a) return;
        h.a.hold(c);
        const q = T.of(c);
        if (q) { q.key = h.p.key; T.rekey?.(q); if (h.p.src && q.owner) q.owner.src = h.p.src; }
        stats.held++;
        return;
      }
    }
  };
  ph.world.forEachCollider((c) => bind(c, ph.tagOf(c)));
  const tag = ph.tag;
  ph.tag = (c, t) => {
    tag.call(ph, c, t);
    if (t.id !== undefined && by.has(`${t.kind}|${t.id}`)) queueMicrotask(() => { if (c.isValid()) bind(c, t); });
    return c;
  };
  const anchors = W.anchorsNear;
  if (anchors) W.anchorsNear = (x: number, z: number, r: number, kind?: string) => { const all = anchors.call(W, x, z, r, kind); return down.size ? all.filter((a: Any) => !down.has(a.prop)) : all; };
  return stats;
}
