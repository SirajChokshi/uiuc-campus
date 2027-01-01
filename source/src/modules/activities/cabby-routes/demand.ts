
export const ROLES = ['home', 'campus', 'study', 'food', 'cafe', 'bar', 'shop', 'fun', 'gym', 'park', 'work', 'stay', 'transit', 'street'] as const;
export type Role = (typeof ROLES)[number];
const INDEX = Object.fromEntries(ROLES.map((r, i) => [r, i])) as Record<Role, number>;
export const roleIndex = (r: Role) => INDEX[r];

export type Period = 'morning' | 'midday' | 'evening' | 'night' | 'late';

export const clock = (hour: number) => (Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12);

export function periodOf(hour: number): Period {
  const h = clock(hour);
  return h >= 6 && h < 11 ? 'morning' : h >= 11 && h < 16 ? 'midday' : h >= 16 && h < 21 ? 'evening' : h >= 21 || h < 1 ? 'night' : 'late';
}

type Mix = Partial<Record<Role, number>>;
const row = (m: Mix, rest = 0.05) => Float64Array.from(ROLES, (r) => m[r] ?? rest);

const FROM: Record<Period, Float64Array> = {
  morning: row({ home: 10, stay: 1.5, transit: 1.5, cafe: 0.8, gym: 0.6, campus: 0.4, study: 0.2, food: 0.2, shop: 0.2, work: 0.1, park: 0.2, fun: 0.05, bar: 0 }),
  midday: row({ campus: 5, home: 3, food: 2.5, study: 1.2, cafe: 1.2, work: 1.2, shop: 1, stay: 0.8, transit: 1, gym: 0.6, park: 0.6, fun: 0.4, bar: 0.1 }),
  evening: row({ campus: 16, work: 2.5, study: 3, home: 1, gym: 1.2, shop: 0.8, food: 0.6, cafe: 0.5, stay: 0.6, transit: 0.8, park: 0.4, fun: 0.4, bar: 0.2 }),
  night: row({ home: 8, study: 2, food: 1.5, bar: 1.5, fun: 1.2, gym: 0.6, stay: 0.6, transit: 0.6, campus: 0.5, cafe: 0.3, shop: 0.2, work: 0.1, park: 0.05 }),
  late: row({ bar: 16, fun: 0.6, food: 1.5, study: 1.5, home: 1, stay: 0.4, transit: 0.5, campus: 0.2, gym: 0.1, cafe: 0.1, shop: 0.1, work: 0.05, park: 0.02 }),
};

const TO: Record<Period, Float64Array> = {
  morning: row({ campus: 10, work: 2, study: 1.5, cafe: 1.2, transit: 1, gym: 0.8, food: 0.4, shop: 0.4, home: 0.4, stay: 0.3, park: 0.3, fun: 0.1, bar: 0 }),
  midday: row({ food: 5, campus: 4, study: 1.5, shop: 1.8, cafe: 1.5, home: 1.5, work: 1, gym: 0.8, park: 0.8, fun: 0.8, transit: 0.8, stay: 0.5, bar: 0.1 }),
  evening: row({ home: 8, food: 8, gym: 1.2, fun: 1.2, shop: 1, study: 0.6, bar: 0.6, stay: 0.5, transit: 0.5, cafe: 0.3, park: 0.3, campus: 0.2, work: 0.1 }),
  night: row({ bar: 16, fun: 1, food: 2.5, home: 2, study: 0.8, stay: 0.3, cafe: 0.4, shop: 0.2, transit: 0.3, gym: 0.2, campus: 0.1, work: 0.02, park: 0.02 }),
  late: row({ home: 10, food: 2.5, stay: 1, bar: 0.6, study: 0.5, transit: 0.6, shop: 0.2, fun: 0.1, cafe: 0.1, gym: 0.05, campus: 0.05, work: 0.02, park: 0.02 }),
};

const SAME: Partial<Record<Role, number>> = { campus: 0.4, home: 0.25, bar: 0.5, food: 0.1, study: 0.3 };

export const leaving = (p: Period) => FROM[p];
const going = new Map<string, Float64Array>();
export function heading(p: Period, from: number): Float64Array {
  const k = p + from;
  let r = going.get(k);
  if (!r) {
    r = Float64Array.from(TO[p]);
    const role = ROLES[from];
    r[from] *= SAME[role] ?? 0.15;
    if (role !== 'home' && p === 'night' && (role === 'bar' || role === 'food' || role === 'fun')) r[0] *= 4;
    if (role !== 'home' && p === 'late') r[0] *= 1.5;
    going.set(k, r);
  }
  return r;
}

const USUAL: Partial<Record<Role, [number, number]>> = { food: [11, 22], cafe: [7, 20], bar: [16, 26], shop: [9, 21], gym: [6, 23], work: [8, 18], fun: [10, 23] };

const masks = new Map<string, number>();
export function openMask(src: string | undefined, role: Role): number {
  const key = `${role}|${src ?? ''}`;
  let m = masks.get(key);
  if (m === undefined) { if (masks.size > 4000) masks.clear(); masks.set(key, (m = parseMask(src, role))); }
  return m;
}
function parseMask(src: string | undefined, role: Role): number {
  let mask = 0;
  const s = typeof src === 'string' ? src.toLowerCase() : '';
  if (/24\s*\/\s*7|24 hours|open 24/.test(s)) return 0xffffff;
  const mark = (a: number, b: number) => {
    if (b <= a) b += 24;
    for (let h = Math.floor(a); h < Math.ceil(b) && h < a + 24; h++) if (Math.min(b, h + 1) - Math.max(a, h) >= 0.5) mask |= 1 << (h % 24);
  };
  if (s) for (const m of s.matchAll(/(\d{1,2}):(\d{2})\s*(?:-|–|to)\s*(\d{1,2}):(\d{2})/g)) {
    const a = +m[1] + +m[2] / 60, b = +m[3] + +m[4] / 60;
    if (a <= 24 && b <= 30) mark(a, b);
  }
  if (mask) return mask;
  const u = USUAL[role];
  if (!u) return 0xffffff;
  mark(u[0], u[1]);
  return mask;
}
export const isOpen = (mask: number, hour: number) => (mask & (1 << Math.floor(clock(hour)))) !== 0;
