
import type { Along } from '../core/pack-along.ts';
import { tripsOf } from '../core/seamless/tripload-net.ts';
import { cuttable } from './ldqtnet-cut.ts';

export const MOST = 15000;
const TAIL = 6000;
const PACE = 5;

type Index = Record<string, readonly [number, number, number, ...unknown[]]>;
interface Job { len: number; read: { key: string; stop?: () => boolean } }

export const tnetStats = { trips: 0, held: 0, heldMB: 0, resumed: 0, copies: 0, cut: 0, cutMB: 0, ms: 0, ended: '' };

let on = false, since = 0, timer: ReturnType<typeof setTimeout> | undefined, clear: Promise<void> | null = null, free: (() => void) | null = null;
let needed: (path: string) => boolean = () => false;
let mine: (k: string) => boolean = () => false;
const backs = new Set<() => void>(), cuts = new Set<() => void>(), wakes = new Set<() => void>();
const wake = () => { for (const w of [...wakes]) w(); };
const waiting = new Set<() => void>(), pumps = new Set<() => void>(), counted = new Set<unknown>();

export const tripHolds = () => on;
export const tripClear = (): Promise<void> => clear ?? Promise.resolve();

export function holdFor(need: (path: string) => boolean, ms = MOST) {
  if (!on) {
    on = true; since = performance.now(); tnetStats.trips++;
    clear = new Promise<void>((ok) => { free = ok; });
    timer = setTimeout(() => releaseTrip('limit'), Math.min(MOST, ms));
    (timer as { unref?: () => void }).unref?.();
  }
  needed = need;
  for (const b of backs) waiting.add(b);
  for (const p of pumps) p();
  wake();
  for (const c of cuts) c();
}

export function holdAtMost(ms: number) {
  if (!on) return;
  clearTimeout(timer);
  timer = setTimeout(() => releaseTrip('limit'), Math.max(0, Math.min(ms, MOST - (performance.now() - since))));
  (timer as { unref?: () => void }).unref?.();
}

export function releaseTrip(why = 'arrived') {
  if (!on) return;
  on = false; clearTimeout(timer);
  tnetStats.ms = Math.round(performance.now() - since); tnetStats.ended = why;
  const f = free; clear = free = null; f?.();
  for (const w of [...waiting]) w();
  waiting.clear();
  wake();
}

const keyOf = (pack: number, off: number) => `${pack}:${off}`;
const maps = new WeakMap<object, Map<string, string>>();
function pathsOf(index: Index) {
  let m = maps.get(index);
  if (!m) {
    m = new Map();
    for (const path in index) m.set(keyOf(index[path][0], index[path][1]), path);
    maps.set(index, m);
  }
  return m;
}

function locator(index: Index) {
  const at = pathsOf(index);
  let sorted: Map<number, [number, number, string][]> | null = null;
  return (pack: number, off: number) => {
    const hit = at.get(keyOf(pack, off));
    if (hit !== undefined) return hit;
    if (!sorted) {
      sorted = new Map();
      for (const path in index) { const [p, o, n] = index[path]; let l = sorted.get(p); if (!l) sorted.set(p, (l = [])); l.push([o, n, path]); }
      for (const l of sorted.values()) l.sort((a, b) => a[0] - b[0]);
    }
    const l = sorted.get(pack) ?? [];
    let a = 0, b = l.length;
    while (a < b) { const m = (a + b) >> 1; if (l[m][0] <= off) a = m + 1; else b = m; }
    const e = l[a - 1];
    return e && off < e[0] + e[1] ? e[2] : '';
  };
}

