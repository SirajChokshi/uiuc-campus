import { itemKind } from '../catalog.ts';
import type { Item } from '../furnish.ts';
import type { Fixture } from '../gen/brands-fixtures.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { clash, hang, stand, swapIn, within, type Here, type Model } from './props-fit.ts';
import { layRug, MEASURED, rescale } from './props-scale.ts';

type Get = (id: string, kind: string) => Model | null;
type Swap = (H: Here, it: Item, get: Get) => Item[] | null;

const first = (ids: string[], row = false): Swap => (H, it, get) => {
  for (const id of ids) {
    const m = get(id, it.kind), got = m && stand(H, it, m, row);
    if (got) return got;
  }
  return null;
};
const desk = first(['furn_acad_reception_desk', 'furn_acad_instructor_desk']);
const wide = first(['furn_com_counter_service', 'furn_com_counter_retail'], true), narrow = first(['furn_home_cabinet_base'], true);
const counter: Swap = (H, it, get) => wide(H, it, get) ?? (it.w < 1.6 ? narrow(H, it, get) : null);
const coffee = first(['furn_com_coffee_bar']);
const kitchen = first(['furn_home_counter_run'], true);
const shelf = first(['furn_util_storage_shelf'], true);
const coat = first(['furn_util_coat_rack']);
const vitrine = first(['furn_acad_vitrine_museum']);

const mirrors: Swap = (H, it, get) => {
  if ((H.r.kind !== 'restroom' && H.r.kind !== 'bathroom') || it.w > 3 || it.h > 1.4) return null;
  const m = get('furn_acad_mirror_restroom', 'mirror') ?? get('furn_home_wall_mirror', 'mirror');
  if (!m) return null;
  const [w, h, d] = m.def.size;
  const under = H.items.find((o) => {
    if (o === it || (o.kind !== 'vanity' && o.kind !== 'sink') || o.h > 1.3) return false;
    const [u, v] = within(it, o.x, o.z);
    return Math.abs(u) < 0.3 && v > 0 && v < 0.8;
  });
  const span = under?.w ?? it.w, sinks = under?.model ? Number(get(under.model.split('|')[0], under.kind)?.e?.extra?.sinks) : 0;
  const n = Math.max(1, Math.min(sinks > 0 ? sinks : 9, Math.floor((span + 0.1) / (w + 0.1))));
  const y = Math.min(Math.max(it.y, (under ? under.y + under.h : 0) + 0.15), H.r.h - h - 0.1);
  return Array.from({ length: n }, (_, i) => swapIn(it, m, [w, h, d], ((i + 0.5) / n - 0.5) * span, y));
};

const board: Swap = (H, it, get) => {
  if (H.r.kind === 'gym' && it.w >= 2.5) {
    const m = get('furn_com_scoreboard', 'wall_tv');
    return m && hang(H, it, m, 0.7, 1.25, Math.max(it.y, Math.min(m.def.y ?? 3, H.r.h * 0.4)));
  }
  const m = get('furn_acad_wall_display', 'wall_tv');
  return m && hang(H, it, m, 0.7, 1.25);
};

const screen: Swap = (H, it, get) => {
  const m = get('furn_acad_projection_screen', 'screen');
  return m && hang(H, it, m, 0.6, 1.5);
};

const rug: Swap = (H, it, get) => {
  const m = get(H.rug ?? 'furn_home_rug', 'rug') ?? get('furn_home_rug', 'rug');
  if (!m) return null;
  const laid = layRug(it, m);
  return laid ? [laid] : [];
};

const SWAPS: Record<string, Swap> = {
  rug,
  yoga_mat: (H, it, get) => { const m = get('furn_com_yoga_mat', 'yoga_mat'); return m && [swapIn(it, m, m.def.size)]; },
  reception: desk,
  display_case: (H, it, get) => (/cafe|restaurant|dining|bar|counter|shop/.test(H.r.kind) ? null : vitrine(H, it, get)),
  mirror: mirrors,
  wall_tv: board,
  screen,
  counter: (H, it, get) => (it.src === 'coffee_bar' ? coffee : counter)(H, it, get),
  serving_counter: first(['furn_com_serving_line', 'furn_com_counter_service'], true),
  kitchen_counter: (H, it, get) => (/coffee/i.test(H.r.src.name ?? '') ? coffee : kitchen)(H, it, get),
  cabinet: first(['furn_acad_filing_cabinet_lateral'], true),
  shelf: (H, it, get) => (it.src === 'coat_rack' ? coat : shelf)(H, it, get),
};

const crude = (it: Fixture) => !it.model && !it.fix && Object.hasOwn(SWAPS, it.kind);
const measured = (it: Fixture) => !!it.model && !it.fix && MEASURED.has(it.kind);

const authored = (r: PRoom, it: Item) => r.src.space?.furniture?.find((p) => (p.asset || p.color !== undefined) && p.kind && (p.kind === it.src || itemKind(p.kind) === it.kind));

const loaded = (H: Here, it: Item) => H.items.some((o) => o !== it && o.y > 0.3 && Math.abs(o.y - (it.y + it.h)) < 0.15 && clash(it, o, 0.05) && within(it, o.x, o.z)[1] > -it.d / 2);

export function replaceStandIns(f: Floor, laid: Laid): Laid {
  const by = new Map<number, Item[]>();
  for (const it of laid.items) if (crude(it) || measured(it)) by.set(it.room, []);
  if (!by.size) return laid;
  for (const it of laid.items) by.get(it.room)?.push(it);
  const memo = new Map<string, Model | null>();
  const get: Get = (id, kind) => {
    const k = `${kind}|${id}`;
    let m = memo.get(k);
    if (m === undefined) memo.set(k, (m = f.exact(id, kind)));
    return m;
  };
  const done = new Map<Item, Item[]>(), rug = laid.items.find((it) => it.kind === 'rug' && it.model?.startsWith('furn_h'))?.model?.split('|')[0];
  for (const [i, items] of by) {
    const r = f.plan.rooms[i];
    if (!r || r.src.home || r.kind === 'reserved') continue;
    const H: Here = { r, items, npcs: laid.npcs.filter((n) => n.room === i), keep: f.keep, rug };
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (measured(it)) { if (!done.has(it)) rescale(H, it, get, done, !!authored(r, it)); continue; }
      if (!crude(it) || (it.solid && loaded(H, it))) continue;
      const asked = authored(r, it);
      if (asked && !asked.asset) continue;
      const got = SWAPS[it.kind](H, it, asked ? (id, kind) => get(kind === it.kind ? asked.asset! : id, kind) : get);
      if (!got || (asked && !got.length)) continue;
      done.set(it, got);
      if (got.length) items[k] = got[0];
    }
  }
  return done.size ? { items: laid.items.flatMap((it) => done.get(it) ?? [it]), npcs: laid.npcs } : laid;
}

export const pass: Pass = { furnish: replaceStandIns };
