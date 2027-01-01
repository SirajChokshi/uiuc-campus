import type { Item } from '../furnish.ts';
import { clamp } from '../geom.ts';
import { beside, swapIn, within, type Here, type Model } from './props-fit.ts';

type Get = (id: string, kind: string) => Model | null;
type Size = [number, number, number];

const NOTICE = 1.25, KEEP = 1.18;

interface Kin {
  also?: string[];
  fill?: string;
  row?: boolean;
  lined?: boolean;
}
const HOME_RUN: Kin = { row: true };
const KIN: Record<string, Kin> = {
  furn_home_kitchen_run: HOME_RUN, furn_hd_var_home_kitchen_run_a: HOME_RUN, furn_hd_var_home_kitchen_run_b: HOME_RUN,
  furn_home_counter_run: { also: ['furn_home_cabinet_base'], fill: 'furn_home_cabinet_base' },
  furn_hd_dining_back_counter: { also: ['furn_com_prep_table'] },
  furn_com_counter_service: { row: true },
  furn_com_checkout_counter: { also: ['furn_com_counter_service', 'furn_com_counter_retail'] },
  furn_com_bar_counter_long: { also: ['furn_com_bar_counter'], lined: true },
  furn_com_bar_counter: { row: true, lined: true },
  furn_com_back_bar: { row: true },
  furn_com_serving_line: { row: true }, furn_hd_var_com_serving_line_a: { row: true }, furn_hd_var_com_serving_line_b: { row: true },
  furn_com_shelf_wall: { row: true },
  furn_acad_reception_desk: { also: ['furn_acad_instructor_desk'] },
};
export const MEASURED = new Set(['kitchen_counter', 'counter', 'bar_counter', 'back_bar', 'serving_counter', 'wall_shelf', 'reception', 'rack', 'rug', 'screen', 'wall_tv', 'art']);
const EVEN = new Set(['furn_acad_projection_screen', 'furn_com_scoreboard', 'furn_acad_exhibit_panel']);

const idOf = (key: string) => key.split('|')[0];

export function trueSize(it: Item, get: Get): { id: string; one: Model; size: Size } | null {
  const m = /^([^|+]+)\|(-?[\d.]+)\|(\d+)$/.exec(it.model ?? '');
  if (!m || +m[2] !== 0) return null;
  const one = get(m[1], it.kind);
  if (!one || one.key !== `${m[1]}|0.00|1`) return null;
  const [w, h, d] = one.def.size;
  return { id: m[1], one, size: [w * +m[3], h, d] };
}
const off = (k: number) => Math.abs(Math.log(k));

export function layRug(it: Item, m: Model, least = 0.55): Item | null {
  if (!(it.w > 0 && it.d > 0)) return null;
  const [w, h, d] = m.def.size, flat = Math.min(it.w / w, it.d / d), turned = Math.min(it.d / w, it.w / d);
  const turn = turned > flat * 1.05, k = Math.min(1.5, turn ? turned : flat);
  if (k < least) return null;
  const [a, b] = turn ? [it.d, it.w] : [it.w, it.d];
  return { ...it, yaw: it.yaw + (turn ? Math.PI / 2 : 0), w: Math.min(a, w * k * 1.1), h, d: Math.min(b, d * k * 1.1), model: m.key };
}

