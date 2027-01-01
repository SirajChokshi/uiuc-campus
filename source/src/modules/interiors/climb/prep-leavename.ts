
import { exitName } from '../fix/prompts-names.ts';
import { doorName, leaveName as named } from '../gameplay/door-names.ts';
import { keptOut } from './ownshops-held.ts';

type House = { id?: string; name?: string; address?: string };
type Tenant = { id?: string; name?: string };

export function leaveName(b: House, inside: string | undefined, tenants: readonly Tenant[] = []): string {
  const out = (t: Tenant) => keptOut(b.id, t.id);
  return named(b, inside, !b.name && tenants.some(out) ? tenants.filter((t) => !out(t)) : tenants);
}

export function exitTitle(l: Parameters<typeof exitName>[0], x: Parameters<typeof exitName>[1], shop: string | undefined, tenants: readonly Tenant[] = []): string {
  const { b, L } = l.R, plain = L.name || 'building', called = exitName(l, x, shop || plain);
  const chosen = called !== plain || shop || (!b.name && called === b.address && exitName(l, x, '') === called);
  return doorName(chosen ? called : '') || leaveName(b, L.name, tenants);
}
