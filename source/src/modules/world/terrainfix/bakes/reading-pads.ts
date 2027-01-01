import { colliderOf } from '../../build-props.ts';
import type { Solid } from '../../library.ts';
import type { Model } from '../../model.ts';
import type { Item } from '../../props.ts';
import { union, type Rack, type Rect } from '../../rack-slots.ts';

const READ = new Set<string>(['kiosk', 'notice_board']);
const ROOM = 0.6;

const box = (u: number, v: number, w: number, d: number): Rect => ({ u0: u - w / 2, u1: u + w / 2, v0: v - d / 2, v1: v + d / 2 });

export function readingPads(M: Model, solids: (it: Item) => readonly Solid[] | undefined): Rack[] {
  const out: Rack[] = [];
  for (const it of M.F.items) {
    if (it.off || it.fixed || !(READ.has(it.kind) || (it.kind === 'asset' && it.src?.kind === 'info_board'))) continue;
    let core: Rect | undefined;
    for (const q of solids(it) ?? []) {
      const r = q.round ? box(q.x, q.z, q.w * 2, q.w * 2) : box(q.x, q.z, q.w, q.d);
      core = core ? union(core, r) : r;
    }
    if (!core) { const q = colliderOf(it) ?? [0.5, 2]; core = q.length === 2 ? box(0, 0, q[0] * 2, q[0] * 2) : box(0, 0, q[0], q[2]); }
    const side = it.kind === 'kiosk' ? ROOM / 2 : 0;
    out.push({ it, painted: false, pieces: [{ core, all: { u0: core.u0 - side, u1: core.u1 + side, v0: core.v0 - ROOM, v1: core.v1 } }] });
  }
  return out;
}
