import type { AssetEntry } from '../../core/assets.ts';
import type { Give } from './breakable.ts';
import type { Item, PedHead, SignalPole, Span } from './props.ts';
import { lampHeight } from './survey.ts';
import { fixturesOf, stuffOf, surveyed } from './traits.ts';
import { Grid } from './util.ts';

type Sort = 'low' | 'post' | 'twin' | 'concrete' | 'street';
const GIVES: Record<Exclude<Sort, 'street'>, Give> = {
  low: { mass: 25, material: 'metal', post: true, speed: 2.5 },
  post: { mass: 60, material: 'metal', post: true, speed: 5 },
  twin: { mass: 100, material: 'metal', post: true, speed: 6 },
  concrete: { mass: 120, material: 'stone', post: true, speed: 6.5 },
};
const KNOWN: Record<string, Sort> = {
  prop_lamp_campus_globe: 'concrete', prop_lamp_campus_lantern: 'concrete', prop_gl_historic_walk: 'concrete',
  prop_gl_campus_walk_twin: 'twin', prop_lamp_downtown_urbana: 'twin',
  prop_gl_landscape: 'low', prop_gl_bollard: 'low', prop_gl_lot_short: 'street',
};

export function lampSort(e: Pick<AssetEntry, 'id' | 'tags' | 'scale'>, made?: string): Sort {
  const known = KNOWN[e.id.replace(/^ultra_/, '')];
  if (known) return known;
  const said = new Set([...e.id.toLowerCase().split(/[_-]/), ...(e.tags ?? [])]), has = (...w: string[]) => w.some((k) => said.has(k));
  const h = e.scale?.size_m?.[1] ?? 0;
  if (has('cobra', 'floodlight', 'davit', 'roadway', 'combo')) return 'street';
  if (h > 0 && h < 1.8) return made === 'stone' ? 'street' : 'low';
  if (made === 'wood' || h > 5.6 || has('lot', 'parking', 'area')) return 'street';
  return made === 'stone' ? 'concrete' : has('twin', 'double', 'dual') ? 'twin' : 'post';
}

export const enlistedLamps = new WeakMap<Item, Give>();

export function lampGive(it: Item, sort?: string): Give | undefined {
  const enlisted = enlistedLamps.get(it);
  if (enlisted) return enlisted;
  const t = it.src?.tags ?? {}, mount = t.lamp_mount ?? '';
  if (t.signal_pole || /cobra/.test(mount) || sort === 'street') return undefined;
  const stuff = stuffOf(t);
  let s = sort as Sort | undefined;
  if (!s) {
    const h = it.src && surveyed(it.src.tags) ? lampHeight(it.src) : 0;
    if (it.low || /bollard/.test(mount)) s = 'low';
    else if (stuff === 'wood' || h > 5.9) return undefined;
    else s = stuff === 'stone' ? 'concrete' : fixturesOf(t) >= 2 ? 'twin' : 'post';
  }
  if (stuff === 'stone') s = s === 'low' ? 'street' : 'concrete';
  return s === 'street' ? undefined : GIVES[s];
}

const MOUNTED = 0.5;
export function carriers(F: { spans: Map<number, Span[]>; poles: SignalPole[]; peds: PedHead[] }) {
  const wired = new Set<Item>(), names = new Set<string>(), mounts = new Grid<{ x: number; z: number }>(8);
  for (const list of F.spans.values()) for (const s of list) { wired.add(s.a); wired.add(s.b); }
  for (const q of [...F.poles, ...F.peds]) if (q.more?.mount) {
    names.add(q.more.src.id);
    mounts.add(q, q.x - MOUNTED, q.z - MOUNTED, q.x + MOUNTED, q.z + MOUNTED);
  }
  return (it: Item) => !!it.wires || wired.has(it) || (it.src !== undefined && names.has(it.src.id)) || mounts.at(it.x, it.z).some((q) => Math.hypot(q.x - it.x, q.z - it.z) < MOUNTED);
}
