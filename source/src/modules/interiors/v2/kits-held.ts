import type { AssetEntry } from '../../../core/assets.ts';
import type { FurnishOpts } from '../furnish.ts';
import type { Library } from '../library.ts';
import type { Choice } from '../match.ts';
import type { Plan } from '../plan.ts';

const held = new WeakMap<Plan, Set<string>>();

export function hold(plan: Plan, room: number, key: string) {
  let s = held.get(plan);
  if (!s) held.set(plan, (s = new Set()));
  s.add(`${room}|${key}`);
}

export const isHeld = (plan: Plan, room: number, key: string | undefined) => !!key && !!held.get(plan)?.has(`${room}|${key}`);

export const BORROWED = new Set(['uiuc_ike_dining_table', 'uiuc_ike_dining_chair', 'uiuc_intermezzo_chair', 'uiuc_intermezzo_table', 'uiuc_grainger_chair', 'uiuc_grainger_table',
  'uiuc_shebik_chair', 'uiuc_shebik_reading_table', 'uiuc_main_stacks', 'uiuc_active_learning_chair', 'hd_clinic_cart'].map((id) => `furn_${id}`));

type Exact = NonNullable<FurnishOpts['exact']>;
const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x): x is string => typeof x === 'string' && !!x);

export function lending(exact: Exact, lib: Pick<Library, 'match' | 'choose' | 'broken'>, get: (id: string) => AssetEntry | undefined): Exact {
  const memo = new Map<string, Choice | null>();
  return (id, kind) => {
    if (!BORROWED.has(id)) return exact(id, kind);
    const ck = `${kind}|${id}`;
    let c = memo.get(ck);
    if (c === undefined) {
      c = null;
      const x = get(id)?.extra;
      if (x) {
        const rooms = list(x.rooms);
        const local = lib.match.at({ building: list(x.buildings)[0] ?? '', tenants: list(x.businesses), rooms, own: [...rooms, 'Shebik Family Reading Room'] })?.filter((l) => l.m.e.id === id);
        const hit = local?.length ? lib.choose(kind, id, { local }) : null;
        if (hit?.e.id === id) c = { ...hit, local: undefined, def: { ...hit.def } };
      }
      memo.set(ck, c);
    }
    return c ? (lib.broken.has(c.key) ? null : c) : exact(id, kind);
  };
}
