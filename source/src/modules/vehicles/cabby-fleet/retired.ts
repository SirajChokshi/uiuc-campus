

export const looksOf = <K extends string>(kind: K): K | 'sedan' => (kind === 'taxi' ? 'sedan' : kind);

const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const TAXI = /taxi|^((yellow|black|mini|city|nyc|ny|checker|checkered|green)cabs?|cabbies?)$/;
const CAB = /^cabs?$/;
const TRUCK_CAB = new Set(['crew', 'regular', 'reg', 'single', 'double', 'extended', 'ext', 'king', 'quad', 'super', 'access', 'club', 'mega', 'day', 'sleeper', 'over', 'forward', 'chassis', 'custom', 'conventional', 'tilt', 'high', 'low']);
const TRUCKS = /truck|pickup|lorry|tractor|ambulance|^(semi|bus|coach|fire|van|minivan|plow|plough|tow|wrecker|train|tram)$/;
const truck = (s: string) => words(s).some((q) => TRUCKS.test(q));

export function namesTaxi(s: unknown, bareCab = true): boolean {
  if (typeof s !== 'string' || !/taxi|cab/i.test(s)) return false;
  const w = words(s);
  if (w.some((q) => TAXI.test(q))) return true;
  for (let i = 0; i < w.length; i++) {
    if (!CAB.test(w[i])) continue;
    const before = w[i - 1] ?? '', after = w[i + 1] ?? '';
    if (before && TAXI.test(before + w[i])) return true;
    if (bareCab && !TRUCK_CAB.has(before) && !TRUCK_CAB.has(after) && !w.some((q) => TRUCKS.test(q))) return true;
  }
  return false;
}

interface Entry { id: string; name?: string; subcategory?: string; tags?: readonly string[]; extra?: Record<string, unknown> }

const FIELDS = ['kind', 'type', 'role', 'purpose', 'service', 'body', 'body_style', 'style', 'class', 'vehicle_kind', 'livery', 'replaces', 'delivered_as'];
const known = new WeakMap<Entry, boolean>();

function judge(e: Entry) {
  const x = e.extra ?? {}, tags = Array.isArray(e.tags) ? e.tags : [];
  const filed = [e.subcategory, x.kind].filter((s): s is string => typeof s === 'string');
  const bare = !filed.some(truck) && (filed.some((s) => s !== 'other') || !tags.some((t) => typeof t === 'string' && truck(t)));
  const says = (s: unknown): boolean => (Array.isArray(s) ? s.some((q) => namesTaxi(q, bare)) : namesTaxi(s, bare));
  return says(e.id) || says(e.name) || says(e.subcategory) || says(tags) || FIELDS.some((f) => says(x[f]));
}

export function isTaxi(e: Entry): boolean {
  let yes = known.get(e);
  if (yes === undefined) known.set(e, (yes = judge(e)));
  return yes;
}
