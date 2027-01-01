import type { V3 } from '../../../core/physics.ts';
import type { Character } from '../../characters/api.ts';
import type { Stage } from '../packs/pastimes/stage.ts';
import type { Arena, Cast } from '../packs/quadlife/arena.ts';
import { after, before } from './hook.ts';
import { join, joined, part } from './roster.ts';

const RECRUITS = ['Avery', 'Cyrus', 'Dina', 'Eli', 'Farah', 'Hana', 'Ivo', 'June', 'Lucia', 'Milo', 'Noor', 'Otis'];
const KINDS: Record<string, string> = { fresh: 'freshman recruit', sport: 'jogger recruit', study: 'bookworm recruit' };

function feetOf(c: Character, out: V3) {
  const o = c.object;
  if (!o.visible || !o.parent) return null;
  o.updateWorldMatrix(true, false);
  out.x = o.matrixWorld.elements[12]; out.y = o.matrixWorld.elements[13]; out.z = o.matrixWorld.elements[14];
  return out;
}

interface Fair { bodies?: { c: Cast; v: { i: number; crowd: string; state: string } }[]; phase?: string }

export function watchFair(arena: object) {
  after(arena, 'tick', (a: Arena) => {
    const f = a as unknown as Fair;
    if (!f.bodies) return;
    for (const b of f.bodies) {
      if (b.v.state !== 'follow' || joined(b.c)) continue;
      const feet: V3 = { x: 0, y: 0, z: 0 };
      join(a.s.ctx, b.c, {
        name: RECRUITS[b.v.i % RECRUITS.length], role: KINDS[b.v.crowd] ?? 'club recruit',
        here: () => a.s.live && b.v.state === 'follow' && f.phase === 'play' && f.bodies!.includes(b),
        at: () => feetOf(b.c.c, feet), with: () => true, body: () => b.c.c,
      });
    }
  });
  for (const k of ['shelve', 'dispose']) before(arena, k, (a: Arena) => { for (const c of a.cast) part(c); });
}

export function watchPastimes(stage: object) {
  after(stage, 'tick', (g: Stage) => {
    const m = g.host;
    if (!m || joined(m) || g.phase === 'over' || g.s.activity?.id !== 'pastimes-disc') return;
    const feet: V3 = { x: 0, y: 0, z: 0 }, who = (g.s.ctx.services.real?.find?.(m.c) as { name?: string } | null | undefined)?.name;
    join(g.s.ctx, m, {
      name: who || 'Imani', role: 'disc partner',
      here: () => g.s.live && g.phase !== 'over' && g.host === m,
      at: () => feetOf(m.c, feet), with: () => g.phase !== 'walk', body: () => m.c,
    });
  });
  before(stage, 'shelve', (g: Stage) => part(g.host));
}
