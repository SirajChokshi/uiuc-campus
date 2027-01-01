import { CATALOG } from '../catalog.ts';
import type { Item } from '../furnish.ts';
import type { Kind } from '../kinds.ts';
import type { Choice } from '../match.ts';
import type { Plan } from '../plan.ts';

const BODY = 0.07;
const SHORTEST = 0.25;

export function stripHeight(H: number, kind: Kind): number {
  const usual = H > 5 ? H - 1 : H - 0.7;
  const clear = kind === 'garage' ? 2.8 : 2.5;
  if (usual >= clear) return usual;
  const flush = H - BODY;
  return flush - clear < SHORTEST ? flush : clear;
}

const overTable = (it: Item, items: Item[]) => items.some((o) => o.room === it.room && o.y < 0.1 && o.solid && /table/.test(o.kind) && Math.hypot(o.x - it.x, o.z - it.z) < Math.min(o.w, o.d) / 2);

export function raiseHanging(plan: Plan, chosen?: Map<string, Choice>) {
  if (plan.rooms.some((r) => r.kind === 'reserved')) return;
  let gone: Set<Item> | undefined;
  for (const it of plan.items) {
    if (it.y >= 2.2 || it.y < 0.5 || it.ownLamp) continue;
    const r = plan.rooms[it.room], def = (it.model && chosen?.get(it.model)?.def) || CATALOG[it.kind];
    if (!r || !def?.hang || Array.isArray(r.src.furniture) || Math.abs(it.y + it.h - r.h) > 0.05) continue;
    const clear = overTable(it, plan.items) ? 1.95 : 2.2;
    if (it.y >= clear - 0.01) continue;
    const k = (r.h - clear) / it.h;
    if (k < 0.5) { (gone ??= new Set()).add(it); continue; }
    const wide = Math.sqrt(k);
    it.w *= wide; it.d *= wide; it.h *= k; it.y = r.h - it.h;
  }
  if (gone) plan.items = plan.items.filter((it) => !gone.has(it));
}
