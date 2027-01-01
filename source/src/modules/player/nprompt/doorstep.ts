import type { Input } from '../../../core/input.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { DoorFirst, type HomeUse } from '../../../core/nprompt/doorfirst.ts';
import { watchPeace } from '../../../core/peaceful-keys/block.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';

const xyz = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const same = (a: V3, b: V3) => Math.abs(a.x - b.x) < 0.02 && Math.abs(a.z - b.z) < 0.02 && Math.abs(a.y - b.y) < 0.02;

function targets(ctx: Ctx) {
  const out: { kind: string; at: V3; target: [number, number] }[] = [];
  for (const e of ctx.assets?.entries?.values() ?? []) {
    const list = e.category === 'homes' ? e.extra?.interactions : null;
    if (Array.isArray(list)) for (const q of list as { act?: string; position?: unknown; target?: unknown }[]) {
      if (q?.act && xyz(q.position) && xyz(q.target)) out.push({ kind: q.act, at: { x: q.position[0], y: q.position[1], z: q.position[2] }, target: [q.target[0], q.target[2]] });
    }
  }
  return out;
}

export function watchDoorsteps(ctx: Ctx) {
  const I = ctx.interactions, S = ctx.services, items = (I as unknown as { items?: Set<Interaction> } | undefined)?.items;
  watchPeace(ctx);
  if (!(items instanceof Set)) return;
  let known: ReturnType<typeof targets> | undefined, of: Interaction | null = null, uses: HomeUse[] | null = null, look = 0;

  const find = (me: V3): HomeUse[] | null => {
    const spots = S.homes?.spots?.() ?? [], door = spots.find((s) => s.kind === 'door');
    if (!door || Math.hypot(door.x - me.x, door.z - me.z) > 6) return null;
    known ??= targets(ctx);
    const near = spots.filter((s) => Math.abs(s.y - door.y) < 1.5 && Math.hypot(s.x - door.x, s.z - door.z) < 3);
    const list: HomeUse[] = [];
    for (const i of items) {
      const at = i.at;
      if (!at || typeof at === 'function' || (i.action ?? 'interact') !== 'interact' || Math.abs(at.x - door.x) > 3 || Math.abs(at.z - door.z) > 3) continue;
      const s = near.find((q) => same(q, at)), t = s && known.find((q) => q.kind === s.kind && same(q.at, at));
      if (s && t) list.push({ kind: s.kind, item: i, at, target: t.target });
      else if (s) return null;
    }
    return list.some((u) => u.kind === 'door') ? list : null;
  };

  let me: V3 = { x: 0, y: 0, z: 0 };
  const rule = new DoorFirst({
    yaw: () => { const P = S.player; return P && P.mode === 'foot' && !P.cameraFocused ? P.cameraYaw ?? P.yaw : null; },
    outdoors: () => !S.interiors?.inside && !S.homes?.current && !S.activities?.active,
    home: () => {
      if (!S.homes?.current) { of = uses = null; return null; }
      if ((!of || !items.has(of)) && --look <= 0) { uses = find(me); of = uses?.[0].item ?? null; look = 20; }
      return uses;
    },
    add: (i) => I.add(i),
  });
  const update = I.update.bind(I);
  I.update = (pos: V3, input: Input) => { me = pos; rule.arrange(items, pos, I); update(pos, input); };
}
