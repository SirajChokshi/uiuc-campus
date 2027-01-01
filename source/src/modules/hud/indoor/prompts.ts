import type { XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';

export interface Prompt { label: string; at: XZ; y: number; priority: number; on: boolean }

export function promptsNear(ctx: Pick<Ctx, 'interactions'>, y: number, reach = 2.5): Prompt[] {
  const all = (ctx.interactions as unknown as { items?: unknown } | undefined)?.items, out: Prompt[] = [];
  if (!(all instanceof Set)) return out;
  for (const i of all as Set<Interaction>) {
    const at = i.at;
    if (!at || typeof at === 'function' || typeof i.label !== 'string' || Math.abs(at.y - y) > reach) continue;
    if (i.action && i.action !== 'interact' && i.action !== 'vehicle') continue;
    let on = true;
    try { on = i.enabled ? i.enabled() : true; } catch { on = false; }
    out.push({ label: i.label, at: [at.x, at.z], y: at.y, priority: i.priority ?? 0, on });
  }
  return out;
}

export const beyond = (label: string) => label.replace(/^(Enter|Go (back )?(to|into|on into|through to)|Walk (to|into)|Return to|Back to|Head to)\s+/i, '').replace(/^./, (c) => c.toUpperCase()) || label;
