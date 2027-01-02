
interface Level { load?: unknown; obj?: unknown }
interface Home { lods?: readonly Level[]; want?: number; ahead?: { fetching?: boolean; fetched?: boolean; coming?: boolean }; plan?: { ahead?: number } }

export function awaited(home: object) {
  const h = home as Home, lods = h.lods ?? [];
  if (h.ahead?.fetching) return true;
  const want = h.want ?? -1;
  if (want < 0) return false;
  return lods.slice(0, -1).some((l, i) => !!l.load && l.obj === undefined && (i >= want || i === h.plan?.ahead || (i === 0 && !!h.ahead?.coming)));
}

export const fetchedAhead = (home: object) => !!(home as Home).ahead?.fetched;