function arrange(span: number, main: Model, kin: Kin, kind: string, get: Get): { parts: Model[]; k: number } | null {
  let best: { parts: Model[]; k: number; cost: number } | null = null;
  const consider = (parts: Model[], bias: number) => {
    const len = parts.reduce((s, p) => s + p.def.size[0], 0);
    if (span / len < 1 / KEEP) return;
    const k = Math.min(KEEP, span / len), gap = 1 - (len * k) / span;
    const cost = off(k) + gap * 1.5 + bias + (parts.length - 1) * 0.03;
    if (!best || cost < best.cost) best = { parts, k, cost };
  };
  [main, ...(kin.also ?? []).map((id) => get(id, kind))].forEach((m, i) => {
    if (!m) return;
    const bias = i ? 0.08 : 0, own = i ? KIN[idOf(m.key)] ?? {} : kin, w = m.def.size[0];
    const most = own.row || kin.row ? Math.max(1, Math.floor((span * KEEP) / w)) : 1;
    for (let n = 1; n <= most; n++) consider(Array(n).fill(m), bias);
    const fill = kin.fill && get(kin.fill, kind);
    if (fill && fill.key !== m.key) for (let n = 1; w + n * fill.def.size[0] <= span * KEEP; n++) consider([m, ...Array(n).fill(fill)], bias);
    if (fill && i && fill.key === m.key) for (let n = 2; n * w <= span * KEEP; n++) consider(Array(n).fill(m), bias);
  });
  return best;
}

function leaning(H: Here, it: Item) {
  let l = false, r = false;
  for (const o of H.items) {
    if (o === it || !o.solid) continue;
    const [u, v] = within(it, o.x, o.z);
    if (Math.abs(v) > it.d / 2 + 0.2 || Math.abs(Math.abs(u) - it.w / 2 - o.w / 2) > 0.3) continue;
    if (u < 0) l = true; else r = true;
  }
  return l === r ? 0 : l ? -1 : 1;
}

export function rescale(H: Here, it: Item, get: Get, done: Map<Item, Item[]>, same = false) {
  if (it.kind === 'art' && it.src !== 'exhibit_panel') return;
  const t = trueSize(it, get);
  if (!t) return;
  const [w, h, d] = t.size, sx = it.w / w, sy = it.h / h, sz = it.d / d;

  if (it.kind === 'rug') {
    if (off(sx / sz) <= Math.log(NOTICE)) return;
    const rug = layRug(it, t.one, 0.4);
    if (rug) done.set(it, [rug]);
    return;
  }
  if (EVEN.has(t.id)) {
    if (off(sx / sy) <= Math.log(1.15)) return;
    const k = clamp(Math.min(Math.sqrt(sx * sy), (it.w * 1.1) / w, (H.r.h - 0.1 - Math.min(it.y, 0.8)) / h), 0.6, 1.6);
    const y = clamp(it.y + (it.h - h * k) / 2, Math.min(it.y, 0.8), Math.max(0, H.r.h - 0.1 - h * k));
    done.set(it, [swapIn(it, t.one, [w * k, h * k, d * k], 0, y)]);
    return;
  }
  if (it.kind === 'rack') {
    if (off(sy / sx) > Math.log(NOTICE)) done.set(it, [{ ...it, h: h * sx }]);
    return;
  }
  const kin = KIN[t.id];
  if (!kin || off(sx) <= Math.log(NOTICE) || it.parts) return;
  const on = H.items.filter((o) => {
    if (o === it || o.solid || o.y < 0.5 || o.y > it.h + 0.1) return false;
    const [u, v] = within(it, o.x, o.z);
    return Math.abs(u) <= it.w / 2 && Math.abs(v) <= it.d / 2;
  });
  const got = arrange(it.w, t.one, on.length || same ? { row: kin.row } : kin, it.kind, get);
  if (!got) return;
  const total = got.parts.reduce((s, p) => s + p.def.size[0] * got.k, 0);
  if (kin.lined && total < it.w * 0.92) return;
  const shift = (leaning(H, it) * (it.w - total)) / 2;
  let at = shift - total / 2;
  const out = got.parts.map((p) => {
    const [pw, ph, pd] = p.def.size, len = pw * got.k;
    at += len;
    return swapIn(it, p, [len, Math.min(ph, H.r.h - 0.05), pd > it.d ? Math.max(it.d, pd * 0.9) : pd], at - len / 2);
  });
  done.set(it, out);
  for (const o of on) {
    const [u, v] = within(it, o.x, o.z);
    const [x, z] = beside(it, shift + (u * total) / it.w, v);
    done.set(o, [{ ...o, x, z }]);
  }
}
