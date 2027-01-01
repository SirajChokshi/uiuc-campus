import { anchors, stamp, type Item } from '../furnish.ts';
import { rCenter, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { typeName } from './adopt.ts';
import { confirm, confirmedBy, dress, keepPlain, mend, mendedBy, ownerOf } from './claimed.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { spareLeaves } from './wide-leaves.ts';

export interface Lane {
  whole?: Pass;
  plain?: boolean;
  mend?(f: Floor, r: PRoom, laid: Laid): Laid | undefined;
  settled?: boolean;
  over?: { lane: string; uses?: string[] };
  restyles?(f: Floor, r: PRoom): boolean;
  after?: Pick<Pass, 'people' | 'finish' | 'light' | 'draw' | 'everywhere'>;
}

const CAMPUS = new Set(['academic', 'research', 'library', 'union', 'dorm', 'arts']);
const OF: Record<string, string> = {};
const put = (lane: string, types: string) => { for (const t of types.split(' ')) OF[t] = lane; };
put('living', 'living studio_apt home_kitchen kitchen');
put('wash', 'restroom bathroom locker laundry');
put('meet', 'meeting study library computer_lab');
put('teach', 'classroom lecture lab raw:high_bay_lab');
put('store', 'storage mechanical mailroom garage');
put('trade', 'workshop warehouse raw:barn_floor raw:service_bay raw:makerspace raw:loading_dock raw:apparatus_bay');
put('kitchen', 'kitchen_pro break_room');
put('play', 'studio music ballroom fitness game_room hall gallery gym theater worship raw:pool raw:stage');
put('bed', 'bedroom hotel_room dorm');
put('', 'stairs elevator');

export function laneOf(f: Floor, r: PRoom): string {
  const t = typeName(r, f);
  if (t === 'office') return CAMPUS.has(f.use) ? (f.use === 'academic' ? 'campusoffice' : 'laboffice') : f.use === 'office' ? 'office' : 'tradeoffice';
  if (OF[t] === 'store' && /^(apartments|dorm|house)$/.test(f.use)) return 'homestore';
  return OF[t] ?? 'rest';
}

const off = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.WIDE_OFF?.split(',') ?? [];
const on = (name: string) => !off.includes(name) && !off.includes('*');

const DECOR = /^(art|poster|whiteboard|chalkboard|board|corkboard|bulletin_board|rug|mat|carpet|mirror)$/;
const DECOR_ID = /(^|[_:|-])(art|poster|whiteboard|chalkboard|corkboard|rug|carpet|mirror)([_:|-]|$)/i;
const idOf = (i: Item) => i.model?.split('|')[0] ?? (i as { fix?: string }).fix ?? i.src ?? '';

export function isFurniture(i: Item): boolean {
  if (!i.solid && !(i.y < 0.3 && i.h >= 0.4 && i.w * i.d >= 0.08)) return false;
  return !DECOR.test(i.kind) && !(i.kind === 'custom' && DECOR_ID.test(idOf(i)));
}

export function refurnished(was: readonly Item[], now: readonly Item[]): boolean {
  const a = was.filter(isFurniture), b = now.filter(isFurniture);
  if (a.length !== b.length) return true;
  return b.some((q) => {
    const k = a.findIndex((p) => Math.hypot(p.x - q.x, p.z - q.z) <= 0.05);
    if (k < 0) return true;
    a.splice(k, 1);
    return false;
  });
}

let bare = false;
export function withoutWholes<T>(stage: () => T): T {
  bare = true;
  try { return stage(); } finally { bare = false; }
}

export function whole(name: string, m: { lane: Lane }): Pass {
  const p = m.lane.whole;
  if (!p || !on(name)) return {};
  if (m.lane.plain) keepPlain(`wide-${name}`);
  const mine = (f: Floor, r: PRoom) => !bare && laneOf(f, r) === name;
  const out: Pass = { ...p };
  delete out.layout; delete out.plan; delete out.furnish;
  if (p.room) out.room = (f, r, usual) => (mine(f, r) ? p.room!(f, r, usual) : undefined);
  out.owns = (f, r) => mine(f, r) && !!p.owns?.(f, r);
  return out;
}

const looks = (l: Laid) => [...l.items, ...l.npcs].map((i) => JSON.stringify(i, Object.keys(i).sort())).sort().join('|');

export function mending(name: string, m: { lane: Lane }): Pass {
  const { mend: fix, after, settled, restyles, over } = m.lane;
  if (!fix || !on(name)) return {};
  const same = new WeakMap<Floor, Set<number>>(), light = new WeakMap<Floor, Set<number>>();
  const note = (m: WeakMap<Floor, Set<number>>, f: Floor, i: number) => (m.get(f) ?? m.set(f, new Set()).get(f)!).add(i);
  const mine = (f: Floor, r: PRoom) => (over ? (!over.uses || over.uses.includes(f.use)) && !mendedBy(f.plan, r.i) && !confirmedBy(f.plan, r.i) && laneOf(f, r) === over.lane : laneOf(f, r) === name);
  const mendAll = (f: Floor, laid: Laid) => {
    const by = new Map<number, Laid>(), done = new Map<number, Laid>();
    same.delete(f); light.delete(f);
    for (const r of f.plan.rooms) if (r.reached && !r.src.home && r.kind !== 'reserved' && !ownerOf(f.plan, r.i) && mine(f, r)) by.set(r.i, { items: [], npcs: [] });
    if (!by.size) return done;
    for (const i of laid.items) by.get(i.room)?.items.push(i);
    for (const n of laid.npcs) by.get(n.room)?.npcs.push(n);
    for (const [i, part] of by) {
      const r = f.plan.rooms[i], was = looks(part), before = part.items.map((it) => ({ ...it })), got = fix(f, r, part);
      if (!got) continue;
      if (looks(got) !== was) {
        const items = spareLeaves(f.plan, r, before, got.items);
        done.set(i, items === got.items ? got : { ...got, items });
        if (!refurnished(before, items)) note(light, f, i);
        continue;
      }
      done.set(i, got);
      note(restyles?.(f, r) ? light : same, f, i);
    }
    return done;
  };
  const join = (f: Floor, laid: Laid, done: Map<number, Laid>): Laid => {
    if (!done.size) return laid;
    for (const i of done.keys()) {
      (same.get(f)?.has(i) ? confirm : mend)(f.plan, i, `wide-${name}`);
      if (light.get(f)?.has(i)) dress(f.plan, i);
    }
    const all = [...done.values()];
    return { ...laid, items: [...laid.items.filter((i) => !done.has(i.room)), ...all.flatMap((l) => l.items)], npcs: [...laid.npcs.filter((n) => !done.has(n.room)), ...all.flatMap((l) => l.npcs)] };
  };
  if (!settled) return { ...after, furnish: (f, laid) => join(f, laid, mendAll(f, laid)) };
  return {
    ...after,
    everywhere: true,
    people(f, npcs) {
      const plan = f.plan, laid = { items: plan.items, npcs }, was = plan.reach;
      const solid = (l: Item[]) => l.filter((i) => i.solid).map((i) => `${i.x},${i.z},${i.yaw},${i.w},${i.d}`).join(';');
      const open = new Set(plan.rooms.filter((r) => mine(f, r) && !ownerOf(plan, r.i)).map((r) => r.i));
      const kept = new Map<number, [Item, Item][]>();
      for (const it of laid.items) if (open.has(it.room)) { const l = kept.get(it.room) ?? []; l.push([it, { ...it }]); kept.set(it.room, l); }
      const need = open.size ? plan.rooms.filter((r) => r.reached).map((r) => [r.i, anchors(plan, r, f.keep).map((p) => plan.grid.idx(p[0], p[1]))] as const) : [];
      const done = mendAll(f, laid);
      const moved = new Set([...done].filter(([i, l]) => solid(l.items) !== solid((kept.get(i) ?? []).map(([, o]) => o))).map(([i]) => i));
      const refuse = (i: number) => { done.delete(i); for (const [it, o] of kept.get(i) ?? []) Object.assign(it, o); };
      if (moved.size) {
        const relay = () => {
          plan.items = [...laid.items.filter((i) => !done.has(i.room)), ...[...done.values()].flatMap((l): Item[] => l.items)];
          for (let k = 0; k < plan.block.length; k++) if (plan.block[k] === 2) plan.block[k] = 0;
          stamp(plan);
          return plan.flood(plan.starts());
        };
        const cut = (got: typeof was) => need.filter(([, ks]) => ks.some((k) => was[k] && !got[k])).map(([i]) => i);
        let got = relay();
        const bad = cut(got);
        if (bad.length) {
          for (const i of bad) if (moved.has(i)) refuse(i);
          got = relay();
          if (cut(got).length) { for (const i of moved) refuse(i); got = relay(); }
        }
        plan.reach = got;
        for (const i of moved) {
          const r = plan.rooms[i], k = plan.grid.idx(r.spot[0], r.spot[1]);
          if (!done.has(i) || (k >= 0 && got[k])) continue;
          const c = rCenter(r.inner);
          r.spot = plan.spotNear(c[0], c[1], r.i, Math.max(rw(r.box), rd(r.box))) ?? r.spot;
        }
      }
      const out = join(f, laid, done);
      plan.items = out.items;
      return after?.people?.(f, out.npcs) ?? out.npcs;
    },
  };
}
