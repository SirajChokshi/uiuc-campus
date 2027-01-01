import './ship-work.js';

import { coarseOf, I, keyer, pick, sceneOf } from './boot-pick.js';
import { fetchSpan, HOLD, HOLD_LAID, spansOf } from './boot-read.js';
import { resolver } from './boot-layout.js';
import { applyOverlay } from './ultra/r-mat-over.js';
import { readsAround, spansWith } from './mqtier.js';
import { bootGap, closePrio, streetPrio } from './near-boot.js';

const READS = 6;
let port, queue = [], busy = 0, stopped = false, ready = false, fetched = 0, requests = 0;
const byId = new Map();

function end() { port.postMessage({ end: true }); close(); }

function pump() {
  while (busy < READS && queue.length) {
    const g = queue.shift();
    byId.delete(g.id);
    busy++;
    fetchSpan(g.f, g.lo, g.hi, () => requests++).then((b) => {
      fetched += b.byteLength;
      port.postMessage({ id: g.id, buf: b }, [b]);
    }).catch(() => port.postMessage({ drop: [g.id] })).finally(() => {
      busy--;
      port.postMessage({ fetched, requests });
      pump();
      if (stopped && !busy && !queue.length) end();
    });
  }
}

function rest(scene, view, A) {
  const out = [], had = new Set(), models = new Set(), [x, , z] = view.eyes[0];
  const order = scene.cells.map((c) => [bootGap(c, x, z), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
  const add = ({ url, off, len }) => {
    const k = `${url}:${off}`;
    if (len > 0 && !had.has(k)) { had.add(k); out.push({ f: url, off, len }); }
  };
  const tex = (L, i) => { const e = L.textures?.[i]; if (e?.len > 0) add(A.tex(L, e)); };
  const mats = (L, m) => { for (const i of m ?? []) { const t = L.materials[i]?.tex; if (t) for (const k in t) tex(L, t[k]); } };
  for (const c of order) {
    if (Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z) - c.half, 0)) >= c.reach + (view.margin ?? 16)) continue;
    add(A.piece(c));
    for (const i of c.e.tex ?? []) tex(c.L, i);
    mats(c.L, c.s?.m);
    const a = c.s?.i ?? [];
    for (let i = 0; i < a.length; i += I) {
      const m = a[i] < c.nModel && scene.models[c.modelBase + a[i]];
      if (!m || models.has(m)) continue;
      models.add(m);
      for (const l of m.levels) { add(A.piece(l)); mats(m.L, l.s?.[8]); }
    }
  }
  return out;
}

onmessage = async ({ data: m }) => {
  port = m.port;
  port.onmessage = ({ data }) => {
    if (data.want) {
      for (const k of data.want) { const g = byId.get(k), i = g ? queue.indexOf(g) : -1; if (i > 0) { queue.splice(i, 1); queue.unshift(g); } }
      return;
    }
    if (data.go) { stopped = true; if (ready && !queue.length && !busy) end(); return; }
    stopped = true;
    port.postMessage({ drop: queue.map((g) => g.id) });
    queue = []; byId.clear();
    if (!busy) end();
  };
  try {
    const { layers, index, base, moved, view } = m;
    console.warn = () => {};
    for (const [dir, over] of m.overlays ?? []) applyOverlay({ layers }, over, dir);
    const K = keyer(base, moved), scene = sceneOf(layers, index, K), R = pick(scene, view);
    const list = [], seen = new Set(), texUrl = new URL('boot/tex.bin', base).href;
    const A = resolver(K, base, index.layout);
    const add = (url, off, len, key, rank, e) => {
      if (seen.has(key)) return;
      seen.add(key);
      const q = !index.layout ? { url, off } : url === texUrl ? A.low([off, len]) : e ? A.tex(e[0], e[1]) : A.piece({ url, off, len });
      list.push({ f: q.url, off: q.off, len, rank });
    };
    const tex = (L, mats, rank = 1) => {
      for (const i of mats ?? []) {
        const t = L.materials[i]?.tex;
        if (t) for (const k in t) {
          const e = L.textures[t[k]];
          if (!e) continue;
          const r = coarseOf(index, K, L, e);
          if (r) { const q = K.at(texUrl, r[0], r[1]); add(q.url, q.off, r[1], `t${r[0]}`, rank); }
          else if (e.len > 0 && e.len < 256e3 && (e.src !== undefined || !e.lib || globalThis.__shipped || A.has(e))) { const q = K.of(L, e); add(q.url, q.off, e.len, q.key, rank, [L, e]); }
        }
      }
    };
    const [x, z] = view.close ?? view.near ?? [view.eyes[0][0], view.eyes[0][2]];
    const lead = (c) => (R.close?.has(c) ? closePrio(R.close.get(c)) : streetPrio(c, x, z) ?? 0);
    const first = [...R.cells.keys()].sort((a, b) => lead(a) - lead(b));
    for (const c of first) { const k = lead(c); add(c.url, c.off, c.len, c.key, k); tex(c.L, c.s?.m, k || 1); }
    for (const [mod, ks] of R.levels) for (const k of ks) { const l = mod.levels[k]; add(l.url, l.off, l.len, l.key, 0); tex(mod.L, mod.levels[k].s?.[8]); }
    let total = 0;
    const some = list.filter((e) => (total += e.len) <= m.most);
    const how = index.wide ? { ...HOLD_LAID, later: rest(scene, view, A) } : HOLD;
    let around = null;
    if (view.near) try {
      around = readsAround(scene, view, view.near, A.piece, (L, i, put) => {
        const e = L.textures?.[i];
        if (!e) return;
        const r = coarseOf(index, K, L, e);
        if (r && !R.sharp?.has(r[0])) { const q = index.layout ? A.low([r[0], r[1]]) : K.at(texUrl, r[0], r[1]); put(q.url, q.off, r[1]); }
        else if (e.len > 0 && (e.src !== undefined || !e.lib || globalThis.__shipped || A.has(e))) { const q = A.tex(L, e); put(q.url, q.off, e.len); }
      });
    } catch (e) { console.warn('boot: neighbourhood not read ahead', e?.message ?? e); }
    queue = around ? spansWith(some, around, spansOf, how) : spansOf(some, how).sort((a, b) => a.rank - b.rank);
    queue.forEach((g, id) => { g.id = id; g.list = null; byId.set(id, g); });
    port.postMessage({ plan: queue.map((g) => [g.id, g.f, g.lo, g.hi]) });
    ready = true; pump();
    if (stopped && !busy) end();
  } catch { port.postMessage({ plan: [] }); end(); }
};
