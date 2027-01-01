

import { META, DATA } from './ybark-tiles.js';
import { liveOf } from './yfoliage.js';

const SPECIES = [[/pine|spruce|cypress/, 'pine'], [/ginkgo/, 'ginkgo'], [/sweetgum|locust|walnut|elm|hackberry/, 'elm'],
  [/maple|linden/, 'maple'], [/crabapple|redbud/, 'smooth']];
const KIT = { bark_young: 'maple', bark_maple: 'maple', bark_elm: 'elm', bark_locust: 'elm', bark_ginkgo: 'ginkgo', bark_smooth: 'smooth', bark_pine: 'pine' };

const REPEAT = 1.4;
const ALBEDO = { maple: 0.145, elm: 0.105, pine: 0.1, smooth: 0.11, ginkgo: 0.11 };
export const LOOK = { gain: 1, warm: 0, size: 1 };

export const kindOf = (sp, scan) => (Object.hasOwn(KIT, scan) ? SPECIES.find(([re]) => re.test(String(sp ?? '')))?.[1] ?? KIT[scan] : null);

export function scaleFor(t, size = 1) {
  const [u, v, around] = Object.hasOwn(META.scales, t.id) ? META.scales[t.id] : guess(t);
  const want = REPEAT * size, n = Math.max(1, Math.round((u * around) / want));
  return [+(n / around).toFixed(4), +Math.min(4, Math.max(0.25, v / want)).toFixed(4)];
}
function guess(t) {
  const around = 2 * Math.PI * 0.02 * (t.h > 0 ? t.h : 12), n = Math.max(1, Math.round(around / 1.2));
  return [around / n, around / n, n];
}

export function shadeOf(t) {
  if (!(t.base > 0 && t.r > 0)) return 1;
  const o = 0.35 + 0.4 * Math.min(1, Math.max(0, (t.base - 1.5) / Math.max(2, t.r * 1.2)));
  return (0.6 + 0.45 * o) / 0.83;
}

let held = null;
function source() {
  if (!held) {
    const s = atob(DATA.replace(/\n/g, '')), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    held = URL.createObjectURL(new Blob([b], { type: 'application/octet-stream' }));
  }
  return held;
}

const off = (app, Q) => app.off?.has?.('ybark') || String(Q?.get?.('off') ?? '').split(/[+.,\s]/).includes('ybark');

export function dressBark(app, Q = app.Q, src = source) {
  if (off(app, Q)) return 0;
  app.switch?.('ybark');
  const L = app.world?.district && app.layers?.find((l) => l.name === 'u-trees');
  const trees = L?.trees?.lib?.index?.trees;
  if (!Array.isArray(trees) || !L.materials || !L.textures || L.ybark) return 0;
  const k = { ...LOOK };
  for (const kv of String(Q?.get?.('ybark') ?? '').split(',')) { const [a, b] = kv.split(':'); if (a in k && b !== undefined && Number.isFinite(+b)) k[a] = +b; }

  const todo = [];
  for (const t of trees) {
    const q = t?.mats?.[0], m = L.materials[t?.m0];
    if (app.yfoliage !== false && liveOf(t, L.trees.lib.index)) continue;
    if (!q || !m || (m.family ?? 'standard') !== (q.family ?? 'standard') || !['standard', 0].includes(m.family ?? 'standard')) continue;
    if (!((m.tex?.color ?? -1) >= 0) || !((m.flags ?? 0) & 128) || m.uv) continue;
    const kind = kindOf(t.sp, String(q.tex?.color ?? '').replace(/\.c$/, ''));
    if (kind && META.tiles[kind]) todo.push({ t, q, m, kind });
  }
  if (!todo.length) return 0;
  let url;
  try { url = src(); } catch (e) { console.warn('ybark: no bark tiles', e?.message ?? e); return 0; }

  const textures = [...L.textures], made = new Map(), swap = new Map();
  const entry = (kind, slot) => {
    const key = `${kind}.${slot}`;
    if (!made.has(key)) {
      const [o, len] = META.tiles[kind][slot], e = slot === 'c' ? META.edge : META.bump;
      made.set(key, { i: textures.push({ src: url, off: o, len, w: e, h: e, kind: slot === 'c' ? 'color' : 'normal', format: 'bc7', name: `ybark_${key}` }) - 1, from: new Set(), k: 1 });
    }
    return made.get(key);
  };
  const head = (q) => q.color?.[1] ?? 1;
  for (const { t, q, m, kind } of todo) {
    const c = entry(kind, 'c'), n = entry(kind, 'n'), uv = scaleFor(t, k.size), h = head(q), [r, gr, b] = META.tiles[kind].mean;
    const g = ((k.gain * ALBEDO[kind]) / (0.2126 * r + 0.7152 * gr + 0.0722 * b)) * shadeOf(t);
    for (const e of [c, n]) { e.from.add(m.tex.color); e.k = Math.max(e.k, 1 / Math.min(uv[0], uv[1])); }
    for (const old of Object.values(m.tex)) if (old >= 0) { if (!swap.has(old)) swap.set(old, new Set()); swap.get(old).add(c.i).add(n.i); }
    L.materials[t.m0] = { ...m, tex: { color: c.i, normal: n.i }, uv, color: [h * g * (1 + k.warm), h * g, h * g * (1 - k.warm), m.color?.[3] ?? 1], rough: Math.max(0.9, META.tiles[kind].rough), metal: 0 };
  }
  for (const e of made.values()) {
    const where = [...e.from].flatMap((i) => (Array.isArray(L.textures[i]?.where) && Array.isArray(L.textures[i].where[0]) ? L.textures[i].where : []));
    if (where.length) textures[e.i].where = where.map((s) => s.map((v, j) => (j === 4 ? v * e.k : v)));
  }
  const kept = new Set(L.materials.flatMap((m) => Object.values(m?.tex ?? {})));
  for (const c of L.cells ?? []) if (Array.isArray(c?.tex) && c.tex.some((i) => swap.has(i))) c.tex = [...new Set(c.tex.flatMap((i) => (swap.has(i) ? [...(kept.has(i) ? [i] : []), ...swap.get(i)] : [i])))];
  L.textures = textures; L.ybark = todo.length;
  return todo.length;
}
