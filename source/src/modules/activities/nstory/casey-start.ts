import type { XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { everyPrompt } from '../../../core/peaceful-keys/block.ts';
import type { Ctx } from '../../../core/types.ts';
import { companions } from '../companions/api.ts';
import { RESUME_OPENING, START_OPENING } from '../free-roam/api.ts';
import { dist } from '../graph.ts';

const NEAR = 8;
const chosen = new WeakMap<object, XZ>();
const asked = new WeakSet<object>();
export const askCasey = (ctx: object) => { asked.add(ctx); };
export const tookAsk = (ctx: object) => asked.delete(ctx);
const isStart = (l: string) => l === START_OPENING || l === RESUME_OPENING;
const labelOf = (i: Interaction) => (typeof i.label === 'function' ? i.label() : i.label);
const spotOf = (i: Interaction): XZ | null => { const p = typeof i.at === 'function' ? i.at() : i.at; return p ? [p.x, p.z] : null; };

function standing(): XZ | null {
  for (const c of companions()) {
    if (c.name !== 'Casey') continue;
    const p = c.at();
    if (p) return [p.x, p.z];
  }
  return null;
}

function offered(ctx: Ctx, me: XZ): XZ | null {
  const I = ctx.interactions, all = (I as unknown as { items?: Set<Interaction> }).items;
  const list: Interaction[] = [...(I.active ?? []).map((a) => a.item), ...(all instanceof Set ? everyPrompt(all) : [])];
  let best: XZ | null = null;
  for (const i of list) {
    try {
      if (!isStart(labelOf(i))) continue;
      const p = spotOf(i);
      if (p && dist(p, me) < NEAR && (!best || dist(p, me) < dist(best, me))) best = p;
    } catch {   }
  }
  return best;
}

export function noteStart(ctx: Ctx) {
  const I = ctx.interactions, p = ctx.services.player?.position;
  if (!p) return;
  const me: XZ = [p.x, p.z], seen = standing(), using = I?.using;
  const used = using && isStart(using.label ?? labelOf(using.item)) ? spotOf(using.item) ?? me : null;
  const spot = seen && dist(seen, me) < NEAR ? seen : used ?? offered(ctx, me);
  if (spot && dist(spot, me) < NEAR) chosen.set(ctx, spot);
}

export function startedAt(ctx: Ctx): XZ | null {
  noteStart(ctx);
  const at = chosen.get(ctx) ?? null;
  chosen.delete(ctx);
  return at;
}
