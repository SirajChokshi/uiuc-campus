import type { AuthoredSite } from '../interiors/api.ts';

const known = new WeakMap<object, Set<string>>();

export function servedInside(I: { authoredSites?(): AuthoredSite[] } | undefined, shops: readonly { business: { id: string } }[]) {
  if (!I?.authoredSites || !shops.length) return false;
  let ids = known.get(I);
  if (!ids) {
    const sites = I.authoredSites();
    if (!sites.length) return false;
    known.set(I, (ids = new Set(sites.filter((s) => s.doors.length).flatMap((s) => s.owners ?? []))));
  }
  return shops.every((s) => ids.has(s.business.id));
}
