import type { Fix } from './walkin-dh-fix.ts';
import { fixes as given, spared, sparedPrefix } from './walkin-dh-merge-fixes.ts';
import { outsideY, sheer, stoopOf, type Stoop } from './walkin-dh-stoop.ts';
import { fixes as union } from './walkin-dh-union.ts';
import { restNames, withRest } from './walkin-rest-authored.ts';

export type ExitFix = NonNullable<Fix['exits']>[string];

const own = <T>(o: Record<string, T> | undefined, k: string): T | undefined => (o && Object.hasOwn(o, k) ? o[k] : undefined);

export const fixes: Record<string, Fix> = { ...union, ...given };
for (const [id, f] of Object.entries(union)) if (Object.hasOwn(given, id)) fixes[id] = { ...f, ...given[id], exits: { ...f.exits, ...given[id].exits } };
export const fixOf = (id: string): Fix | undefined => withRest(id, own(fixes, id));
export const exitFix = (id: string, exit: string): ExitFix | undefined => own(fixOf(id)?.exits, exit);

export const noSteps = (id: string, exit: string) => {
  if (restNames(id, exit)) return false;
  if (spared.includes(`${id}:${exit}`)) return true;
  if (!id.startsWith(sparedPrefix) || exitFix(id, exit)) return false;
  const s = stoopOf(id, exit);
  return !(s && sheer(s));
};
export const ownSteps = (id: string, exit: string) => !!own(own(union, id)?.exits, exit);

export function stoopAt(id: string, exit: string, lane = 0): Stoop | null {
  return exitFix(id, exit)?.pair ? null : stoopOf(id, exit, lane);
}
export function outYAt(id: string, exit: string, lane = 0): number | undefined {
  const y = exitFix(id, exit)?.outY;
  if (y !== undefined) return y;
  const s = stoopAt(id, exit, lane);
  return s ? outsideY(s) : undefined;
}
