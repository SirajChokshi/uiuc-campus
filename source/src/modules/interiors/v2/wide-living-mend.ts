import { yawForward } from '../../../core/geo.ts';
import { itemRect, stairRect, type Item, type Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import * as K from '../gen/apartments-furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { leavesOf } from '../gen/wayfinding.ts';
import { inRect, inset, overlaps, type Rect } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { filler } from './homes-furnish.ts';
import { isSeat } from './homes-mend.ts';
import type { Floor } from './pass.ts';
import { ahead, isCook } from './rule-living-floor.ts';
import { apart, between, exposed, faults, isBasket, isFocus, isKitchen, isTable, isWasher, spareTables } from './wide-living-check.ts';

const box = (p: { x: number; z: number }, r: number): Rect => ({ x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r });
const isHung = (i: Item) => i.kind === 'art' || i.kind === 'poster' || i.kind === 'mirror';

const bare = new WeakMap<Plan, Uint8Array>();
function unfurnished<T>(plan: Plan, fn: () => T): T {
  const block = plan.block.slice(), reach = plan.reach;
  for (let k = 0; k < block.length; k++) if (block[k] === 2) plan.block[k] = 0;
  let base = bare.get(plan);
  if (!base) bare.set(plan, (base = plan.flood(plan.starts())));
  plan.reach = base;
  try { return fn(); } finally { plan.block.set(block); plan.reach = reach; }
}

function whole(g: Item[], items: Item[]) {
  const out = new Set(g);
  for (const h of g) for (const o of items) {
    if (o === h || o.solid || isHung(o) || isFocus(o)) continue;
    if ((o.y > 0.3 && o.y <= h.h + 0.1 && inRect(itemRect(h), o.x, o.z)) || (o.kind === 'rug' && isTable(h) && inRect(itemRect(o), h.x, h.z))) out.add(o);
  }
  return out;
}

function closet(f: Floor, r: PRoom, w: Item, kept: Item[], folk: Npc[]): Item | undefined {
  const { plan } = f, part = partOf(r);
  const m = f.exact('furn_home_closet_bypass', 'wardrobe');
  if (!m) return undefined;
  const F = unfurnished(plan, () => (part ? new K.Filler(plan, r, part, f.opts) : filler(f, r, 'shared')));
  F.specs.set('closet', { kind: 'wardrobe', model: m.key, def: m.def, src: 'wardrobe' });
  for (const d of r.doors) {
    F.keep.push(approach(d, r.i, d.gap + 1.05, 0, 2.4));
    if (d.wall) for (const l of leavesOf(plan, d)) F.keep.push({ x0: Math.min(l.a[0], l.b[0]) - 0.12, x1: Math.max(l.a[0], l.b[0]) + 0.12, z0: Math.min(l.a[1], l.b[1]) - 0.12, z1: Math.max(l.a[1], l.b[1]) + 0.12 });
  }
  for (const s of f.stairs) if (s.link.room === r.i) F.keep.push(stairRect(s, 0.4));
  for (const n of folk) F.keep.push(box(n, 0.5));
  for (const i of kept) {
    const q = itemRect(i);
    if (i.solid) { F.claimed.push(q); F.taken.push(q); F.cells(inset(q, -0.3), (c) => { if (!F.fixed[c]) F.free[c] = 0; }); }
    else if (i.y < 0.3 && i.h > 0.1) F.taken.push(inset(q, 0.05));
    else if (i.y >= 0.3 && i.d < 0.5 && !isHung(i)) F.taken.push(inset(q, -0.1));
    if (i.solid && (isCook(i) || i.kind === 'desk' || /bed$/.test(i.kind))) F.soft.push(ahead(i, 0.8));
  }
  F.goal = F.goal.filter((c) => F.free[c]);
  if (F.goal.length) { F.base = F.walk(); F.goal = F.goal.filter((c) => F.seen[c] === F.stampN); }
  const [fx, fz] = yawForward(w.yaw), face = K.dirOf(fx, fz), [cw] = F.sz('closet');
  const near = kept.filter((i) => isSeat(i) || isFocus(i) || isKitchen(i));
  const got = F.along('closet', F.edges, (e, _t, p) => {
    const d = apart(p, w);
    if (e.ext || d > 3) return -Infinity;
    const at = { ...w, x: p.x, z: p.z, w: cw, d: 0.2, yaw: e.f & 1 ? 0 : Math.PI / 2 };
    if (near.some((i) => between(at, i) < (isKitchen(i) ? 0.3 : 0.5))) return -Infinity;
    return -d + (e.f === face ? 0.5 : 0);
  }, { top: 9, use: 0.6, tries: 10, step: 0.25 });
  return got ? F.items[F.items.length - 1] : undefined;
}

export function mendLiving(f: Floor, r: PRoom, given: Item[], folk: Npc[] = []): Item[] | undefined {
  const was = faults(r, given);
  if (!was.length || was.includes('seats') || given.some((i) => /^(toilet|shower|bathtub)$/.test(i.kind))) return undefined;
  const spare = spareTables(r, given), washers = given.filter(isWasher);
  if (spare.length > 1 || washers.length > 2) return undefined;
  const laundry = was.includes('laundry') ? washers : [];
  const gone = whole([...spare.flat(), ...laundry], given);
  if (laundry.length) for (const i of given) if (isBasket(i)) gone.add(i);
  if (folk.some((n) => [...gone].some((h) => h.kind !== 'rug' && apart(h, n) < 0.8))) return undefined;
  const kept = given.filter((i) => !gone.has(i));
  const doors = laundry.length ? closet(f, r, laundry[0], kept, folk) : undefined;
  const laid = doors ? [...kept.filter((i) => !(isHung(i) && overlaps(inset(itemRect(doors), -0.2), itemRect(i)))), doors] : kept;
  return faults(r, laid).length ? undefined : laid;
}