export function holdPacks(library: object | null | undefined) {
  const net = tripsOf(library);
  if (!net) return;
  const pump = net.pump.bind(net), { queue } = net.host, path = locator(net.host.index);
  const parked = new Map<number, Job[]>();
  let inside = false;
  const slim = net.host.slim;
  const needs = (pack: number, key: string) => slim?.standsFor(key)?.some((p) => needed(p)) || needed(path(pack, +key.split(':')[1]));
  const passes = (pack: number, j: Job) => net.mine.has(j.read.key) || needs(pack, j.read.key);
  const lib = library as { stashing?: Map<string, unknown>; reading?: Map<string, unknown> };
  const stored = (j: Job) => !!lib.stashing?.has(j.read.key) && !lib.reading?.has(j.read.key) || !!slim?.stocks(j.read.key);
  let tail = 0;
  const back = () => {
    tail = performance.now() + TAIL;
    setTimeout(() => net.host.pump(0), TAIL + 50);
    if (!parked.size) return;
    const now = [...queue];
    queue.clear();
    for (const [k, l] of parked) { queue.set(k, l as never); tnetStats.resumed += l.length; }
    for (const [k, l] of now) queue.set(k, [...(queue.get(k) ?? []), ...l]);
    parked.clear(); counted.clear();
    net.host.pump(0);
  };
  mine = (k) => net.mine.has(k);
  const behind = () => {
    const now = new Map<number, Job[]>(), later = new Map<number, Job[]>();
    for (const [k, l] of queue) for (const j of l as Job[]) {
      const to = stored(j) && !net.mine.has(j.read.key) ? later : now, at = to.get(k);
      if (at) at.push(j); else to.set(k, [j]);
    }
    if (!later.size && !now.size) return pump();
    queue.clear();
    for (const [k, l] of now) queue.set(k, l as never);
    inside = true;
    try { if (!pump()) net.host.pump(PACE - net.host.streams); } finally {
      inside = false;
      for (const [k, l] of later) queue.set(k, [...(queue.get(k) ?? []), ...l] as never);
    }
    if (net.host.active() < PACE && queue.size && [...queue.values()].flat().every((j) => stored(j as Job))) {
      inside = true;
      try { if (!pump()) net.host.pump(PACE - net.host.streams); } finally { inside = false; }
    }
    return net.host.active() > 0;
  };
  backs.add(back);
  net.pump = () => {
    if (!on && !inside && performance.now() < tail && net.host.ranged()) return behind();
    if (!on || inside || !net.host.ranged()) return pump();
    for (const [k, l] of parked) {
      const go = l.filter((j) => passes(k, j));
      if (!go.length) continue;
      const stay = l.filter((j) => !go.includes(j));
      if (stay.length) parked.set(k, stay); else parked.delete(k);
      queue.set(k, [...go, ...(queue.get(k) ?? [])] as never);
    }
    for (const [k, l] of [...queue]) {
      const go: Job[] = [];
      for (const j of l as Job[]) {
        if (passes(k, j)) { go.push(j); continue; }
        const list = parked.get(k);
        if (list) list.push(j); else parked.set(k, [j]);
        if (counted.has(j)) continue;
        counted.add(j); tnetStats.held++; tnetStats.heldMB += j.len / 1e6;
        const stop = j.read.stop;
        j.read.stop = () => {
          const at = parked.get(k), i = at ? at.indexOf(j) : -1;
          if (at && i >= 0) { at.splice(i, 1); if (!at.length) parked.delete(k); counted.delete(j); }
          return stop?.() ?? false;
        };
      }
      if (go.length) queue.set(k, go as never); else queue.delete(k);
    }
    if (parked.size) waiting.add(back);
    if (!queue.size) return true;
    inside = true;
    try { return pump(); } finally { inside = false; }
  };
  pumps.add(() => net.host.pump(0));
  const A = (library as { joined?: Along }).joined;
  if (A) holdAlong(A, net.host.index, needs);
  const raw = library as { fetch?: (u: string, r: string, s?: AbortSignal, f?: boolean) => Promise<Response>; url?: (p: number) => string; idx?: { names: string[] } };
  if (typeof raw.fetch !== 'function' || typeof raw.url !== 'function' || !raw.idx) return;
  const packs = new Map(raw.idx.names.map((_, i) => [raw.url!(i), i]));
  let files: Map<number, [number, number, string][]> | null = null;
  const waits = (u: string, lo: number, hi: number) => {
    const pack = packs.get(u);
    if (!on || pack === undefined) return false;
    for (const k of net.mine) { const [p, o, n] = k.split(':').map(Number); if (p === pack && o < hi && o + n > lo) return false; }
    if (!files) {
      files = new Map();
      for (const f in net.host.index) { const [p, o, n] = net.host.index[f]; let l = files.get(p); if (!l) files.set(p, (l = [])); l.push([o, n, f]); }
    }
    return !files.get(pack)?.some(([o, n, f]) => o < hi && o + n > lo && needed(f)) && !slim?.parts(pack).some(([o, n, l]) => o < hi && o + n > lo && l.some((f) => needed(f)));
  };
  const onlyStored = (u: string, lo: number, hi: number) => {
    const pack = packs.get(u), hit = (k: string) => { const [p, o, n] = k.split(':').map(Number); return p === pack && o < hi && o + n > lo; };
    const stocked = slim?.stocked ?? [];
    return ([...(lib.stashing?.keys() ?? [])].some(hit) || stocked.some(hit)) && ![...(lib.reading?.keys() ?? []), ...net.mine].some(hit);
  };
  const C = cuttable(raw.fetch.bind(raw), {
    waits,
    clear: (u, lo, hi) => new Promise<void>((ok) => {
      const w = () => {
        if (waits(u, lo, hi)) return;
        wakes.delete(w);
        if (!onlyStored(u, lo, hi)) { ok(); return; }
        const from = performance.now();
        const look = () => {
          if (on) { wakes.add(w); return; }
          if (performance.now() - from < 300 || (performance.now() - from < TAIL && net.host.active() > 2 && onlyStored(u, lo, hi))) setTimeout(look, 200); else ok();
        };
        look();
      };
      wakes.add(w); w();
    }),
    cut: (n) => { tnetStats.cut++; tnetStats.cutMB += n / 1e6; },
  });
  raw.fetch = C.send;
  cuts.add(C.cut);
  const add = net.mine.add.bind(net.mine);
  net.mine.add = (k) => { const r = add(k); if (on) queueMicrotask(() => { for (const p of pumps) p(); wake(); }); return r; };
}

export function holdAlong(A: Along, index: Index, needs?: (pack: number, key: string) => boolean) {
  const { take, end, start } = A, path = locator(index);
  const later = new Set<() => void>();
  A.take = (pack, off, len) => {
    const k = `${pack}:${off}:${len}`, held = () => on && !mine(k) && !(needs ? needs(pack, k) : needed(path(pack, off)));
    if (!held()) return take.call(A, pack, off, len);
    return new Promise<ArrayBuffer | null>((ok, no) => {
      const go = () => {
        if (held()) return;
        later.delete(go);
        try { ok(take.call(A, pack, off, len)); } catch (e) { no(e); }
      };
      later.add(go); tnetStats.copies++;
      waiting.add(() => { for (const g of [...later]) g(); });
    });
  };
  A.end = (pack, e, limit, seen, from) => (on ? e : end.call(A, pack, e, limit, seen, from));
  if (start) A.start = (pack, s, e, seen) => (on ? s : start.call(A, pack, s, e, seen));
  pumps.add(() => { for (const g of [...later]) g(); });
}
