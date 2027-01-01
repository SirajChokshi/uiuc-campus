import type { Ctx } from '../../../../core/types.ts';
import type { ActivityInfo } from '../../api.ts';
import type { Person, Role } from '../api.ts';
import { enrolled, safe, type Roster } from './enrol.ts';

export function stepRole(id: string, i: number): { role: Role; name?: string } | undefined {
  if (id === 'veo-shift') return i === 0 ? { role: 'host', name: 'Robin' } : undefined;
  if (id === 'garage-pickup') return i === 0 ? { role: 'client' } : i === 1 ? { role: 'host' } : undefined;
  return undefined;
}

interface Run { a: ActivityInfo; i: number; plan: { steps: { npc?: { at: [number, number] }; done?: [string, string] }[] } }

export function stepPerson(ctx: Ctx, r: Roster, p: Person) {
  const who = p.actor ?? p.body;
  if (!who || enrolled(who) || p.role === 'exempt') return;
  const run = (ctx.services.activities as unknown as { run?: Run | null } | undefined)?.run;
  const part = run && stepRole(run.a.id, run.i);
  if (!run || !part) return;
  const s = run.plan.steps[run.i], at = s?.npc?.at;
  if (!at || Math.hypot(p.position.x - at[0], p.position.z - at[1]) > 3) return;
  safe(() => r.enrol(who, { role: part.role, name: part.name ?? s.done?.[0], activity: run.a }));
}
