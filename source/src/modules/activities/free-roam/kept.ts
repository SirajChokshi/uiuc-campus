import type { XZ } from '../../../core/data.ts';
import type { MenuItem } from '../../hud/api.ts';
import { gigIdBlocked } from '../peaceful-gigs/index.ts';
import { taxiAllowed } from '../peaceful-cabby/taxi.ts';
import { missionOpen } from '../peaceful-missions/guard.ts';
import { over } from '../peaceful-missions/over.ts';
import { menuRows } from '../peaceful-offers/guard.ts';
import { missionOk } from '../peaceful-offers/rules.ts';
import { idAllowed } from '../peaceful-missions/saves.ts';
import type { Activity } from '../plan.ts';
import type { Shop } from '../sites.ts';

export const KEPT = 'activities.unfinished.later';
const MOST = 12;
export interface Later { id: string; title: string; from: XZ; yaw: number; n: number; seed: string; kitchen?: string; outdoors: boolean; claimed: number[] }
interface Try { a: Activity; from: XZ; yaw: number; n: number; seed: string; kitchen?: Shop; outdoors: boolean; claimed: Set<number>; retried: boolean }
interface Loop {
  d: { ctx: { state: { flags: Record<string, unknown>; save(): void } }; sites: { shops: readonly Shop[] }; list(): readonly Activity[] };
  b: { run(): unknown; unlocked(a: Activity): boolean };
  coming?: Try; failed?: { t: Try; why: string; age: number; wait: number }; going: boolean;
  plan?(a: Activity, here: XZ, n: number, k?: Shop): unknown;
  retry(): boolean;
  menuItems?(a?: Activity): MenuItem[];
}
type Fn = (...a: any[]) => any;

export const later = {
  read: (_raw: unknown): Later | null => null,
  on: false,
  offered: (_f: object): Later | null => null,
};

const allowed = (k: Later) => idAllowed(k.id) && !gigIdBlocked(k.id, k.title);

export function readLater(raw: unknown): Later[] {
  if (typeof raw !== 'string') return [];
  try {
    const l = JSON.parse(raw);
    return Array.isArray(l) ? l.map((k) => later.read(JSON.stringify(k))).filter((k): k is Later => !!k) : [];
  } catch { return []; }
}
const list = (f: Loop) => readLater(f.d.ctx.state.flags[KEPT]);
function write(f: Loop, l: Later[]) {
  const s = f.d.ctx.state;
  if (l.length) s.flags[KEPT] = JSON.stringify(l.slice(-MOST)); else delete s.flags[KEPT];
  s.save();
}

export function putLater(f: object, k: Later | null) {
  if (!later.on || !k) return false;
  const l = f as Loop;
  write(l, [...list(l).filter((q) => q.id !== k.id), k]);
  return true;
}
export const laterIds = (f: object) => list(f as Loop).filter(allowed).map((k) => k.id);

const tryOf = (f: Loop, a: Activity, k: Later): Try => ({
  a, from: k.from, yaw: k.yaw, n: k.n, seed: k.seed, outdoors: !!k.outdoors, claimed: new Set(k.claimed.filter(Number.isInteger)), retried: true,
  kitchen: k.kitchen ? f.d.sites.shops.find((s) => s.business.id === k.kitchen) : undefined,
});

export function keepLater(flow: object) {
  const f = flow as Loop;
  later.on = true;
  const find = (id: string) => {
    const k = later.offered(f);
    return k?.id === id ? k : list(f).find((q) => q.id === id && allowed(q));
  };
  const forget = (id: string) => {
    const l = list(f);
    if (l.some((k) => k.id === id)) write(f, l.filter((k) => k.id !== id));
  };
  if (f.plan) over<Fn>(f, 'plan', (g) => (a: Activity, here: XZ, n: number, kitchen?: Shop) => {
    const k = f.coming?.a !== a && a.id !== 'intro' ? find(a.id) : null;
    if (!k) return g()?.call(f, a, here, n, kitchen);
    f.coming = tryOf(f, a, k);
    try { return g()?.call(f, a, here, n, kitchen ?? f.coming.kitchen); } finally { f.coming = undefined; }
  });
  if (f.menuItems) over<Fn>(f, 'menuItems', (g) => (a?: Activity) => {
    const items: MenuItem[] = g()?.call(f, a) ?? [];
    if (f.b.run() || f.going) return items;
    const mine: MenuItem[] = [];
    for (const k of list(f)) {
      const x = (!a || a.id === k.id) && allowed(k) ? f.d.list().find((q) => q.id === k.id && !!q.plan) : undefined;
      if (!x || !missionOpen(x) || !missionOk(x) || !f.b.unlocked(x) || !taxiAllowed(x)) continue;
      mine.push(...menuRows([{ label: `Resume: ${x.name}`, detail: 'Left unfinished', run: () => {
        if (!missionOpen(x) || !missionOk(x)) return;
        const was = f.failed;
        f.failed = { t: tryOf(f, x, k), why: '', age: 0, wait: 0 };
        if (!f.retry()) f.failed = was;
      } }], x));
    }
    return [...mine, ...items];
  });
  return forget;
}
